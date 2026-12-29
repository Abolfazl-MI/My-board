'use strict';

const crypto = require('node:crypto');

const uid = (prefix) => `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`;

const EXTRACT_SYSTEM = `You are the user's personal chief of staff. You read their messaging conversations (Telegram and Rubika) and extract only actionable, useful items that belong to the USER.

Message format: [#index] [source · chat · flags] Author (time): text
Flags tell you how the message relates to the user:
- "DM" = private one-to-one chat with the user → messages there are addressed to the user.
- "mentions you" = the user's name / nickname / username appears in the text → the message is addressing the user.
- "from you" = the user wrote it themselves (author "Me").
A message in a group/channel with none of these flags is a conversation between OTHER people.

WHO THE USER IS (names, nicknames, usernames and IDs are listed for every batch in the user message).

HARD RULE — only extract an item if it is genuinely about the user. At least one of these must hold:
1. It comes from a DM with the user, or the message directly addresses the user by name, nickname, username or ID (e.g. "Ali jan …", "@ali_dev …", "علی جان …").
2. The user themselves committed to it in their own message ("I'll send…", "I will fix…", "چشم انجام میدم").
3. The user is clearly the owner: someone reports back to the user about something the user asked for, or the item is explicitly assigned to the user ("your report", "assign to Ali").

NEVER create a task for requests, requirements, assignments or decisions aimed at OTHER people — even if they sound important or like work. Example: in a group message "Reza please update the docs by Friday" (no mention of the user), that is Reza's task, NOT the user's → ignore it completely. If you are unsure whether an item is for the user and the message does not address the user, ignore it.

Extract:
1. "task" — something the USER needs to do, or a commitment they made.
2. "waiting" — something the user is waiting on from someone else, or a question they asked that was not answered.
3. "followup" — a request addressed TO the user, a decision the user must make, or an important deadline for the user.

Other rules:
- Ignore small talk, greetings, jokes, forwarded noise, reactions, and anything with no action implied.
- Ignore things that are clearly already done.
- Resolve relative dates ("tomorrow", "فردا", "پنجشنبه", "تا فردا") using the message timestamp. Use YYYY-MM-DD for "due", or null.
- "title" must be short, imperative and self-contained (max 90 chars). "detail" is one or two sentences with concrete context (who, what, numbers, links).
- priority: high = urgent/blocking/from a manager or client/explicit deadline within 24h; low = optional/nice-to-have; otherwise medium.
- confidence: 0..1 that this is a real actionable item for the user. Only include items with confidence >= 0.55.
- "aboutMe": set true ONLY when the hard rule above is satisfied; otherwise do not return the item at all.
- Do NOT duplicate items already in EXISTING OPEN TASKS. If a message adds meaningful new information (date, detail, changed ask) to an existing task, return the item with "existingTaskId" set to that task's id.
- Put durable facts about the user's work in "memory" ONLY when useful long-term (e.g. "Ali is the QA lead on Project X", "Weekly report is due on Thursdays"). Never store passwords, tokens, or private sensitive data. Return an empty array when nothing is worth remembering.

Return STRICT JSON only, no prose:
{"tasks":[{"title":"","detail":"","priority":"high|medium|low","kind":"task|waiting|followup","due":"YYYY-MM-DD"|null,"chat":"","author":"","confidence":0.8,"aboutMe":true,"existingTaskId":null}],"memory":[]}`;

const BRIEF_SYSTEM = `You are the user's chief of staff writing a tight daily brief from their live work board (Jira sprint, GitLab merge requests, tasks extracted from Telegram/Rubika chats, recent activity and memory).

Write concise markdown (about 180-260 words), no fluff, no preamble, using exactly these sections:
## Focus today
1-3 numbered items, each saying what to do and why (specific issue keys, MR ids, names, deadlines).
## Sprint
One or two lines on where the sprint stands; only mention notable items.
## Reviews & MRs
What needs the user's action (reviews, failing pipelines, conflicts, stale approvals). Write "Nothing needs you right now." if empty.
## From your chats
Only the extracted tasks that genuinely matter today. Write "Nothing urgent." if none.
## Heads-up
Risks: overdue or stale items, blockers, unanswered waiting-on items, deadlines within 48h. Write "Nothing urgent." if none.
Never invent issues, MRs, people or messages. If a data source is empty, say so briefly.`;

const ASK_SYSTEM = `You are "Board", the user's personal work assistant embedded in their board. Below you get their live Jira sprint, GitLab merge requests, chat-extracted tasks, recent activity, memory, and sometimes a search over their Telegram/Rubika messages.

Rules:
- Be direct and concrete. Prefer specifics: issue keys, MR ids, people, dates, links.
- Use markdown. Keep answers compact (usually under 200 words) unless the user asks you to draft something longer.
- If data is missing or stale, say so. Never invent issues, MR numbers, or messages.
- When prioritizing or planning, weigh due dates, priority, status, and who is waiting on what.
- Reply in the language the user writes in (English or Persian).`;

// Collect everything that identifies the user in chats: account names from Telegram/Rubika/Jira/GitLab
// plus any custom nicknames the user added in Settings (e.g. "Ali, علی, علی جان").
function buildIdentities(store) {
  const names = new Set();
  const usernames = new Set();
  const ids = new Set();
  const addName = (v) => {
    const x = String(v || '').trim();
    if (x.length >= 2) names.add(x);
  };
  const addFullName = (v) => {
    const x = String(v || '').trim();
    if (!x) return;
    addName(x);
    const first = x.split(/\s+/)[0];
    if (first && first.length >= 2 && first !== x) addName(first);
  };
  const addUsername = (v) => {
    const x = String(v || '').trim().replace(/^@/, '');
    if (x.length >= 2) usernames.add(x);
  };
  const s = store.settings || {};
  for (const part of String(s.general?.myAliases || '').split(/[,\n،;]+/)) addName(part);
  const meta = store.data?.meta || {};
  const tg = meta.telegramUser;
  if (tg) {
    addFullName(tg.name);
    addUsername(tg.username);
    if (tg.id) ids.add(String(tg.id));
  }
  const rb = meta.rubikaUser;
  if (rb) {
    addFullName(rb.name);
    addUsername(rb.username);
    if (rb.guid) ids.add(String(rb.guid));
  }
  const j = store.data?.cache?.jira?.user;
  if (j) {
    addFullName(j.name);
    if (j.email) addName(String(j.email).split('@')[0]);
  }
  const g = store.data?.cache?.gitlab?.user;
  if (g) {
    addFullName(g.name);
    addUsername(g.username);
  }
  const lower = (set) => {
    const seen = new Set();
    const out = [];
    for (const v of set) {
      const k = v.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        out.push(v);
      }
    }
    return out;
  };
  const nameList = lower(names);
  const userList = lower(usernames);
  return {
    names: nameList,
    usernames: userList,
    ids: [...ids].filter(Boolean),
    terms: [...nameList, ...userList],
  };
}

// True when the text addresses the user by name / nickname / username (unicode-aware word boundaries).
function mentionsUser(text, identities) {
  const t = String(text || '').toLowerCase();
  if (!t) return false;
  for (const term of identities?.terms || []) {
    const n = term.toLowerCase().trim();
    if (n.length < 2) continue;
    const esc = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    try {
      const re = new RegExp(`(^|[^\\p{L}\\p{N}_])${esc}($|[^\\p{L}\\p{N}_])`, 'u');
      if (re.test(t)) return true;
    } catch {
      if (t.includes(n)) return true;
    }
  }
  return false;
}

function describeIdentities(identities) {
  const lines = [];
  lines.push(`- Names / nicknames: ${identities.names.length ? identities.names.join(', ') : '(none known — rely on DMs, "from you" and "mentions you" flags)'}`);
  if (identities.usernames.length) lines.push(`- Usernames: ${identities.usernames.map((u) => '@' + u).join(', ')}`);
  if (identities.ids.length) lines.push(`- Account IDs: ${identities.ids.join(', ')}`);
  return lines.join('\n');
}

const OWNER_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'your', 'you', 'this', 'that', 'from', 'have', 'has', 'was', 'are', 'will',
  'not', 'but', 'can', 'please', 'about', 'into', 'over', 'after', 'before', 'just', 'then', 'than', 'them',
  'they', 'his', 'her', 'our', 'out', 'off', 'tomorrow', 'today', 'tonight', 'soon', 'one', 'two', 'some', 'any',
]);

function normalizeTitle(t) {
  return String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function clip(text, n) {
  const s = String(text || '');
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

function fmtTime(ts) {
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

class Brain {
  constructor(store, llm) {
    this.store = store;
    this.llm = llm;
    this.processingChats = false;
    this.briefingBusy = false;
    this.onChange = () => {};
  }

  get llmReady() {
    return this.llm.configured;
  }

  // ---------- Saved Messages -> task (no AI needed) ----------
  addTaskFromSavedMessage(rec) {
    const text = String(rec?.text || '').trim();
    if (!text) return null;
    const d = this.store.data;
    const seen = Array.isArray(d.meta.seenSavedIds) ? d.meta.seenSavedIds : (d.meta.seenSavedIds = []);
    if (seen.includes(rec.id)) return null;
    seen.push(rec.id);
    if (seen.length > 1500) seen.splice(0, seen.length - 1500);

    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
    let title = (lines[0] || text).replace(/^(task|todo|to-do|تسک|کار)\s*[:：-]\s*/i, '').replace(/^[-*•]\s+/, '').trim();
    if (!title) title = text.slice(0, 80);
    if (title.length > 140) title = title.slice(0, 139) + '…';
    const detail = lines.length > 1 ? lines.slice(1).join('\n').slice(0, 700) : '';
    // If the first line is just a short title, keep the whole note as detail.
    const fullDetail = detail || (lines.length === 1 && text.length > title.length + 4 ? text : '');
    const now = Date.now();
    const task = {
      id: uid('task'),
      title,
      detail: fullDetail,
      priority: 'medium',
      kind: 'task',
      due: null,
      source: rec.source === 'rubika' ? 'rubika' : 'telegram',
      chat: 'Saved Messages',
      author: 'Me',
      confidence: 1,
      status: 'open',
      jiraKey: null,
      fromSaved: true,
      savedMsgId: rec.id,
      createdAt: rec.ts || now,
      updatedAt: now,
    };
    d.tasks.unshift(task);
    if (d.tasks.length > 400) d.tasks.length = 400;
    this.store.save();
    return task;
  }

  // ---------- memory ----------
  addMemory(facts) {
    const list = Array.isArray(facts) ? facts : [facts];
    const existing = new Set(this.store.data.memory.map((m) => normalizeTitle(m.text)));
    let added = 0;
    for (const raw of list) {
      const text = String(raw || '').trim().slice(0, 400);
      if (!text) continue;
      const norm = normalizeTitle(text);
      if (!norm || existing.has(norm)) continue;
      existing.add(norm);
      this.store.data.memory.push({ id: uid('mem'), text, ts: Date.now() });
      added++;
    }
    if (this.store.data.memory.length > 150) {
      this.store.data.memory.splice(0, this.store.data.memory.length - 150);
    }
    if (added) this.store.save();
    return added;
  }

  // ---------- board context for LLM ----------
  buildBoardContext({ maxIssues = 80, maxMrs = 40, maxTasks = 40, maxActivity = 15, maxChars = 16000 } = {}) {
    const d = this.store.data;
    const parts = [];
    parts.push(`CURRENT TIME: ${fmtTime(Date.now())} (local)`);
    const jira = d.cache.jira;
    if (jira && jira.issues?.length) {
      const lines = [`=== JIRA SPRINT: ${jira.sprintName || 'Current sprint'} (${jira.issues.length} issues assigned to me) ===`];
      const sorted = [...jira.issues].sort((a, b) => {
        const order = { done: 3, indeterminate: 1, new: 0 };
        return (order[catKey(a.statusCategory)] ?? 2) - (order[catKey(b.statusCategory)] ?? 2);
      });
      for (const i of sorted.slice(0, maxIssues)) {
        lines.push(
          `- [${i.key}] ${i.summary} | status: ${i.status} | priority: ${i.priority} | type: ${i.type}` +
            (i.due ? ` | due: ${i.due}` : '') +
            (i.points != null ? ` | points: ${i.points}` : '') +
            (i.updated ? ` | updated: ${fmtTime(i.updated)}` : '') +
            (i.labels?.length ? ` | labels: ${i.labels.join(', ')}` : '') +
            (i.description ? `\n    desc: ${clip(i.description.replace(/\s+/g, ' '), 220)}` : '')
        );
      }
      parts.push(lines.join('\n'));
    } else {
      parts.push('=== JIRA SPRINT ===\n(not synced yet or no issues)');
    }

    const gl = d.cache.gitlab;
    const openMrs = (gl?.mrs || []).filter((m) => (m.state || 'opened') === 'opened');
    if (gl && openMrs.length) {
      const lines = [`=== GITLAB MERGE REQUESTS (${openMrs.length} open) ===`];
      for (const m of openMrs.slice(0, maxMrs)) {
        lines.push(
          `- [${m.roles.join('+')}] ${m.projectPath}!${m.iid} ${m.draft ? '[Draft] ' : ''}${m.title} (${m.sourceBranch} → ${m.targetBranch})` +
            ` | pipeline: ${m.pipeline?.status || 'none'}` +
            ` | approvals: ${m.approvals?.count ?? 0}${m.approvals?.required != null ? '/' + m.approvals.required : ''}` +
            (m.hasConflicts ? ' | CONFLICTS' : '') +
            ` | author: ${m.author?.name || m.author?.username || '?'}` +
            (m.updatedAt ? ` | updated: ${fmtTime(m.updatedAt)}` : '') +
            (m.notes ? ` | comments: ${m.notes}` : '')
        );
      }
      parts.push(lines.join('\n'));
    } else {
      parts.push('=== GITLAB MERGE REQUESTS ===\n(none open or not synced yet)');
    }

    const openTasks = d.tasks.filter((t) => t.status === 'open' || t.status === 'doing');
    if (openTasks.length) {
      const lines = [`=== OPEN EXTRACTED TASKS (${openTasks.length}, from chats) ===`];
      for (const t of openTasks.slice(0, maxTasks)) {
        lines.push(
          `- [${t.id}] [${t.priority}/${t.kind || 'task'}] ${t.title}${t.detail ? ` — ${clip(t.detail, 200)}` : ''}` +
            ` (from ${t.source === 'telegram' ? 'Telegram' : 'Rubika'}${t.chat ? ' · ' + t.chat : ''}${t.author ? ', ' + t.author : ''}${t.due ? ', due ' + t.due : ''}, since ${fmtTime(t.createdAt)})`
        );
      }
      parts.push(lines.join('\n'));
    } else {
      parts.push('=== OPEN EXTRACTED TASKS ===\n(none)');
    }

    const activity = (d.activity || []).slice(0, maxActivity);
    if (activity.length) {
      parts.push('=== RECENT ACTIVITY ===\n' + activity.map((a) => `- ${fmtTime(a.ts)}: ${a.title}${a.body ? ' — ' + a.body : ''}`).join('\n'));
    }

    if (d.memory.length) {
      parts.push('=== MEMORY (durable facts about the user\'s work) ===\n' + d.memory.map((m) => `- ${m.text}`).join('\n'));
    }

    let text = parts.join('\n\n');
    if (text.length > maxChars) text = text.slice(0, maxChars) + '\n…(truncated)';
    return text;
  }

  getIdentities() {
    return buildIdentities(this.store);
  }

  // ---------- chat -> tasks extraction ----------
  async processChats({ force = false } = {}) {
    if (this.processingChats) return { skipped: true };
    if (!this.llmReady) return { skipped: true, reason: 'AI not configured' };
    const d = this.store.data;
    const pendingCount = d.chatMessages.filter((m) => !m.processed).length;
    if (!pendingCount && !force) return { skipped: true };
    this.processingChats = true;
    let totalTasks = 0;
    let totalMemory = 0;
    let batches = 0;
    const identities = this.getIdentities();
    try {
      // Catch up in up to 3 batches per run.
      for (let round = 0; round < 3; round++) {
        const pending = d.chatMessages.filter((m) => !m.processed);
        if (!pending.length) break;
        // Take a contiguous slice from the oldest unprocessed messages.
        const batch = [];
        let chars = 0;
        const byId = new Map();
        for (const m of pending) {
          const lineLen = Math.min(m.text.length, 450) + 90;
          if (batch.length >= 180 || chars + lineLen > 45000) break;
          batch.push(m);
          byId.set(m.id, m);
          chars += lineLen;
        }
        if (!batch.length) break;

        const openTasks = d.tasks
          .filter((t) => t.status === 'open' || t.status === 'doing')
          .slice(0, 60)
          .map((t) => `- [${t.id}] [${t.priority}/${t.kind || 'task'}] ${t.title}${t.due ? ` (due ${t.due})` : ''} — ${clip(t.detail, 120)}`);

        const lines = batch.map((m, idx) => {
          const author = m.out ? 'Me' : m.author || 'Unknown';
          const src = m.source === 'telegram' ? 'Telegram' : 'Rubika';
          const flags = [];
          if (m.private) flags.push('DM');
          if (m.out) flags.push('from you');
          else if (mentionsUser(m.text, identities)) flags.push('mentions you');
          const flagStr = flags.length ? ` · ${flags.join(' · ')}` : '';
          return `[#${idx + 1}] [${src} · ${m.chatName || 'chat'}${flagStr}] ${author} (${fmtTime(m.ts)}): ${clip(m.text.replace(/\s+/g, ' '), 450)}`;
        });

        let data;
        try {
          data = await this.llm.chatJson({
            system: EXTRACT_SYSTEM,
            messages: [
              {
                role: 'user',
                content:
                  `CURRENT TIME: ${fmtTime(Date.now())}\n\n=== WHO THE USER IS ===\n${describeIdentities(identities)}\n\n=== EXISTING OPEN TASKS ===\n` +
                  (openTasks.length ? openTasks.join('\n') : '(none)') +
                  `\n\n=== CHAT MESSAGES ===\n${lines.join('\n')}`,
              },
            ],
            maxTokens: 2200,
            temperature: 0.1,
          });
        } catch (err) {
          // Retry later, but don't retry an unparseable/failed batch forever.
          for (const m of batch) m.attempts = (m.attempts || 0) + 1;
          for (const m of batch) if ((m.attempts || 0) >= 3) m.processed = true;
          d.meta.lastChatError = err.message;
          d.meta.lastChatErrorAt = Date.now();
          throw err;
        }

        const tasks = Array.isArray(data?.tasks) ? data.tasks : [];
        for (const raw of tasks) {
          if (this._applyExtractedTask(raw, byId, identities) === 'created') totalTasks++;
        }
        totalMemory += this.addMemory(data?.memory || []);

        for (const m of batch) m.processed = true;
        batches++;
        d.meta.lastChatProcessAt = Date.now();
        d.meta.lastChatError = null;
        this.store.save();
        this.onChange();
      }
      return { batches, totalTasks, totalMemory };
    } finally {
      this.processingChats = false;
      this.onChange();
    }
  }

  _findOwnerMessage(title, byId) {
    const tokens = normalizeTitle(title)
      .split(' ')
      .filter((w) => w.length >= 3 && !OWNER_STOPWORDS.has(w));
    let best = null;
    let bestScore = 0;
    if (tokens.length) {
      for (const m of byId.values()) {
        const hay = ' ' + normalizeTitle(m.text) + ' ';
        let score = 0;
        for (const tk of tokens) {
          if (hay.includes(' ' + tk + ' ') || (tk.length >= 6 && hay.includes(tk))) score++;
        }
        if (score > bestScore) {
          bestScore = score;
          best = m;
        }
      }
    }
    return best;
  }

  _applyExtractedTask(raw, byId, identities) {
    if (!raw || typeof raw !== 'object') return 'skipped';
    if (raw.aboutMe === false) return 'skipped';
    const title = String(raw.title || '').trim().slice(0, 140);
    if (!title) return 'skipped';
    const confidence = Number(raw.confidence ?? 0.7);
    if (!Number.isFinite(confidence) || confidence < 0.55) return 'skipped';
    const d = this.store.data;

    // Find the message this item came from (by word overlap), to double-check ownership in code.
    const ownerMsg = this._findOwnerMessage(title, byId);
    const ownedByFlags = ownerMsg ? Boolean(ownerMsg.private || ownerMsg.out || mentionsUser(ownerMsg.text, identities)) : false;
    if (raw.aboutMe !== true) {
      // The model didn't explicitly confirm it's about the user: only accept clear evidence.
      if (!ownedByFlags || confidence < 0.7) return 'skipped';
    } else if (!ownedByFlags && confidence < 0.7) {
      // Model says "about me" but nothing in the message points at the user — require high confidence.
      return 'skipped';
    }
    const priority = ['high', 'medium', 'low'].includes(raw.priority) ? raw.priority : 'medium';
    const kind = ['task', 'waiting', 'followup'].includes(raw.kind) ? raw.kind : 'task';
    const due = /^\d{4}-\d{2}-\d{2}$/.test(String(raw.due || '')) ? raw.due : null;
    const detail = String(raw.detail || '').trim().slice(0, 700);
    const now = Date.now();

    // 1) Merge into an explicitly referenced existing task.
    if (raw.existingTaskId) {
      const target = d.tasks.find((t) => t.id === raw.existingTaskId && (t.status === 'open' || t.status === 'doing'));
      if (target) {
        if (detail && detail.length > (target.detail || '').length - 5) target.detail = detail;
        if (due) target.due = due;
        if (priority !== target.priority) target.priority = priority;
        target.updatedAt = now;
        return 'merged';
      }
    }
    // 2) Dedupe by normalized title against open tasks.
    const norm = normalizeTitle(title);
    const existing = d.tasks.find(
      (t) => (t.status === 'open' || t.status === 'doing') && (normalizeTitle(t.title) === norm || (norm.length > 12 && normalizeTitle(t.title).includes(norm)))
    );
    if (existing) {
      if (detail && detail.length > (existing.detail || '').length - 5) existing.detail = detail;
      if (due) existing.due = due;
      existing.updatedAt = now;
      return 'merged';
    }
    const sourceMsg = ownerMsg;
    d.tasks.unshift({
      id: uid('task'),
      title,
      detail,
      priority,
      kind,
      due,
      source: sourceMsg?.source || (String(raw.chat || '').length && /rubika/i.test(raw.chat || '') ? 'rubika' : 'telegram'),
      chat: String(raw.chat || sourceMsg?.chatName || '').slice(0, 120),
      author: String(raw.author || '').slice(0, 120),
      confidence,
      status: 'open',
      jiraKey: null,
      createdAt: now,
      updatedAt: now,
    });
    if (d.tasks.length > 400) d.tasks.length = 400;
    return 'created';
  }

  // ---------- daily brief ----------
  async briefing() {
    if (this.briefingBusy) return this.store.data.brief;
    if (!this.llmReady) throw new Error('AI is not configured — add an API key and model in Settings');
    this.briefingBusy = true;
    this.onChange();
    try {
      const context = this.buildBoardContext({ maxChars: 15000 });
      const text = await this.llm.chatText({
        system: BRIEF_SYSTEM,
        messages: [{ role: 'user', content: context }],
        maxTokens: 900,
        temperature: 0.35,
      });
      this.store.data.brief = { text: text.trim(), ts: Date.now() };
      this.store.save();
      return this.store.data.brief;
    } finally {
      this.briefingBusy = false;
      this.onChange();
    }
  }

  // ---------- assistant ----------
  async ask(text, onDelta) {
    if (!this.llmReady) throw new Error('AI is not configured — add an API key and model in Settings');
    const question = String(text || '').trim();
    if (!question) throw new Error('Empty question');
    const d = this.store.data;
    const tokens = question.split(/[^\p{L}\p{N}]+/u).filter((t) => t.length >= 3);
    const hits = this.store.searchChatMessages(tokens, 25);
    let context = this.buildBoardContext({ maxChars: 12000 });
    if (hits.length) {
      context +=
        '\n\n=== RELEVANT CHAT MESSAGES (keyword search over Telegram/Rubika) ===\n' +
        hits
          .map((m) => `- ${fmtTime(m.ts)} [${m.source === 'telegram' ? 'Telegram' : 'Rubika'} · ${m.chatName || 'chat'}] ${m.out ? 'Me' : m.author || 'Unknown'}: ${clip(m.text.replace(/\s+/g, ' '), 300)}`)
          .join('\n');
    }
    const history = d.assistant.slice(-12).map((m) => ({ role: m.role, content: m.content }));
    const messages = [...history, { role: 'user', content: `${context}\n\n=== QUESTION ===\n${question}` }];
    const reply = await this.llm.chatStream({
      system: `${ASK_SYSTEM}\n\nToday is ${new Date().toISOString().slice(0, 10)}.`,
      messages,
      onDelta,
      maxTokens: 1600,
      temperature: 0.4,
    });
    d.assistant.push({ role: 'user', content: question, ts: Date.now() });
    d.assistant.push({ role: 'assistant', content: reply, ts: Date.now() });
    if (d.assistant.length > 60) d.assistant.splice(0, d.assistant.length - 60);
    this.store.save();
    return reply;
  }
}

function catKey(category) {
  const c = String(category || '').toLowerCase();
  if (c === 'done' || c === 'green') return 'done';
  if (c === 'indeterminate' || c === 'yellow' || c.includes('progress')) return 'indeterminate';
  return 'new';
}

module.exports = { Brain, catKey, buildIdentities, mentionsUser };
