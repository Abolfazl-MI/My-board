'use strict';

const TIMEOUT_MS = 20000;

function stripHtml(html) {
  if (!html) return '';
  return String(html)
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function jiraErrorText(status, body) {
  if (body && Array.isArray(body.errorMessages) && body.errorMessages.length) {
    return body.errorMessages.join('; ');
  }
  if (body && body.errors && typeof body.errors === 'object') {
    const parts = Object.entries(body.errors).map(([k, v]) => `${k}: ${v}`);
    if (parts.length) return parts.join('; ');
  }
  if (body && body.message) return String(body.message);
  if (status === 401) return 'Authentication failed (401) — check your token / email';
  if (status === 403) return 'Permission denied (403) — token lacks access to this resource';
  if (status === 404) return 'Not found (404) — check the Jira URL and JQL';
  return `Jira request failed (${status})`;
}

class JiraService {
  constructor(store) {
    this.store = store;
    this.busy = false;
    this.onChange = () => {};
    this.notify = () => {};
  }

  get cfg() {
    return this.store.settings.jira;
  }

  get configured() {
    return Boolean(this.cfg.baseUrl && this.store.hasSecret('jira.token'));
  }

  get base() {
    return String(this.cfg.baseUrl || '').trim().replace(/\/+$/, '');
  }

  headers() {
    const token = this.store.getSecret('jira.token');
    const auth =
      this.cfg.authType === 'basic'
        ? 'Basic ' + Buffer.from(`${this.cfg.email || ''}:${token}`).toString('base64')
        : `Bearer ${token}`;
    return {
      Authorization: auth,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    };
  }

  async request(pathname, { method = 'GET', body, query } = {}) {
    if (!this.configured) throw new Error('Jira is not configured');
    let url = `${this.base}${pathname}`;
    if (query) {
      const qs = new URLSearchParams();
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined && v !== null) qs.set(k, String(v));
      }
      const s = qs.toString();
      if (s) url += `?${s}`;
    }
    let res;
    try {
      res = await fetch(url, {
        method,
        headers: this.headers(),
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      throw new Error(`Cannot reach Jira at ${this.base} (${err.name === 'TimeoutError' ? 'timeout' : err.message})`);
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
      const msg = jiraErrorText(res.status, json) || text.slice(0, 200);
      const err = new Error(msg);
      err.status = res.status;
      throw err;
    }
    return json;
  }

  async test() {
    const me = await this.request('/rest/api/2/myself');
    return { name: me.displayName || me.name, email: me.emailAddress || '', accountId: me.accountId || me.key || me.name };
  }

  async _resolveFields() {
    const cacheKey = `jiraFields:${this.base}`;
    const cached = this.store.data.meta[cacheKey];
    if (cached && Date.now() - cached.ts < 24 * 3600 * 1000) return cached;
    let fields = [];
    try {
      fields = await this.request('/rest/api/2/field');
    } catch {
      fields = [];
    }
    let sprintField = '';
    let pointsField = '';
    for (const f of fields || []) {
      const name = String(f.name || '').toLowerCase();
      if (!sprintField && (name === 'sprint' || String(f.schema?.custom || '').includes('gh-sprint'))) {
        sprintField = f.id;
      }
      if (!pointsField && (name === 'story points' || name === 'story point estimate' || name === 'story points estimate')) {
        pointsField = f.id;
      }
    }
    const out = { sprintField, pointsField, ts: Date.now() };
    this.store.data.meta[cacheKey] = out;
    return out;
  }

  _normalizeIssue(raw, sprintField, pointsField) {
    const f = raw.fields || {};
    let sprintName = '';
    if (sprintField && f[sprintField]) {
      const sprints = Array.isArray(f[sprintField]) ? f[sprintField] : [f[sprintField]];
      const active = sprints.find((s) => s && s.state === 'active') || sprints[sprints.length - 1];
      if (active) sprintName = active.name || '';
      else if (typeof f[sprintField] === 'string') sprintName = f[sprintField];
    }
    let points = null;
    if (pointsField && f[pointsField] !== undefined && f[pointsField] !== null) {
      points = Number(f[pointsField]);
      if (!Number.isFinite(points)) points = null;
    }
    return {
      key: raw.key,
      id: raw.id,
      summary: f.summary || '',
      status: f.status?.name || 'Unknown',
      statusCategory: f.status?.statusCategory?.key || 'new',
      statusCategoryName: f.status?.statusCategory?.name || '',
      statusColor: f.status?.statusCategory?.colorName || '',
      priority: f.priority?.name || 'Medium',
      priorityId: f.priority?.id || '',
      type: f.issuetype?.name || 'Task',
      typeIcon: f.issuetype?.iconUrl || '',
      assignee: f.assignee ? { name: f.assignee.displayName || f.assignee.name, avatar: f.assignee.avatarUrls?.['24x24'] || '' } : null,
      reporter: f.reporter ? { name: f.reporter.displayName || f.reporter.name } : null,
      created: f.created || null,
      updated: f.updated || null,
      due: f.duedate || null,
      labels: Array.isArray(f.labels) ? f.labels : [],
      description: stripHtml(f.description).slice(0, 2500),
      sprint: sprintName,
      points,
      url: `${this.base}/browse/${raw.key}`,
    };
  }

  async sync() {
    if (this.busy) return { skipped: true };
    this.busy = true;
    try {
      const me = await this.test();
      const { sprintField, pointsField } = await this._resolveFields();
      const fieldList = [
        'summary', 'status', 'priority', 'issuetype', 'assignee', 'reporter',
        'updated', 'created', 'duedate', 'labels', 'description',
      ];
      if (sprintField) fieldList.push(sprintField);
      if (pointsField) fieldList.push(pointsField);

      const goal = 150;
      const issues = [];
      let startAt = 0;
      while (issues.length < goal) {
        const data = await this.request('/rest/api/2/search', {
          method: 'POST',
          body: {
            jql: this.cfg.jql || 'assignee = currentUser() ORDER BY updated DESC',
            fields: fieldList,
            startAt,
            maxResults: Math.min(100, goal - issues.length),
          },
        });
        const batch = (data.issues || []).map((raw) => this._normalizeIssue(raw, sprintField, pointsField));
        issues.push(...batch);
        if (batch.length < 50 || startAt + batch.length >= (data.total || 0)) break;
        startAt += batch.length;
      }

      const prev = this.store.data.issueStatus || {};
      const hadPrevious = Object.keys(prev).length > 0;
      const firstSync = !this.store.data.cache.jira;
      const changes = [];
      const nextStatus = {};
      for (const issue of issues) {
        nextStatus[issue.key] = { status: issue.status, category: issue.statusCategory, summary: issue.summary };
        const before = prev[issue.key];
        if (before && before.status !== issue.status) {
          const change = {
            key: issue.key,
            summary: issue.summary,
            from: before.status,
            to: issue.status,
            url: issue.url,
          };
          changes.push(change);
          this.store.pushActivity({
            source: 'jira',
            type: 'jira_status',
            title: `${issue.key} moved ${before.status} → ${issue.status}`,
            body: issue.summary,
            link: issue.url,
            meta: change,
          });
          this.notify(`Jira · ${issue.key}`, `${issue.summary}\n${before.status} → ${issue.status}`, 'board');
        } else if (!before && hadPrevious && !firstSync) {
          this.store.pushActivity({
            source: 'jira',
            type: 'jira_new',
            title: `${issue.key} added to your sprint`,
            body: issue.summary,
            link: issue.url,
          });
          this.notify(`Jira · ${issue.key}`, `New in your sprint: ${issue.summary}`, 'board');
        }
      }
      // Issues that disappeared from the filter (moved out of sprint / unassigned).
      for (const key of Object.keys(prev)) {
        if (!nextStatus[key] && !firstSync) {
          this.store.pushActivity({
            source: 'jira',
            type: 'jira_removed',
            title: `${key} left your sprint view`,
            body: prev[key].summary || '',
            link: `${this.base}/browse/${key}`,
          });
        }
      }
      this.store.data.issueStatus = nextStatus;

      const sprintName =
        issues.map((i) => i.sprint).find(Boolean) ||
        issues[0]?.sprint ||
        this.store.data.cache.jira?.sprintName ||
        'Current sprint';

      this.store.data.cache.jira = {
        user: me,
        issues,
        sprintName,
        jql: this.cfg.jql,
        syncedAt: Date.now(),
        lastError: null,
      };
      this.store.save();
      return { issues, changes };
    } catch (err) {
      const prev = this.store.data.cache.jira || {};
      this.store.data.cache.jira = { ...prev, user: prev.user || null, issues: prev.issues || [], syncedAt: prev.syncedAt || null, lastError: err.message };
      this.store.save();
      throw err;
    } finally {
      this.busy = false;
      this.onChange();
    }
  }

  async getTransitions(key) {
    const data = await this.request(`/rest/api/2/issue/${encodeURIComponent(key)}/transitions`, {
      query: { expand: 'transitions.fields' },
    });
    return (data.transitions || []).map((t) => ({
      id: t.id,
      name: t.name,
      to: t.to ? { name: t.to.name, category: t.to.statusCategory?.name || t.to.statusCategory?.key || '' } : null,
    }));
  }

  async transition(key, transitionId) {
    await this.request(`/rest/api/2/issue/${encodeURIComponent(key)}/transitions`, {
      method: 'POST',
      body: { transition: { id: String(transitionId) } },
    });
    return { ok: true };
  }

  async getDetail(key) {
    const data = await this.request(`/rest/api/2/issue/${encodeURIComponent(key)}`, {
      query: { fields: 'summary,description,status,priority,issuetype,assignee,reporter,created,updated,duedate,labels,comment' },
    });
    const f = data.fields || {};
    const comments = (f.comment?.comments || []).slice(-5).map((c) => ({
      author: c.author?.displayName || c.author?.name || 'Unknown',
      body: stripHtml(c.body).slice(0, 1500),
      created: c.created,
    }));
    return {
      key: data.key,
      summary: f.summary || '',
      description: stripHtml(f.description).slice(0, 4000),
      status: f.status?.name || '',
      priority: f.priority?.name || '',
      type: f.issuetype?.name || '',
      assignee: f.assignee?.displayName || f.assignee?.name || '',
      reporter: f.reporter?.displayName || f.reporter?.name || '',
      created: f.created || null,
      updated: f.updated || null,
      due: f.duedate || null,
      labels: f.labels || [],
      comments,
      url: `${this.base}/browse/${data.key}`,
    };
  }

  async addComment(key, body) {
    await this.request(`/rest/api/2/issue/${encodeURIComponent(key)}/comment`, {
      method: 'POST',
      body: { body },
    });
    return { ok: true };
  }

  async createIssue({ summary, description, issueType, projectKey, priority, dueDate, labels }) {
    const project = String(projectKey || this.cfg.projectKey || '').trim();
    if (!project) throw new Error('Set a default Jira project key in Settings first');
    const sum = String(summary || '').trim();
    if (!sum) throw new Error('Summary is required');
    const fields = {
      project: { key: project },
      summary: sum.slice(0, 250),
      description: String(description || ''),
      issuetype: { name: String(issueType || this.cfg.issueType || 'Task').trim() || 'Task' },
    };
    if (priority) fields.priority = { name: String(priority).trim() };
    if (dueDate && /^\d{4}-\d{2}-\d{2}$/.test(String(dueDate))) fields.duedate = String(dueDate);
    if (labels) {
      const list = (Array.isArray(labels) ? labels : String(labels).split(','))
        .map((l) => String(l).trim().replace(/\s+/g, '-'))
        .filter(Boolean)
        .slice(0, 20);
      if (list.length) fields.labels = [...new Set(list)];
    }
    const data = await this.request('/rest/api/2/issue', {
      method: 'POST',
      body: { fields },
    });
    return { key: data.key, url: `${this.base}/browse/${data.key}` };
  }

  _cacheGet(key, ttlMs = 24 * 3600 * 1000) {
    const entry = this.store.data.meta[key];
    if (entry && entry.ts && Date.now() - entry.ts < ttlMs) return entry.value;
    return null;
  }

  _cacheSet(key, value) {
    this.store.data.meta[key] = { ts: Date.now(), value };
    this.store.save();
    return value;
  }

  async listProjects({ query = '', limit = 200 } = {}) {
    const cacheKey = `jiraProjects:${this.base}`;
    let projects = this._cacheGet(cacheKey);
    if (!projects) {
      const raw = await this.request('/rest/api/2/project');
      projects = (Array.isArray(raw) ? raw : [])
        .map((p) => ({ key: String(p.key || ''), name: String(p.name || p.key || '') }))
        .filter((p) => p.key)
        .sort((a, b) => a.key.localeCompare(b.key));
      this._cacheSet(cacheKey, projects);
    }
    const q = String(query || '').trim().toLowerCase();
    const out = q
      ? projects.filter((p) => p.key.toLowerCase().includes(q) || p.name.toLowerCase().includes(q))
      : projects;
    return limit && out.length > limit ? out.slice(0, limit) : out;
  }

  async getCreateMeta(projectKey) {
    const key = String(projectKey || '').trim();
    const prioKey = `jiraPriorities:${this.base}`;
    let priorities = this._cacheGet(prioKey);
    if (!priorities) {
      try {
        const raw = await this.request('/rest/api/2/priority');
        priorities = [...new Set((Array.isArray(raw) ? raw : []).map((p) => String(p.name || '')).filter(Boolean))];
      } catch {
        priorities = [];
      }
      if (priorities.length) this._cacheSet(prioKey, priorities);
    }
    let issueTypes = [];
    if (key) {
      const metaKey = `jiraIssueTypes:${this.base}:${key}`;
      issueTypes = this._cacheGet(metaKey);
      if (!issueTypes) {
        try {
          const data = await this.request('/rest/api/2/issue/createmeta', {
            query: { projectKeys: key, expand: 'projects.issuetypes' },
          });
          const proj = (data.projects || []).find((p) => p.key === key) || (data.projects || [])[0];
          issueTypes = (proj?.issuetypes || []).map((t) => String(t.name || '')).filter(Boolean);
        } catch {
          try {
            const data = await this.request(`/rest/api/2/issue/createmeta/${encodeURIComponent(key)}/issuetypes`, {
              query: { maxResults: 50 },
            });
            const list = Array.isArray(data) ? data : data.values || data.issueTypes || [];
            issueTypes = list.map((t) => String(t.name || '')).filter(Boolean);
          } catch {
            issueTypes = [];
          }
        }
        issueTypes = [...new Set(issueTypes)];
        if (issueTypes.length) this._cacheSet(metaKey, issueTypes);
      }
    }
    return { issueTypes, priorities: priorities || [] };
  }

  async searchIssues(jql, { maxResults = 20 } = {}) {
    const query = String(jql || '').trim() || 'assignee = currentUser() ORDER BY updated DESC';
    const data = await this.request('/rest/api/2/search', {
      method: 'POST',
      body: {
        jql: query,
        fields: ['summary', 'status', 'issuetype', 'priority', 'duedate', 'updated', 'assignee'],
        maxResults: Math.max(1, Math.min(50, Number(maxResults) || 20)),
      },
    });
    return (data.issues || []).map((raw) => {
      const f = raw.fields || {};
      return {
        key: raw.key,
        summary: f.summary || '',
        status: f.status?.name || '',
        type: f.issuetype?.name || '',
        priority: f.priority?.name || '',
        due: f.duedate || null,
        updated: f.updated || null,
        assignee: f.assignee ? f.assignee.displayName || f.assignee.name : null,
        url: `${this.base}/browse/${raw.key}`,
      };
    });
  }
}

module.exports = { JiraService, stripHtml };
