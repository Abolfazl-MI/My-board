'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const invoke = (channel, ...args) => ipcRenderer.invoke(channel, ...args);

function subscribe(channel, cb) {
  const handler = (_event, payload) => cb(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

contextBridge.exposeInMainWorld('myboard', {
  getState: () => invoke('state:get'),
  saveSettings: (payload) => invoke('settings:save', payload),
  test: (target) => invoke('settings:test', target),

  syncJira: () => invoke('jira:sync'),
  syncGitlab: () => invoke('gitlab:sync'),
  syncGithub: () => invoke('github:sync'),
  jiraTransitions: (key) => invoke('jira:transitions', key),
  jiraTransition: (key, transitionId) => invoke('jira:transition', { key, transitionId }),
  jiraDetail: (key) => invoke('jira:detail', key),
  jiraComment: (key, body) => invoke('jira:comment', { key, body }),
  jiraCreate: (payload) => invoke('jira:create', payload),
  jiraCreateMeta: (projectKey) => invoke('jira:createMeta', { projectKey }),

  telegramLogin: (phone) => invoke('telegram:login', phone),
  telegramCode: (code) => invoke('telegram:code', code),
  telegramPassword: (password) => invoke('telegram:password', password),
  telegramLogout: () => invoke('telegram:logout'),
  telegramBackfill: () => invoke('telegram:backfill'),
  telegramChats: () => invoke('telegram:chats'),

  rubikaLogin: (phone, passKey) => invoke('rubika:login', { phone, passKey }),
  rubikaCode: (code) => invoke('rubika:code', code),
  rubikaLogout: () => invoke('rubika:logout'),
  rubikaBackfill: () => invoke('rubika:backfill'),

  processChats: () => invoke('chats:process'),
  updateTask: (id, patch) => invoke('tasks:update', { id, patch }),
  deleteTask: (id) => invoke('tasks:delete', id),
  pinJira: (key, pinned) => invoke('board:pinJira', { key, pinned }),
  createJiraFromTask: (id) => invoke('tasks:createJira', id),

  ask: (text, requestId) => invoke('assistant:ask', { text, requestId }),
  clearAssistant: () => invoke('assistant:clear'),
  refreshBrief: () => invoke('brief:refresh'),

  addMemory: (text) => invoke('memory:add', text),
  deleteMemory: (id) => invoke('memory:delete', id),
  markActivityRead: () => invoke('activity:markRead'),

  openExternal: (url) => invoke('app:open', url),
  testNotification: () => invoke('notify:test'),
  openNotifSettings: () => invoke('app:open-notif-settings'),
  appInfo: () => invoke('app:info'),

  onState: (cb) => subscribe('state:update', cb),
  onAssistantDelta: (cb) => subscribe('assistant:delta', cb),
  onAssistantTool: (cb) => subscribe('assistant:tool', cb),
  onAssistantDone: (cb) => subscribe('assistant:done', cb),
  onNavigate: (cb) => subscribe('app:navigate', cb),
  onSound: (cb) => subscribe('notify:sound', cb),
});
