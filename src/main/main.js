'use strict';

const { app, BrowserWindow, ipcMain, shell, Notification, Menu, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { execFile } = require('node:child_process');

// Let the renderer play notification sounds without requiring a prior click.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const { Store } = require('./store');
const { JiraService } = require('./services/jira');
const { GitlabService } = require('./services/gitlab');
const { GithubService } = require('./services/github');
const { LLMService } = require('./services/llm');
const { Brain } = require('./services/brain');
const { TelegramService } = require('./services/telegram');
const { RubikaService } = require('./services/rubika');

let mainWindow = null;
let store = null;
let jira = null;
let gitlab = null;
let github = null;
let forges = [];
let llm = null;
let brain = null;
let telegram = null;
let rubika = null;

let broadcastTimer = null;
let chatTimer = null;
let tickTimer = null;
let asking = false;

const AUTO_BRIEF_INTERVAL_MS = 3 * 3600 * 1000;
const MIN_POLL_MS = 60 * 1000;

// ---------- snapshot ----------

function sanitizeSettings() {
  const s = store.settings;
  return {
    jira: { ...s.jira, tokenSet: store.hasSecret('jira.token') },
    gitlab: { ...s.gitlab, tokenSet: store.hasSecret('gitlab.token') },
    github: { ...s.github, tokenSet: store.hasSecret('github.token') },
    llm: { ...s.llm, apiKeySet: store.hasSecret('llm.apiKey') },
    telegram: { ...s.telegram, sessionSet: store.hasSecret('telegram.session') },
    rubika: { ...s.rubika, sessionSet: store.hasSecret('rubika.session') },
    general: { ...s.general },
  };
}

function buildSnapshot() {
  const d = store.data;
  const chats = d.chatMessages;
  return {
    now: Date.now(),
    settings: sanitizeSettings(),
    services: {
      jira: { configured: jira.configured, busy: jira.busy, ...(d.cache.jira || {}) },
      gitlab: { configured: gitlab.configured, busy: gitlab.busy, ...(d.cache.gitlab || {}) },
      github: { configured: github.configured, busy: github.busy, ...(d.cache.github || {}) },
      telegram: telegram.snapshot(),
      rubika: rubika.snapshot(),
      llm: { configured: llm.configured, model: store.settings.llm.model, baseUrl: store.settings.llm.baseUrl },
      brain: {
        processing: brain.processingChats,
        briefing: brain.briefingBusy,
        lastChatProcessAt: d.meta.lastChatProcessAt || null,
        lastChatError: d.meta.lastChatError || null,
      },
    },
    tasks: d.tasks,
    pinnedJira: d.pinnedJira || [],
    memory: d.memory,
    activity: d.activity.slice(0, 250),
    brief: d.brief,
    assistant: d.assistant,
    chats: {
      total: chats.length,
      unprocessed: chats.filter((m) => !m.processed).length,
      telegram: chats.filter((m) => m.source === 'telegram').length,
      rubika: chats.filter((m) => m.source === 'rubika').length,
      recent: chats.slice(-120),
    },
  };
}

function broadcast() {
  if (broadcastTimer) return;
  broadcastTimer = setTimeout(() => {
    broadcastTimer = null;
    if (!mainWindow || mainWindow.isDestroyed()) return;
    try {
      mainWindow.webContents.send('state:update', buildSnapshot());
    } catch (err) {
      console.error('[broadcast]', err.message);
    }
  }, 120);
}

function broadcastNow() {
  if (broadcastTimer) {
    clearTimeout(broadcastTimer);
    broadcastTimer = null;
  }
  broadcast();
}

// macOS refuses notifications from the unsigned dev Electron binary (UNErrorDomain 1).
// Script Notifications via osascript still work there, so use them as a fallback.
function isPackagedRun() {
  return app.isPackaged || app.getAppPath().includes('.app/Contents/Resources/app');
}

function osascriptNotify(title, body) {
  if (process.platform !== 'darwin') return false;
  const q = (v) => String(v ?? '').replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n]+/g, ' ').slice(0, 240);
  try {
    execFile('osascript', ['-e', `display notification "${q(body)}" with title "${q(title)}"`], (err) => {
      if (err) console.warn('[notify] osascript fallback failed:', err.message);
    });
    return true;
  } catch {
    return false;
  }
}

function playNotificationSound() {
  if (store.settings.general.notificationsSound === false) return;
  try {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('notify:sound');
      return;
    }
  } catch {}
  try {
    shell.beep();
  } catch {}
}

function showNotification(title, body, view) {
  const t = String(title || 'MyBoard');
  const b = String(body || '').slice(0, 240);
  // We play our own chime (works in dev and packaged builds), so silence the OS one.
  playNotificationSound();
  if (!Notification.isSupported()) {
    if (!osascriptNotify(t, b)) console.warn('[notify] notifications are not supported on this system');
    return;
  }
  try {
    const n = new Notification({ title: t, body: b, silent: true });
    n.on('click', () => {
      if (mainWindow) {
        mainWindow.show();
        mainWindow.focus();
        mainWindow.webContents.send('app:navigate', view || 'overview');
      }
    });
    n.on('show', () => console.log('[notify] shown:', t));
    n.on('failed', (_e, err) => {
      console.warn('[notify] native notification rejected, using Script Notifications fallback:', err || '');
      osascriptNotify(t, b);
    });
    n.show();
  } catch (err) {
    console.warn('[notify] native notification failed, using fallback:', err.message);
    osascriptNotify(t, b);
  }
}

function notify(title, body, view) {
  if (!store.settings.general.notifications) return;
  showNotification(title, body, view);
}

// ---------- chat ingestion ----------

async function onMessages(records, opts = {}) {
  const added = store.addChatMessages(records);
  if (added > 0) {
    // Messages written in "Saved Messages" (Telegram/Rubika) become tasks on the board directly.
    const newSaved = [];
    for (const rec of records || []) {
      if (rec && rec.saved && rec.text) {
        const task = brain.addTaskFromSavedMessage(rec);
        if (task) newSaved.push(task);
      }
    }
    if (newSaved.length) {
      const last = newSaved[0];
      store.pushActivity({
        source: 'chats',
        type: 'saved_task',
        title: `Task added from Saved Messages: ${last.title}`,
        body: `${last.source === 'telegram' ? 'Telegram' : 'Rubika'} · Saved Messages`,
      });
      notify('MyBoard · Task added to your board', last.title, 'tasks');
    }
    broadcast();
    if (store.data.chatMessages.some((m) => !m.processed)) {
      scheduleChatProcessing(opts.backfill ? 4000 : 45000);
    }
  }
  return added;
}

function scheduleChatProcessing(delayMs) {
  if (chatTimer) clearTimeout(chatTimer);
  chatTimer = setTimeout(async () => {
    chatTimer = null;
    if (!llm.configured || brain.processingChats) return;
    const pending = store.data.chatMessages.some((m) => !m.processed);
    if (!pending) return;
    try {
      const res = await brain.processChats();
      if (res && (res.totalTasks > 0 || res.totalMemory > 0)) {
        store.pushActivity({
          source: 'chats',
          type: 'tasks_extracted',
          title: `${res.totalTasks} new task${res.totalTasks === 1 ? '' : 's'} extracted from chats`,
          body: res.totalMemory ? `${res.totalMemory} memory update${res.totalMemory === 1 ? '' : 's'}` : '',
        });
        if (res.totalTasks > 0) {
          const high = store.data.tasks.filter((t) => (t.status === 'open' || t.status === 'doing') && t.priority === 'high').length;
          notify('MyBoard · New tasks from chats', `${res.totalTasks} new task${res.totalTasks === 1 ? '' : 's'} extracted${high ? ` · ${high} high priority open` : ''}`, 'inbox');
        }
      }
      broadcastNow();
    } catch (err) {
      console.warn('[chats] processing failed:', err.message);
      broadcastNow();
    }
  }, delayMs);
}

// ---------- polling ----------

async function syncNow(which) {
  try {
    if (which === 'jira') {
      if (!jira.configured) return { ok: false, error: 'Jira is not configured' };
      const res = await jira.sync();
      broadcastNow();
      return { ok: true, ...(res?.skipped ? { skipped: true } : { count: res.issues?.length, changes: res.changes?.length || 0 }) };
    }
    const forge = forges.find((f) => f.id === which);
    if (forge) {
      if (!forge.configured) return { ok: false, error: `${forge.label} is not configured` };
      const res = await forge.sync();
      broadcastNow();
      return { ok: true, ...(res?.skipped ? { skipped: true } : { count: res.items?.length }) };
    }
  } catch (err) {
    broadcastNow();
    return { ok: false, error: err.message };
  }
  return { ok: false, error: 'Unknown target' };
}

async function createJiraIssue(payload, activity = {}) {
  const issue = await jira.createIssue(payload || {});
  store.pushActivity({
    source: 'jira',
    type: 'jira_created',
    title: activity.title || `Created ${issue.key}`,
    body: activity.body !== undefined ? activity.body : payload?.summary || '',
    link: issue.url,
  });
  broadcast();
  setTimeout(() => syncNow('jira'), 1200);
  return issue;
}

function tick() {
  const now = Date.now();
  const pollMs = Math.max(MIN_POLL_MS, (Number(store.settings.general.pollMinutes) || 3) * 60000);

  if (jira.configured && !jira.busy) {
    const last = store.data.cache.jira?.syncedAt || 0;
    if (now - last >= pollMs) syncNow('jira');
  }
  for (const forge of forges) {
    if (forge.configured && !forge.busy) {
      const last = store.data.cache[forge.id]?.syncedAt || 0;
      if (now - last >= pollMs) syncNow(forge.id);
    }
  }
  const anyWorkSynced = Boolean(store.data.cache.jira?.syncedAt || forges.some((f) => store.data.cache[f.id]?.syncedAt));
  if (
    store.settings.general.autoBrief &&
    llm.configured &&
    !brain.briefingBusy &&
    !brain.processingChats &&
    anyWorkSynced &&
    (!store.data.brief || now - store.data.brief.ts >= AUTO_BRIEF_INTERVAL_MS)
  ) {
    brain
      .briefing()
      .then(() => broadcast())
      .catch((err) => console.warn('[brief] auto failed:', err.message));
  }
}

// ---------- settings apply ----------

const SECRET_KEYS_ALLOWED = ['jira.token', 'gitlab.token', 'github.token', 'llm.apiKey'];

function applySettingsChange(prev) {
  const s = store.settings;
  const tgChanged = JSON.stringify(prev.telegram) !== JSON.stringify(s.telegram);
  const rbChanged = JSON.stringify(prev.rubika) !== JSON.stringify(s.rubika);
  if (tgChanged) {
    if (prev.telegram.apiId !== s.telegram.apiId || prev.telegram.apiHash !== s.telegram.apiHash) {
      telegram.resetForNewCredentials();
    }
    if (s.telegram.enabled) telegram.init().catch((err) => console.warn('[telegram] init:', err.message));
    else telegram.stop();
  }
  if (rbChanged) {
    if (s.rubika.enabled) rubika.init().catch((err) => console.warn('[rubika] init:', err.message));
    else rubika.stop();
  }
  if (jira.configured && !jira.busy) syncNow('jira');
  for (const forge of forges) {
    if (forge.configured && !forge.busy) syncNow(forge.id);
  }
}

function saveSettings(payload) {
  const prev = JSON.parse(JSON.stringify(store.settings));
  const patch = payload?.patch || {};
  // Only keep known sections so the renderer cannot inject arbitrary structure.
  const allowed = ['jira', 'gitlab', 'github', 'telegram', 'rubika', 'llm', 'general'];
  const clean = {};
  for (const key of allowed) {
    if (patch[key] && typeof patch[key] === 'object') clean[key] = patch[key];
  }
  if (clean.general?.pollMinutes !== undefined) {
    clean.general.pollMinutes = Math.max(1, Math.min(60, Number(clean.general.pollMinutes) || 3));
  }
  if (clean.telegram && clean.telegram.monitoredChats !== undefined) {
    const list = Array.isArray(clean.telegram.monitoredChats) ? clean.telegram.monitoredChats : [];
    const seen = new Set();
    clean.telegram.monitoredChats = [];
    for (const c of list) {
      if (!c || c.id === undefined || c.id === null) continue;
      const id = String(c.id);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      clean.telegram.monitoredChats.push({ id, title: String(c.title || '').slice(0, 160) });
      if (clean.telegram.monitoredChats.length >= 200) break;
    }
  }
  store.updateSettings(clean);

  // When Telegram monitoring is limited to selected chats, drop already-stored messages
  // from the other chats so the AI never looks at anything outside the selection.
  const tgSel = store.settings.telegram.monitoredChats;
  if (Array.isArray(tgSel) && tgSel.length) {
    const allowed = new Set(tgSel.map((c) => String(c.id)));
    const before = store.data.chatMessages.length;
    store.data.chatMessages = store.data.chatMessages.filter((m) => m.source !== 'telegram' || allowed.has(String(m.chatId)));
    if (store.data.chatMessages.length !== before) store.save();
  }

  const secrets = payload?.secrets || {};
  for (const [key, value] of Object.entries(secrets)) {
    if (!SECRET_KEYS_ALLOWED.includes(key)) continue;
    if (value === null) store.setSecret(key, '');
    else if (typeof value === 'string' && value.trim() !== '') store.setSecret(key, value.trim());
  }
  store.saveNow();
  applySettingsChange(prev);
  broadcastNow();
  return buildSnapshot();
}

// ---------- ipc ----------

function registerIpc() {
  ipcMain.handle('state:get', () => buildSnapshot());

  ipcMain.handle('settings:save', (_e, payload) => {
    try {
      return { ok: true, state: saveSettings(payload) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('settings:test', async (_e, target) => {
    try {
      if (target === 'jira') {
        const me = await jira.test();
        return { ok: true, message: `Connected as ${me.name}` };
      }
      const forge = forges.find((f) => f.id === target);
      if (forge) {
        const me = await forge.test();
        return { ok: true, message: `Connected as ${me.name} (@${me.username})` };
      }
      if (target === 'llm') {
        const res = await llm.test();
        return { ok: true, message: `Model responded: "${res.reply}"` };
      }
      return { ok: false, message: 'Unknown target' };
    } catch (err) {
      return { ok: false, message: err.message || String(err) };
    }
  });

  ipcMain.handle('jira:sync', () => syncNow('jira'));
  ipcMain.handle('gitlab:sync', () => syncNow('gitlab'));
  ipcMain.handle('github:sync', () => syncNow('github'));

  ipcMain.handle('jira:transitions', async (_e, key) => {
    try {
      return { ok: true, transitions: await jira.getTransitions(key) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('jira:transition', async (_e, { key, transitionId }) => {
    try {
      await jira.transition(key, transitionId);
      broadcast();
      setTimeout(() => syncNow('jira'), 700);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('jira:detail', async (_e, key) => {
    try {
      return { ok: true, detail: await jira.getDetail(key) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('jira:comment', async (_e, { key, body }) => {
    try {
      if (!String(body || '').trim()) return { ok: false, error: 'Comment is empty' };
      await jira.addComment(key, body);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('jira:create', async (_e, payload) => {
    try {
      const issue = await createJiraIssue(payload);
      return { ok: true, ...issue };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('jira:createMeta', async (_e, { projectKey } = {}) => {
    const defaults = {
      projectKey: store.settings.jira.projectKey || '',
      issueType: store.settings.jira.issueType || 'Task',
    };
    if (!jira.configured) {
      return { ok: false, error: 'Jira is not configured — add URL and token in Settings', ...defaults, projects: [], issueTypes: [], priorities: [] };
    }
    const project = String(projectKey || defaults.projectKey || '').trim();
    const [projectsRes, metaRes] = await Promise.allSettled([
      jira.listProjects(),
      project ? jira.getCreateMeta(project) : Promise.resolve({ issueTypes: [], priorities: [] }),
    ]);
    const projects = projectsRes.status === 'fulfilled' ? projectsRes.value : [];
    const meta = metaRes.status === 'fulfilled' ? metaRes.value : { issueTypes: [], priorities: [] };
    let issueTypes = meta.issueTypes || [];
    if (!issueTypes.length && project) issueTypes = [defaults.issueType];
    if (!issueTypes.length) issueTypes = [defaults.issueType];
    return {
      ok: true,
      projects,
      issueTypes,
      priorities: meta.priorities || [],
      defaults: { projectKey: project || projects[0]?.key || '', issueType: defaults.issueType },
    };
  });

  ipcMain.handle('telegram:login', async (_e, phone) => {
    try {
      return { ok: true, ...(await telegram.login(phone)) };
    } catch (err) {
      return { ok: false, status: 'error', error: err.message };
    }
  });
  ipcMain.handle('telegram:code', async (_e, code) => {
    try {
      return { ok: true, ...(await telegram.submitCode(code)) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });
  ipcMain.handle('telegram:password', async (_e, password) => {
    try {
      return { ok: true, ...(await telegram.submitPassword(password)) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });
  ipcMain.handle('telegram:logout', async () => {
    await telegram.logout();
    return { ok: true };
  });
  ipcMain.handle('telegram:chats', async () => {
    try {
      return { ok: true, chats: await telegram.listChats() };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });
  ipcMain.handle('telegram:backfill', async () => {
    try {
      const res = await telegram.backfill();
      return { ok: true, ...res };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('rubika:login', async (_e, { phone, passKey } = {}) => {
    try {
      return { ok: true, ...(await rubika.login(phone, passKey)) };
    } catch (err) {
      return { ok: false, status: 'error', error: err.message };
    }
  });
  ipcMain.handle('rubika:code', async (_e, code) => {
    try {
      return { ok: true, ...(await rubika.submitCode(code)) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });
  ipcMain.handle('rubika:logout', async () => {
    await rubika.logout();
    return { ok: true };
  });
  ipcMain.handle('rubika:backfill', async () => {
    try {
      const res = await rubika.backfill();
      return { ok: true, ...res };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('chats:process', async () => {
    try {
      if (!llm.configured) return { ok: false, error: 'AI is not configured — add an API key and model in Settings' };
      const res = await brain.processChats({ force: true });
      broadcastNow();
      return { ok: true, ...res };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('tasks:update', (_e, { id, patch } = {}) => {
    const task = store.data.tasks.find((t) => t.id === id);
    if (!task) return { ok: false, error: 'Task not found' };
    const p = patch || {};
    if (['open', 'doing', 'done', 'dismissed'].includes(p.status)) task.status = p.status;
    if (['high', 'medium', 'low'].includes(p.priority)) task.priority = p.priority;
    if (p.due !== undefined) task.due = p.due && /^\d{4}-\d{2}-\d{2}$/.test(p.due) ? p.due : null;
    if (typeof p.title === 'string' && p.title.trim()) task.title = p.title.trim().slice(0, 160);
    if (typeof p.detail === 'string') task.detail = p.detail.slice(0, 800);
    task.updatedAt = Date.now();
    store.save();
    broadcast();
    return { ok: true };
  });

  ipcMain.handle('board:pinJira', (_e, { key, pinned } = {}) => {
    const k = String(key || '').trim();
    if (!k) return { ok: false, error: 'Missing issue key' };
    const set = new Set(store.data.pinnedJira || []);
    if (pinned) set.add(k);
    else set.delete(k);
    store.data.pinnedJira = [...set];
    store.save();
    broadcast();
    return { ok: true, pinned: [...set] };
  });

  ipcMain.handle('tasks:delete', (_e, id) => {
    const i = store.data.tasks.findIndex((t) => t.id === id);
    if (i === -1) return { ok: false, error: 'Task not found' };
    store.data.tasks.splice(i, 1);
    store.save();
    broadcast();
    return { ok: true };
  });

  ipcMain.handle('tasks:createJira', async (_e, id) => {
    const task = store.data.tasks.find((t) => t.id === id);
    if (!task) return { ok: false, error: 'Task not found' };
    try {
      const body = `${task.detail || task.title}\n\n---\nFrom ${task.source === 'telegram' ? 'Telegram' : 'Rubika'} · ${task.chat || 'chat'}${task.author ? ' · ' + task.author : ''} (captured by MyBoard)`;
      const issue = await jira.createIssue({ summary: task.title, description: body });
      task.jiraKey = issue.key;
      task.jiraUrl = issue.url;
      task.status = 'done';
      task.updatedAt = Date.now();
      store.pushActivity({ source: 'jira', type: 'jira_created', title: `Created ${issue.key} from a chat task`, body: task.title, link: issue.url });
      store.save();
      broadcast();
      return { ok: true, ...issue };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('assistant:ask', async (event, { text, requestId } = {}) => {
    const send = (channel, payload) => {
      if (!event.sender.isDestroyed()) event.sender.send(channel, payload);
    };
    if (asking) {
      send('assistant:done', { requestId, error: 'Still answering the previous question…' });
      return { ok: false };
    }
    asking = true;
    try {
      await brain.ask(text, (delta) => send('assistant:delta', { requestId, delta }), {
        onTool: (ev) => send('assistant:tool', { requestId, ...ev }),
      });
      send('assistant:done', { requestId, text: '' });
      broadcastNow();
      return { ok: true };
    } catch (err) {
      send('assistant:done', { requestId, error: err.message || String(err) });
      return { ok: false, error: err.message };
    } finally {
      asking = false;
    }
  });

  ipcMain.handle('assistant:clear', () => {
    store.data.assistant = [];
    store.save();
    broadcast();
    return { ok: true };
  });

  ipcMain.handle('brief:refresh', async () => {
    try {
      const brief = await brain.briefing();
      broadcastNow();
      return { ok: true, brief };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  ipcMain.handle('memory:add', (_e, text) => {
    const added = brain.addMemory([text]);
    broadcast();
    return { ok: added > 0, added };
  });

  ipcMain.handle('memory:delete', (_e, id) => {
    const i = store.data.memory.findIndex((m) => m.id === id);
    if (i !== -1) {
      store.data.memory.splice(i, 1);
      store.save();
      broadcast();
    }
    return { ok: true };
  });

  ipcMain.handle('activity:markRead', () => {
    for (const a of store.data.activity) a.read = true;
    store.save();
    broadcast();
    return { ok: true };
  });

  ipcMain.handle('app:open', (_e, url) => {
    if (typeof url === 'string' && /^https?:\/\//i.test(url)) shell.openExternal(url);
    return { ok: true };
  });

  ipcMain.handle('notify:test', () => {
    if (!store.settings.general.notifications) {
      return { ok: false, error: 'Desktop notifications are turned off — tick the checkbox in General and Save first' };
    }
    showNotification(
      'MyBoard — notifications are working',
      'You will get notified about Jira status changes, new review requests and tasks captured from chats.'
    );
    let message;
    if (process.platform !== 'darwin') {
      message = 'Sent. Check your notification area.';
    } else if (isPackagedRun()) {
      message = 'Sent — check your Notification Center. If nothing appeared, allow “MyBoard” in System Settings → Notifications.';
    } else {
      message = 'Sent. In dev mode macOS blocks Electron’s own notifications, so this one is shown as “Script Editor”. For “MyBoard” notifications run: npm run package:mac, then open dist/MyBoard.app.';
    }
    return { ok: true, message };
  });

  ipcMain.handle('app:open-notif-settings', () => {
    if (process.platform === 'darwin') shell.openExternal('x-apple.systempreferences:com.apple.Notifications-Settings.extension');
    return { ok: true };
  });

  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    dataDir: app.getPath('userData'),
    platform: process.platform,
  }));
}

// ---------- window ----------

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1460,
    height: 920,
    minWidth: 1080,
    minHeight: 680,
    backgroundColor: '#0b0d13',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 18, y: 20 },
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });
  mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
  mainWindow.once('ready-to-show', () => mainWindow.show());
  if (process.env.MYBOARD_SMOKE) setupSmokeTest();
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://')) {
      e.preventDefault();
      if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    }
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// Non-interactive boot check used during development (`MYBOARD_SMOKE=1 npm start`).
function setupSmokeTest() {
  const log = (...a) => console.log('[smoke]', ...a);
  mainWindow.webContents.on('console-message', (...args) => {
    const d = args[0];
    if (d && typeof d === 'object' && 'message' in d) log('renderer:', d.level ?? '', d.message);
    else log('renderer:', args[2] ?? '');
  });
  mainWindow.webContents.once('did-finish-load', async () => {
    await new Promise((r) => setTimeout(r, 1800));
    try {
      const res = await mainWindow.webContents.executeJavaScript(
        `JSON.stringify({ nav: document.querySelectorAll('.nav-item').length, conn: document.querySelector('#conn-grid')?.children.length, hasView: !!document.querySelector('#view .view'), settings: document.querySelectorAll('#view [data-form]').length })`
      );
      log('initial:', res);
      const views = await mainWindow.webContents.executeJavaScript(
        `(async () => { const out = []; for (const b of document.querySelectorAll('#nav .nav-item, .settings-link')) { b.click(); await new Promise(r => setTimeout(r, 180)); out.push(b.dataset.view + ':' + (document.querySelector('#view .view') ? 'ok' : 'EMPTY')); } return out.join(', '); })()`
      );
      log('views:', views);
      const settings = await mainWindow.webContents.executeJavaScript(
        `JSON.stringify({ forms: document.querySelectorAll('form[data-form]').length, tgBox: !!document.querySelector('#tg-box'), rbBox: !!document.querySelector('#rb-box') })`
      );
      log('settings:', settings);
      await mainWindow.webContents.executeJavaScript(
        `(async () => { for (const f of document.querySelectorAll('form[data-form]')) { f.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await new Promise(r => setTimeout(r, 250)); } return true; })()`
      );
      const afterSave = await mainWindow.webContents.executeJavaScript(
        `(async () => { document.querySelector('[data-view="overview"]').click(); await new Promise(r => setTimeout(r, 250)); return document.querySelector('#view .view') ? 'overview ok' : 'overview EMPTY'; })()`
      );
      log('after save + overview:', afterSave);
      if (process.env.MYBOARD_SMOKE_SCRIPT) {
        const code = fs.readFileSync(process.env.MYBOARD_SMOKE_SCRIPT, 'utf8');
        const out = await mainWindow.webContents.executeJavaScript(code, true);
        log('script result:', typeof out === 'string' ? out : JSON.stringify(out));
      }
    } catch (err) {
      log('ERROR', err.stack || err.message);
    }
    log('done');
    app.exit(0);
  });
}

function buildMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about' },
              { type: 'separator' },
              { role: 'hide' },
              { role: 'hideOthers' },
              { role: 'unhide' },
              { type: 'separator' },
              { role: 'quit' },
            ],
          },
        ]
      : []),
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Window',
      submenu: [{ role: 'minimize' }, { role: 'zoom' }, ...(isMac ? [{ type: 'separator' }, { role: 'front' }] : [{ role: 'close' }])],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ---------- lifecycle ----------

if (process.env.MYBOARD_USER_DATA) app.setPath('userData', process.env.MYBOARD_USER_DATA);

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    store = new Store();
    jira = new JiraService(store);
    gitlab = new GitlabService(store);
    github = new GithubService(store);
    forges = [gitlab, github];
    llm = new LLMService(store);
    brain = new Brain(store, llm);
    brain.setJira(jira, (payload) => createJiraIssue(payload));
    telegram = new TelegramService(store, { onMessages, onChange: broadcast });
    rubika = new RubikaService(store, { onMessages, onChange: broadcast });

    jira.onChange = broadcast;
    jira.notify = notify;
    for (const forge of forges) {
      forge.onChange = broadcast;
      forge.notify = notify;
    }
    brain.onChange = broadcast;

    registerIpc();
    buildMenu();
    createWindow();

    // Initial bootstrap (non-blocking).
    if (jira.configured) syncNow('jira');
    for (const forge of forges) {
      if (forge.configured) syncNow(forge.id);
    }
    telegram.init().catch((err) => console.warn('[telegram] init:', err.message));
    rubika.init().catch((err) => console.warn('[rubika] init:', err.message));
    tickTimer = setInterval(tick, 20000);

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('before-quit', () => {
    if (tickTimer) clearInterval(tickTimer);
    if (chatTimer) clearTimeout(chatTimer);
    try {
      store?.saveNow();
    } catch {}
    try {
      telegram?.disconnect();
      rubika?.disconnect();
    } catch {}
  });
}
