'use strict';

const { ForgeService } = require('./forge');

const RECENT_CLOSED_DAYS = 30;
const RECENT_CLOSED_PER_QUERY = 15;

const PIPELINE_COLORS = {
  success: 'green',
  failed: 'red',
  running: 'amber',
  pending: 'amber',
  canceled: 'gray',
  skipped: 'gray',
  created: 'gray',
  manual: 'gray',
};

class GitlabService extends ForgeService {
  constructor(store) {
    super(store, {
      id: 'gitlab',
      label: 'GitLab',
      reviewNoun: 'MR',
      refSep: '!',
      secretKey: 'gitlab.token',
      maxClosed: 30,
      types: { review: 'mr_review', assigned: 'mr_assigned', merged: 'mr_merged', closed: 'mr_closed' },
    });
  }

  _apiRoot() {
    return `${this.base}/api/v4`;
  }

  _headers() {
    return { 'PRIVATE-TOKEN': this.store.getSecret('gitlab.token') };
  }

  _describeError(status, _json, pathname) {
    if (status === 401) return 'Authentication failed (401) — check your GitLab private token';
    if (status === 403) return 'Permission denied (403) — token needs api / read_api scope';
    if (status === 404) return `Not found (404) at ${pathname} — check the GitLab URL`;
    return null;
  }

  async _fetchUser() {
    const me = await this.request('/user');
    return { id: me.id, name: me.name, username: me.username, avatar: me.avatar_url || '' };
  }

  _normalizeMr(mr) {
    const pipeline = mr.head_pipeline ? { status: mr.head_pipeline.status, url: mr.head_pipeline.web_url || '' } : null;
    const state = mr.state === 'merged' ? 'merged' : mr.state === 'closed' || mr.state === 'locked' ? 'closed' : 'opened';
    return {
      id: mr.id,
      iid: mr.iid,
      projectId: mr.project_id,
      projectPath: mr.references?.full?.replace(/![0-9]+$/, '') || mr.web_url?.split('/-/merge_requests/')[0]?.replace(this.base + '/', '') || '',
      title: mr.title || '',
      draft: Boolean(mr.draft || mr.work_in_progress),
      webUrl: mr.web_url || '',
      sourceBranch: mr.source_branch || '',
      targetBranch: mr.target_branch || '',
      author: { name: mr.author?.name || '', username: mr.author?.username || '', avatar: mr.author?.avatar_url || '' },
      assignees: (mr.assignees || []).map((a) => ({ name: a.name, username: a.username })),
      createdAt: mr.created_at || null,
      updatedAt: mr.updated_at || null,
      roles: [],
      state, // opened | merged | closed
      mergedAt: mr.merged_at || null,
      closedAt: mr.closed_at || null,
      mergedBy: mr.merged_by ? { name: mr.merged_by.name || '', username: mr.merged_by.username || '' } : null,
      pipeline,
      pipelineColor: pipeline ? PIPELINE_COLORS[pipeline.status] || 'gray' : null,
      notes: mr.user_notes_count || 0,
      mergeStatus: mr.detailed_merge_status || mr.merge_status || '',
      hasConflicts: Boolean(mr.has_conflicts || mr.detailed_merge_status === 'conflict'),
      approvals: { count: 0, required: null, left: null },
    };
  }

  async _fetchApprovals(mr) {
    try {
      const data = await this.request(`/projects/${mr.projectId}/merge_requests/${mr.iid}/approvals`);
      const count = Array.isArray(data.approved_by) ? data.approved_by.length : 0;
      const required = typeof data.approvals_required === 'number' ? data.approvals_required : null;
      return { count, required, left: data.approvals_left ?? (required !== null ? Math.max(0, required - count) : null) };
    } catch {
      return null;
    }
  }

  async _collect(me) {
    const perPage = 50;
    const [authored, assigned, review] = await Promise.all([
      this.request('/merge_requests', { state: 'opened', scope: 'created_by_me', per_page: perPage, order_by: 'updated_at' }),
      this.request('/merge_requests', { state: 'opened', scope: 'assigned_to_me', per_page: perPage, order_by: 'updated_at' }),
      this.request('/merge_requests', { state: 'opened', reviewer_id: me.id, per_page: perPage, order_by: 'updated_at' }).catch(() => []),
    ]);
    const open = this._mergeBuckets(
      [
        { role: 'authored', items: (authored || []).map((mr) => this._normalizeMr(mr)) },
        { role: 'assigned', items: (assigned || []).map((mr) => this._normalizeMr(mr)) },
        { role: 'review', items: (review || []).map((mr) => this._normalizeMr(mr)) },
      ],
      ['opened']
    );

    // Recently merged / closed MRs so the list can show their final state too.
    const since = new Date(Date.now() - RECENT_CLOSED_DAYS * 86400000).toISOString();
    const closedSpecs = [];
    for (const state of ['merged', 'closed']) {
      closedSpecs.push({ state, role: 'authored', q: { state, scope: 'created_by_me', updated_after: since, per_page: RECENT_CLOSED_PER_QUERY, order_by: 'updated_at' } });
      closedSpecs.push({ state, role: 'assigned', q: { state, scope: 'assigned_to_me', updated_after: since, per_page: RECENT_CLOSED_PER_QUERY, order_by: 'updated_at' } });
      closedSpecs.push({ state, role: 'review', q: { state, reviewer_id: me.id, updated_after: since, per_page: RECENT_CLOSED_PER_QUERY, order_by: 'updated_at' } });
    }
    const closedLists = await Promise.all(closedSpecs.map((s) => this.request('/merge_requests', s.q).catch(() => [])));
    const closed = this._mergeBuckets(
      closedSpecs.map((spec, i) => ({ role: spec.role, items: (closedLists[i] || []).map((mr) => this._normalizeMr(mr)) })),
      ['merged', 'closed']
    );

    // Approvals for open MRs only (bounded concurrency, best effort).
    await this._eachLimited(open.slice(0, 30), 5, async (mr) => {
      const approvals = await this._fetchApprovals(mr);
      if (approvals) mr.approvals = approvals;
    });

    return { open, closed };
  }

  async _resolveState(item) {
    try {
      const fresh = await this.request(`/projects/${item.projectId}/merge_requests/${item.iid}`);
      return fresh.state === 'merged' ? 'merged' : fresh.state === 'closed' ? 'closed' : null;
    } catch {
      return null;
    }
  }
}

module.exports = { GitlabService, isOpenMr: (m) => (m.state || 'opened') === 'opened' };
