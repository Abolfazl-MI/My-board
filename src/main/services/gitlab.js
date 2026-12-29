'use strict';

const TIMEOUT_MS = 20000;
const RECENT_CLOSED_DAYS = 30;
const RECENT_CLOSED_PER_QUERY = 15;
const RECENT_CLOSED_MAX = 30;

const isOpenMr = (m) => (m.state || 'opened') === 'opened';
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

class GitlabService {
  constructor(store) {
    this.store = store;
    this.busy = false;
    this.onChange = () => {};
    this.notify = () => {};
  }

  get cfg() {
    return this.store.settings.gitlab;
  }

  get configured() {
    return Boolean(this.cfg.baseUrl && this.store.hasSecret('gitlab.token'));
  }

  get base() {
    return String(this.cfg.baseUrl || '').trim().replace(/\/+$/, '');
  }

  async request(pathname, query) {
    if (!this.configured) throw new Error('GitLab is not configured');
    let url = `${this.base}/api/v4${pathname}`;
    if (query) {
      const qs = new URLSearchParams();
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
      }
      const s = qs.toString();
      if (s) url += `?${s}`;
    }
    let res;
    try {
      res = await fetch(url, {
        headers: { 'PRIVATE-TOKEN': this.store.getSecret('gitlab.token'), Accept: 'application/json' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      throw new Error(`Cannot reach GitLab at ${this.base} (${err.name === 'TimeoutError' ? 'timeout' : err.message})`);
    }
    const text = await res.text();
    let json = null;
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
    }
    if (!res.ok) {
      let msg = json?.message || json?.error || '';
      if (typeof msg !== 'string') msg = JSON.stringify(msg);
      if (res.status === 401) msg = 'Authentication failed (401) — check your GitLab private token';
      if (res.status === 403) msg = 'Permission denied (403) — token needs api / read_api scope';
      if (res.status === 404) msg = `Not found (404) at ${pathname} — check the GitLab URL`;
      const err = new Error(msg || `GitLab request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return json;
  }

  async test() {
    const me = await this.request('/user');
    return { id: me.id, name: me.name, username: me.username, avatar: me.avatar_url || '' };
  }

  _normalizeMr(mr, roleSet) {
    const pipeline = mr.head_pipeline ? { status: mr.head_pipeline.status, url: mr.head_pipeline.web_url || '' } : null;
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
      roles: [...roleSet],
      state: mr.state || 'opened', // opened | merged | closed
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

  async sync() {
    if (this.busy) return { skipped: true };
    this.busy = true;
    try {
      const me = await this.test();
      const perPage = 50;
      const [authored, assigned, review] = await Promise.all([
        this.request('/merge_requests', { state: 'opened', scope: 'created_by_me', per_page: perPage, order_by: 'updated_at' }).catch((e) => { throw e; }),
        this.request('/merge_requests', { state: 'opened', scope: 'assigned_to_me', per_page: perPage, order_by: 'updated_at' }),
        this.request('/merge_requests', { state: 'opened', reviewer_id: me.id, per_page: perPage, order_by: 'updated_at' }).catch(() => []),
      ]);

      const map = new Map();
      for (const [list, role] of [[authored, 'authored'], [assigned, 'assigned'], [review, 'review']]) {
        for (const mr of list || []) {
          if ((mr.state || 'opened') !== 'opened') continue;
          if (!map.has(mr.id)) map.set(mr.id, this._normalizeMr(mr, new Set()));
          if (!map.get(mr.id).roles.includes(role)) map.get(mr.id).roles.push(role);
        }
      }
      const openMrs = [...map.values()];

      // Recently merged / closed MRs so the list can show their final state too.
      const since = new Date(Date.now() - RECENT_CLOSED_DAYS * 86400000).toISOString();
      const closedSpecs = [];
      for (const state of ['merged', 'closed']) {
        closedSpecs.push([state, { state, scope: 'created_by_me', updated_after: since, per_page: RECENT_CLOSED_PER_QUERY, order_by: 'updated_at' }, 'authored']);
        closedSpecs.push([state, { state, scope: 'assigned_to_me', updated_after: since, per_page: RECENT_CLOSED_PER_QUERY, order_by: 'updated_at' }, 'assigned']);
        closedSpecs.push([state, { state, reviewer_id: me.id, updated_after: since, per_page: RECENT_CLOSED_PER_QUERY, order_by: 'updated_at' }, 'review']);
      }
      const closedLists = await Promise.all(closedSpecs.map(([, q]) => this.request('/merge_requests', q).catch(() => [])));
      const closedMap = new Map();
      closedSpecs.forEach(([wantedState, , role], i) => {
        for (const mr of closedLists[i] || []) {
          const state = mr.state || wantedState;
          if (state !== 'merged' && state !== 'closed') continue; // trust the returned state
          if (!closedMap.has(mr.id)) closedMap.set(mr.id, this._normalizeMr(mr, new Set()));
          const roles = closedMap.get(mr.id).roles;
          if (!roles.includes(role)) roles.push(role);
        }
      });

      // Approvals for open MRs only (bounded concurrency, best effort).
      const queue = openMrs.slice(0, 30);
      let idx = 0;
      await Promise.all(
        Array.from({ length: Math.min(5, queue.length) }, async () => {
          while (idx < queue.length) {
            const mr = queue[idx++];
            const approvals = await this._fetchApprovals(mr);
            if (approvals) mr.approvals = approvals;
          }
        })
      );
      openMrs.sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
      const closedMrs = [...closedMap.values()]
        .sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0))
        .slice(0, RECENT_CLOSED_MAX);
      const mrs = [...openMrs, ...closedMrs];

      const prevCache = this.store.data.cache.gitlab;
      const firstSync = !prevCache;
      const prevMrs = prevCache?.mrs || [];
      const prevOpen = prevMrs.filter(isOpenMr);
      const prevOpenIds = new Set(prevOpen.map((m) => m.id));
      const nextOpenIds = new Set(openMrs.map((m) => m.id));

      if (!firstSync) {
        for (const mr of openMrs) {
          if (!prevOpenIds.has(mr.id)) {
            if (mr.roles.includes('review')) {
              this.store.pushActivity({
                source: 'gitlab',
                type: 'mr_review',
                title: `Review requested: ${mr.projectPath}!${mr.iid}`,
                body: mr.title,
                link: mr.webUrl,
              });
              this.notify(`Review requested · ${mr.projectPath}!${mr.iid}`, mr.title, 'mrs');
            } else if (mr.roles.includes('assigned') && !mr.roles.includes('authored')) {
              this.store.pushActivity({
                source: 'gitlab',
                type: 'mr_assigned',
                title: `MR assigned: ${mr.projectPath}!${mr.iid}`,
                body: mr.title,
                link: mr.webUrl,
              });
            }
          }
        }
        // MRs that left the open list: check whether they were merged or closed (only ones I authored/review).
        const gone = prevOpen.filter((m) => !nextOpenIds.has(m.id) && m.roles?.some((r) => r === 'authored' || r === 'review')).slice(0, 5);
        for (const old of gone) {
          try {
            const fresh = await this.request(`/projects/${old.projectId}/merge_requests/${old.iid}`);
            if (fresh.state === 'merged') {
              this.store.pushActivity({
                source: 'gitlab',
                type: 'mr_merged',
                title: `Merged: ${old.projectPath}!${old.iid}`,
                body: old.title,
                link: old.webUrl,
              });
              this.notify(`MR merged · ${old.projectPath}!${old.iid}`, old.title, 'mrs');
            } else if (fresh.state === 'closed') {
              this.store.pushActivity({
                source: 'gitlab',
                type: 'mr_closed',
                title: `Closed: ${old.projectPath}!${old.iid}`,
                body: old.title,
                link: old.webUrl,
              });
            }
          } catch {
            /* ignore */
          }
        }
      }

      this.store.data.cache.gitlab = { user: me, mrs, syncedAt: Date.now(), lastError: null };
      this.store.save();
      return { mrs };
    } catch (err) {
      const prev = this.store.data.cache.gitlab || {};
      this.store.data.cache.gitlab = { ...prev, user: prev.user || null, mrs: prev.mrs || [], syncedAt: prev.syncedAt || null, lastError: err.message };
      this.store.save();
      throw err;
    } finally {
      this.busy = false;
      this.onChange();
    }
  }
}

module.exports = { GitlabService, isOpenMr };
