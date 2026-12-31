'use strict';

/* global myboard */

// ---------- tiny helpers ----------

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const api = window.myboard;

const ICONS = {
  grid: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.6"/><rect x="14" y="3" width="7" height="7" rx="1.6"/><rect x="3" y="14" width="7" height="7" rx="1.6"/><rect x="14" y="14" width="7" height="7" rx="1.6"/></svg>',
  kanban: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="10" y="4" width="5" height="11" rx="1.5"/><rect x="17" y="4" width="4" height="7" rx="1.5"/></svg>',
  merge: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M6 21V9a9 9 0 0 0 9 9"/></svg>',
  inbox: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></svg>',
  sparkles: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/><path d="M5 3v4M3 5h4M19 17v4M17 19h4"/></svg>',
  activity: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>',
  settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>',
  refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><polyline points="21 3 21 9 15 9"/></svg>',
  diamond: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.5 3 9l9 12.5L21 9 12 2.5Z"/><path d="M3 9h18M12 2.5 8.5 9l3.5 12.5L15.5 9 12 2.5Z"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18M6 6l12 12"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6m5 0V4a2 2 0 0 1 2-2 2 2 0 0 1 2 2v2"/></svg>',
  send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg>',
  external: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>',
  alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>',
  message: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/></svg>',
  bot: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 8V4M8 4h8"/><circle cx="9" cy="14" r="1" fill="currentColor"/><circle cx="15" cy="14" r="1" fill="currentColor"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  funnel: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M22 3H2l8 9.46V19l4 2v-8.54L22 3z"/></svg>',
  git: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M6 8.5v7M18 8.5c0 4-6 3.5-9.5 5.5"/></svg>',
  bolt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 3 14h8l-1 8 11-13h-8l0-7z"/></svg>',
  tasks: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6h11M9 12h11M9 18h11"/><polyline points="3.5 6 4.8 7.3 7 5"/><polyline points="3.5 12 4.8 13.3 7 11"/><polyline points="3.5 18 4.8 19.3 7 17"/></svg>',
  pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>',
};

const ic = (name) => `<span class="ico">${ICONS[name] || ''}</span>`;
const svg = (name) => ICONS[name] || '';
const spin = '<span class="spin" style="display:inline-flex;width:14px;height:14px">' + ICONS.refresh + '</span>';

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- markdown ----------

function mdInline(escaped) {
  let s = escaped;
  // inline code first so its content isn't further transformed
  const codes = [];
  s = s.replace(/`([^`\n]+)`/g, (_m, c) => {
    codes.push(c);
    return `\u0000C${codes.length - 1}\u0000`;
  });
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_m, text, url) => {
    const cleanUrl = url.replace(/&amp;/g, '&');
    return `<a href="#" data-open="${esc(cleanUrl)}">${text}</a>`;
  });
  s = s.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, (_m, pre, url) => {
    const cleanUrl = url.replace(/&amp;/g, '&');
    return `${pre}<a href="#" data-open="${esc(cleanUrl)}">${url}</a>`;
  });
  s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
  s = s.replace(/\u0000C(\d+)\u0000/g, (_m, i) => `<code>${codes[Number(i)]}</code>`);
  return s;
}

function mdBlocks(text) {
  const lines = text.split('\n');
  let html = '';
  let listOpen = null; // 'ul' | 'ol'
  let para = [];
  const flushPara = () => {
    if (para.length) {
      html += `<p>${para.map(mdInline).join('<br>')}</p>`;
      para = [];
    }
  };
  const closeList = () => {
    if (listOpen) {
      html += `</${listOpen}>`;
      listOpen = null;
    }
  };
  for (const rawLine of lines) {
    const line = rawLine.replace(/\s+$/, '');
    if (!line.trim()) {
      flushPara();
      closeList();
      continue;
    }
    const h = line.match(/^(#{1,4})\s+(.*)$/);
    if (h) {
      flushPara();
      closeList();
      const lvl = Math.min(3, h[1].length);
      html += `<h${lvl}>${mdInline(esc(h[2]))}</h${lvl}>`;
      continue;
    }
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) {
      flushPara();
      closeList();
      html += '<hr>';
      continue;
    }
    const bq = line.match(/^>\s?(.*)$/);
    if (bq) {
      flushPara();
      closeList();
      html += `<blockquote>${mdInline(esc(bq[1]))}</blockquote>`;
      continue;
    }
    const ul = line.match(/^\s*[-*•]\s+(.*)$/);
    const ol = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (ul || ol) {
      flushPara();
      const want = ul ? 'ul' : 'ol';
      if (listOpen !== want) {
        closeList();
        html += `<${want}>`;
        listOpen = want;
      }
      html += `<li>${mdInline(esc((ul || ol)[1]))}</li>`;
      continue;
    }
    if (listOpen) {
      // continuation of the current list item
      html = html.replace(/<\/li>$/, ` ${mdInline(esc(line.trim()))}</li>`);
      continue;
    }
    para.push(esc(line));
  }
  flushPara();
  closeList();
  return html;
}

function md(raw) {
  const text = String(raw || '');
  const re = /```[a-zA-Z0-9_-]*\n?([\s\S]*?)```/g;
  let out = '';
  let last = 0;
  let m;
  while ((m = re.exec(text))) {
    out += mdBlocks(text.slice(last, m.index));
    out += `<pre><code>${esc(m[1].replace(/\n$/, ''))}</code></pre>`;
    last = re.lastIndex;
  }
  out += mdBlocks(text.slice(last));
  return `<div class="md">${out}</div>`;
}

// ---------- time / format ----------

const pad = (n) => String(n).padStart(2, '0');

function rel(ts) {
  if (!ts) return '';
  const t = new Date(ts).getTime();
  if (Number.isNaN(t)) return '';
  const diff = Date.now() - t;
  if (diff < 0) {
    const f = -diff;
    if (f < 3600000) return `in ${Math.max(1, Math.round(f / 60000))}m`;
    if (f < 86400000) return `in ${Math.round(f / 3600000)}h`;
    return `in ${Math.round(f / 86400000)}d`;
  }
  if (diff < 45000) return 'just now';
  if (diff < 3600000) return `${Math.round(diff / 60000)}m ago`;
  if (diff < 86400000) return `${Math.round(diff / 3600000)}h ago`;
  if (diff < 7 * 86400000) return `${Math.round(diff / 86400000)}d ago`;
  return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function fmtDateTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return `${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function daysFromToday(dateStr) {
  if (!dateStr) return null;
  const a = new Date(`${dateStr}T00:00:00`);
  const b = new Date(`${todayStr()}T00:00:00`);
  if (Number.isNaN(a.getTime())) return null;
  return Math.round((a - b) / 86400000);
}

function dueInfo(due) {
  const d = daysFromToday(due);
  if (d === null) return null;
  if (d < 0) return { label: `${-d}d overdue`, cls: 'overdue' };
  if (d === 0) return { label: 'Due today', cls: 'due-soon' };
  if (d === 1) return { label: 'Due tomorrow', cls: 'due-soon' };
  if (d <= 3) return { label: `Due in ${d}d`, cls: 'due-soon' };
  return { label: `Due ${due.slice(5)}`, cls: '' };
}

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return 'Working late';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

function fullDate() {
  return new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
}

function prioClass(p) {
  const s = String(p || '').toLowerCase();
  if (/highest|high|critical|blocker|urgent|p1|immediate/.test(s)) return 'high';
  if (/lowest|low|minor|trivial/.test(s)) return 'low';
  return 'medium';
}

function catClass(c) {
  const s = String(c || '').toLowerCase();
  if (s === 'done' || s === 'green') return 'done';
  if (s === 'indeterminate' || s === 'yellow' || s.includes('progress')) return 'indeterminate';
  return 'new';
}

const FORGES = [
  { id: 'gitlab', label: 'GitLab', noun: 'MR', sep: '!', icon: 'merge' },
  { id: 'github', label: 'GitHub', noun: 'PR', sep: '#', icon: 'git' },
];
const forgeMeta = (id) => FORGES.find((f) => f.id === id) || { id, label: id, noun: 'MR', sep: '!', icon: 'merge' };
const isOpenMr = (m) => (m.state || 'opened') === 'opened';
const requestRef = (m) => `${m.projectPath}${forgeMeta(m.provider).sep}${m.iid}`;
// All review requests (GitLab MRs + GitHub PRs) in one normalized, provider-tagged list.
function allRequests() {
  const out = [];
  for (const f of FORGES) {
    const svc = S.services[f.id];
    if (!svc) continue;
    for (const m of svc.items || []) out.push({ ...m, provider: f.id });
  }
  return out;
}
function configuredForges() {
  return FORGES.filter((f) => S.services[f.id]?.configured);
}
function actIcon(source) {
  if (source === 'jira') return 'bolt';
  const forge = FORGES.find((f) => f.id === source);
  if (forge) return forge.icon;
  return 'message';
}
const isActiveTask = (t) => t.status === 'open' || t.status === 'doing';
const isPinned = (key) => (S?.pinnedJira || []).includes(key);

const CAT_COLOR = { new: '#94a3b8', indeterminate: '#60a5fa', done: '#34d399' };

function srcTag(source) {
  const isTg = source === 'telegram';
  return `<span class="src ${isTg ? 'telegram' : 'rubika'}">${isTg ? svg('send') : svg('message')}${isTg ? 'Telegram' : 'Rubika'}</span>`;
}

// ---------- notification chime ----------

let audioCtx = null;

function playChime() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!audioCtx) audioCtx = new AC();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const now = audioCtx.currentTime;
    // Soft two-note chime (A5 -> E6) with a quick attack and exponential decay.
    for (const [freq, at, vol] of [
      [880, 0, 0.2],
      [1318.5, 0.11, 0.16],
    ]) {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, now + at);
      gain.gain.exponentialRampToValueAtTime(vol, now + at + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + at + 0.5);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + at);
      osc.stop(now + at + 0.55);
    }
  } catch (err) {
    console.warn('[sound] chime failed:', err);
  }
}

// ---------- state ----------

let S = null;
let view = 'overview';
const ui = {
  mrTab: 'all',
  mrProvider: 'all',
  mrSearch: '',
  boardSearch: '',
  inboxFilter: 'open',
  inboxSource: 'all', // all | telegram | rubika
  activityFilter: 'all',
  streaming: null,
  assistantError: null,
  lastLoginSig: '',
  drawerKey: null,
  createModal: null,
  appInfo: null,
  tgChats: null, // list of Telegram dialogs (null = not loaded yet)
  tgChatsAt: 0,
  tgChatsLoading: false,
  tgChatsError: '',
  tgChatsQuery: '',
  tgSelected: null, // Set of selected chat ids
};

function toast(msg, type = '') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  $('#toasts').appendChild(el);
  setTimeout(() => {
    el.style.transition = 'opacity 0.25s';
    el.style.opacity = '0';
    setTimeout(() => el.remove(), 280);
  }, 3600);
}

// ---------- chrome (sidebar, alerts) ----------

function connState(name) {
  const sv = S.services;
  if (name === 'jira') {
    if (!sv.jira.configured) return { cls: 'off', label: 'Jira · off' };
    if (sv.jira.busy) return { cls: 'busy', label: 'Jira · syncing' };
    if (sv.jira.lastError) return { cls: 'err', label: 'Jira · error' };
    return { cls: 'ok', label: 'Jira' };
  }
  const forge = FORGES.find((f) => f.id === name);
  if (forge) {
    const svc = sv[name];
    if (!svc?.configured) return { cls: 'off', label: `${forge.label} · off` };
    if (svc.busy) return { cls: 'busy', label: `${forge.label} · syncing` };
    if (svc.lastError) return { cls: 'err', label: `${forge.label} · error` };
    return { cls: 'ok', label: forge.label };
  }
  const svc = sv[name];
  if (!svc) return { cls: 'off', label: name };
  const label = name === 'telegram' ? 'Telegram' : 'Rubika';
  if (svc.status === 'connected') return { cls: 'ok', label };
  if (['connecting', 'waiting_code', 'waiting_password', 'waiting_passkey'].includes(svc.status)) return { cls: 'busy', label: `${label} · login` };
  if (svc.status === 'error') return { cls: 'err', label: `${label} · error` };
  if (svc.configured === false && name === 'telegram') return { cls: 'off', label: `${label} · off` };
  return { cls: 'off', label };
}

function renderChrome() {
  if (!S) return;
  const sv = S.services;
  $('#conn-grid').innerHTML = ['jira', ...FORGES.map((f) => f.id), 'telegram', 'rubika']
    .map((n) => {
      const c = connState(n);
      return `<div class="conn" title="${esc(c.label)}"><span class="dot ${c.cls}"></span><span>${esc(c.label)}</span></div>`;
    })
    .join('');

  const openTasks = S.tasks.filter(isActiveTask).length;
  const reviewCount = allRequests().filter((m) => isOpenMr(m) && m.roles.includes('review')).length;
  const unread = S.activity.filter((a) => !a.read).length;
  const pinnedShown = (S.pinnedJira || []).filter((k) => (sv.jira.issues || []).some((i) => i.key === k)).length;
  const boardCount = openTasks + pinnedShown;
  const bt = $('#badge-tasks');
  if (bt) bt.textContent = boardCount ? String(boardCount) : '';
  const bb = $('#badge-board');
  bb.textContent = sv.jira.issues?.length ? String(sv.jira.issues.length) : '';
  const bm = $('#badge-mrs');
  bm.textContent = reviewCount ? String(reviewCount) : '';
  bm.classList.toggle('hot', reviewCount > 0);
  const bi = $('#badge-inbox');
  bi.textContent = openTasks ? String(openTasks) : '';
  bi.classList.toggle('hot', openTasks > 0);
  $('#badge-activity').classList.toggle('show', unread > 0);
}

function renderAlerts() {
  if (!S) return;
  const sv = S.services;
  const alerts = [];
  if (sv.jira.configured && sv.jira.lastError) alerts.push(`Jira: ${sv.jira.lastError}`);
  for (const f of FORGES) {
    if (sv[f.id]?.configured && sv[f.id].lastError) alerts.push(`${f.label}: ${sv[f.id].lastError}`);
  }
  if (sv.telegram.status === 'error') alerts.push(`Telegram: ${sv.telegram.lastError || 'connection error'}`);
  if (sv.rubika.status === 'error') alerts.push(`Rubika: ${sv.rubika.lastError || 'connection error'}`);
  $('#alerts').innerHTML = alerts
    .map(
      (m) =>
        `<div class="alert">${ic('alert')}<span class="alert-msg">${esc(m)}</span><button data-nav="settings">Settings</button></div>`
    )
    .join('');
}

// ---------- overview ----------

const SUGGESTIONS = [
  'What should I focus on today?',
  'Summarize my sprint status',
  'Which MRs need my attention?',
  'What am I waiting on from others?',
  'Create a Jira issue for my most urgent task',
  'Draft a short status update for my manager',
];

function activityRow(a, compact = false) {
  const icoName = actIcon(a.source);
  return `<div class="feed-item">
    <div class="act-ico ${esc(a.source)}">${svg(icoName)}</div>
    <div class="act-body">
      <div class="act-title">${esc(a.title)}</div>
      ${a.body ? `<div class="act-sub">${esc(a.body)}</div>` : ''}
    </div>
    ${a.link ? `<button class="link" data-open="${esc(a.link)}">Open</button>` : ''}
    <span class="muted tiny" style="flex:none;margin-top:2px">${rel(a.ts)}</span>
  </div>`;
}

function viewOverview() {
  const sv = S.services;
  const issues = sv.jira.issues || [];
  const mrs = allRequests();
  const anyForgeConfigured = FORGES.some((f) => sv[f.id]?.configured);
  const openTasks = S.tasks.filter(isActiveTask);
  const highTasks = openTasks.filter((t) => t.priority === 'high');
  const inProg = issues.filter((i) => catClass(i.statusCategory) === 'indeterminate').length;
  const done = issues.filter((i) => catClass(i.statusCategory) === 'done').length;
  const openMrs = mrs.filter(isOpenMr);
  const reviews = openMrs.filter((m) => m.roles.includes('review'));
  const authored = openMrs.filter((m) => m.roles.includes('authored'));
  const anyConfigured = sv.jira.configured || anyForgeConfigured || sv.llm.configured || sv.telegram.status === 'connected' || sv.rubika.status === 'connected';

  const onboard = !anyConfigured
    ? `<section class="card onboard">
        <h2>Welcome to MyBoard</h2>
        <p>Your private command center. Connect your tools once — everything is stored locally on this Mac and configured right here in the app.</p>
        <div class="onboard-steps">
          <div class="onboard-step"><b><span class="dot ${sv.jira.configured ? 'ok' : 'off'}"></span> Jira</b>Self-hosted URL + personal access token, then your sprint JQL.</div>
          <div class="onboard-step"><b><span class="dot ${anyForgeConfigured ? 'ok' : 'off'}"></span> GitLab &amp; GitHub</b>Connect your code hosts to track merge and pull requests.</div>
          <div class="onboard-step"><b><span class="dot ${sv.telegram.status === 'connected' ? 'ok' : 'off'}"></span> Telegram &amp; Rubika</b>Sign in with your phone and a code — no config files.</div>
          <div class="onboard-step"><b><span class="dot ${sv.llm.configured ? 'ok' : 'off'}"></span> AI model</b>OpenAI-compatible endpoint, key and model name.</div>
        </div>
        <button class="btn primary" data-nav="settings">${ic('settings')} Open Settings</button>
      </section>`
    : '';

  const brief = S.brief;
  const briefHtml = brief
    ? md(brief.text)
    : sv.brain.briefing
    ? `<div class="empty">${spin} Reading your board and writing today's brief…</div>`
    : sv.llm.configured
    ? `<div class="brief-empty">No brief yet. Hit <b>Generate brief</b> and I'll turn your sprint, MRs/PRs and chats into a short plan for today.</div>`
    : `<div class="brief-empty">Connect an AI model in Settings to get an automatic daily brief written from your live board.</div>`;

  const priorityOrder = { high: 0, medium: 1, low: 2 };
  const focusIssues = issues
    .filter((i) => catClass(i.statusCategory) !== 'done')
    .sort((a, b) => {
      const c = (x) => (catClass(x.statusCategory) === 'indeterminate' ? 0 : 1);
      return c(a) - c(b) || priorityOrder[prioClass(a.priority)] - priorityOrder[prioClass(b.priority)];
    })
    .slice(0, 6);

  const sprintRows = focusIssues.length
    ? focusIssues
        .map(
          (i) => `<div class="mini-issue" data-issue="${esc(i.key)}">
            <span class="prio ${prioClass(i.priority)}" title="${esc(i.priority)}"></span>
            <span class="key">${esc(i.key)}</span>
            <span class="ttl">${esc(i.summary)}</span>
            <span class="status-pill ${catClass(i.statusCategory)}">${esc(i.status)}</span>
          </div>`
        )
        .join('')
    : sv.jira.configured
    ? `<div class="empty">No issues in your sprint right now${sv.jira.lastError ? ' — check the alert above' : ''}.</div>`
    : `<div class="empty">Connect Jira in Settings to see your sprint here.</div>`;

  const topMrs = [...reviews, ...authored].filter((m) => !(m.roles.includes('review') && m.roles.includes('authored')) || reviews.includes(m));
  const mrSeen = new Set();
  const mrRowsRaw = [...reviews, ...authored]
    .filter((m) => (mrSeen.has(`${m.provider}:${m.id}`) ? false : mrSeen.add(`${m.provider}:${m.id}`)))
    .slice(0, 5);
  const mrRows = mrRowsRaw.length
    ? mrRowsRaw
        .map(
          (m) => `<div class="mini-mr" data-open="${esc(m.webUrl)}">
            <span class="dot ${m.pipeline ? (m.pipeline.status === 'success' ? 'ok' : m.pipeline.status === 'failed' ? 'err' : 'warn') : 'off'}"></span>
            <span class="ref">${esc(m.projectPath.split('/').slice(-1)[0])}${forgeMeta(m.provider).sep}${m.iid}</span>
            <span class="ttl">${m.draft ? '[Draft] ' : ''}${esc(m.title)}</span>
            ${m.roles.includes('review') ? '<span class="chip accent">Review</span>' : ''}
          </div>`
        )
        .join('')
    : anyForgeConfigured
    ? `<div class="empty">No open merge or pull requests authored, assigned to you, or awaiting your review.</div>`
    : `<div class="empty">Connect GitLab or GitHub in Settings to see your merge and pull requests here.</div>`;

  const attentionTasks = [...openTasks]
    .sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority] || (a.due || 'z').localeCompare(b.due || 'z'))
    .slice(0, 5);
  const taskRows = attentionTasks.length
    ? attentionTasks
        .map(
          (t) => `<div class="mini-task">
            <span class="prio ${esc(t.priority)}"></span>
            <div class="ttl" data-nav="inbox">
              <span class="t">${esc(t.title)}</span>
              <span class="meta">${t.source === 'telegram' ? 'Telegram' : 'Rubika'}${t.chat ? ' · ' + esc(t.chat) : ''} · ${rel(t.createdAt)}${t.due ? ' · due ' + esc(t.due) : ''}</span>
            </div>
            <button class="btn ghost small" data-act="task-done" data-id="${esc(t.id)}">Done</button>
          </div>`
        )
        .join('')
    : `<div class="empty">${
        sv.telegram.status === 'connected' || sv.rubika.status === 'connected' || S.chats.total
          ? 'No open tasks captured from your chats yet. The AI extracts them automatically as messages arrive.'
          : 'Connect Telegram or Rubika in Settings — I will read your chats and pull out tasks and follow-ups.'
      }</div>`;

  const recentActs = S.activity.slice(0, 7);
  const activityHtml = recentActs.length
    ? recentActs.map((a) => activityRow(a)).join('')
    : `<div class="empty">Status changes in Jira, new MRs/PRs and extracted tasks will show up here.</div>`;

  const memRows = S.memory.slice(-6).reverse();
  const memoryHtml = `
    <div class="mem-list">
      ${memRows.length ? memRows.map((m) => `<div class="mem-item"><span>${esc(m.text)}</span><button data-act="mem-del" data-id="${esc(m.id)}" title="Forget">${svg('x')}</button></div>`).join('') : '<div class="empty">Nothing yet. The assistant learns durable facts from your chats, or add one below.</div>'}
    </div>
    <div class="mem-add">
      <input id="mem-input" type="text" placeholder="e.g. Weekly report is due every Thursday">
      <button class="btn ghost" data-act="mem-add">Add</button>
    </div>`;

  const syncing = sv.jira.busy || FORGES.some((f) => sv[f.id]?.busy);
  const briefBtn = sv.brain.briefing
    ? `<button class="btn primary" disabled>${spin} Writing brief…</button>`
    : `<button class="btn primary" data-act="refresh-brief">${ic('sparkles')} ${brief ? 'Refresh brief' : 'Generate brief'}</button>`;

  const lastSync = Math.max(sv.jira.syncedAt || 0, ...FORGES.map((f) => sv[f.id]?.syncedAt || 0));
  const subParts = [fullDate()];
  if (lastSync) subParts.push(`updated ${rel(lastSync)}`);

  return `<div class="view">
    <header class="view-head">
      <div>
        <h1>${greeting()}</h1>
        <p class="sub">${esc(subParts.join(' · '))}</p>
      </div>
      <div class="head-actions">
        <button class="btn ghost" data-act="sync-all" ${syncing ? 'disabled' : ''}>${syncing ? spin : ic('refresh')} Sync all</button>
        ${briefBtn}
      </div>
    </header>
    ${onboard}
    <div class="ov-grid">
      <div class="ov-col">
        <section class="card brief-card">
          <div class="card-head">
            <div class="card-title">${ic('sparkles')} AI Brief</div>
            <span class="muted small">${brief ? `Updated ${rel(brief.ts)}` : sv.brain.briefing ? 'Writing…' : 'Not generated yet'}</span>
          </div>
          <div class="brief-body">${briefHtml}</div>
        </section>

        <div class="stats-row">
          <div class="stat" data-nav="board">
            <div class="stat-val">${issues.length}</div>
            <div class="stat-label">Sprint issues</div>
            <div class="stat-sub">${inProg} in progress · ${done} done</div>
          </div>
          <div class="stat" data-nav="mrs">
            <div class="stat-val">${reviews.length}</div>
            <div class="stat-label">To review</div>
            <div class="stat-sub">${authored.length} authored by you</div>
          </div>
          <div class="stat" data-nav="tasks">
            <div class="stat-val">${openTasks.length}</div>
            <div class="stat-label">Board tasks</div>
            <div class="stat-sub">${highTasks.length} high priority</div>
          </div>
          <div class="stat" data-nav="inbox">
            <div class="stat-val">${S.chats.total}</div>
            <div class="stat-label">Chat messages</div>
            <div class="stat-sub">${S.chats.unprocessed ? `${S.chats.unprocessed} waiting for AI` : `${S.chats.telegram} TG · ${S.chats.rubika} Rubika`}</div>
          </div>
        </div>

        <section class="card">
          <div class="card-head">
            <div class="card-title">${ic('kanban')} Sprint snapshot</div>
            <button class="link" data-nav="board">Open board →</button>
          </div>
          ${sprintRows}
        </section>

        <section class="card">
          <div class="card-head">
            <div class="card-title">${ic('merge')} Reviews needing you</div>
            <button class="link" data-nav="mrs">All reviews →</button>
          </div>
          ${mrRows}
        </section>
      </div>

      <div class="ov-col">
        <section class="card">
          <div class="card-head">
            <div class="card-title">${ic('funnel')} Needs attention</div>
            <button class="link" data-nav="inbox">Inbox →</button>
          </div>
          ${taskRows}
        </section>

        <section class="card">
          <div class="card-head">
            <div class="card-title">${ic('activity')} Recent activity</div>
            <button class="link" data-nav="activity">All →</button>
          </div>
          ${activityHtml}
        </section>

        <section class="card">
          <div class="card-head">
            <div class="card-title">${ic('bot')} What I know about your work</div>
            <span class="muted small">${S.memory.length} fact${S.memory.length === 1 ? '' : 's'}</span>
          </div>
          ${memoryHtml}
        </section>
      </div>
    </div>
  </div>`;
}

// ---------- board ----------

function boardIssues() {
  const issues = (S.services.jira.issues || []).slice();
  const q = ui.boardSearch.trim().toLowerCase();
  if (!q) return issues;
  return issues.filter((i) =>
    `${i.key} ${i.summary} ${i.status} ${i.priority} ${i.type} ${(i.labels || []).join(' ')}`.toLowerCase().includes(q)
  );
}

function issueCard(i) {
  const due = catClass(i.statusCategory) !== 'done' ? dueInfo(i.due) : null;
  const tags = [];
  if (due) tags.push(`<span class="tag ${due.cls}">${esc(due.label)}</span>`);
  if (i.points != null) tags.push(`<span class="tag points">${i.points} pt</span>`);
  for (const l of (i.labels || []).slice(0, 2)) tags.push(`<span class="tag">${esc(l)}</span>`);
  const pinned = isPinned(i.key);
  return `<div class="issue-card" draggable="true" data-key="${esc(i.key)}" data-issue="${esc(i.key)}">
    <div class="issue-top">
      <span class="issue-key">${esc(i.key)}</span>
      <span class="tag" style="font-size:10px;padding:0 5px;border-radius:5px;background:rgba(255,255,255,.06);color:var(--muted)">${esc(i.type)}</span>
      <span class="prio ${prioClass(i.priority)}" title="Priority: ${esc(i.priority)}"></span>
      <button class="pin-btn ${pinned ? 'pinned' : ''}" data-act="pin-issue" data-key="${esc(i.key)}" title="${pinned ? 'Remove from Task board' : 'Pin to Task board'}">${svg('pin')}</button>
    </div>
    <div class="issue-title">${esc(i.summary)}</div>
    ${tags.length ? `<div class="issue-meta">${tags.join('')}</div>` : ''}
  </div>`;
}

function renderBoardCols() {
  const el = $('#board-cols');
  if (!el) return;
  const all = S.services.jira.issues || [];
  const issues = boardIssues();
  if (!all.length) {
    el.innerHTML = S.services.jira.configured
      ? `<div class="card" style="flex:1"><div class="empty">No issues found for your JQL.<br>Check your JQL in Settings — it should return issues assigned to you in the current sprint.</div></div>`
      : `<div class="card" style="flex:1"><div class="empty">Jira isn't connected yet.<br><button class="btn primary" data-nav="settings" style="margin-top:10px">${ic('settings')} Connect Jira in Settings</button></div></div>`;
    return;
  }
  const cols = [];
  for (const i of issues) {
    if (!cols.find((c) => c.name === i.status)) cols.push({ name: i.status, category: catClass(i.statusCategory) });
  }
  const catOrder = { new: 0, indeterminate: 1, done: 2 };
  cols.sort((a, b) => catOrder[a.category] - catOrder[b.category]);
  el.innerHTML = cols
    .map((c) => {
      const list = issues.filter((i) => i.status === c.name);
      return `<div class="col" data-status="${esc(c.name)}">
        <div class="col-head">
          <span class="dot" style="background:${CAT_COLOR[c.category]};box-shadow:none"></span>
          <span>${esc(c.name)}</span>
          <span class="count">${list.length}</span>
        </div>
        <div class="col-body">${list.map(issueCard).join('') || `<div class="col-empty">Drop an issue here<br>to move it to “${esc(c.name)}”</div>`}</div>
      </div>`;
    })
    .join('');
}

function boardSub() {
  const j = S.services.jira;
  if (!j.configured) return 'Jira is not configured';
  const n = (j.issues || []).length;
  return `${j.sprintName || 'Current sprint'} · ${n} issue${n === 1 ? '' : 's'} · ${j.syncedAt ? 'synced ' + rel(j.syncedAt) : 'not synced yet'}`;
}

function viewBoard() {
  return `<div class="view">
    <header class="view-head">
      <div>
        <h1>Sprint board</h1>
        <p class="sub" id="board-sub">${esc(boardSub())}</p>
      </div>
      <div class="head-actions">
        <div class="search">${svg('search')}<input id="board-search" type="text" placeholder="Filter issues…" value="${esc(ui.boardSearch)}"></div>
        ${S.services.jira.configured ? `<button class="btn primary" data-act="new-issue">${ic('plus')} New issue</button>` : ''}
        <button class="btn ghost" data-act="sync-jira">${S.services.jira.busy ? spin : ic('refresh')} Sync Jira</button>
      </div>
    </header>
    <div class="board-cols" id="board-cols"></div>
  </div>`;
}

// ---------- create Jira issue modal ----------

function closeCreateIssueModal() {
  ui.createModal = null;
  const root = $('#modal-root');
  if (root) root.innerHTML = '';
}

function renderCreateIssueModal() {
  const root = $('#modal-root');
  if (!root) return;
  const st = ui.createModal;
  if (!st) {
    root.innerHTML = '';
    return;
  }
  let body = '';
  if (st.loading) {
    body = `<div class="empty">${spin} Loading Jira form…</div>`;
  } else if (st.created) {
    const c = st.created;
    body = `<div class="ci-success">
      <div class="ci-success-ico">${svg('check')}</div>
      <h3>Issue created</h3>
      <div class="ci-success-body">
        <span class="ci-success-key">${esc(c.key)}</span>
        <span>${esc(c.summary || '')}</span>
      </div>
      <div class="modal-actions">
        ${c.url ? `<button class="btn primary" data-open="${esc(c.url)}">${ic('external')} Open in Jira</button>` : ''}
        <button class="btn ghost" data-act="ci-another">${ic('plus')} Create another</button>
        <button class="btn ghost" data-act="close-create-modal">Done</button>
      </div>
    </div>`;
  } else if (!st.meta) {
    body = `<div class="ci-error">${esc(st.error || 'Could not load Jira create options')}</div>
      <div class="modal-actions"><button class="btn ghost" data-act="close-create-modal">Close</button></div>`;
  } else {
    const m = st.meta;
    const defaults = m.defaults || {};
    const projects = Array.isArray(m.projects) ? m.projects : [];
    const issueTypes = Array.isArray(m.issueTypes) && m.issueTypes.length ? m.issueTypes : [defaults.issueType || 'Task'];
    const priorities = Array.isArray(m.priorities) ? m.priorities : [];
    const defaultProject = defaults.projectKey || projects[0]?.key || '';
    const projectField = projects.length
      ? `<select id="ci-project" name="projectKey">
          ${defaultProject && !projects.some((p) => p.key === defaultProject) ? `<option value="${esc(defaultProject)}" selected>${esc(defaultProject)}</option>` : ''}
          ${projects.map((p) => `<option value="${esc(p.key)}" ${p.key === defaultProject ? 'selected' : ''}>${esc(p.key)} — ${esc(p.name)}</option>`).join('')}
        </select>`
      : `<input id="ci-project" name="projectKey" type="text" value="${esc(defaultProject)}" placeholder="e.g. PROJ" required>`;
    const selectedType = issueTypes.includes(defaults.issueType) ? defaults.issueType : issueTypes[0];
    body = `
      <form id="create-issue-form" autocomplete="off">
        <div class="form-grid ci-grid">
          <div class="field">
            <label for="ci-project">Project</label>
            ${projectField}
          </div>
          <div class="field">
            <label for="ci-issue-type">Issue type</label>
            <select id="ci-issue-type" name="issueType">
              ${issueTypes.map((t) => `<option value="${esc(t)}" ${t === selectedType ? 'selected' : ''}>${esc(t)}</option>`).join('')}
            </select>
          </div>
          <div class="field full">
            <label for="ci-summary">Summary</label>
            <input id="ci-summary" name="summary" type="text" maxlength="250" placeholder="Short, imperative title" required>
          </div>
          <div class="field full">
            <label for="ci-description">Description <span class="muted">(markdown supported)</span></label>
            <textarea id="ci-description" name="description" rows="5" placeholder="Context, details, acceptance criteria…"></textarea>
          </div>
          ${priorities.length ? `<div class="field">
            <label for="ci-priority">Priority</label>
            <select id="ci-priority" name="priority">
              <option value="">Default</option>
              ${priorities.map((p) => `<option value="${esc(p)}">${esc(p)}</option>`).join('')}
            </select>
          </div>` : ''}
          <div class="field">
            <label for="ci-due">Due date</label>
            <input id="ci-due" name="dueDate" type="date">
          </div>
          <div class="field full">
            <label for="ci-labels">Labels <span class="muted">(comma separated, optional)</span></label>
            <input id="ci-labels" name="labels" type="text" placeholder="backend, bug">
          </div>
        </div>
        <div class="modal-actions">
          <button class="btn ghost" type="button" data-act="close-create-modal">Cancel</button>
          <button class="btn primary" type="submit" id="ci-submit">${ic('plus')} Create issue</button>
        </div>
      </form>`;
  }
  root.innerHTML = `
    <div class="modal-backdrop" data-act="close-create-modal"></div>
    <div class="modal" role="dialog" aria-modal="true" aria-label="Create Jira issue">
      <div class="modal-head">
        <div class="modal-title">${ic('bolt')} New Jira issue</div>
        <button class="close" data-act="close-create-modal" title="Close">${svg('x')}</button>
      </div>
      <div class="modal-body">${body}</div>
    </div>`;
}

async function openCreateIssueModal() {
  if (!S.services.jira.configured) return toast('Jira is not configured — add URL and token in Settings', 'err');
  ui.createModal = { loading: true, error: '', meta: null, submitting: false, created: null };
  renderCreateIssueModal();
  let meta;
  try {
    meta = await api.jiraCreateMeta(S.settings.jira.projectKey || '');
  } catch (err) {
    meta = { ok: false, error: err.message || String(err) };
  }
  if (!ui.createModal || !ui.createModal.loading) return; // closed while loading
  if (!meta || !meta.ok) {
    ui.createModal = { loading: false, error: (meta && meta.error) || 'Could not load Jira create options', meta: null, submitting: false, created: null };
    renderCreateIssueModal();
    return;
  }
  ui.createModal = { loading: false, error: '', meta, submitting: false, created: null };
  renderCreateIssueModal();
  setTimeout(() => $('#ci-summary')?.focus(), 20);
}

async function refreshCreateMetaForProject(projectKey) {
  const st = ui.createModal;
  if (!st || !st.meta) return;
  const typeSel = $('#ci-issue-type');
  const prioSel = $('#ci-priority');
  const prevType = typeSel?.value || '';
  const prevPrio = prioSel?.value || '';
  if (typeSel) {
    typeSel.disabled = true;
    typeSel.innerHTML = `<option value="${esc(prevType)}">${esc(prevType)} — loading…</option>`;
  }
  let meta;
  try {
    meta = await api.jiraCreateMeta(projectKey);
  } catch {
    meta = null;
  }
  if (ui.createModal !== st || !typeSel || !typeSel.isConnected) return;
  if (!meta || !meta.ok) {
    if (typeSel) {
      typeSel.disabled = false;
      typeSel.innerHTML = `<option value="${esc(prevType)}">${esc(prevType)}</option>`;
    }
    return;
  }
  const fallbackType = st.meta.defaults?.issueType || 'Task';
  const types = meta.issueTypes && meta.issueTypes.length ? meta.issueTypes : [fallbackType];
  if (typeSel) {
    typeSel.disabled = false;
    const pick = types.includes(prevType) ? prevType : types.includes(fallbackType) ? fallbackType : types[0];
    typeSel.innerHTML = types.map((t) => `<option value="${esc(t)}" ${t === pick ? 'selected' : ''}>${esc(t)}</option>`).join('');
  }
  if (prioSel && Array.isArray(meta.priorities) && meta.priorities.length) {
    const pick = meta.priorities.includes(prevPrio) ? prevPrio : '';
    prioSel.innerHTML = `<option value="">Default</option>${meta.priorities
      .map((p) => `<option value="${esc(p)}" ${p === pick ? 'selected' : ''}>${esc(p)}</option>`)
      .join('')}`;
  }
}

async function submitCreateIssue(form) {
  const st = ui.createModal;
  if (!st || st.submitting) return;
  const fd = new FormData(form);
  const payload = {
    projectKey: String(fd.get('projectKey') || '').trim(),
    issueType: String(fd.get('issueType') || '').trim(),
    summary: String(fd.get('summary') || '').trim(),
    description: String(fd.get('description') || '').trim(),
  };
  const priority = String(fd.get('priority') || '').trim();
  if (priority) payload.priority = priority;
  const dueDate = String(fd.get('dueDate') || '').trim();
  if (dueDate) payload.dueDate = dueDate;
  const labels = String(fd.get('labels') || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (labels.length) payload.labels = labels;
  if (!payload.summary) {
    $('#ci-summary')?.focus();
    return toast('Write a summary first', 'err');
  }
  if (!payload.projectKey) {
    $('#ci-project')?.focus();
    return toast('Choose a project first', 'err');
  }
  const btn = $('#ci-submit');
  const oldHtml = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `${spin} Creating…`;
  }
  form.querySelector('.ci-error')?.remove();
  st.submitting = true;
  const r = await api.jiraCreate(payload);
  st.submitting = false;
  if (r && r.ok) {
    toast(`Created ${r.key} in Jira`, 'ok');
    st.created = { key: r.key, url: r.url, summary: payload.summary, project: payload.projectKey, type: payload.issueType };
    renderCreateIssueModal();
  } else {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = oldHtml;
    }
    const err = document.createElement('div');
    err.className = 'ci-error';
    err.textContent = (r && r.error) || 'Could not create Jira issue';
    const actions = form.querySelector('.modal-actions');
    if (actions) form.insertBefore(err, actions);
    else form.appendChild(err);
    toast((r && r.error) || 'Could not create Jira issue', 'err');
  }
}

async function moveIssueToStatus(key, statusName) {
  const issue = (S.services.jira.issues || []).find((i) => i.key === key);
  if (!issue) return;
  if (issue.status === statusName) return;
  const res = await api.jiraTransitions(key);
  if (!res.ok) return toast(res.error || 'Could not load transitions', 'err');
  const t = res.transitions.find((x) => x.to && x.to.name === statusName) || res.transitions.find((x) => x.name === statusName);
  if (!t) return toast(`Jira has no transition from “${issue.status}” to “${statusName}”`, 'err');
  const r = await api.jiraTransition(key, t.id);
  if (r.ok) toast(`${key} → ${statusName}`, 'ok');
  else toast(r.error || 'Transition failed', 'err');
}

// ---------- issue drawer ----------

function closeDrawer() {
  ui.drawerKey = null;
  $('#drawer-root').innerHTML = '';
}

async function openIssue(key) {
  ui.drawerKey = key;
  drawDrawer({ key, loading: true });
  const [d, t] = await Promise.all([api.jiraDetail(key), api.jiraTransitions(key)]);
  if (ui.drawerKey !== key) return;
  if (!d.ok) return drawDrawer({ key, error: d.error || 'Could not load issue' });
  drawDrawer({ key, detail: d.detail, transitions: t.ok ? t.transitions : [] });
}

function drawDrawer(state) {
  const root = $('#drawer-root');
  if (!ui.drawerKey) {
    root.innerHTML = '';
    return;
  }
  const { key, detail, transitions, error, loading } = state;
  let body = '';
  if (loading) body = `<div class="empty">${spin} Loading ${esc(key)}…</div>`;
  else if (error) body = `<div class="empty" style="color:var(--red)">${esc(error)}</div>`;
  else {
    const d = detail;
    const meta = [
      ['Status', d.status],
      ['Priority', d.priority || '—'],
      ['Type', d.type || '—'],
      ['Assignee', d.assignee || '—'],
      ['Reporter', d.reporter || '—'],
      ['Due date', d.due || '—'],
      ['Updated', d.updated ? rel(d.updated) : '—'],
      ['Labels', (d.labels || []).join(', ') || '—'],
    ];
    body = `
      <h2 class="drawer-title">${esc(d.summary)}</h2>
      <div class="drawer-section">
        <div class="lbl">Move issue</div>
        <select id="drawer-transition" data-key="${esc(key)}">
          <option value="">Choose a transition…</option>
          ${transitions.map((t) => `<option value="${esc(t.id)}">${esc(t.name)}${t.to && t.to.name !== t.name ? ` → ${esc(t.to.name)}` : ''}</option>`).join('')}
        </select>
      </div>
      <div class="drawer-section">
        <div class="lbl">Details</div>
        <div class="meta-grid">${meta.map(([k, v]) => `<div><div class="k">${esc(k)}</div><div class="v">${esc(v)}</div></div>`).join('')}</div>
      </div>
      <div class="drawer-section">
        <div class="lbl">Description</div>
        ${d.description ? `<div class="desc-text">${esc(d.description)}</div>` : '<div class="muted small">No description.</div>'}
      </div>
      <div class="drawer-section">
        <div class="lbl">Recent comments</div>
        ${(d.comments || []).length ? d.comments.map((c) => `<div class="comment"><div class="chead"><b>${esc(c.author)}</b><span>${rel(c.created)}</span></div><div class="cbody">${esc(c.body)}</div></div>`).join('') : '<div class="muted small">No comments yet.</div>'}
        <div class="comment-box">
          <textarea id="drawer-comment" rows="3" placeholder="Write a comment…"></textarea>
          <div style="display:flex;justify-content:flex-end"><button class="btn primary small" data-act="add-comment" data-key="${esc(key)}">${ic('message')} Add comment</button></div>
        </div>
      </div>`;
  }
  root.innerHTML = `
    <div class="drawer-backdrop" data-act="drawer-close"></div>
    <aside class="drawer">
      <div class="drawer-head">
        <span class="key">${esc(key)}</span>
        ${detail ? `<span class="status-pill ${catClass(detail.status === (S.services.jira.issues || []).find((i) => i.key === key)?.status ? (S.services.jira.issues || []).find((i) => i.key === key)?.statusCategory : '')}">${esc(detail.status)}</span>` : ''}
        <button class="link" data-open="${esc((S.services.jira.issues || []).find((i) => i.key === key)?.url || '')}">Open in Jira ↗</button>
        <button class="btn ghost small pin-drawer ${isPinned(key) ? 'pinned' : ''}" data-act="pin-issue" data-key="${esc(key)}" title="${isPinned(key) ? 'Remove from Task board' : 'Pin to Task board'}">${svg('pin')} ${isPinned(key) ? 'Unpin' : 'Pin to board'}</button>
        <button class="close" data-act="drawer-close" title="Close">${svg('x')}</button>
      </div>
      <div class="drawer-body">${body}</div>
    </aside>`;
}

// ---------- review requests (GitLab MRs + GitHub PRs) ----------

function mrMatches(m) {
  const q = ui.mrSearch.trim().toLowerCase();
  if (ui.mrProvider !== 'all' && m.provider !== ui.mrProvider) return false;
  if (q && !`${m.title} ${m.projectPath} ${requestRef(m)} ${m.sourceBranch} ${m.targetBranch} ${m.author?.name || ''} ${forgeMeta(m.provider).label}`.toLowerCase().includes(q)) return false;
  if (ui.mrTab === 'merged') return m.state === 'merged';
  if (ui.mrTab === 'closed') return m.state === 'closed';
  if (!isOpenMr(m)) return false;
  if (ui.mrTab !== 'all' && !m.roles.includes(ui.mrTab)) return false;
  return true;
}

function mrCard(m) {
  const p = m.pipeline;
  const pCls = p ? (p.status === 'success' ? 'green' : p.status === 'failed' ? 'red' : ['running', 'pending'].includes(p.status) ? 'amber' : 'muted') : '';
  const ap = m.approvals || {};
  let apCls = 'muted';
  if (ap.required != null) apCls = ap.count >= ap.required ? 'green' : 'amber';
  else if (ap.count > 0) apCls = 'green';
  const roleChips = m.roles
    .map((r) => (r === 'review' ? '<span class="chip accent">Review requested</span>' : r === 'authored' ? '<span class="chip blue">Authored</span>' : '<span class="chip">Assigned</span>'))
    .join('');
  const open = isOpenMr(m);
  const meta = forgeMeta(m.provider);
  const providerChip = configuredForges().length > 1 ? `<span class="chip muted">${esc(meta.label)}</span>` : '';
  const stateChip =
    m.state === 'merged'
      ? '<span class="chip accent"><span class="dot" style="background:var(--accent);box-shadow:none"></span>Merged</span>'
      : m.state === 'closed'
      ? '<span class="chip red"><span class="dot" style="background:var(--red);box-shadow:none"></span>Closed</span>'
      : '<span class="chip green"><span class="dot" style="background:var(--green);box-shadow:none"></span>Open</span>';
  const when = m.state === 'merged' ? m.mergedAt || m.updatedAt : m.state === 'closed' ? m.closedAt || m.updatedAt : m.updatedAt;
  return `<div class="mr-card">
    <div class="mr-main">
      <div class="mr-top">
        <span class="mr-ref">${esc(requestRef(m))}</span>
        ${providerChip}
        ${stateChip}
        ${m.draft && open ? '<span class="chip muted">Draft</span>' : ''}
        ${roleChips}
        ${m.hasConflicts && open ? '<span class="chip red">Conflicts</span>' : ''}
      </div>
      <div class="mr-title ${m.draft ? 'draft' : ''}">${esc(m.title)}</div>
      <div class="mr-branches"><code>${esc(m.sourceBranch || '—')}</code> → <code>${esc(m.targetBranch || '—')}</code><span>· by ${esc(m.author?.name || m.author?.username || 'unknown')}</span></div>
    </div>
    <div class="mr-side">
      ${p && open ? `<span class="chip ${pCls}"><span class="dot ${p.status === 'success' ? 'ok' : p.status === 'failed' ? 'err' : 'warn'}"></span>${esc(p.status)}</span>` : ''}
      ${open ? `<span class="chip ${apCls}" title="Approvals">✓ ${ap.count ?? 0}${ap.required != null ? '/' + ap.required : ''}</span>` : ''}
      ${m.notes ? `<span class="chip" title="Comments">${svg('message')} ${m.notes}</span>` : ''}
      <span class="muted tiny">${m.state === 'merged' ? 'merged ' : m.state === 'closed' ? 'closed ' : ''}${rel(when)}</span>
      <button class="btn ghost small" data-open="${esc(m.webUrl)}">${ic('external')} Open</button>
    </div>
  </div>`;
}

function renderMrList() {
  const mrs = allRequests();
  const configured = configuredForges();
  const tabsEl = $('#mr-tabs');
  if (!tabsEl) return;
  if (ui.mrProvider !== 'all' && !configured.some((f) => f.id === ui.mrProvider)) ui.mrProvider = 'all';
  const openMrs = mrs.filter(isOpenMr);
  const counts = {
    all: openMrs.length,
    review: openMrs.filter((m) => m.roles.includes('review')).length,
    authored: openMrs.filter((m) => m.roles.includes('authored')).length,
    assigned: openMrs.filter((m) => m.roles.includes('assigned')).length,
    merged: mrs.filter((m) => m.state === 'merged').length,
    closed: mrs.filter((m) => m.state === 'closed').length,
  };
  const tabs = [
    ['all', 'Open'],
    ['review', 'Review requested'],
    ['authored', 'Authored'],
    ['assigned', 'Assigned'],
    ['merged', 'Merged'],
    ['closed', 'Closed'],
  ];
  tabsEl.innerHTML = tabs.map(([id, label]) => `<button class="tab ${ui.mrTab === id ? 'active' : ''}" data-mrtab="${id}">${label}<span class="n">${counts[id]}</span></button>`).join('');
  const provEl = $('#mr-providers');
  if (provEl) {
    provEl.style.display = configured.length > 1 ? '' : 'none';
    provEl.innerHTML =
      configured.length > 1
        ? ['all', ...configured.map((f) => f.id)]
            .map((id) => `<button class="${ui.mrProvider === id ? 'active' : ''}" data-mrprovider="${id}">${id === 'all' ? 'All sources' : esc(forgeMeta(id).label)}</button>`)
            .join('')
        : '';
  }
  const el = $('#mr-list');
  if (!el) return;
  if (!configured.length) {
    el.innerHTML = `<div class="card"><div class="empty">No code host is connected yet — connect GitLab or GitHub in Settings to track merge and pull requests.<br><button class="btn primary" data-nav="settings" style="margin-top:10px">${ic('settings')} Open Settings</button></div></div>`;
    return;
  }
  const list = mrs.filter(mrMatches);
  el.innerHTML = list.length
    ? list.map(mrCard).join('')
    : `<div class="card"><div class="empty">${mrs.length ? 'No merge or pull requests match this filter.' : 'No merge or pull requests found for you.'}</div></div>`;
}

function mrsSub() {
  const mrs = allRequests();
  const configured = configuredForges();
  const open = mrs.filter(isOpenMr).length;
  const merged = mrs.filter((m) => m.state === 'merged').length;
  const closed = mrs.filter((m) => m.state === 'closed').length;
  const parts = [];
  if (configured.length > 1) {
    parts.push(configured.map((f) => `${f.label}: ${(S.services[f.id]?.items || []).filter(isOpenMr).length} open`).join(' · '));
  }
  parts.push(`${open} open${merged ? ` · ${merged} merged` : ''}${closed ? ` · ${closed} closed` : ''}`);
  const syncedAt = Math.max(0, ...configured.map((f) => S.services[f.id]?.syncedAt || 0));
  parts.push(syncedAt ? `synced ${rel(syncedAt)}` : 'not synced yet');
  return parts.join(' · ');
}

function viewMrs() {
  const configured = configuredForges();
  const busy = configured.some((f) => S.services[f.id]?.busy);
  return `<div class="view">
    <header class="view-head">
      <div>
        <h1>Review requests</h1>
        <p class="sub" id="mrs-sub">${configured.length ? mrsSub() : 'GitLab and GitHub are not configured'}</p>
      </div>
      <div class="head-actions">
        <div class="search">${svg('search')}<input id="mr-search" type="text" placeholder="Filter merge &amp; pull requests…" value="${esc(ui.mrSearch)}"></div>
        <button class="btn ghost" data-act="sync-reviews" ${busy ? 'disabled' : ''}>${busy ? spin : ic('refresh')} Sync reviews</button>
      </div>
    </header>
    <div class="mr-filters">
      <div class="tabs" id="mr-tabs"></div>
      <div class="seg" id="mr-providers"></div>
    </div>
    <div class="mr-list" id="mr-list"></div>
  </div>`;
}

// ---------- inbox ----------

function taskItem(t) {
  const due = dueInfo(t.due);
  const active = isActiveTask(t);
  const actions = [];
  if (active) {
    actions.push(`<button class="btn ghost small" data-act="task-done" data-id="${esc(t.id)}">${ic('check')} Done</button>`);
    if (S.services.jira.configured && S.settings.jira.projectKey && !t.jiraKey) {
      actions.push(`<button class="btn ghost small" data-act="task-create-jira" data-id="${esc(t.id)}">${ic('bolt')} Create Jira issue</button>`);
    }
    actions.push(`<button class="btn ghost small" data-act="task-dismiss" data-id="${esc(t.id)}">Dismiss</button>`);
  } else if (t.status === 'done') {
    actions.push(`<button class="btn ghost small" data-act="task-reopen" data-id="${esc(t.id)}">Reopen</button>`);
  } else {
    actions.push(`<button class="btn ghost small" data-act="task-reopen" data-id="${esc(t.id)}">Restore</button>`);
  }
  actions.push(`<button class="btn danger small" data-act="task-delete" data-id="${esc(t.id)}">${ic('trash')}</button>`);
  return `<div class="task ${esc(t.status)}">
    <button class="check" data-act="toggle-task" data-id="${esc(t.id)}" title="${t.status === 'done' ? 'Reopen' : 'Mark done'}">${svg('check')}</button>
    <div class="task-body">
      <div class="task-head">
        <span class="prio ${esc(t.priority)}"></span>
        <span class="task-title">${esc(t.title)}</span>
        ${t.status === 'doing' ? '<span class="chip accent">In progress</span>' : ''}
        ${t.fromSaved ? '<span class="chip amber">Saved</span>' : ''}
        ${due ? `<span class="chip ${due.cls === 'overdue' ? 'red' : due.cls === 'due-soon' ? 'amber' : ''}">${esc(due.label)}</span>` : ''}
        ${t.kind && t.kind !== 'task' ? `<span class="chip muted">${t.kind === 'waiting' ? 'Waiting on' : 'Follow-up'}</span>` : ''}
        ${t.jiraKey ? `<button class="chip accent" data-open="${esc(t.jiraUrl || '')}">${esc(t.jiraKey)} ↗</button>` : ''}
      </div>
      ${t.detail ? `<div class="task-detail">${esc(t.detail)}</div>` : ''}
      <div class="task-meta">
        ${srcTag(t.source)}
        ${t.chat ? `<span>${esc(t.chat)}</span>` : ''}
        ${t.author && t.author !== 'Me' ? `<span>· ${esc(t.author)}</span>` : ''}
        <span>· ${rel(t.createdAt)}</span>
      </div>
      <div class="task-actions">${actions.join('')}</div>
    </div>
  </div>`;
}

function feedItem(m) {
  return `<div class="feed-msg ${m.processed ? '' : 'new'}">
    <div class="fm">
      ${srcTag(m.source)}
      <b>${esc(m.chatName || 'chat')}</b>
      <span>${esc(m.out ? 'You' : m.author || '')}</span>
      <span>· ${rel(m.ts)}</span>
      ${m.processed ? '' : '<span class="unread" title="Waiting for AI extraction"></span>'}
    </div>
    <div class="ft">${esc(m.text)}</div>
  </div>`;
}

function viewInbox() {
  const sv = S.services;
  const tasks = S.tasks;
  const activeCount = tasks.filter(isActiveTask).length;
  const filters = [
    ['open', 'Open'],
    ['done', 'Done'],
    ['dismissed', 'Dismissed'],
    ['all', 'All'],
  ];
  const srcFilters = [
    ['all', 'All'],
    ['telegram', 'Telegram'],
    ['rubika', 'Rubika'],
  ];
  const statusMatch = (t) => (ui.inboxFilter === 'all' ? true : ui.inboxFilter === 'open' ? isActiveTask(t) : t.status === ui.inboxFilter);
  const sourceMatch = (x) => ui.inboxSource === 'all' || x.source === ui.inboxSource;
  const filtered = tasks.filter((t) => statusMatch(t) && sourceMatch(t));
  const srcCounts = {
    all: tasks.length,
    telegram: tasks.filter((t) => t.source === 'telegram').length,
    rubika: tasks.filter((t) => t.source === 'rubika').length,
  };
  const busy = sv.brain.processing;
  const tgConnected = sv.telegram.status === 'connected';
  const rbConnected = sv.rubika.status === 'connected';
  const sub = `${tasks.length} captured task${tasks.length === 1 ? '' : 's'} · ${
    S.chats.unprocessed ? `${S.chats.unprocessed} message${S.chats.unprocessed === 1 ? '' : 's'} waiting for AI` : 'chats processed'
  } · ${S.chats.telegram} Telegram / ${S.chats.rubika} Rubika messages`;
  const feedRecent = (S.chats.recent || []).slice().reverse();
  const recent = feedRecent.filter(sourceMatch);
  return `<div class="view">
    <header class="view-head">
      <div>
        <h1>Inbox</h1>
        <p class="sub">${esc(sub)}</p>
      </div>
      <div class="head-actions">
        <button class="btn ghost" data-act="sync-chats" ${tgConnected || rbConnected ? '' : 'disabled'}>${ic('refresh')} Re-read chats</button>
        <button class="btn primary" data-act="process-chats" ${busy || !sv.llm.configured || !S.chats.unprocessed ? 'disabled' : ''}>${busy ? spin : ic('sparkles')} ${busy ? 'Extracting…' : 'Extract tasks now'}</button>
      </div>
    </header>
    ${sv.brain.lastChatError ? `<div class="alert" style="margin-bottom:12px">${ic('alert')}<span class="alert-msg">AI extraction failed: ${esc(sv.brain.lastChatError)}</span></div>` : ''}
    ${
      !tgConnected && !rbConnected && !S.chats.total
        ? `<div class="card" style="margin-bottom:14px"><div class="empty">No chat source connected. Go to <button class="link" data-nav="settings">Settings</button> and sign in to Telegram or Rubika — incoming messages will be read automatically and turned into tasks above.</div></div>`
        : ''
    }
    <div class="inbox-grid">
      <section class="card">
        <div class="card-head" style="margin-bottom:2px">
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
            <div class="seg" title="Filter by status">${filters.map(([id, label]) => `<button class="${ui.inboxFilter === id ? 'active' : ''}" data-inboxfilter="${id}">${label}${id === 'open' ? ` ${activeCount}` : ''}</button>`).join('')}</div>
            <div class="seg" title="Filter by messenger">${srcFilters.map(([id, label]) => `<button class="${ui.inboxSource === id ? 'active' : ''}" data-inboxsource="${id}">${label}${id === 'all' ? '' : ` ${srcCounts[id]}`}</button>`).join('')}</div>
          </div>
          <span class="muted small">${sv.brain.lastChatProcessAt ? `last extraction ${rel(sv.brain.lastChatProcessAt)}` : 'not extracted yet'}</span>
        </div>
        <div class="task-list">${
          filtered.length
            ? filtered.map(taskItem).join('')
            : `<div class="empty">${
                ui.inboxFilter === 'open'
                  ? sv.llm.configured
                    ? ui.inboxSource === 'all'
                      ? 'No open tasks. When new chat messages mention something you need to do, it will appear here.'
                      : `No open tasks from ${ui.inboxSource === 'telegram' ? 'Telegram' : 'Rubika'}.`
                    : 'Connect an AI model in Settings — it extracts tasks and follow-ups from your Telegram and Rubika chats.'
                  : 'Nothing here.'
              }</div>`
        }</div>
      </section>
      <aside class="card chat-feed">
        <div class="card-head">
          <div class="card-title">${ic('message')} Chat feed${ui.inboxSource !== 'all' ? ` · ${ui.inboxSource === 'telegram' ? 'Telegram' : 'Rubika'}` : ''}</div>
          <span class="muted small">${recent.length ? `latest ${recent.length}` : ''}</span>
        </div>
        <div class="feed-list" id="feed-list">${
          recent.length
            ? recent.map(feedItem).join('')
            : `<div class="empty">${feedRecent.length ? `No ${ui.inboxSource === 'telegram' ? 'Telegram' : 'Rubika'} messages in the latest feed.` : 'No chat messages yet.<br>Sign in to Telegram or Rubika in Settings.'}</div>`
        }</div>
      </aside>
    </div>
  </div>`;
}

// ---------- task board (unified: chat/saved tasks + pinned Jira issues) ----------

const TASK_COLS = [
  { id: 'todo', label: 'To Do', color: '#94a3b8' },
  { id: 'doing', label: 'In Progress', color: '#60a5fa' },
  { id: 'done', label: 'Done', color: '#34d399' },
];

function taskBoardData() {
  const tasks = S.tasks.filter((t) => t.status !== 'dismissed');
  const pinnedKeys = S.pinnedJira || [];
  const issues = (S.services.jira.issues || []).filter((i) => pinnedKeys.includes(i.key));
  const cols = { todo: [], doing: [], done: [] };
  const prioOrder = { high: 0, medium: 1, low: 2 };
  for (const t of tasks) {
    const col = t.status === 'done' ? 'done' : t.status === 'doing' ? 'doing' : 'todo';
    cols[col].push({ kind: 'task', id: t.id, task: t });
  }
  for (const i of issues) {
    const cat = catClass(i.statusCategory);
    const col = cat === 'done' ? 'done' : cat === 'indeterminate' ? 'doing' : 'todo';
    cols[col].push({ kind: 'jira', id: i.key, issue: i });
  }
  const sortCards = (list) =>
    list.sort((a, b) => {
      const pa = a.kind === 'task' ? prioOrder[a.task.priority] ?? 1 : 0;
      const pb = b.kind === 'task' ? prioOrder[b.task.priority] ?? 1 : 0;
      if (pa !== pb) return pa - pb;
      const ta = a.kind === 'task' ? a.task.updatedAt || a.task.createdAt || 0 : 0;
      const tb = b.kind === 'task' ? b.task.updatedAt || b.task.createdAt || 0 : 0;
      return tb - ta;
    });
  sortCards(cols.todo);
  sortCards(cols.doing);
  sortCards(cols.done);
  return cols;
}

function taskCard(t) {
  const due = dueInfo(t.due);
  return `<div class="tcard" draggable="true" data-kind="task" data-id="${esc(t.id)}">
    <div class="tcard-top">
      ${srcTag(t.source)}
      ${t.fromSaved ? '<span class="chip amber">Saved</span>' : ''}
      ${t.status === 'doing' ? '<span class="chip accent">In progress</span>' : ''}
      ${t.kind && t.kind !== 'task' ? `<span class="chip muted">${t.kind === 'waiting' ? 'Waiting on' : 'Follow-up'}</span>` : ''}
      <span class="prio ${esc(t.priority)}" title="Priority: ${esc(t.priority)}"></span>
      ${due ? `<span class="chip ${due.cls === 'overdue' ? 'red' : due.cls === 'due-soon' ? 'amber' : ''}">${esc(due.label)}</span>` : ''}
    </div>
    <div class="tcard-title">${esc(t.title)}</div>
    ${t.detail ? `<div class="tcard-detail">${esc(t.detail)}</div>` : ''}
    <div class="tcard-foot">
      <span class="muted tiny">${t.chat ? esc(t.chat) + ' · ' : ''}${rel(t.updatedAt || t.createdAt)}</span>
      ${t.jiraKey ? `<button class="chip accent" data-open="${esc(t.jiraUrl || '')}">${esc(t.jiraKey)} ↗</button>` : ''}
      <span style="flex:1"></span>
      ${t.status !== 'done'
        ? `<button class="btn ghost small" data-act="task-done" data-id="${esc(t.id)}" title="Mark done">${ic('check')} Done</button>`
        : `<button class="btn ghost small" data-act="task-reopen" data-id="${esc(t.id)}">Reopen</button>`}
    </div>
  </div>`;
}

function jiraBoardCard(i) {
  const due = catClass(i.statusCategory) !== 'done' ? dueInfo(i.due) : null;
  return `<div class="tcard jira" draggable="true" data-kind="jira" data-id="${esc(i.key)}" data-issue="${esc(i.key)}">
    <div class="tcard-top">
      <span class="issue-key">${esc(i.key)}</span>
      <span class="status-pill ${catClass(i.statusCategory)}">${esc(i.status)}</span>
      <span class="prio ${prioClass(i.priority)}" title="Priority: ${esc(i.priority)}"></span>
      <button class="pin-btn pinned" data-act="pin-issue" data-key="${esc(i.key)}" title="Remove from Task board">${svg('pin')}</button>
    </div>
    <div class="tcard-title">${esc(i.summary)}</div>
    <div class="tcard-foot">
      <span class="muted tiny">Jira · ${esc(i.type)}${i.points != null ? ` · ${i.points} pt` : ''}${due ? ` · ${esc(due.label)}` : ''}</span>
      <span style="flex:1"></span>
      <button class="btn ghost small" data-open="${esc(i.url)}">${ic('external')} Open</button>
    </div>
  </div>`;
}

function tbSub() {
  const t = S.tasks.filter((x) => x.status !== 'dismissed').length;
  const pinned = (S.services.jira.issues || []).filter((i) => (S.pinnedJira || []).includes(i.key)).length;
  return `${t} task${t === 1 ? '' : 's'} from chats & Saved Messages · ${pinned} Jira issue${pinned === 1 ? '' : 's'} pinned · drag cards between columns`;
}

function renderTaskBoard() {
  const el = $('#tb-cols');
  if (!el) return;
  const cols = taskBoardData();
  el.innerHTML = TASK_COLS.map((c) => {
    const items = cols[c.id];
    const emptyText =
      c.id === 'todo'
        ? 'AI-extracted tasks, Saved Messages notes and pinned Jira issues land here.'
        : c.id === 'doing'
        ? 'Drag a card here when you start working on it.'
        : 'Drag finished cards here.';
    return `<div class="tcol" data-col="${c.id}">
      <div class="col-head">
        <span class="dot" style="background:${c.color};box-shadow:none"></span>
        <span>${c.label}</span>
        <span class="count">${items.length}</span>
      </div>
      <div class="col-body">${items.length ? items.map((it) => (it.kind === 'task' ? taskCard(it.task) : jiraBoardCard(it.issue))).join('') : `<div class="col-empty">${emptyText}</div>`}</div>
    </div>`;
  }).join('');
}

function viewTasks() {
  return `<div class="view">
    <header class="view-head">
      <div>
        <h1>Task board</h1>
        <p class="sub" id="tb-sub">${esc(tbSub())}</p>
      </div>
      <div class="head-actions">
        <button class="btn ghost" data-nav="inbox">${ic('inbox')} Chat inbox</button>
        <button class="btn ghost" data-nav="board">${ic('kanban')} Sprint board</button>
      </div>
    </header>
    <div class="board-cols" id="tb-cols"></div>
  </div>`;
}

async function moveJiraToColumn(key, col) {
  const issue = (S.services.jira.issues || []).find((i) => i.key === key);
  if (!issue) return;
  const wantCat = col === 'todo' ? 'new' : col === 'doing' ? 'indeterminate' : 'done';
  if (catClass(issue.statusCategory) === wantCat) return;
  const res = await api.jiraTransitions(key);
  if (!res.ok) return toast(res.error || 'Could not load transitions', 'err');
  const t = res.transitions.find((x) => x.to && catClass(x.to.category) === wantCat);
  if (!t) {
    const targetName = col === 'todo' ? 'To Do' : col === 'doing' ? 'In Progress' : 'Done';
    return toast(`Jira has no transition from “${issue.status}” to ${targetName}`, 'err');
  }
  const r = await api.jiraTransition(key, t.id);
  if (r.ok) toast(`${key} → ${t.to?.name || t.name}`, 'ok');
  else toast(r.error || 'Transition failed', 'err');
}

// ---------- assistant ----------

function issueChipHtml(it) {
  return `<div class="chat-issue">
    <span class="chat-issue-key">${esc(it.key)}</span>
    <div class="chat-issue-body">
      <div class="chat-issue-title">${esc(it.summary || '')}</div>
      <div class="chat-issue-meta">${esc(it.type || 'Issue')}${it.project ? ' · ' + esc(it.project) : ''}${it.priority ? ' · ' + esc(it.priority) : ''} · created in Jira</div>
    </div>
    ${it.url ? `<button class="btn ghost small" data-open="${esc(it.url)}">${ic('external')} Open</button>` : ''}
  </div>`;
}

function chatBubble(m) {
  if (m.role === 'user') {
    return `<div class="msg user"><div class="msg-avatar">You</div><div class="msg-bubble">${esc(m.content)}</div></div>`;
  }
  const issues = Array.isArray(m.issues) ? m.issues : [];
  const issueHtml = issues.length ? `<div class="chat-issues">${issues.map(issueChipHtml).join('')}</div>` : '';
  return `<div class="msg assistant"><div class="msg-avatar">${svg('sparkles')}</div><div class="msg-bubble">${md(m.content)}${issueHtml}</div></div>`;
}

function streamingBubbleHtml() {
  if (!ui.streaming) return '';
  const toolHtml = ui.streaming.tool ? `<div class="tool-status">${spin}<span>${esc(ui.streaming.tool)}</span></div>` : '';
  const textHtml = ui.streaming.text ? md(ui.streaming.text) : toolHtml ? '' : '<span class="muted">Thinking…</span>';
  return `${toolHtml}${textHtml}`;
}

function renderStreamingBubble() {
  const bubble = $('#streaming-msg .msg-bubble');
  if (!bubble || !ui.streaming) return;
  bubble.innerHTML = streamingBubbleHtml();
  scrollAssistant();
}

function scrollAssistant() {
  const el = $('#assistant-messages');
  if (el) el.scrollTop = el.scrollHeight;
}

function renderAssistantMessages() {
  const el = $('#assistant-messages');
  if (!el) return;
  const msgs = S.assistant || [];
  if (!msgs.length && !ui.streaming) {
    const configured = S.services.llm.configured;
    el.innerHTML = `<div class="assistant-empty">
      <div class="orb">${svg('sparkles')}</div>
      <h2>Ask your board anything</h2>
      <p>${
        configured
          ? 'I can see your live Jira sprint, GitLab merge requests, tasks extracted from Telegram &amp; Rubika, recent activity and everything I remember about your work — and I can create Jira issues for you, checking for duplicates and drafting a proper description first.'
          : 'Configure an AI model in Settings first — then I can answer from your live board and chats and create Jira issues.'
      }</p>
      <div class="suggest">${SUGGESTIONS.map((s) => `<button data-suggest="${esc(s)}">${esc(s)}</button>`).join('')}</div>
    </div>`;
    return;
  }
  let html = msgs.map(chatBubble).join('');
  if (ui.streaming) {
    html += chatBubble({ role: 'user', content: ui.streaming.question });
    html += `<div class="msg assistant" id="streaming-msg">
      <div class="msg-avatar">${svg('sparkles')}</div>
      <div class="msg-bubble streaming">${streamingBubbleHtml()}</div>
    </div>`;
  }
  if (ui.assistantError) {
    html += `<div class="msg assistant error"><div class="msg-avatar">${svg('alert')}</div><div class="msg-bubble">${esc(ui.assistantError)}</div></div>`;
  }
  el.innerHTML = html;
  scrollAssistant();
}

function bindAssistant() {
  const input = $('#assistant-input');
  const btn = $('#assistant-send');
  if (!input || !btn) return;
  input.addEventListener('input', () => {
    input.style.height = 'auto';
    input.style.height = `${Math.min(140, input.scrollHeight)}px`;
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      sendAssistant();
    }
  });
  btn.addEventListener('click', () => sendAssistant());
  renderAssistantMessages();
  input.focus();
}

async function sendAssistant(preset) {
  const input = $('#assistant-input');
  const text = String(preset ?? input?.value ?? '').trim();
  if (!text || ui.streaming) return;
  if (!S.services.llm.configured) return toast('Configure an AI model in Settings first', 'err');
  const requestId = `r_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  ui.streaming = { requestId, text: '', question: text, tool: null };
  ui.assistantError = null;
  if (input && preset === undefined) {
    input.value = '';
    input.style.height = 'auto';
  }
  renderAssistantMessages();
  try {
    await api.ask(text, requestId);
  } catch (err) {
    ui.streaming = null;
    ui.assistantError = err.message || String(err);
    renderAssistantMessages();
  }
}

function viewAssistant() {
  return `<div class="view assistant-view">
    <header class="view-head">
      <div>
        <h1>Assistant</h1>
        <p class="sub">Reads your live sprint, merge requests, chat tasks, activity and memory · can create Jira issues${S.services.llm.configured ? '' : ' · AI not configured yet'}</p>
      </div>
      <div class="head-actions">
        <button class="btn ghost" data-act="clear-assistant">${ic('trash')} Clear chat</button>
      </div>
    </header>
    <div class="assistant-wrap card">
      <div id="assistant-messages" class="assistant-messages"></div>
      <div class="composer">
        <textarea id="assistant-input" rows="1" placeholder="Ask about your work or ask me to create a Jira issue…  (Enter to send, Shift+Enter for a new line)"></textarea>
        <button class="btn primary" id="assistant-send">${ic('send')} Send</button>
      </div>
    </div>
  </div>`;
}

// ---------- activity ----------

function viewActivity() {
  const acts = S.activity || [];
  const filtered = ui.activityFilter === 'all' ? acts : acts.filter((a) => a.source === ui.activityFilter);
  const filters = [
    ['all', 'All'],
    ['jira', 'Jira'],
    ['gitlab', 'GitLab'],
    ['github', 'GitHub'],
    ['chats', 'Chats'],
  ];
  const rows = filtered.length
    ? filtered
        .map((a) => {
          const icoName = actIcon(a.source);
          return `<div class="act-row ${a.read ? '' : 'unread'}">
            <div class="act-ico ${esc(a.source)}">${svg(icoName)}</div>
            <div class="act-body">
              <div class="act-title">${esc(a.title)}</div>
              ${a.body ? `<div class="act-sub">${esc(a.body)}</div>` : ''}
              ${a.link ? `<button class="link act-link" data-open="${esc(a.link)}">Open ↗</button>` : ''}
            </div>
            <span class="act-time">${rel(a.ts)}</span>
            ${a.read ? '' : '<span class="new-dot"></span>'}
          </div>`;
        })
        .join('')
    : `<div class="card"><div class="empty">No activity yet. Jira status changes, new review requests and merged MRs/PRs will appear here in real time.</div></div>`;
  return `<div class="view">
    <header class="view-head">
      <div>
        <h1>Activity</h1>
        <p class="sub">Everything that changed on your board — Jira status moves, merge/pull requests, chat extractions.</p>
      </div>
      <div class="head-actions">
        <div class="seg">${filters.map(([id, label]) => `<button class="${ui.activityFilter === id ? 'active' : ''}" data-actfilter="${id}">${label}</button>`).join('')}</div>
        <button class="btn ghost" data-act="mark-read">${ic('check')} Mark all read</button>
      </div>
    </header>
    <div class="act-list">${rows}</div>
  </div>`;
}

// ---------- settings ----------

function savedBadge(key, isSet) {
  return `<span class="saved" data-secret-badge="${key}" style="${isSet ? '' : 'display:none'}">saved</span>`;
}

function tgBoxHtml() {
  const t = S.services.telegram;
  const st = t.status;
  if (st === 'not_configured') return `<div class="status-line"><span class="dot off"></span> Enter your API ID and API Hash above and press Save — the sign-in button appears here.</div>`;
  if (st === 'disabled') return `<div class="status-line"><span class="dot off"></span> Telegram is turned off.</div>`;
  if (st === 'logged_out')
    return `<div class="status-line"><span class="dot warn"></span> Credentials saved — not signed in yet. Press <b>Send login code</b> to verify them; Telegram will send the code to your app.</div>
      <div class="login-row"><button class="btn primary" data-act="tg-login">${ic('send')} Send login code</button></div>`;
  if (st === 'connecting') return `<div class="status-line"><span class="dot busy"></span> Connecting to Telegram…</div>`;
  if (st === 'waiting_code')
    return `<div class="status-line"><span class="dot warn"></span> Telegram sent you a code — enter it here:</div>
      <div class="login-row"><input id="tg-code" type="text" inputmode="numeric" autocomplete="one-time-code" placeholder="Login code"><button class="btn primary" data-act="tg-code">Verify</button></div>`;
  if (st === 'waiting_password')
    return `<div class="status-line"><span class="dot warn"></span> Two-step verification is on — enter your password:</div>
      <div class="login-row"><input id="tg-pass" type="password" placeholder="Two-step password"><button class="btn primary" data-act="tg-pass">Verify</button></div>`;
  if (st === 'connected')
    return `<div class="status-line"><span class="dot ok"></span> Connected as <b>${esc(t.user?.name || 'Telegram')}</b>${t.user?.username ? ` (@${esc(t.user.username)})` : ''} · ${
      t.monitoredCount ? `reading <b>${t.monitoredCount}</b> selected chat${t.monitoredCount === 1 ? '' : 's'} only` : 'reading <b>all</b> chats'
    }</div>
      <div class="login-row"><button class="btn ghost" data-act="sync-chats">${ic('refresh')} Re-read monitored chats</button><button class="btn danger" data-act="tg-logout">Log out</button></div>
      <div class="hint small muted">Pick or change which chats are read in <b>Chats to read</b> below — any time.</div>`;
  if (st === 'error')
    return `<div class="status-line"><span class="dot err"></span> <span class="login-err">${esc(t.lastError || 'Telegram error')}</span></div>
      <div class="login-row"><button class="btn primary" data-act="tg-login">${ic('send')} Try again</button></div>`;
  return '';
}

function rbBoxHtml() {
  const r = S.services.rubika;
  const st = r.status;
  if (st === 'disabled') return `<div class="status-line"><span class="dot off"></span> Rubika is turned off.</div>`;
  if (st === 'logged_out')
    return `<div class="status-line"><span class="dot warn"></span> Not signed in. Save your phone number above, then request a code.</div>
      <div class="login-row"><button class="btn primary" data-act="rb-login">${ic('send')} Send Rubika code</button></div>`;
  if (st === 'connecting') return `<div class="status-line"><span class="dot busy"></span> Connecting to Rubika…</div>`;
  if (st === 'waiting_passkey')
    return `<div class="status-line"><span class="dot warn"></span> Rubika requires your two-step password${ui.rubikaHint ? ` (hint: ${esc(ui.rubikaHint)})` : ''}:</div>
      <div class="login-row"><input id="rb-pass" type="password" placeholder="Two-step password"><button class="btn primary" data-act="rb-pass">Continue</button></div>`;
  if (st === 'waiting_code')
    return `<div class="status-line"><span class="dot warn"></span> Rubika sent you a code (in-app message / SMS) — enter it here:</div>
      <div class="login-row"><input id="rb-code" type="text" inputmode="numeric" autocomplete="one-time-code" placeholder="Login code"><button class="btn primary" data-act="rb-code">Verify</button></div>`;
  if (st === 'connected')
    return `<div class="status-line"><span class="dot ok"></span> Connected as <b>${esc(r.user?.name || 'Rubika')}</b></div>
      <div class="login-row"><button class="btn ghost" data-act="sync-chats">${ic('refresh')} Re-read recent chats</button><button class="btn danger" data-act="rb-logout">Log out</button></div>`;
  if (st === 'error')
    return `<div class="status-line"><span class="dot err"></span> <span class="login-err">${esc(r.lastError || 'Rubika error')}</span></div>
      <div class="login-row"><button class="btn primary" data-act="rb-login">${ic('send')} Try again</button></div>`;
  return '';
}

function renderSettings() {
  const st = S.settings;
  const j = st.jira;
  const g = st.gitlab;
  const gh = st.github || { baseUrl: '', tokenSet: false };
  const l = st.llm;
  const t = st.telegram;
  const r = st.rubika;
  const gen = st.general;
  const info = ui.appInfo || {};
  const keyPh = (set, what = 'token') => (set ? `•••••••• saved — leave blank to keep` : `Paste your ${what}`);
  $('#view').innerHTML = `<div class="view">
    <header class="view-head">
      <div>
        <h1>Settings</h1>
        <p class="sub">Everything is stored locally on this machine. Secrets are encrypted with the macOS keychain.</p>
      </div>
    </header>
    <div class="settings-grid">

      <section class="card set-card">
        <div class="set-head">
          <div class="set-icon llm">${svg('sparkles')}</div>
          <div><h2>AI model</h2><p>Any OpenAI-compatible API (OpenAI, OpenRouter, a local gateway…). Used for chat task extraction, the daily brief and the assistant.</p></div>
        </div>
        <form data-form="llm" autocomplete="off">
          <div class="form-grid">
            <div class="field"><label>API base URL</label><input type="url" name="baseUrl" value="${esc(l.baseUrl)}" placeholder="https://api.openai.com/v1"></div>
            <div class="field"><label>Model</label><input type="text" name="model" value="${esc(l.model)}" placeholder="gpt-4o-mini"></div>
            <div class="field full"><label>API key ${savedBadge('llm.apiKey', l.apiKeySet)}</label><input type="password" name="apiKey" value="" placeholder="${esc(keyPh(l.apiKeySet, 'API key'))}"><div class="hint">Not required when the base URL points to localhost (e.g. Ollama).</div></div>
            <div class="field full"><label>Your names / nicknames in chats</label><input type="text" name="myAliases" value="${esc(st.general.myAliases || '')}" placeholder="Ali, علی, علی جان, ali_dev"><div class="hint">Comma separated. Tasks are only created when a message is about <b>you</b>: a DM to you, a message that mentions one of these names / your usernames / your account names (Telegram, Rubika, Jira, GitLab, GitHub are added automatically), or something you committed to yourself. Requests aimed at other people are ignored.</div></div>
            <div class="field full"><label class="check-row"><input type="checkbox" name="enabled" ${l.enabled ? 'checked' : ''}> Use AI features (extraction, brief, assistant)</label></div>
          </div>
          <div class="form-actions">
            <button class="btn primary" type="submit">Save</button>
            <button class="btn ghost" type="button" data-act="test" data-target="llm">Test connection</button>
            <button class="btn ghost" type="button" data-act="clear-secret" data-key="llm.apiKey">Clear saved key</button>
            <span class="test-result"></span>
          </div>
        </form>
      </section>

      <section class="card set-card">
        <div class="set-head">
          <div class="set-icon jira">${svg('bolt')}</div>
          <div><h2>Jira (self-hosted)</h2><p>Your sprint issues, live status changes, and creating issues from chat tasks.</p></div>
        </div>
        <form data-form="jira" autocomplete="off">
          <div class="form-grid">
            <div class="field"><label>Jira URL</label><input type="url" name="baseUrl" value="${esc(j.baseUrl)}" placeholder="https://jira.yourcompany.local"></div>
            <div class="field"><label>Authentication</label>
              <select name="authType">
                <option value="pat" ${j.authType === 'pat' ? 'selected' : ''}>Personal access token (Bearer)</option>
                <option value="basic" ${j.authType === 'basic' ? 'selected' : ''}>Email + API token (Basic)</option>
              </select>
            </div>
            <div class="field"><label>Email (only for Basic auth)</label><input type="text" name="email" value="${esc(j.email)}" placeholder="you@company.com"></div>
            <div class="field"><label>Token ${savedBadge('jira.token', j.tokenSet)}</label><input type="password" name="token" value="" placeholder="${esc(keyPh(j.tokenSet, 'personal access token'))}"></div>
            <div class="field full"><label>Board filter (JQL)</label><input type="text" name="jql" value="${esc(j.jql)}" placeholder="assignee = currentUser() AND sprint in openSprints() ORDER BY rank ASC"><div class="hint">Issues returned by this filter show up on your Sprint board. Default: your issues in open sprints.</div></div>
            <div class="field"><label>Default project key</label><input type="text" name="projectKey" value="${esc(j.projectKey)}" placeholder="e.g. PROJ"><div class="hint">Used when creating a Jira issue from a chat task.</div></div>
            <div class="field"><label>Issue type for created issues</label><input type="text" name="issueType" value="${esc(j.issueType || 'Task')}" placeholder="Task"></div>
          </div>
          <div class="form-actions">
            <button class="btn primary" type="submit">Save</button>
            <button class="btn ghost" type="button" data-act="test" data-target="jira">Test connection</button>
            <button class="btn ghost" type="button" data-act="clear-secret" data-key="jira.token">Clear saved token</button>
            <span class="test-result"></span>
          </div>
        </form>
      </section>

      <section class="card set-card">
        <div class="set-head">
          <div class="set-icon gitlab">${svg('merge')}</div>
          <div><h2>GitLab (self-hosted)</h2><p>Merge requests you authored, are assigned to, or are asked to review.</p></div>
        </div>
        <form data-form="gitlab" autocomplete="off">
          <div class="form-grid">
            <div class="field"><label>GitLab URL</label><input type="url" name="baseUrl" value="${esc(g.baseUrl)}" placeholder="https://gitlab.yourcompany.local"></div>
            <div class="field"><label>Private token ${savedBadge('gitlab.token', g.tokenSet)}</label><input type="password" name="token" value="" placeholder="${esc(keyPh(g.tokenSet, 'private token'))}"><div class="hint">Needs the <code>api</code> (or read_api) scope.</div></div>
          </div>
          <div class="form-actions">
            <button class="btn primary" type="submit">Save</button>
            <button class="btn ghost" type="button" data-act="test" data-target="gitlab">Test connection</button>
            <button class="btn ghost" type="button" data-act="clear-secret" data-key="gitlab.token">Clear saved token</button>
            <span class="test-result"></span>
          </div>
        </form>
      </section>

      <section class="card set-card">
        <div class="set-head">
          <div class="set-icon github">${svg('git')}</div>
          <div><h2>GitHub</h2><p>Pull requests you authored, are assigned to, or are asked to review. Works with github.com and GitHub Enterprise.</p></div>
        </div>
        <form data-form="github" autocomplete="off">
          <div class="form-grid">
            <div class="field"><label>API base URL</label><input type="url" name="baseUrl" value="${esc(gh.baseUrl || 'https://api.github.com')}" placeholder="https://api.github.com"><div class="hint">Leave as is for github.com. For GitHub Enterprise Server use <code>https://github.example.com</code> (REST is at <code>/api/v3</code>).</div></div>
            <div class="field"><label>Personal access token ${savedBadge('github.token', gh.tokenSet)}</label><input type="password" name="token" value="" placeholder="${esc(keyPh(gh.tokenSet, 'personal access token'))}"><div class="hint">Classic token: <code>repo</code> scope. Fine-grained token: Pull requests (read), Checks (read), Contents (read), Metadata (read).</div></div>
          </div>
          <div class="form-actions">
            <button class="btn primary" type="submit">Save</button>
            <button class="btn ghost" type="button" data-act="test" data-target="github">Test connection</button>
            <button class="btn ghost" type="button" data-act="clear-secret" data-key="github.token">Clear saved token</button>
            <span class="test-result"></span>
          </div>
        </form>
      </section>

      <section class="card set-card">
        <div class="set-head">
          <div class="set-icon telegram">${svg('send')}</div>
          <div><h2>Telegram</h2><p>Signs in as you (not a bot) so it can read your chats. Get API ID &amp; API Hash at <button class="link" data-open="https://my.telegram.org/apps">my.telegram.org/apps</button>.</p></div>
        </div>
        <form data-form="telegram" autocomplete="off">
          <div class="form-grid">
            <div class="field"><label>API ID</label><input type="text" name="apiId" value="${esc(t.apiId)}" placeholder="1234567"></div>
            <div class="field"><label>API Hash</label><input type="password" name="apiHash" value="${esc(t.apiHash)}" placeholder="32-character hash"></div>
            <div class="field"><label>Phone number</label><input type="text" name="phone" value="${esc(t.phone)}" placeholder="+98912xxxxxxx"></div>
            <div class="field" style="justify-content:flex-end"><label class="check-row"><input type="checkbox" name="enabled" ${t.enabled ? 'checked' : ''}> Enabled</label></div>
          </div>
          <div class="form-actions"><button class="btn primary" type="submit">Save</button></div>
        </form>
        <div class="login-box" id="tg-box">${tgBoxHtml()}</div>
        <div id="tg-chats-box"></div>
      </section>

      <section class="card set-card">
        <div class="set-head">
          <div class="set-icon rubika">${svg('message')}</div>
          <div><h2>Rubika</h2><p>Signs in with your phone number and the code Rubika sends you, then reads your chats for tasks and follow-ups.</p></div>
        </div>
        <form data-form="rubika" autocomplete="off">
          <div class="form-grid">
            <div class="field"><label>Phone number</label><input type="text" name="phone" value="${esc(r.phone)}" placeholder="09121234567"><div class="hint">Iranian mobile — <code>09121234567</code> or <code>+989121234567</code> both work; it is converted to <code>98912…</code> automatically.</div></div>
            <div class="field" style="justify-content:flex-end"><label class="check-row"><input type="checkbox" name="enabled" ${r.enabled ? 'checked' : ''}> Enabled</label></div>
          </div>
          <div class="form-actions"><button class="btn primary" type="submit">Save</button></div>
        </form>
        <div class="login-box" id="rb-box">${rbBoxHtml()}</div>
      </section>

      <section class="card set-card">
        <div class="set-head">
          <div class="set-icon general">${svg('settings')}</div>
          <div><h2>General</h2><p>Polling and notifications.</p></div>
        </div>
        <form data-form="general" autocomplete="off">
          <div class="form-grid">
            <div class="field"><label>Poll Jira, GitLab &amp; GitHub every (minutes)</label><input type="number" name="pollMinutes" min="1" max="60" value="${esc(gen.pollMinutes)}"></div>
            <div class="field" style="justify-content:flex-end;gap:8px">
              <label class="check-row"><input type="checkbox" name="notifications" ${gen.notifications ? 'checked' : ''}> Desktop notifications for status changes, reviews and new tasks</label>
              <label class="check-row"><input type="checkbox" name="notificationsSound" ${gen.notificationsSound !== false ? 'checked' : ''}> Play a sound with notifications</label>
              <label class="check-row"><input type="checkbox" name="autoBrief" ${gen.autoBrief ? 'checked' : ''}> Keep the AI brief fresh automatically every few hours</label>
            </div>
          </div>
          <div class="form-actions">
            <button class="btn primary" type="submit">Save</button>
            <button class="btn ghost" type="button" data-act="test-notify">${ic('alert')} Send test notification</button>
            <button class="btn ghost" type="button" data-act="open-notif-settings">${ic('settings')} Open notification settings</button>
            <span class="test-result" id="notify-test-result"></span>
          </div>
          <div class="hint small muted" style="margin-top:10px">Desktop notifications fire for Jira status changes, new issues in your sprint, review requests, merged/closed MRs/PRs, new tasks from chats and Saved Messages notes. <b>macOS:</b> run the packaged app (<code>npm run package:mac</code> → <code>dist/MyBoard.app</code>) for proper “MyBoard” notifications; under <code>npm start</code> they fall back to Script Notifications. If nothing appears, allow <b>MyBoard</b> (or <b>Script Editor</b>) in System Settings → Notifications.</div>
        </form>
      </section>

      <section class="card set-card">
        <div class="set-head">
          <div class="set-icon general">${svg('diamond')}</div>
          <div><h2>About</h2><p>MyBoard ${esc(info.version || '')} · data stored at <code>${esc(info.dataDir || '')}</code></p></div>
        </div>
      </section>
    </div>
  </div>`;
  ui.lastLoginSig = loginSig();
  renderTgChats();
}

function loginSig() {
  const sv = S.services;
  return JSON.stringify([
    sv.telegram.status,
    sv.telegram.lastError,
    sv.telegram.user?.name || '',
    sv.telegram.monitoredCount || 0,
    sv.rubika.status,
    sv.rubika.lastError,
    sv.rubika.user?.name || '',
    ui.rubikaHint || '',
  ]);
}

function updateSettingsLive(force = false) {
  if (view !== 'settings') return;
  const tg = $('#tg-box');
  const rb = $('#rb-box');
  const sig = loginSig();
  if (tg && rb && (force || sig !== ui.lastLoginSig)) {
    ui.lastLoginSig = sig;
    tg.innerHTML = tgBoxHtml();
    rb.innerHTML = rbBoxHtml();
    renderTgChats();
  }
  const badges = {
    'jira.token': S.settings.jira.tokenSet,
    'gitlab.token': S.settings.gitlab.tokenSet,
    'github.token': S.settings.github.tokenSet,
    'llm.apiKey': S.settings.llm.apiKeySet,
  };
  for (const [key, on] of Object.entries(badges)) {
    const el = document.querySelector(`[data-secret-badge="${key}"]`);
    if (el) el.style.display = on ? '' : 'none';
  }
}

// ---------- Telegram: pick which chats to read ----------

function tgChatsDirty() {
  const saved = (S.settings.telegram.monitoredChats || []).map((c) => String(c.id));
  const sel = ui.tgSelected || new Set();
  return saved.length !== sel.size || saved.some((id) => !sel.has(id));
}

function tgChatsStatusHtml() {
  const n = ui.tgSelected ? ui.tgSelected.size : 0;
  return `<span class="dot ok"></span> ${
    n ? `Reading <b>${n}</b> selected chat${n === 1 ? '' : 's'} only` : 'No chats selected — reading <b>all</b> chats'
  } <span class="muted small">(${(ui.tgChats || []).length} chats found)</span>`;
}

function tgChatListHtml() {
  const q = ui.tgChatsQuery.trim().toLowerCase();
  const list = (ui.tgChats || []).filter((c) => !q || String(c.title || '').toLowerCase().includes(q));
  if (!list.length) return `<div class="empty small">${(ui.tgChats || []).length ? 'No chats match your search.' : 'No chats found.'}</div>`;
  const sel = ui.tgSelected || new Set();
  return list
    .map((c) => {
      const id = String(c.id);
      const typeLbl = c.type === 'group' ? 'Group' : c.type === 'channel' ? 'Channel' : c.type === 'user' ? 'Private' : 'Chat';
      return `<label class="chat-row"><input type="checkbox" data-tg-chat="${esc(id)}" ${sel.has(id) ? 'checked' : ''}><span class="chat-name">${esc(c.title || id)}</span><span class="chip muted">${typeLbl}</span>${c.unread ? `<span class="chip accent">${esc(c.unread)}</span>` : ''}</label>`;
    })
    .join('');
}

function updateTgChatsFooter() {
  const status = $('#tg-chats-status');
  const btn = $('#tg-chats-save');
  if (status) status.innerHTML = tgChatsStatusHtml();
  if (btn) btn.disabled = !tgChatsDirty();
}

function refreshTgChatList() {
  const l = $('#tg-chat-list');
  if (l) l.innerHTML = tgChatListHtml();
  updateTgChatsFooter();
}

function renderTgChats() {
  const box = $('#tg-chats-box');
  if (!box) return;
  const tg = S.services.telegram;
  if (tg.status !== 'connected') {
    ui.tgChats = null;
    ui.tgSelected = null;
    ui.tgChatsAt = 0;
    ui.tgChatsError = '';
    ui.tgChatsLoading = false;
    const why =
      tg.status === 'waiting_code' || tg.status === 'waiting_password' || tg.status === 'connecting'
        ? 'Finish signing in above — your chats and groups will appear here.'
        : tg.status === 'disabled'
        ? 'Telegram is turned off. Enable it above to choose chats.'
        : tg.status === 'not_configured'
        ? 'Enter your API ID and API Hash above and Save — after signing in, your chats and groups appear here.'
        : tg.status === 'error'
        ? 'Fix the login above — then your chats and groups appear here for selection.'
        : 'Sign in above to load your chats and groups. You can change the selection any time after that.';
    box.innerHTML = `<div class="login-box"><div class="status-line"><span class="dot off"></span> <span class="muted">${svg('funnel')} <b>Chats to read</b> — ${esc(why)}</span></div></div>`;
    return;
  }
  // Re-fetch a stale list (older than 5 minutes) so newly joined groups show up when re-opening Settings.
  if (ui.tgChats !== null && Date.now() - ui.tgChatsAt > 5 * 60 * 1000 && !ui.tgChatsLoading) {
    ui.tgChats = null;
  }
  if (ui.tgChats === null && !ui.tgChatsLoading) {
    ui.tgChatsLoading = true;
    ui.tgChatsError = '';
    box.innerHTML = `<div class="login-box"><div class="status-line"><span class="dot busy"></span> Loading your Telegram chats…</div></div>`;
    api
      .telegramChats()
      .then((res) => {
        ui.tgChatsLoading = false;
        if (!res.ok) {
          ui.tgChatsError = res.error || 'Could not load chats';
          ui.tgChats = [];
        } else {
          ui.tgChats = res.chats || [];
          ui.tgChatsAt = Date.now();
          // keep saved selections even if they are beyond the fetched dialog list
          const saved = (S.settings.telegram.monitoredChats || []).map((c) => String(c.id));
          ui.tgSelected = new Set([...saved, ...ui.tgChats.filter((c) => c.selected).map((c) => String(c.id))]);
        }
        renderTgChatsForce();
      })
      .catch((err) => {
        ui.tgChatsLoading = false;
        ui.tgChats = [];
        ui.tgChatsError = err.message || String(err);
        renderTgChatsForce();
      });
    return;
  }
  if (ui.tgChatsLoading) return;
  renderTgChatsForce();
}

function renderTgChatsForce() {
  const box = $('#tg-chats-box');
  if (!box) return;
  if (S.services.telegram.status !== 'connected') return;
  if (ui.tgChatsError) {
    box.innerHTML = `<div class="login-box"><div class="status-line"><span class="dot err"></span> <span class="login-err">${esc(ui.tgChatsError)}</span></div><div class="login-row"><button class="btn ghost small" data-act="tg-chats-reload">${ic('refresh')} Retry</button></div></div>`;
    return;
  }
  if (!ui.tgSelected) ui.tgSelected = new Set((S.settings.telegram.monitoredChats || []).map((c) => String(c.id)));
  const dirty = tgChatsDirty();
  box.innerHTML = `<div class="login-box tg-chats">
    <div class="status-line" id="tg-chats-status">${tgChatsStatusHtml()}</div>
    <div class="hint small muted">Tick the chats/groups to read. Only ticked chats are read — messages from every other chat are ignored. Leave all unticked to read everything.</div>
    <div class="tg-chat-tools">
      <div class="search">${svg('search')}<input id="tg-chat-search" type="text" placeholder="Search chats…" value="${esc(ui.tgChatsQuery)}"></div>
      <button class="btn ghost small" data-act="tg-chats-all">Select all</button>
      <button class="btn ghost small" data-act="tg-chats-none">Clear</button>
    </div>
    <div class="tg-chat-list" id="tg-chat-list">${tgChatListHtml()}</div>
    <div class="login-row">
      <button class="btn primary" id="tg-chats-save" data-act="tg-chats-save" ${dirty ? '' : 'disabled'}>${ic('check')} Save selection</button>
      <button class="btn ghost" data-act="tg-chats-reload">${ic('refresh')} Reload list</button>
    </div>
  </div>`;
  const sEl = $('#tg-chat-search');
  if (sEl) {
    sEl.addEventListener('input', () => {
      ui.tgChatsQuery = sEl.value;
      const l = $('#tg-chat-list');
      if (l) l.innerHTML = tgChatListHtml();
    });
  }
}

async function saveForm(form, { silent = false } = {}) {
  const name = form.dataset.form;
  const val = (n) => String(form.elements[n]?.value ?? '').trim();
  const chk = (n) => Boolean(form.elements[n]?.checked);
  const patch = {};
  const secrets = {};
  if (name === 'llm') {
    patch.llm = { baseUrl: val('baseUrl') || 'https://api.openai.com/v1', model: val('model'), enabled: chk('enabled') };
    patch.general = { myAliases: val('myAliases') };
    if (val('apiKey')) secrets['llm.apiKey'] = val('apiKey');
  } else if (name === 'jira') {
    patch.jira = {
      baseUrl: val('baseUrl'),
      authType: val('authType') || 'pat',
      email: val('email'),
      jql: val('jql'),
      projectKey: val('projectKey'),
      issueType: val('issueType') || 'Task',
    };
    if (val('token')) secrets['jira.token'] = val('token');
  } else if (name === 'gitlab') {
    patch.gitlab = { baseUrl: val('baseUrl') };
    if (val('token')) secrets['gitlab.token'] = val('token');
  } else if (name === 'github') {
    patch.github = { baseUrl: val('baseUrl') || 'https://api.github.com' };
    if (val('token')) secrets['github.token'] = val('token');
  } else if (name === 'telegram') {
    const apiId = val('apiId');
    const apiHash = val('apiHash');
    if (apiId && !/^\d+$/.test(apiId)) {
      toast('Telegram API ID must be a number (from my.telegram.org/apps)', 'err');
      return false;
    }
    if (Boolean(apiId) !== Boolean(apiHash)) {
      toast('Enter both the Telegram API ID and API Hash', 'err');
      return false;
    }
    patch.telegram = { apiId, apiHash, phone: val('phone'), enabled: chk('enabled') };
  } else if (name === 'rubika') {
    const phone = normRubikaPhone(val('phone'));
    patch.rubika = { phone, enabled: chk('enabled') };
    if (form.elements.phone) form.elements.phone.value = phone;
  } else if (name === 'general') {
    patch.general = {
      pollMinutes: Number(val('pollMinutes')) || 3,
      notifications: chk('notifications'),
      notificationsSound: chk('notificationsSound'),
      autoBrief: chk('autoBrief'),
    };
  }
  const res = await api.saveSettings({ patch, secrets });
  if (!res.ok) {
    toast(res.error || 'Save failed', 'err');
    return false;
  }
  S = res.state;
  for (const n of ['apiKey', 'token', 'apiHash']) {
    if (form.elements[n] && secrets[secretKeyFor(name, n)]) form.elements[n].value = '';
  }
  renderChrome();
  renderAlerts();
  updateSettingsLive(true);
  if (!silent) toast('Saved', 'ok');
  return true;
}

// Mirrors normalizeRubikaPhone in src/main/services/rubika.js (Rubika wants 98912… — digits, country code, no +).
function normRubikaPhone(raw) {
  let s = String(raw ?? '').trim();
  s = s
    .replace(/[\u06F0-\u06F9]/g, (d) => String('\u06F0\u06F1\u06F2\u06F3\u06F4\u06F5\u06F6\u06F7\u06F8\u06F9'.indexOf(d)))
    .replace(/[\u0660-\u0669]/g, (d) => String('\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669'.indexOf(d)));
  s = s.replace(/[^\d+]/g, '');
  if (s.startsWith('+')) s = s.slice(1);
  if (s.startsWith('00')) s = s.slice(2);
  if (/^09\d{9}$/.test(s)) s = '98' + s.slice(1);
  else if (/^9\d{9}$/.test(s)) s = '98' + s;
  return s;
}

function secretKeyFor(formName, field) {
  if (field === 'apiKey') return 'llm.apiKey';
  if (field === 'token') return formName === 'jira' ? 'jira.token' : formName === 'gitlab' ? 'gitlab.token' : formName === 'github' ? 'github.token' : null;
  return null;
}

// ---------- actions ----------

async function handleAction(act, el) {
  const id = el.dataset.id;
  switch (act) {
    case 'sync-all': {
      const results = await Promise.all([api.syncJira(), api.syncGitlab(), api.syncGithub()]);
      const errs = results.filter((r) => r && r.ok === false && r.error);
      const done = results.filter((r) => r && r.ok).length;
      if (errs.length) toast(errs[0].error, 'err');
      else if (done) toast('Synced', 'ok');
      break;
    }
    case 'sync-jira': {
      const r = await api.syncJira();
      if (r.ok) toast(r.changes ? `Jira synced · ${r.changes} status change${r.changes === 1 ? '' : 's'}` : 'Jira synced', 'ok');
      else toast(r.error || 'Jira sync failed', 'err');
      break;
    }
    case 'sync-gitlab': {
      const r = await api.syncGitlab();
      if (r.ok) toast('GitLab synced', 'ok');
      else toast(r.error || 'GitLab sync failed', 'err');
      break;
    }
    case 'sync-github': {
      const r = await api.syncGithub();
      if (r.ok) toast('GitHub synced', 'ok');
      else toast(r.error || 'GitHub sync failed', 'err');
      break;
    }
    case 'sync-reviews': {
      el.disabled = true;
      const configured = configuredForges();
      if (!configured.length) {
        el.disabled = false;
        toast('Connect GitLab or GitHub first', 'err');
        break;
      }
      const calls = { gitlab: api.syncGitlab, github: api.syncGithub };
      const results = await Promise.all(configured.map((f) => calls[f.id]()));
      el.disabled = false;
      const errs = results.filter((r) => !r.ok);
      if (errs.length) toast(errs[0].error || 'Sync failed', 'err');
      else toast(`Synced ${configured.map((f) => f.label).join(' & ')}`, 'ok');
      break;
    }
    case 'refresh-brief': {
      el.disabled = true;
      const r = await api.refreshBrief();
      if (r.ok) toast('Brief updated', 'ok');
      else toast(r.error || 'Could not generate brief', 'err');
      break;
    }
    case 'test': {
      const form = el.closest('form');
      const card = el.closest('.set-card');
      const out = card?.querySelector('.test-result');
      if (form) {
        const ok = await saveForm(form, { silent: true });
        if (!ok) {
          if (out) {
            out.className = 'test-result err';
            out.textContent = 'Save failed';
          }
          return;
        }
      }
      if (out) {
        out.className = 'test-result';
        out.textContent = 'Testing…';
      }
      el.disabled = true;
      const r = await api.test(el.dataset.target);
      el.disabled = false;
      if (out) {
        out.className = `test-result ${r.ok ? 'ok' : 'err'}`;
        out.textContent = r.message || (r.ok ? 'OK' : 'Failed');
      }
      toast(r.message || (r.ok ? 'Connection OK' : 'Failed'), r.ok ? 'ok' : 'err');
      break;
    }
    case 'clear-secret': {
      const key = el.dataset.key;
      const res = await api.saveSettings({ patch: {}, secrets: { [key]: null } });
      if (res.ok) {
        S = res.state;
        updateSettingsLive(true);
        renderChrome();
        toast('Cleared', 'ok');
      }
      break;
    }
    case 'toggle-task': {
      const t = S.tasks.find((x) => x.id === id);
      if (!t) break;
      await api.updateTask(id, { status: t.status === 'done' ? 'open' : 'done' });
      break;
    }
    case 'task-done':
      await api.updateTask(id, { status: 'done' });
      break;
    case 'task-dismiss':
      await api.updateTask(id, { status: 'dismissed' });
      break;
    case 'task-reopen':
      await api.updateTask(id, { status: 'open' });
      break;
    case 'task-delete':
      await api.deleteTask(id);
      break;
    case 'task-create-jira': {
      el.disabled = true;
      const r = await api.createJiraFromTask(id);
      if (r.ok) toast(`Created ${r.key} in Jira`, 'ok');
      else {
        el.disabled = false;
        toast(r.error || 'Could not create Jira issue', 'err');
      }
      break;
    }
    case 'process-chats': {
      el.disabled = true;
      const r = await api.processChats();
      if (!r.ok) toast(r.error || 'Extraction failed', 'err');
      else if (r.skipped) toast(r.reason || 'Nothing to process', '');
      else toast(`Extracted ${r.totalTasks || 0} task${(r.totalTasks || 0) === 1 ? '' : 's'}${r.totalMemory ? ` · ${r.totalMemory} memory update${r.totalMemory === 1 ? '' : 's'}` : ''}`, 'ok');
      break;
    }
    case 'sync-chats': {
      el.disabled = true;
      const rs = [];
      if (S.services.telegram.status === 'connected') rs.push(await api.telegramBackfill());
      if (S.services.rubika.status === 'connected') rs.push(await api.rubikaBackfill());
      el.disabled = false;
      if (!rs.length) return toast('Connect Telegram or Rubika first', 'err');
      const errs = rs.filter((r) => !r.ok);
      if (errs.length) toast(errs[0].error || 'Could not read chats', 'err');
      else toast('Recent chats re-read', 'ok');
      break;
    }
    case 'mark-read':
      await api.markActivityRead();
      break;
    case 'test-notify': {
      const out = $('#notify-test-result');
      if (out) {
        out.className = 'test-result';
        out.textContent = 'Sending…';
      }
      const r = await api.testNotification();
      if (out) {
        out.className = `test-result ${r.ok ? 'ok' : 'err'}`;
        out.textContent = r.ok ? r.message || 'Sent' : r.error || 'Failed';
      }
      break;
    }
    case 'open-notif-settings':
      await api.openNotifSettings();
      break;
    case 'pin-issue': {
      const key = el.dataset.key;
      const pin = !isPinned(key);
      const r = await api.pinJira(key, pin);
      if (!r || !r.ok) return toast((r && r.error) || 'Could not update the Task board', 'err');
      toast(pin ? `${key} pinned to Task board` : `${key} removed from Task board`, 'ok');
      if (ui.drawerKey === key) openIssue(key);
      break;
    }
    case 'mem-add': {
      const input = $('#mem-input');
      const text = input?.value.trim();
      if (!text) break;
      const r = await api.addMemory(text);
      if (input) input.value = '';
      if (r && r.ok === false) toast('Already remembered', '');
      break;
    }
    case 'mem-del':
      await api.deleteMemory(id);
      break;
    case 'clear-assistant':
      await api.clearAssistant();
      ui.assistantError = null;
      break;
    case 'drawer-close':
      closeDrawer();
      break;
    case 'new-issue':
      await openCreateIssueModal();
      break;
    case 'close-create-modal':
      closeCreateIssueModal();
      break;
    case 'ci-another':
      await openCreateIssueModal();
      break;
    case 'add-comment': {
      const box = $('#drawer-comment');
      const key = el.dataset.key;
      const body = box?.value.trim();
      if (!body) return toast('Write a comment first', '');
      el.disabled = true;
      const r = await api.jiraComment(key, body);
      el.disabled = false;
      if (r.ok) {
        toast('Comment added', 'ok');
        if (ui.drawerKey === key) openIssue(key);
      } else toast(r.error || 'Could not add comment', 'err');
      break;
    }
    // ---- Telegram ----
    case 'tg-login': {
      const form = $('form[data-form="telegram"]');
      const phone = form?.elements.phone?.value.trim() || S.settings.telegram.phone;
      if (!S.services.telegram.configured) return toast('Enter API ID and API Hash first, then Save', 'err');
      if (!phone) return toast('Enter your phone number first', 'err');
      el.disabled = true;
      const r = await api.telegramLogin(phone);
      el.disabled = false;
      if (r && r.error && r.status === 'error') toast(r.error, 'err');
      break;
    }
    case 'tg-code': {
      const code = $('#tg-code')?.value.trim();
      if (!code) return toast('Enter the code', 'err');
      el.disabled = true;
      const r = await api.telegramCode(code);
      el.disabled = false;
      if (r && r.error) toast(r.error, 'err');
      else if (r && r.status === 'connected') toast('Telegram connected', 'ok');
      break;
    }
    case 'tg-pass': {
      const pw = $('#tg-pass')?.value;
      if (!pw) return toast('Enter your password', 'err');
      el.disabled = true;
      const r = await api.telegramPassword(pw);
      el.disabled = false;
      if (r && r.error) toast(r.error, 'err');
      else if (r && r.status === 'connected') toast('Telegram connected', 'ok');
      break;
    }
    case 'tg-logout': {
      await api.telegramLogout();
      toast('Telegram logged out', 'ok');
      break;
    }
    case 'tg-chats-all': {
      ui.tgSelected = new Set((ui.tgChats || []).map((c) => String(c.id)));
      // apply to every checkbox (search may hide some rows)
      $$('#tg-chat-list [data-tg-chat]').forEach((cb) => {
        cb.checked = true;
      });
      updateTgChatsFooter();
      break;
    }
    case 'tg-chats-none': {
      ui.tgSelected = new Set();
      $$('#tg-chat-list [data-tg-chat]').forEach((cb) => {
        cb.checked = false;
      });
      updateTgChatsFooter();
      break;
    }
    case 'tg-chats-reload': {
      ui.tgChats = null;
      ui.tgChatsAt = 0;
      ui.tgChatsError = '';
      ui.tgChatsLoading = false;
      renderTgChats();
      break;
    }
    case 'tg-chats-save': {
      const byId = new Map((ui.tgChats || []).map((c) => [String(c.id), c]));
      const savedTitles = new Map((S.settings.telegram.monitoredChats || []).map((c) => [String(c.id), c.title]));
      const sel = [...(ui.tgSelected || new Set())];
      const monitoredChats = sel.map((id) => ({ id, title: byId.get(id)?.title || savedTitles.get(id) || id }));
      const res = await api.saveSettings({ patch: { telegram: { monitoredChats } }, secrets: {} });
      if (!res.ok) return toast(res.error || 'Save failed', 'err');
      S = res.state;
      toast(monitoredChats.length ? `Saved — only ${monitoredChats.length} selected chat${monitoredChats.length === 1 ? '' : 's'} will be read` : 'Saved — reading all chats', 'ok');
      updateTgChatsFooter();
      // Immediately pull messages from the selected chats.
      if (monitoredChats.length) {
        const r = await api.telegramBackfill();
        if (r && r.ok) toast(`Read ${r.added ?? 0} new message${r.added === 1 ? '' : 's'} from ${r.chats ?? 0} chat${r.chats === 1 ? '' : 's'}`, 'ok');
        else if (r && r.error) toast(r.error, 'err');
      }
      break;
    }
    // ---- Rubika ----
    case 'rb-login': {
      const form = $('form[data-form="rubika"]');
      const phone = form?.elements.phone?.value.trim() || S.settings.rubika.phone;
      if (!phone) return toast('Enter your Rubika phone number first', 'err');
      el.disabled = true;
      const r = await api.rubikaLogin(phone);
      el.disabled = false;
      if (r) {
        if (r.hint) ui.rubikaHint = r.hint;
        if (r.status === 'error' || r.error) toast(r.error || 'Rubika error', 'err');
        updateSettingsLive(true);
      }
      break;
    }
    case 'rb-pass': {
      const pass = $('#rb-pass')?.value;
      const form = $('form[data-form="rubika"]');
      const phone = form?.elements.phone?.value.trim() || S.settings.rubika.phone;
      if (!pass) return toast('Enter the two-step password', 'err');
      el.disabled = true;
      const r = await api.rubikaLogin(phone, pass);
      el.disabled = false;
      if (r) {
        if (r.status === 'error' || r.error) toast(r.error || 'Rubika error', 'err');
        updateSettingsLive(true);
      }
      break;
    }
    case 'rb-code': {
      const code = $('#rb-code')?.value.trim();
      if (!code) return toast('Enter the code', 'err');
      el.disabled = true;
      const r = await api.rubikaCode(code);
      el.disabled = false;
      if (r && (r.status === 'error' || r.error)) toast(r.error || 'Rubika error', 'err');
      else if (r && r.status === 'connected') {
        ui.rubikaHint = '';
        toast('Rubika connected', 'ok');
      }
      updateSettingsLive(true);
      break;
    }
    case 'rb-logout': {
      await api.rubikaLogout();
      toast('Rubika logged out', 'ok');
      break;
    }
    default:
      break;
  }
}

// ---------- view lifecycle ----------

function afterView() {
  // board search
  const bs = $('#board-search');
  if (bs) {
    bs.addEventListener('input', () => {
      ui.boardSearch = bs.value;
      renderBoardCols();
    });
  }
  const ms = $('#mr-search');
  if (ms) {
    ms.addEventListener('input', () => {
      ui.mrSearch = ms.value;
      renderMrList();
    });
  }
  if (view === 'assistant') bindAssistant();
  if (view === 'settings') ui.lastLoginSig = loginSig();
}

function renderView() {
  renderChrome();
  renderAlerts();
  const root = $('#view');
  switch (view) {
    case 'overview':
      root.innerHTML = viewOverview();
      break;
    case 'tasks':
      root.innerHTML = viewTasks();
      renderTaskBoard();
      break;
    case 'board':
      root.innerHTML = viewBoard();
      renderBoardCols();
      break;
    case 'mrs':
      root.innerHTML = viewMrs();
      renderMrList();
      break;
    case 'inbox':
      root.innerHTML = viewInbox();
      break;
    case 'assistant':
      root.innerHTML = viewAssistant();
      break;
    case 'activity':
      root.innerHTML = viewActivity();
      break;
    case 'settings':
      renderSettings();
      break;
    default:
      root.innerHTML = viewOverview();
  }
  afterView();
}

function refreshLive() {
  if (!S) return;
  renderChrome();
  renderAlerts();
  switch (view) {
    case 'overview': {
      const mem = $('#mem-input');
      const hadFocus = document.activeElement === mem;
      const memVal = mem ? mem.value : '';
      $('#view').innerHTML = viewOverview();
      if (hadFocus) {
        const el = $('#mem-input');
        if (el) {
          el.value = memVal;
          el.focus();
        }
      }
      break;
    }
    case 'tasks': {
      const sub = $('#tb-sub');
      if (sub) sub.textContent = tbSub();
      renderTaskBoard();
      break;
    }
    case 'board': {
      const sub = $('#board-sub');
      if (sub) sub.textContent = boardSub();
      renderBoardCols();
      break;
    }
    case 'mrs': {
      const sub = $('#mrs-sub');
      if (sub) sub.textContent = configuredForges().length ? mrsSub() : 'GitLab and GitHub are not configured';
      renderMrList();
      break;
    }
    case 'inbox':
      $('#view').innerHTML = viewInbox();
      break;
    case 'assistant':
      if (!ui.streaming) renderAssistantMessages();
      break;
    case 'activity':
      $('#view').innerHTML = viewActivity();
      break;
    case 'settings':
      updateSettingsLive();
      break;
    default:
      break;
  }
}

function navigate(v) {
  if (!['overview', 'tasks', 'board', 'mrs', 'inbox', 'assistant', 'activity', 'settings'].includes(v)) v = 'overview';
  if (ui.createModal) closeCreateIssueModal();
  view = v;
  $$('#nav .nav-item, .settings-link').forEach((b) => b.classList.toggle('active', b.dataset.view === v));
  renderView();
  $('#main').scrollTop = 0;
}

// ---------- global listeners ----------

document.addEventListener('click', async (e) => {
  const t = e.target;
  if (!(t instanceof Element)) return;

  const navBtn = t.closest('.nav-item');
  if (navBtn && navBtn.dataset.view) return navigate(navBtn.dataset.view);

  const navEl = t.closest('[data-nav]');
  if (navEl) return navigate(navEl.dataset.nav);

  const openEl = t.closest('[data-open]');
  if (openEl) {
    e.preventDefault();
    const url = openEl.dataset.open;
    if (url) api.openExternal(url);
    return;
  }

  const suggestEl = t.closest('[data-suggest]');
  if (suggestEl) return sendAssistant(suggestEl.dataset.suggest);

  const tabEl = t.closest('[data-mrtab]');
  if (tabEl) {
    ui.mrTab = tabEl.dataset.mrtab;
    renderMrList();
    return;
  }

  const provBtn = t.closest('[data-mrprovider]');
  if (provBtn) {
    ui.mrProvider = provBtn.dataset.mrprovider;
    renderMrList();
    return;
  }

  const inboxSeg = t.closest('[data-inboxfilter]');
  if (inboxSeg) {
    ui.inboxFilter = inboxSeg.dataset.inboxfilter;
    $('#view').innerHTML = viewInbox();
    return;
  }

  const inboxSrc = t.closest('[data-inboxsource]');
  if (inboxSrc) {
    ui.inboxSource = inboxSrc.dataset.inboxsource;
    $('#view').innerHTML = viewInbox();
    return;
  }

  const actFilter = t.closest('[data-actfilter]');
  if (actFilter) {
    ui.activityFilter = actFilter.dataset.actfilter;
    $('#view').innerHTML = viewActivity();
    return;
  }

  const actEl = t.closest('[data-act]');
  if (actEl) {
    e.preventDefault();
    try {
      await handleAction(actEl.dataset.act, actEl);
    } catch (err) {
      toast(err.message || String(err), 'err');
    }
    return;
  }

  const issueEl = t.closest('[data-issue]');
  if (issueEl) return openIssue(issueEl.dataset.issue);
});

document.addEventListener('submit', async (e) => {
  if (!(e.target instanceof Element)) return;
  if (e.target.id === 'create-issue-form') {
    e.preventDefault();
    try {
      await submitCreateIssue(e.target);
    } catch (err) {
      toast(err.message || String(err), 'err');
    }
    return;
  }
  const form = e.target.closest('form[data-form]');
  if (!form) return;
  e.preventDefault();
  try {
    await saveForm(form);
  } catch (err) {
    toast(err.message || String(err), 'err');
  }
});

document.addEventListener('change', async (e) => {
  const t = e.target;
  if (!(t instanceof Element)) return;
  const chatCb = t.closest('[data-tg-chat]');
  if (chatCb) {
    if (!ui.tgSelected) ui.tgSelected = new Set();
    const id = chatCb.dataset.tgChat;
    if (chatCb.checked) ui.tgSelected.add(id);
    else ui.tgSelected.delete(id);
    updateTgChatsFooter();
    return;
  }
  if (t.id === 'ci-project') {
    refreshCreateMetaForProject(t.value);
    return;
  }
  if (t.id === 'drawer-transition' && t.value) {
    const key = t.dataset.key;
    t.disabled = true;
    const r = await api.jiraTransition(key, t.value);
    if (r.ok) {
      toast(`${key} transitioned`, 'ok');
      if (ui.drawerKey === key) openIssue(key);
    } else {
      t.disabled = false;
      toast(r.error || 'Transition failed', 'err');
    }
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && ui.createModal) {
    closeCreateIssueModal();
    return;
  }
  if (e.key === 'Escape' && ui.drawerKey) closeDrawer();
  if (e.key === 'Enter' && e.target instanceof Element && e.target.id === 'mem-input') {
    $('#view')?.querySelector('[data-act="mem-add"]')?.click();
  }
  if (e.key === 'Enter' && e.target instanceof Element && e.target.id === 'tg-code') {
    $('#tg-box')?.querySelector('[data-act="tg-code"]')?.click();
  }
  if (e.key === 'Enter' && e.target instanceof Element && e.target.id === 'rb-code') {
    $('#rb-box')?.querySelector('[data-act="rb-code"]')?.click();
  }
  if (e.key === 'Enter' && e.target instanceof Element && e.target.id === 'tg-pass') {
    $('#tg-box')?.querySelector('[data-act="tg-pass"]')?.click();
  }
  if (e.key === 'Enter' && e.target instanceof Element && e.target.id === 'rb-pass') {
    $('#rb-box')?.querySelector('[data-act="rb-pass"]')?.click();
  }
});

// drag & drop between Jira status columns
document.addEventListener('dragstart', (e) => {
  if (!(e.target instanceof Element) || !e.dataTransfer) return;
  const tcard = e.target.closest('.tcard');
  if (tcard) {
    e.dataTransfer.setData('text/plain', `tcard|${tcard.dataset.kind}|${tcard.dataset.id}`);
    e.dataTransfer.effectAllowed = 'move';
    tcard.classList.add('dragging');
    return;
  }
  const card = e.target.closest('.issue-card');
  if (!card) return;
  e.dataTransfer.setData('text/plain', card.dataset.key || '');
  e.dataTransfer.effectAllowed = 'move';
  card.classList.add('dragging');
});
document.addEventListener('dragend', (e) => {
  if (!(e.target instanceof Element)) return;
  e.target.closest('.issue-card')?.classList.remove('dragging');
  e.target.closest('.tcard')?.classList.remove('dragging');
  $$('.col.drag-over, .tcol.drag-over').forEach((c) => c.classList.remove('drag-over'));
});
document.addEventListener('dragover', (e) => {
  const zone = e.target instanceof Element ? e.target.closest('.col, .tcol') : null;
  if (!zone) return;
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
  if (!zone.classList.contains('drag-over')) {
    $$('.col.drag-over, .tcol.drag-over').forEach((c) => c.classList.remove('drag-over'));
    zone.classList.add('drag-over');
  }
});
document.addEventListener('drop', async (e) => {
  const zone = e.target instanceof Element ? e.target.closest('.col, .tcol') : null;
  if (!zone) return;
  e.preventDefault();
  zone.classList.remove('drag-over');
  const data = e.dataTransfer?.getData('text/plain') || '';
  if (!data) return;
  try {
    if (zone.classList.contains('tcol')) {
      // Unified Task board column drop
      if (data.startsWith('tcard|')) {
        const [, kind, id] = data.split('|');
        const target = zone.dataset.col; // todo | doing | done
        if (kind === 'task') {
          const status = target === 'todo' ? 'open' : target === 'done' ? 'done' : 'doing';
          const task = (S.tasks || []).find((x) => x.id === id);
          if (task && task.status !== status) await api.updateTask(id, { status });
        } else if (kind === 'jira') {
          await moveJiraToColumn(id, target);
        }
      }
      return;
    }
    await moveIssueToStatus(data, zone.dataset.status);
  } catch (err) {
    toast(err.message || String(err), 'err');
  }
});

// ---------- boot ----------

async function init() {
  $$('[data-ico]').forEach((el) => {
    el.innerHTML = svg(el.dataset.ico);
  });
  $('#brand-mark').innerHTML = svg('diamond');

  S = await api.getState();
  try {
    ui.appInfo = await api.appInfo();
  } catch {}

  api.onState((snap) => {
    S = snap;
    refreshLive();
  });

  api.onAssistantDelta(({ requestId, delta }) => {
    if (!ui.streaming || ui.streaming.requestId !== requestId) return;
    ui.streaming.text += delta;
    renderStreamingBubble();
  });

  api.onAssistantTool(({ requestId, phase, label }) => {
    if (!ui.streaming || ui.streaming.requestId !== requestId) return;
    if (phase === 'start') ui.streaming.tool = label ? `${label}…` : 'Working…';
    else ui.streaming.tool = null;
    renderStreamingBubble();
  });

  api.onAssistantDone(({ requestId, error }) => {
    if (!ui.streaming || ui.streaming.requestId !== requestId) return;
    ui.streaming = null;
    if (error) ui.assistantError = error;
    if (view === 'assistant') renderAssistantMessages();
  });

  api.onNavigate((v) => navigate(v));

  api.onSound(() => playChime());

  $('#btn-sync-all').addEventListener('click', () => handleAction('sync-all', $('#btn-sync-all')));

  navigate('overview');

  // keep relative timestamps fresh without disturbing focused inputs
  setInterval(() => {
    const a = document.activeElement;
    if (a && ['INPUT', 'TEXTAREA'].includes(a.tagName)) return;
    if (ui.streaming || ui.drawerKey) return;
    if (['overview', 'board', 'mrs', 'inbox', 'activity'].includes(view)) refreshLive();
  }, 60000);
}

init().catch((err) => {
  console.error('[renderer] init failed', err);
  document.body.innerHTML = `<div style="padding:40px;color:#fca5a5;font-family:system-ui">Failed to start: ${esc(err.message || err)}</div>`;
});
