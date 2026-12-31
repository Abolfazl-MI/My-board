'use strict';

const TIMEOUT_MS = 20000;
const DEFAULT_MAX_CLOSED = 30;

const isOpenRequest = (m) => (m.state || 'opened') === 'opened';
const byUpdatedDesc = (a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0);

/**
 * Base class for "review request" providers (GitLab MRs, GitHub PRs, Bitbucket, …).
 *
 * The base owns everything that is the same for every code host: settings/secret
 * lookup, HTTP plumbing with timeouts, role de-duplication, sorting/limits,
 * diffing against the previous sync, activity feed entries and desktop
 * notifications. A provider subclass only supplies the transport + API calls:
 *
 *   options:  id, label, reviewNoun, refSep, secretKey, defaultBaseUrl,
 *             maxOpen, maxClosed, timeoutMs, types {review, assigned, merged, closed}
 *   hooks:    _headers()                            -> auth headers object
 *             _apiRoot()                            -> root URL for REST paths
 *             _fetchUser()                          -> { id, name, username, avatar }
 *             _collect(me)                          -> { open: Item[], closed: Item[] }
 *             _resolveState(item)                   -> 'merged' | 'closed' | null
 *             _describeError(status, json, path)    -> optional custom message
 *
 * Normalized item shape (shared by every provider and the renderer):
 *   { id, iid, projectPath, title, draft, webUrl, sourceBranch, targetBranch,
 *     author: { name, username, avatar }, assignees: [{ name, username }],
 *     createdAt, updatedAt, roles: ['authored' | 'assigned' | 'review'],
 *     state: 'opened' | 'merged' | 'closed', mergedAt, closedAt, mergedBy,
 *     pipeline: { status, url } | null, pipelineColor,
 *     notes, mergeStatus, hasConflicts,
 *     approvals: { count, required, left } }
 */
class ForgeService {
  constructor(store, opts = {}) {
    this.store = store;
    this.id = opts.id;
    this.label = opts.label;
    this.reviewNoun = opts.reviewNoun || 'MR';
    this.refSep = opts.refSep || '!';
    this.secretKey = opts.secretKey || `${opts.id}.token`;
    this.defaultBaseUrl = opts.defaultBaseUrl || '';
    this.maxOpen = opts.maxOpen || null;
    this.maxClosed = opts.maxClosed || DEFAULT_MAX_CLOSED;
    this.timeoutMs = opts.timeoutMs || TIMEOUT_MS;
    this.types = {
      review: 'review_requested',
      assigned: 'review_assigned',
      merged: 'review_merged',
      closed: 'review_closed',
      ...(opts.types || {}),
    };
    this.busy = false;
    this.onChange = () => {};
    this.notify = () => {};
  }

  get cfg() {
    return this.store.settings[this.id] || {};
  }

  get base() {
    return String(this.cfg.baseUrl || this.defaultBaseUrl || '')
      .trim()
      .replace(/\/+$/, '');
  }

  get configured() {
    return Boolean(this.base && this.store.hasSecret(this.secretKey));
  }

  // ---- transport ----

  _apiRoot() {
    return this.base;
  }

  _headers() {
    return {};
  }

  _describeError() {
    return null;
  }

  refOf(item) {
    return `${item.projectPath}${this.refSep}${item.iid}`;
  }

  async request(pathname, query) {
    if (!this.configured) throw new Error(`${this.label} is not configured`);
    let url = `${this._apiRoot()}${pathname}`;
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
        headers: { ...this._headers(), Accept: 'application/json' },
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (err) {
      throw new Error(`Cannot reach ${this.label} at ${this.base} (${err.name === 'TimeoutError' ? 'timeout' : err.message})`);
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
      const custom = this._describeError(res.status, json, pathname, res);
      if (custom) msg = custom;
      const err = new Error(msg || `${this.label} request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return json;
  }

  async test() {
    return this._fetchUser();
  }

  // ---- shared helpers for subclasses ----

  /** Merge per-role result buckets into one de-duplicated list, unioning roles. */
  _mergeBuckets(buckets, allowedStates) {
    const map = new Map();
    for (const { role, items } of buckets || []) {
      for (const item of items || []) {
        if (!item || !allowedStates.includes(item.state)) continue;
        if (!map.has(item.id)) map.set(item.id, { ...item, roles: [] });
        const roles = map.get(item.id).roles;
        if (role && !roles.includes(role)) roles.push(role);
      }
    }
    return [...map.values()];
  }

  /** Run an async worker over a list with bounded concurrency (order not preserved). */
  async _eachLimited(list, limit, worker) {
    let idx = 0;
    await Promise.all(
      Array.from({ length: Math.min(limit, list.length) }, async () => {
        while (idx < list.length) {
          await worker(list[idx++]);
        }
      })
    );
  }

  // ---- sync ----

  async sync() {
    if (this.busy) return { skipped: true };
    this.busy = true;
    try {
      const me = await this.test();
      const collected = (await this._collect(me)) || {};
      let openItems = (collected.open || []).filter(isOpenRequest).sort(byUpdatedDesc);
      if (this.maxOpen) openItems = openItems.slice(0, this.maxOpen);
      const closedItems = (collected.closed || [])
        .filter((m) => m.state === 'merged' || m.state === 'closed')
        .sort(byUpdatedDesc)
        .slice(0, this.maxClosed);
      const items = [...openItems, ...closedItems];

      const prevCache = this.store.data.cache[this.id];
      const firstSync = !prevCache;
      const prevItems = prevCache?.items || prevCache?.mrs || [];
      const prevOpen = prevItems.filter(isOpenRequest);
      const prevOpenIds = new Set(prevOpen.map((m) => m.id));
      const nextOpenIds = new Set(openItems.map((m) => m.id));

      if (!firstSync) {
        for (const mr of openItems) {
          if (!prevOpenIds.has(mr.id)) {
            const ref = this.refOf(mr);
            if (mr.roles.includes('review')) {
              this.store.pushActivity({
                source: this.id,
                type: this.types.review,
                title: `Review requested: ${ref}`,
                body: mr.title,
                link: mr.webUrl,
              });
              this.notify(`Review requested · ${ref}`, mr.title, 'mrs');
            } else if (mr.roles.includes('assigned') && !mr.roles.includes('authored')) {
              this.store.pushActivity({
                source: this.id,
                type: this.types.assigned,
                title: `${this.reviewNoun} assigned: ${ref}`,
                body: mr.title,
                link: mr.webUrl,
              });
            }
          }
        }
        // Items that left the open list: check whether they were merged or closed
        // (only ones I authored / reviewed, bounded to avoid a request storm).
        const gone = prevOpen
          .filter((m) => !nextOpenIds.has(m.id) && m.roles?.some((r) => r === 'authored' || r === 'review'))
          .slice(0, 5);
        for (const old of gone) {
          try {
            const state = await this._resolveState(old);
            const ref = this.refOf(old);
            if (state === 'merged') {
              this.store.pushActivity({
                source: this.id,
                type: this.types.merged,
                title: `Merged: ${ref}`,
                body: old.title,
                link: old.webUrl,
              });
              this.notify(`${this.reviewNoun} merged · ${ref}`, old.title, 'mrs');
            } else if (state === 'closed') {
              this.store.pushActivity({
                source: this.id,
                type: this.types.closed,
                title: `Closed: ${ref}`,
                body: old.title,
                link: old.webUrl,
              });
            }
          } catch {
            /* ignore */
          }
        }
      }

      this.store.data.cache[this.id] = { user: me, items, syncedAt: Date.now(), lastError: null };
      this.store.save();
      return { items };
    } catch (err) {
      const prev = this.store.data.cache[this.id] || {};
      this.store.data.cache[this.id] = {
        ...prev,
        user: prev.user || null,
        items: prev.items || prev.mrs || [],
        syncedAt: prev.syncedAt || null,
        lastError: err.message,
      };
      this.store.save();
      throw err;
    } finally {
      this.busy = false;
      this.onChange();
    }
  }
}

module.exports = { ForgeService, isOpenRequest };
