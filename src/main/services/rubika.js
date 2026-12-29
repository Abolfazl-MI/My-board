'use strict';

const path = require('node:path');
const { pathToFileURL } = require('node:url');

const BACKFILL_HOURS = 48;
const BACKFILL_CHATS = 12;
const BACKFILL_PER_CHAT = 30;

let modPromise = null;
function loadRubika() {
  if (!modPromise) {
    modPromise = import(pathToFileURL(path.join(__dirname, '../vendor/rubika-client.mjs')).href);
  }
  return modPromise;
}

// Rubika's API expects the phone as country code + number, digits only, no "+" and no leading 0:
// e.g. 989123456789. Users type 09121234567, +98 912 123 4567, ۰۹۱۲…, etc. — normalize all of those.
function normalizeRubikaPhone(raw) {
  let s = String(raw ?? '').trim();
  s = s
    .replace(/[\u06F0-\u06F9]/g, (d) => String('\u06F0\u06F1\u06F2\u06F3\u06F4\u06F5\u06F6\u06F7\u06F8\u06F9'.indexOf(d)))
    .replace(/[\u0660-\u0669]/g, (d) => String('\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669'.indexOf(d)));
  s = s.replace(/[^\d+]/g, '');
  if (s.startsWith('+')) s = s.slice(1);
  if (s.startsWith('00')) s = s.slice(2);
  if (/^09\d{9}$/.test(s)) s = '98' + s.slice(1); // 09121234567 -> 989121234567
  else if (/^9\d{9}$/.test(s)) s = '98' + s; // 9121234567 -> 989121234567
  return s;
}

function friendlyRubikaError(statusText) {
  const raw = String(statusText || '').trim();
  if (/invalid[_ ]input/i.test(raw)) {
    return 'Rubika rejected the input ("invalid input") — this is almost always the phone number format. Use 09121234567 or +989121234567.';
  }
  if (/invalid.*phone|phone.*invalid|INVALID_PHONE/i.test(raw)) return 'Rubika says this phone number is invalid.';
  if (/flood|too[_ ]many|limit.*try|try.*later/i.test(raw)) return 'Rubika is rate-limiting requests — wait a few minutes and try again.';
  if (/pass[_ ]?key/i.test(raw) && /wrong|invalid/i.test(raw)) return 'Wrong two-step password.';
  if (raw === 'NETWORK_ERROR' || raw === 'NETWORK_REQUEST_FAILED') return 'Cannot reach Rubika right now — check your internet connection.';
  return raw;
}

// Different Rubika endpoints name things differently ({title}, {first_name,last_name}, {group_title}…).
function pickName(o) {
  if (!o || typeof o !== 'object') return '';
  const first = o.first_name || o.firstName || '';
  const last = o.last_name || o.lastName || '';
  const full = [first, last].filter(Boolean).join(' ').trim();
  return String(o.title || o.chat_title || o.group_title || o.channel_title || o.name || full || o.username || '').trim();
}

function sameStatusOk(res) {
  return Boolean(res) && (res.status_message === 'OK' || res.status === 'OK' || res.status_message === undefined);
}

class RubikaService {
  constructor(store, { onMessages, onChange } = {}) {
    this.store = store;
    this.onMessages = onMessages || (() => {});
    this.onChange = onChange || (() => {});
    this.client = null;
    this.status = 'disabled';
    this.lastError = '';
    this.user = null;
    this._pending = null; // {phone, phoneCodeHash, privateKey, publicKey?}
    this._chatNames = new Map();
    this._namePending = new Map();
    this._backfilled = false;
    this._syncing = false;
    this._Crypto = null;
    this._loading = false;
  }

  get cfg() {
    return this.store.settings.rubika;
  }

  get hasSession() {
    return this.store.hasSecret('rubika.session');
  }

  snapshot() {
    return {
      status: this.status,
      lastError: this.lastError,
      hasSession: this.hasSession,
      user: this.user,
    };
  }

  _setStatus(status, extra = {}) {
    this.status = status;
    if (extra.error !== undefined) this.lastError = extra.error;
    this.onChange();
  }

  async init() {
    if (!this.cfg.enabled) return this.stop();
    if (['connected', 'connecting', 'waiting_code', 'waiting_passkey'].includes(this.status)) return;
    if (!this.hasSession) return this._setStatus('logged_out');
    if (this._loading) return;
    this._loading = true;
    try {
      await this.connectWithSession();
    } finally {
      this._loading = false;
    }
  }

  stop() {
    if (this.status === 'disabled') return;
    this._closeSocket();
    this.client = null;
    this._handlersAttached = null;
    this._backfilled = false;
    this._setStatus('disabled', { error: '' });
  }

  async _makeClient(session) {
    const { default: Client, Crypto } = await loadRubika();
    this._Crypto = Crypto;
    class ManualClient extends Client {
      // The library's start() does an interactive stdin login; we drive auth from the UI instead.
      async start() {}
    }
    const client = new ManualClient(
      session || { phone: '', auth: '', guid: '', agent: '', private_key: '' },
      { application: 'Rubika', platform: 'Web', logLevel: 'error' }
    );
    return client;
  }

  _applySession(client, session) {
    const Crypto = this._Crypto;
    client.auth = session.auth;
    client.userGuid = session.guid;
    client.privateKey = session.private_key;
    client.decode_auth = Crypto.decode_auth(session.auth);
    client.key = Buffer.from(Crypto.passphrase(session.auth), 'utf8');
    if (session.agent) client.network.userAgent = session.agent;
  }

  async connectWithSession() {
    try {
      this._setStatus('connecting', { error: '' });
      const session = JSON.parse(this.store.getSecret('rubika.session'));
      const client = await this._makeClient(session);
      this._applySession(client, session);
      this.client = client;
      const res = await client.getUserInfo();
      const ok = res && (res.status_message === 'OK' || res.status === 'OK') && res.user;
      if (!ok) {
        this.client = null;
        this._setStatus('logged_out', { error: '' });
        return;
      }
      this.user = this._userFrom(res.user);
      await this._afterConnected();
    } catch (err) {
      this.client = null;
      this._setStatus('error', { error: err.message || String(err) });
    }
  }

  _userFrom(u) {
    return {
      guid: u?.user_guid || '',
      name: [u?.first_name, u?.last_name].filter(Boolean).join(' ') || u?.username || 'Rubika user',
      username: u?.username || '',
      phone: u?.phone || '',
    };
  }

  async _afterConnected() {
    const client = this.client;
    try {
      if (this.user) {
        this.store.data.meta.rubikaUser = { guid: this.user.guid, name: this.user.name, username: this.user.username, phone: this.user.phone };
        this.store.save();
      }
    } catch {}
    client.initialize = true;
    this._attachHandlers();
    this._setStatus('connected', { error: '' });
    client.run().catch((err) => console.warn('[rubika] socket error:', err.message));
    if (!this._backfilled) {
      this._backfilled = true;
      this.backfill().catch((err) => console.warn('[rubika] backfill failed:', err.message));
    }
  }

  _attachHandlers() {
    if (!this.client || this._handlersAttached === this.client) return;
    this._handlersAttached = this.client;
    this.client.on('message', async (ctx) => {
      try {
        await this._handleIncoming(ctx);
      } catch (err) {
        console.warn('[rubika] handler error:', err.message);
      }
    });
  }

  // ----- login flow -----
  async login(phone, passKey) {
    const phoneNumber = normalizeRubikaPhone(phone || this.cfg.phone || '');
    if (!phoneNumber) throw new Error('Enter your Rubika phone number (e.g. 09121234567)');
    if (!/^\d{10,15}$/.test(phoneNumber)) {
      throw new Error('That phone number doesn\'t look right — use 09121234567 or +989121234567');
    }
    this.store.updateSettings({ rubika: { phone: phoneNumber } });
    try {
      this._setStatus('connecting', { error: '' });
      const client = await this._makeClient({ phone: phoneNumber, auth: '', guid: '', agent: '', private_key: '' });
      this.client = client;
      this._pending = { phone: phoneNumber, phoneCodeHash: '', privateKey: '' };
      const res = await client.sendCode(phoneNumber, passKey || undefined);
      const sm = res?.status_message || res?.status || '';
      const nested = res?.data && typeof res.data === 'object' ? res.data : res;
      const hash = res?.phone_code_hash || nested?.phone_code_hash || '';
      const hint = res?.hint_pass_key || nested?.hint_pass_key || '';

      if (sm === 'SendPassKey') {
        this._pending = null;
        this._setStatus('waiting_passkey', { error: '' });
        return { status: 'waiting_passkey', hint };
      }
      if (sm === 'OK' && hash) {
        this._pending.phoneCodeHash = hash;
        this._setStatus('waiting_code', { error: '' });
        return {
          status: 'waiting_code',
          sendType: res?.send_type || nested?.send_type || 'SMS',
          digits: res?.code_digits_count || nested?.code_digits_count || 5,
        };
      }
      const msg = friendlyRubikaError(res?.description || sm) || 'Could not send the Rubika code';
      this._setStatus('error', { error: msg });
      return { status: 'error', error: msg };
    } catch (err) {
      const msg = friendlyRubikaError(err.message || String(err));
      this._setStatus('error', { error: msg });
      return { status: 'error', error: msg };
    }
  }

  async submitCode(code) {
    const value = String(code || '').trim();
    if (!value) throw new Error('Enter the code Rubika sent you');
    if (!this._pending || !this._pending.phoneCodeHash) throw new Error('Click "Send code" first');
    const Crypto = this._Crypto;
    const client = this.client;
    try {
      this._setStatus('connecting', { error: '' });
      const [publicKey, privateKey] = Crypto.createKeys();
      const res = await client.signIn(value, this._pending.phone, this._pending.phoneCodeHash, publicKey);
      const sm = res?.status || res?.status_message || '';
      if (sm === 'OK' && res.auth) {
        const auth = Crypto.decrypt_RSA_OAEP(privateKey, res.auth);
        const session = {
          phone: res.user?.phone || this._pending.phone,
          auth,
          guid: res.user?.user_guid || '',
          agent: client.network.userAgent,
          private_key: privateKey,
        };
        this._applySession(client, session);
        this.store.setSecret('rubika.session', JSON.stringify(session));
        this._pending = null;
        this._backfilled = false;
        try {
          await client.registerDevice();
        } catch {
          /* non-fatal */
        }
        this.user = this._userFrom(res.user || {});
        await this._afterConnected();
        return { status: 'connected', user: this.user };
      }
      const msg = friendlyRubikaError(res?.status_det || res?.description || sm) || 'Rubika sign-in failed';
      const err = new Error(msg);
      err.fromApi = true;
      throw err;
    } catch (err) {
      const msg = friendlyRubikaError(err.message || String(err));
      this._setStatus('error', { error: msg });
      return { status: 'error', error: msg };
    }
  }

  async logout() {
    try {
      if (this.client) {
        try {
          await this.client.logout();
        } catch {}
        this._closeSocket();
      }
    } finally {
      this.client = null;
      this._handlersAttached = null;
      this._pending = null;
      this.user = null;
      this._chatNames.clear();
      this._backfilled = false;
      this.store.setSecret('rubika.session', '');
      this._setStatus('logged_out', { error: '' });
    }
  }

  _closeSocket() {
    try {
      const net = this.client?.network;
      if (net?.heartbeatInterval) clearInterval(net.heartbeatInterval);
      net?.ws?.close();
      if (net) net.ws = undefined;
    } catch {}
  }

  async disconnect() {
    this._closeSocket();
  }

  // ----- messages -----
  _tsOf(...candidates) {
    for (const c of candidates) {
      const n = Number(c);
      if (Number.isFinite(n) && n > 0) return n > 1e12 ? n : n * 1000;
    }
    return Date.now();
  }

  // Names (users, groups, channels) are cached in memory and persisted so we look each guid up once.
  _cachedName(guid) {
    const g = String(guid || '');
    if (!g) return '';
    if (this._chatNames.has(g)) return this._chatNames.get(g);
    const persisted = this.store.data?.meta?.rubikaNames || {};
    if (persisted[g]) {
      this._chatNames.set(g, persisted[g]);
      return persisted[g];
    }
    return '';
  }

  _rememberName(guid, name) {
    const g = String(guid || '');
    const n = String(name || '').trim();
    if (!g || !n) return;
    this._chatNames.set(g, n);
    const meta = this.store.data.meta.rubikaNames || (this.store.data.meta.rubikaNames = {});
    if (meta[g] !== n) {
      meta[g] = n;
      this.store.save();
    }
  }

  async _resolveName(guid) {
    const g = String(guid || '');
    if (!g) return '';
    const cached = this._cachedName(g);
    if (cached) return cached;
    if (this._namePending.has(g)) return this._namePending.get(g);
    const job = (async () => {
      const client = this.client;
      if (!client) return '';
      let name = '';
      // getAbsObjects resolves users, groups, channels and bots in one request.
      if (typeof client.getAbsObjects === 'function') {
        try {
          const res = await client.getAbsObjects([g]);
          if (sameStatusOk(res)) {
            const arr = res.abs_objects || res.objects || res.data?.abs_objects || res.data?.objects || (Array.isArray(res) ? res : []);
            const list = Array.isArray(arr) ? arr : [];
            const o = list.find((x) => x && (x.object_guid || x.user_guid || x.group_guid || x.channel_guid) === g) || list[0];
            name = pickName(o);
          }
        } catch {}
      }
      // Fall back to the type-specific endpoint.
      if (!name) {
        try {
          if (g.startsWith('u0')) {
            const res = await client.getUserInfo(g);
            name = pickName(res?.user || res?.data?.user);
          } else if (g.startsWith('g0')) {
            const res = await client.getGroupInfo(g);
            name = pickName(res?.group || res?.data?.group);
          } else if (g.startsWith('c0')) {
            const res = await client.getChannelInfo(g);
            name = pickName(res?.channel || res?.data?.channel);
          }
        } catch {}
      }
      if (name) this._rememberName(g, name);
      return name || '';
    })();
    this._namePending.set(g, job);
    try {
      return await job;
    } finally {
      this._namePending.delete(g);
    }
  }

  _selfGuid() {
    return String(this.client?.userGuid || this.user?.guid || '');
  }

  async _handleIncoming(ctx) {
    const msg = ctx?.message;
    const text = msg?.text;
    if (!text || typeof text !== 'string') return;
    const guid = String(ctx.object_guid || '');
    const authorGuid = String(msg.author_object_guid || '');
    const selfGuid = this._selfGuid();
    // Chat with yourself = Saved Messages -> becomes a task on the board.
    const isSaved = Boolean(selfGuid && guid === selfGuid);
    const isOut = isSaved || Boolean(selfGuid && authorGuid === selfGuid);
    let author = 'Me';
    if (!isOut) {
      const title = String(msg.author_title || '').trim();
      if (title) {
        author = title;
        if (authorGuid) this._rememberName(authorGuid, title);
      } else {
        author = (authorGuid && (await this._resolveName(authorGuid))) || 'Unknown';
      }
    }
    let chatName;
    if (isSaved) chatName = 'Saved Messages';
    else {
      chatName = this._cachedName(guid);
      if (!chatName) {
        if (guid.startsWith('u0')) chatName = author !== 'Me' ? author : (await this._resolveName(guid));
        if (!chatName) chatName = (await this._resolveName(guid)) || author || guid;
      }
      if (chatName) this._rememberName(guid, chatName);
    }
    const rec = {
      id: `rb:${guid}:${ctx.message_id}`,
      source: 'rubika',
      chatId: guid,
      chatName: chatName || guid,
      author,
      text,
      ts: this._tsOf(ctx.timestamp, msg.time),
      out: isOut,
      private: guid.startsWith('u0') && !isSaved,
      saved: isSaved,
    };
    await this.onMessages([rec]);
  }

  async backfill() {
    if (!this.client || this._syncing) return { skipped: true };
    this._syncing = true;
    try {
      const cutoff = Date.now() - BACKFILL_HOURS * 3600 * 1000;
      const selfGuid = this._selfGuid();
      const chatsRes = await this.client.getChats('');
      const rawChats = Array.isArray(chatsRes?.chats) ? chatsRes.chats : Array.isArray(chatsRes?.data?.chats) ? chatsRes.data.chats : [];
      const parsed = rawChats
        .map((c) => {
          const inner = c.chat || {};
          const guid = String(c.object_guid || inner.object_guid || c.user_guid || c.group_guid || c.channel_guid || '');
          let title = pickName(c) || pickName(inner) || String(c.last_message?.author_title || inner.last_message?.author_title || '').trim();
          if (guid && guid === selfGuid) title = 'Saved Messages';
          const lastId = c.last_message_id || inner.last_message_id || c.last_message?.message_id || inner.last_message?.message_id || '';
          const time = Number(c.time || inner.time || 0);
          return { guid, title, lastId, time };
        })
        .filter((c) => c.guid);

      // Resolve missing titles (users, groups, channels) — cached, so each guid is looked up once.
      for (const c of parsed.slice(0, BACKFILL_CHATS * 2)) {
        if (!c.title) c.title = await this._resolveName(c.guid);
        if (c.title) this._rememberName(c.guid, c.title);
      }

      const withIds = parsed.filter((c) => c.lastId).sort((a, b) => b.time - a.time);
      const savedChats = withIds.filter((c) => c.guid === selfGuid);
      const otherChats = withIds.filter((c) => c.guid !== selfGuid).slice(0, BACKFILL_CHATS);
      const chats = [...savedChats, ...otherChats];
      if (!chats.length) return { added: 0, chats: 0 };

      const records = [];
      for (const c of chats) {
        let res;
        try {
          res = await this.client.getMessagesInterval(c.guid, String(c.lastId));
        } catch {
          continue;
        }
        const msgs = Array.isArray(res?.messages) ? res.messages : Array.isArray(res?.data?.messages) ? res.data.messages : [];
        const isSavedChat = Boolean(selfGuid && c.guid === selfGuid);
        const chatName = isSavedChat ? 'Saved Messages' : c.title || c.guid;
        for (const m of msgs) {
          const text = m?.text;
          if (!text || typeof text !== 'string') continue;
          const ts = this._tsOf(m.time);
          if (ts < cutoff) continue;
          const aGuid = String(m.author_object_guid || '');
          const isOut = isSavedChat || Boolean(selfGuid && aGuid === selfGuid);
          let author = 'Me';
          if (!isOut) {
            let a = String(m.author_title || '').trim();
            if (a) {
              if (aGuid) this._rememberName(aGuid, a);
            } else if (aGuid) {
              a = (await this._resolveName(aGuid)) || '';
            }
            author = a || chatName || 'Unknown';
          }
          records.push({
            id: `rb:${c.guid}:${m.message_id}`,
            source: 'rubika',
            chatId: c.guid,
            chatName,
            author,
            text,
            ts,
            out: isOut,
            private: c.guid.startsWith('u0') && !isSavedChat,
            saved: isSavedChat,
          });
        }
      }
      const added = await this.onMessages(records, { backfill: true });
      return { added, chats: chats.length };
    } finally {
      this._syncing = false;
    }
  }
}

module.exports = { RubikaService, normalizeRubikaPhone, friendlyRubikaError, pickName };
