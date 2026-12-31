'use strict';

const { ForgeService } = require('./forge');

const RECENT_CLOSED_DAYS = 30;
const PER_OPEN_QUERY = 50;
const PER_CLOSED_QUERY = 15;
const ENRICH_MAX = 30;
const ENRICH_CONCURRENCY = 5;

const PIPELINE_COLORS = {
  success: 'green',
  failed: 'red',
  running: 'amber',
  pending: 'amber',
  canceled: 'gray',
};

function aggregateChecks(runs) {
  if (runs.some((r) => r.status !== 'completed')) {
    return runs.some((r) => r.status === 'in_progress') ? 'running' : 'pending';
  }
  const conclusions = runs.map((r) => r.conclusion);
  if (conclusions.some((c) => ['failure', 'timed_out', 'action_required', 'startup_failure'].includes(c))) return 'failed';
  if (conclusions.every((c) => ['success', 'neutral', 'skipped'].includes(c))) return 'success';
  if (conclusions.some((c) => c === 'cancelled')) return 'canceled';
  return 'pending';
}

class GithubService extends ForgeService {
  constructor(store) {
    super(store, {
      id: 'github',
      label: 'GitHub',
      reviewNoun: 'PR',
      refSep: '#',
      secretKey: 'github.token',
      defaultBaseUrl: 'https://api.github.com',
      maxClosed: 30,
      types: { review: 'pr_review', assigned: 'pr_assigned', merged: 'pr_merged', closed: 'pr_closed' },
    });
  }

  // github.com and GitHub Enterprise Cloud use the host root as the REST API;
  // GitHub Enterprise Server serves REST under /api/v3.
  _apiRoot() {
    const base = this.base;
    try {
      const host = new URL(base).hostname;
      if (host === 'api.github.com' || /\/api\/v3$/i.test(base)) return base;
      return `${base}/api/v3`;
    } catch {
      return base;
    }
  }

  _headers() {
    return {
      Authorization: `Bearer ${this.store.getSecret('github.token')}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    };
  }

  _describeError(status, json, pathname) {
    const msg = String(json?.message || '').toLowerCase();
    if (status === 401) return 'Authentication failed (401) — check your GitHub token';
    if (status === 403 && (msg.includes('rate limit') || msg.includes('abuse'))) return 'GitHub rate limit reached — try again in a minute';
    if (status === 403) return 'Permission denied (403) — token needs repo / pull requests read access';
    if (status === 404) return `Not found (404) at ${pathname} — check the GitHub URL and token access`;
    return null;
  }

  async _fetchUser() {
    const u = await this.request('/user');
    return { id: u.id, name: u.name || u.login, username: u.login, avatar: u.avatar_url || '' };
  }

  async _search(q, perPage) {
    const data = await this.request('/search/issues', { q, sort: 'updated', order: 'desc', per_page: perPage });
    return data?.items || [];
  }

  _normalizeSearchItem(it) {
    const repoUrl = it.repository_url || String(it.pull_request?.url || '').split('/pulls/')[0] || '';
    const mergedAt = it.pull_request?.merged_at || null;
    const state = it.state === 'open' ? 'opened' : mergedAt ? 'merged' : 'closed';
    return {
      id: it.id,
      iid: it.number,
      projectPath: repoUrl.replace(/^.*\/repos\//, ''),
      title: it.title || '',
      draft: Boolean(it.draft),
      webUrl: it.html_url || '',
      sourceBranch: '',
      targetBranch: '',
      author: {
        name: it.user?.name || it.user?.login || '',
        username: it.user?.login || '',
        avatar: it.user?.avatar_url || '',
      },
      assignees: [],
      createdAt: it.created_at || null,
      updatedAt: it.updated_at || null,
      roles: [],
      state,
      mergedAt,
      closedAt: it.closed_at || null,
      mergedBy: null,
      pipeline: null,
      pipelineColor: null,
      notes: it.comments || 0,
      mergeStatus: '',
      hasConflicts: false,
      approvals: { count: 0, required: null, left: null },
    };
  }

  async _fetchPipeline(projectPath, sha, prUrl) {
    try {
      const data = await this.request(`/repos/${projectPath}/commits/${sha}/check-runs`, { per_page: 100 });
      const runs = data?.check_runs || [];
      if (runs.length) return { status: aggregateChecks(runs), url: `${prUrl}/checks` };
    } catch {
      /* fall back to commit statuses */
    }
    try {
      const st = await this.request(`/repos/${projectPath}/commits/${sha}/status`);
      if (st && st.total_count) {
        const status = st.state === 'success' ? 'success' : st.state === 'failure' ? 'failed' : 'pending';
        return { status, url: st.target_url || `${prUrl}/checks` };
      }
    } catch {
      /* best effort */
    }
    return null;
  }

  async _enrichOpen(item) {
    const repo = `/repos/${item.projectPath}`;
    let detail;
    try {
      detail = await this.request(`${repo}/pulls/${item.iid}`);
    } catch {
      return;
    }
    if (!detail) return;
    item.title = detail.title || item.title;
    item.draft = Boolean(detail.draft);
    item.author = {
      name: detail.user?.login || item.author.name,
      username: detail.user?.login || item.author.username,
      avatar: detail.user?.avatar_url || item.author.avatar,
    };
    item.assignees = (detail.assignees || []).map((a) => ({ name: a.login || a.name || '', username: a.login || '' }));
    item.createdAt = detail.created_at || item.createdAt;
    item.updatedAt = detail.updated_at || item.updatedAt;
    item.sourceBranch = detail.head?.ref || '';
    item.targetBranch = detail.base?.ref || '';
    item.notes = (detail.comments || 0) + (detail.review_comments || 0);
    item.mergeStatus = detail.mergeable_state || '';
    item.hasConflicts = detail.mergeable_state === 'dirty';
    if (detail.merged) {
      item.state = 'merged';
      item.mergedAt = detail.merged_at || null;
      item.closedAt = detail.closed_at || null;
      return;
    }
    if (detail.state && detail.state !== 'open') {
      item.state = 'closed';
      item.closedAt = detail.closed_at || null;
      return;
    }
    const sha = detail.head?.sha || '';
    const [reviews, pipeline] = await Promise.all([
      this.request(`${repo}/pulls/${item.iid}/reviews`, { per_page: 100 }).catch(() => []),
      sha ? this._fetchPipeline(item.projectPath, sha, item.webUrl) : Promise.resolve(null),
    ]);
    const latest = new Map();
    for (const r of reviews || []) {
      const login = r.user?.login;
      if (!login || !r.state || r.state === 'COMMENTED' || r.state === 'PENDING') continue;
      latest.set(login, r.state);
    }
    let approved = 0;
    for (const state of latest.values()) if (state === 'APPROVED') approved++;
    item.approvals = { count: approved, required: null, left: null };
    item.pipeline = pipeline;
    item.pipelineColor = pipeline ? PIPELINE_COLORS[pipeline.status] || 'gray' : null;
  }

  async _collect() {
    const [authored, assigned, review] = await Promise.all([
      this._search('is:pr is:open author:@me', PER_OPEN_QUERY),
      this._search('is:pr is:open assignee:@me', PER_OPEN_QUERY),
      this._search('is:pr is:open review-requested:@me', PER_OPEN_QUERY).catch(() => []),
    ]);
    const open = this._mergeBuckets(
      [
        { role: 'authored', items: authored.map((it) => this._normalizeSearchItem(it)) },
        { role: 'assigned', items: assigned.map((it) => this._normalizeSearchItem(it)) },
        { role: 'review', items: review.map((it) => this._normalizeSearchItem(it)) },
      ],
      ['opened']
    );

    // Details (branches, mergeability, checks, approvals) for the open PRs, best effort.
    await this._eachLimited(open.slice(0, ENRICH_MAX), ENRICH_CONCURRENCY, (item) => this._enrichOpen(item));

    // Recently merged / closed PRs so the list can show their final state too.
    const since = new Date(Date.now() - RECENT_CLOSED_DAYS * 86400000).toISOString().slice(0, 10);
    const closedSpecs = [];
    for (const stateQual of ['is:merged', 'is:closed is:unmerged']) {
      closedSpecs.push({ role: 'authored', q: `is:pr ${stateQual} author:@me updated:>=${since}` });
      closedSpecs.push({ role: 'assigned', q: `is:pr ${stateQual} assignee:@me updated:>=${since}` });
      closedSpecs.push({ role: 'review', q: `is:pr ${stateQual} reviewed-by:@me updated:>=${since}` });
    }
    const closedResults = await Promise.all(closedSpecs.map((s) => this._search(s.q, PER_CLOSED_QUERY).catch(() => [])));
    const closed = this._mergeBuckets(
      closedSpecs.map((spec, i) => ({ role: spec.role, items: closedResults[i].map((it) => this._normalizeSearchItem(it)) })),
      ['merged', 'closed']
    );
    return { open, closed };
  }

  async _resolveState(item) {
    try {
      const d = await this.request(`/repos/${item.projectPath}/pulls/${item.iid}`);
      if (d.merged) return 'merged';
      if (d.state === 'closed') return 'closed';
      return null;
    } catch {
      return null;
    }
  }
}

module.exports = { GithubService, aggregateChecks };
