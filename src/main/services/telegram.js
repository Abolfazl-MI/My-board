'use strict';

const { TelegramClient, Api } = require('telegram');
const { StringSession } = require('telegram/sessions');
const { NewMessage } = require('telegram/events');

const BACKFILL_HOURS = 48;
const BACKFILL_DIALOGS_ALL = 20; // when no chat filter is set
const BACKFILL_DIALOGS_SCAN = 300; // scan this many dialogs to find the selected chats
const BACKFILL_DIALOGS_SELECTED = 50; // cap selected chats read per backfill
const BACKFILL_PER_CHAT = 25;
const CHAT_LIST_LIMIT = 300;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class TelegramService {
  constructor(store, { onMessages, onChange } = {}) {
    this.store = store;
    this.onMessages = onMessages || (() => {});
    this.onChange = onChange || (() => {});
    this.client = null;
    this.status = 'disabled';
    this.lastError = '';
    this.user = null;
    this._codeResolve = null;
    this._passwordResolve = null;
    this._loginActive = false;
    this._backfilled = false;
    this._syncing = false;
    this._waiters = [];
  }

  get cfg() {
    return this.store.settings.telegram;
  }

  get configured() {
    return Boolean(this.cfg.apiId && this.cfg.apiHash);
  }

  get hasSession() {
    return this.store.hasSecret('telegram.session');
  }

  get monitoredChats() {
    const list = this.cfg.monitoredChats;
    return Array.isArray(list) ? list : [];
  }

  // When chats are selected, ONLY those are read. Empty selection = read all chats.
  // Saved Messages (chat with yourself) is always read — notes you write there become board tasks.
  isMonitored(chatId) {
    const list = this.monitoredChats;
    if (!list.length) return true;
    const id = String(chatId ?? '');
    if (this.user?.id && id === String(this.user.id)) return true;
    return list.some((c) => String(c.id) === id);
  }

  _setStatus(status, extra = {}) {
    this.status = status;
    if (extra.error !== undefined) this.lastError = extra.error;
    this.onChange();
    const waiters = this._waiters.splice(0);
    for (const w of waiters) w();
  }

  async _waitFor(predicate, timeoutMs) {
    if (predicate()) return true;
    return new Promise((resolve) => {
      let done = false;
      const finish = (ok) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(ok);
      };
      const timer = setTimeout(() => finish(predicate()), timeoutMs);
      const check = () => {
        if (predicate()) finish(true);
        else this._waiters.push(check);
      };
      this._waiters.push(check);
    });
  }

  snapshot() {
    return {
      status: this.status,
      lastError: this.lastError,
      configured: this.configured,
      hasSession: this.hasSession,
      user: this.user,
      monitoredCount: this.monitoredChats.length,
      monitoredChats: this.monitoredChats,
    };
  }

  async init() {
    if (!this.cfg.enabled) {
      this.stop();
      return;
    }
    if (!this.configured) {
      this._setStatus('not_configured');
      return;
    }
    if (['connected', 'connecting', 'waiting_code', 'waiting_password'].includes(this.status)) return;
    if (!this.hasSession) {
      this._setStatus('logged_out');
      return;
    }
    await this.connectWithSession();
  }

  stop() {
    if (this.status === 'disabled') return;
    this.disconnect();
    this.client = null;
    this._handlersAttached = null;
    this._backfilled = false;
    this._setStatus('disabled', { error: '' });
  }

  resetForNewCredentials() {
    // Don't interrupt a login that is actively waiting for the code/password.
    if (['disabled', 'connecting', 'waiting_code', 'waiting_password'].includes(this.status)) return;
    if (this.status === 'connected' || this.status === 'error') {
      this.disconnect();
      this.client = null;
      this._handlersAttached = null;
      this._codeResolve = null;
      this._passwordResolve = null;
      this._backfilled = false;
    }
    // Re-evaluate the status against the new credentials so the UI shows the next step
    // (e.g. "not_configured" -> "logged_out" right after the API ID/hash are saved).
    if (!this.configured) this._setStatus('not_configured', { error: '' });
    else this._setStatus('logged_out', { error: '' });
  }

  _newClient(sessionStr) {
    const apiId = Number(this.cfg.apiId);
    if (!Number.isFinite(apiId) || apiId <= 0) throw new Error('Telegram API ID must be a number (get it from my.telegram.org)');
    return new TelegramClient(new StringSession(sessionStr || ''), apiId, String(this.cfg.apiHash).trim(), {
      connectionRetries: 3,
      retryDelay: 1500,
      autoReconnect: true,
      useWSS: false,
    });
  }

  async connectWithSession() {
    try {
      this._setStatus('connecting');
      const client = this._newClient(this.store.getSecret('telegram.session'));
      this.client = client;
      await client.connect();
      const authorized = await client.checkAuthorization();
      if (!authorized) {
        try {
          await client.disconnect();
        } catch {}
        this.client = null;
        this._setStatus('logged_out');
        return;
      }
      await this._afterConnected();
    } catch (err) {
      this.client = null;
      this._setStatus('error', { error: err.message || String(err) });
    }
  }

  async _afterConnected() {
    const me = await this.client.getMe();
    this.user = {
      id: me.id?.toString?.() || '',
      name: [me.firstName, me.lastName].filter(Boolean).join(' ') || me.username || 'Telegram user',
      username: me.username || '',
      phone: me.phone || '',
    };
    try {
      this.store.data.meta.telegramUser = { id: this.user.id, name: this.user.name, username: this.user.username, phone: this.user.phone };
      this.store.save();
    } catch {}
    this._attachHandlers();
    this._setStatus('connected', { error: '' });
    if (!this._backfilled) {
      this._backfilled = true;
      this.backfill().catch((err) => console.warn('[telegram] backfill failed:', err.message));
    }
  }

  _attachHandlers() {
    if (!this.client || this._handlersAttached === this.client) return;
    this._handlersAttached = this.client;
    this.client.addEventHandler((event) => {
      this._handleIncoming(event).catch((err) => console.warn('[telegram] handler error:', err.message));
    }, new NewMessage({}));
  }

  async login(phone) {
    if (this._loginActive) throw new Error('A Telegram login is already in progress');
    if (!this.configured) throw new Error('Enter Telegram API ID and API Hash first');
    const phoneNumber = String(phone || this.cfg.phone || '').trim();
    if (!phoneNumber) throw new Error('Enter your phone number with country code (e.g. +98912...)');
    this.store.updateSettings({ telegram: { phone: phoneNumber } });

    const client = this._newClient('');
    this.client = client;
    this._loginActive = true;
    this._backfilled = false;
    this._setStatus('connecting', { error: '' });

    const loginPromise = client
      .start({
        phoneNumber: async () => phoneNumber,
        password: async () => {
          this._setStatus('waiting_password');
          return new Promise((resolve) => {
            this._passwordResolve = resolve;
          });
        },
        phoneCode: async () => {
          this._setStatus('waiting_code');
          return new Promise((resolve) => {
            this._codeResolve = resolve;
          });
        },
        onError: async (err) => {
          this.lastError = err?.errorMessage || err?.message || String(err);
          return true; // keep the login helper from throwing; we inspect state below
        },
      })
      .then(async () => {
        if (await client.checkAuthorization()) {
          const sessionStr = client.session.save();
          if (sessionStr) this.store.setSecret('telegram.session', sessionStr);
          await this._afterConnected();
        } else if (this.status !== 'error') {
          this._setStatus('error', { error: this.lastError || 'Login was not completed' });
        }
      })
      .catch((err) => {
        const raw = err?.errorMessage || err?.message || String(err);
        const msg = raw === 'AUTH_USER_CANCEL' && this.lastError ? this.lastError : raw;
        this._setStatus('error', { error: msg });
      })
      .finally(() => {
        this._loginActive = false;
        this._codeResolve = null;
        this._passwordResolve = null;
      });

    await this._waitFor(
      () => ['waiting_code', 'waiting_password', 'connected', 'error'].includes(this.status),
      30000
    );
    return this._result();
  }

  _result() {
    return { status: this.status, error: this.lastError, user: this.user };
  }

  async submitCode(code) {
    const value = String(code || '').trim();
    if (!value) throw new Error('Enter the code from Telegram');
    if (!this._codeResolve) return this._result();
    const resolve = this._codeResolve;
    this._codeResolve = null;
    this._setStatus('connecting');
    resolve(value);
    await this._waitFor(() => ['waiting_password', 'connected', 'error'].includes(this.status), 30000);
    return this._result();
  }

  async submitPassword(password) {
    const value = String(password || '');
    if (!value) throw new Error('Enter your two-step verification password');
    if (!this._passwordResolve) return this._result();
    const resolve = this._passwordResolve;
    this._passwordResolve = null;
    this._setStatus('connecting');
    resolve(value);
    await this._waitFor(() => ['connected', 'error'].includes(this.status), 30000);
    return this._result();
  }

  async logout() {
    try {
      if (this.client) {
        try {
          await this.client.invoke(new Api.auth.LogOut({}));
        } catch {}
        try {
          await this.client.disconnect();
        } catch {}
      }
    } finally {
      this.client = null;
      this._handlersAttached = null;
      this._codeResolve = null;
      this._passwordResolve = null;
      this.user = null;
      this.store.setSecret('telegram.session', '');
      this._backfilled = false;
      this._setStatus(this.configured ? 'logged_out' : 'not_configured', { error: '' });
    }
  }

  async disconnect() {
    try {
      if (this.client) await this.client.disconnect();
    } catch {}
  }

  async _handleIncoming(event) {
    const m = event?.message;
    if (!m || !m.text) return;
    // Cheap pre-check: skip chats that aren't selected before doing any entity lookups.
    if (m.chatId != null && !this.isMonitored(m.chatId)) return;
    let chatName = '';
    let chatId = m.chatId;
    let isSelfChat = false;
    try {
      const chat = await m.getChat();
      if (chat) {
        isSelfChat = Boolean(chat.isSelf || chat.self);
        chatName = chat.title || [chat.firstName, chat.lastName].filter(Boolean).join(' ') || chat.username || '';
        if (chatId == null) chatId = chat.id;
      }
    } catch {}
    if (this.user?.id && String(chatId) === String(this.user.id)) isSelfChat = true;
    if (!this.isMonitored(chatId)) return;
    let author = 'Me';
    if (!m.out && !isSelfChat) {
      try {
        const sender = await m.getSender();
        author = [sender?.firstName, sender?.lastName].filter(Boolean).join(' ') || sender?.username || '';
      } catch {}
    }
    if (isSelfChat) chatName = 'Saved Messages';
    const isPrivateChat = !isSelfChat && chatId != null && Number(chatId) > 0; // positive peer id = 1:1 chat with a user
    const rec = {
      id: `tg:${chatId}:${m.id}`,
      source: 'telegram',
      chatId: String(chatId ?? ''),
      chatName: chatName || String(chatId ?? 'telegram'),
      author: isSelfChat ? 'Me' : author,
      text: m.text,
      ts: (m.date ? m.date * 1000 : Date.now()),
      out: Boolean(m.out || isSelfChat),
      private: isPrivateChat,
      saved: isSelfChat,
    };
    await this.onMessages([rec]);
  }

  _dialogTitle(d) {
    return d.title || d.name || (d.entity?.username ? '@' + d.entity.username : '') || String(d.id);
  }

  _dialogType(d) {
    if (d.isGroup) return 'group';
    if (d.isChannel) return d.entity?.megagroup ? 'group' : 'channel';
    if (d.isUser) return 'user';
    return 'chat';
  }

  // Lists the account's dialogs so the user can pick which ones to monitor.
  async listChats() {
    if (!this.client || this.status !== 'connected') throw new Error('Connect Telegram first');
    let dialogs;
    try {
      dialogs = await Promise.race([
        this.client.getDialogs({ limit: CHAT_LIST_LIMIT }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Telegram took too long to return your chats — try Reload list')), 45000)),
      ]);
    } catch (err) {
      const msg = err?.errorMessage || err?.message || String(err);
      if (/FloodWait/i.test(msg) || /FLOOD/i.test(msg)) throw new Error(`Telegram rate limit — wait a bit and press Reload list (${msg})`);
      throw new Error(`Could not load your Telegram chats: ${msg}`);
    }
    const selected = new Set(this.monitoredChats.map((c) => String(c.id)));
    return (dialogs || []).map((d) => ({
      id: String(d.id),
      title: this._dialogTitle(d),
      type: this._dialogType(d),
      unread: d.unreadCount || 0,
      selected: selected.has(String(d.id)),
    }));
  }

  async backfill() {
    if (!this.client || this._syncing) return { skipped: true };
    this._syncing = true;
    try {
      const cutoff = Date.now() - BACKFILL_HOURS * 3600 * 1000;
      const filtering = this.monitoredChats.length > 0;
      const scan = await this.client.getDialogs({ limit: filtering ? BACKFILL_DIALOGS_SCAN : BACKFILL_DIALOGS_ALL });
      const matched = (scan || []).filter((d) => this.isMonitored(d.id));
      const selfDialogs = matched.filter((d) => d.entity?.isSelf || d.entity?.self || (this.user?.id && String(d.id) === String(this.user.id)));
      const picked = matched.filter((d) => !selfDialogs.includes(d)).slice(0, filtering ? BACKFILL_DIALOGS_SELECTED : BACKFILL_DIALOGS_ALL);
      const dialogs = [...selfDialogs, ...picked];
      const records = [];
      for (const d of dialogs) {
        let msgs = [];
        try {
          msgs = await this.client.getMessages(d.entity, { limit: BACKFILL_PER_CHAT });
        } catch {
          continue;
        }
        let chatName = this._dialogTitle(d);
        const isSelfChat = Boolean(d.entity?.isSelf || d.entity?.self || (this.user?.id && String(d.id) === String(this.user.id)));
        if (isSelfChat) chatName = 'Saved Messages';
        for (const m of msgs || []) {
          if (!m || !m.text) continue;
          const ts = m.date ? m.date * 1000 : 0;
          if (ts && ts < cutoff) continue;
          let author = 'Me';
          if (!m.out && !isSelfChat) {
            try {
              const sender = m.sender || (typeof m.getSender === 'function' ? await m.getSender() : null);
              author = [sender?.firstName, sender?.lastName].filter(Boolean).join(' ') || sender?.title || sender?.username || chatName;
            } catch {
              author = chatName;
            }
          }
          records.push({
            id: `tg:${d.id}:${m.id}`,
            source: 'telegram',
            chatId: String(d.id ?? ''),
            chatName,
            author,
            text: m.text,
            ts: ts || Date.now(),
            out: Boolean(m.out || isSelfChat),
            private: Boolean(d.isUser && !isSelfChat),
            saved: isSelfChat,
          });
        }
      }
      const added = await this.onMessages(records, { backfill: true });
      return { added, chats: dialogs.length, filtered: filtering };
    } finally {
      this._syncing = false;
    }
  }
}

module.exports = { TelegramService };
