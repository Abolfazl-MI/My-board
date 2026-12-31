'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { app, safeStorage } = require('electron');

const DEFAULT_SETTINGS = {
  jira: {
    baseUrl: '',
    authType: 'pat', // 'pat' (Bearer) | 'basic' (email + API token)
    email: '',
    jql: 'assignee = currentUser() AND sprint in openSprints() ORDER BY rank ASC',
    projectKey: '',
    issueType: 'Task',
  },
  gitlab: {
    baseUrl: '',
  },
  github: {
    baseUrl: 'https://api.github.com', // GitHub Enterprise Server: https://github.example.com (REST is at /api/v3)
  },
  telegram: {
    apiId: '',
    apiHash: '',
    phone: '',
    enabled: true,
    monitoredChats: [], // [{id, title}] — when non-empty, only these chats are read
  },
  rubika: {
    phone: '',
    enabled: true,
  },
  llm: {
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    enabled: true,
  },
  general: {
    pollMinutes: 3,
    notifications: true,
    notificationsSound: true,
    autoBrief: true,
    myAliases: '', // extra names people call you in chats, comma separated
  },
};

// Secret values never touch the renderer and are encrypted at rest with the OS keychain.
const SECRET_KEYS = ['jira.token', 'gitlab.token', 'github.token', 'llm.apiKey', 'telegram.session', 'rubika.session'];

const DEFAULT_DATA = () => ({
  cache: {},
  issueStatus: {},
  activity: [],
  chatMessages: [],
  tasks: [],
  pinnedJira: [], // Jira issue keys the user put on the unified task board
  memory: [],
  assistant: [],
  brief: null,
  meta: {},
});

function deepMerge(base, patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return base;
  const out = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object') {
      out[k] = deepMerge(base[k], v);
    } else if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

function atomicWrite(file, content) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, content, 'utf8');
  fs.renameSync(tmp, file);
}

class Store {
  constructor() {
    this.dir = app.getPath('userData');
    this.file = path.join(this.dir, 'myboard-data.json');
    this.secretsFile = path.join(this.dir, 'myboard-secrets.json');
    this.settings = structuredClone(DEFAULT_SETTINGS);
    this.data = DEFAULT_DATA();
    this.secrets = {};
    this._timer = null;
    this.load();
  }

  load() {
    try {
      if (fs.existsSync(this.file)) {
        const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
        if (raw.settings) this.settings = deepMerge(structuredClone(DEFAULT_SETTINGS), raw.settings);
        if (raw.data) this.data = { ...DEFAULT_DATA(), ...raw.data };
      }
    } catch (err) {
      console.error('[store] failed to load data file:', err.message);
    }
    try {
      if (fs.existsSync(this.secretsFile)) {
        const raw = JSON.parse(fs.readFileSync(this.secretsFile, 'utf8'));
        for (const [key, entry] of Object.entries(raw)) {
          if (!entry) continue;
          try {
            if (entry.enc) {
              if (!safeStorage.isEncryptionAvailable()) continue;
              this.secrets[key] = safeStorage.decryptString(Buffer.from(entry.value, 'base64'));
            } else {
              this.secrets[key] = entry.value;
            }
          } catch (err) {
            console.warn(`[store] could not decrypt secret "${key}":`, err.message);
          }
        }
      }
    } catch (err) {
      console.error('[store] failed to load secrets file:', err.message);
    }
  }

  getSecret(key) {
    return this.secrets[key] || '';
  }

  hasSecret(key) {
    return Boolean(this.secrets[key]);
  }

  setSecret(key, value) {
    if (value === undefined) return;
    if (value === null || value === '') delete this.secrets[key];
    else this.secrets[key] = String(value);
    this.save();
  }

  updateSettings(patch) {
    this.settings = deepMerge(this.settings, patch);
    this.save();
  }

  save() {
    if (this._timer) return;
    this._timer = setTimeout(() => {
      this._timer = null;
      this.saveNow();
    }, 250);
  }

  saveNow() {
    if (this._timer) {
      clearTimeout(this._timer);
      this._timer = null;
    }
    try {
      atomicWrite(this.file, JSON.stringify({ settings: this.settings, data: this.data }, null, 1));
    } catch (err) {
      console.error('[store] save data failed:', err.message);
    }
    try {
      const canEncrypt = safeStorage.isEncryptionAvailable();
      const out = {};
      for (const key of SECRET_KEYS) {
        const value = this.secrets[key];
        if (!value) continue;
        out[key] = canEncrypt
          ? { enc: true, value: safeStorage.encryptString(value).toString('base64') }
          : { enc: false, value };
      }
      atomicWrite(this.secretsFile, JSON.stringify(out));
    } catch (err) {
      console.error('[store] save secrets failed:', err.message);
    }
  }

  // ---- data helpers ----

  pushActivity(entry) {
    const item = {
      id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      ts: Date.now(),
      read: false,
      ...entry,
    };
    this.data.activity.unshift(item);
    if (this.data.activity.length > 500) this.data.activity.length = 500;
    this.save();
    return item;
  }

  addChatMessages(records) {
    if (!records || !records.length) return 0;
    const existing = new Set(this.data.chatMessages.map((m) => m.id));
    let added = 0;
    for (const rec of records) {
      if (!rec || !rec.text || existing.has(rec.id)) continue;
      existing.add(rec.id);
      const saved = Boolean(rec.saved);
      this.data.chatMessages.push({
        id: rec.id,
        source: rec.source,
        chatId: String(rec.chatId || ''),
        chatName: rec.chatName || '',
        author: rec.author || '',
        text: String(rec.text).slice(0, 4000),
        ts: rec.ts || Date.now(),
        out: Boolean(rec.out),
        private: Boolean(rec.private), // 1:1 chat (not a group) — messages there are addressed to the user
        saved,
        // Saved Messages become tasks directly, so the LLM extractor skips them.
        processed: saved,
        attempts: 0,
      });
      added++;
    }
    this.data.chatMessages.sort((a, b) => a.ts - b.ts);
    if (this.data.chatMessages.length > 3500) {
      this.data.chatMessages.splice(0, this.data.chatMessages.length - 3500);
    }
    if (added) this.save();
    return added;
  }

  searchChatMessages(tokens, limit = 30) {
    if (!tokens.length) return [];
    const lowered = tokens.map((t) => t.toLowerCase()).filter((t) => t.length >= 3);
    if (!lowered.length) return [];
    const hits = [];
    for (let i = this.data.chatMessages.length - 1; i >= 0 && hits.length < limit; i--) {
      const m = this.data.chatMessages[i];
      const hay = `${m.text} ${m.chatName} ${m.author}`.toLowerCase();
      if (lowered.some((t) => hay.includes(t))) hits.push(m);
    }
    return hits.reverse();
  }
}

module.exports = { Store, DEFAULT_SETTINGS, SECRET_KEYS };
