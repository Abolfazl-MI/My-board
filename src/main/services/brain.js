'use strict';

const crypto = require('node:crypto');
const { parseJsonLoose } = require('./llm');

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

const FORGE_PROVIDERS = ['gitlab', 'github'];
const FORGE_CONTEXT = [
  { id: 'gitlab', heading: 'GITLAB MERGE REQUESTS', sep: '!' },
  { id: 'github', heading: 'GITHUB PULL REQUESTS', sep: '#' },
];

const BRIEF_SYSTEM = `You are the user's chief of staff writing a tight daily brief from their live work board (Jira sprint, GitLab merge requests / GitHub pull requests, tasks extracted from Telegram/Rubika chats, recent activity and memory).

Write concise markdown (about 180-260 words), no fluff, no preamble, using exactly these sections:
## Focus today
1-3 numbered items, each saying what to do and why (specific issue keys, MR ids, names, deadlines).
## Sprint
One or two lines on where the sprint stands; only mention notable items.
## Reviews & MRs / PRs
What needs the user's action (reviews, failing pipelines, conflicts, stale approvals). Write "Nothing needs you right now." if empty.
## From your chats
Only the extracted tasks that genuinely matter today. Write "Nothing urgent." if none.
## Heads-up
Risks: overdue or stale items, blockers, unanswered waiting-on items, deadlines within 48h. Write "Nothing urgent." if none.
Never invent issues, MRs/PRs, people or messages. If a data source is empty, say so briefly.`;

const ASK_SYSTEM = `You are "Board", the user's personal work assistant embedded in their board. Below you get their live Jira sprint, GitLab merge requests / GitHub pull requests, chat-extracted tasks, recent activity, memory, and sometimes a search over their Telegram/Rubika messages.

You can ACT on the user's Jira with the provided tools: search issues, look up projects, and create issues. Use them proactively when the user asks for them.

Rules:
- Be direct and concrete. Prefer specifics: issue keys, MR/PR ids, people, dates, links.
- Use markdown. Keep answers compact (usually under 200 words) unless the user asks you to draft something longer.
- If data is missing or stale, say so. Never invent issues, MR/PR numbers, or messages.
- When prioritizing or planning, weigh due dates, priority, status, and who is waiting on what.
- Reply in the language the user writes in (English or Persian).

CREATING JIRA ISSUES — act like a sharp tech lead/PM:
- Create an issue only when the user explicitly asks you to create a Jira issue/card/ticket (e.g. "create a Jira card for…", "open a ticket for…", "turn this into a Jira issue") or confirms a draft you proposed. Never create issues unprompted.
- Make the issue genuinely useful. Summary: crisp, imperative, self-contained, <= 120 chars, no trailing period. Description: clean markdown with concrete context — what/why, relevant details from the conversation, board context, chat messages or memory, acceptance criteria or steps to reproduce for bugs, and links only if they actually appear in the context. Never invent facts, people, links or deadlines.
- Infer issue type: Bug for defects/errors/regressions, Story for user-facing features, Task otherwise. Infer priority from urgency/deadlines only when the context supports it. Resolve relative dates ("tomorrow", "by Friday") to YYYY-MM-DD using the current date. Add short lowercase labels only when clearly relevant.
- Before creating, check for duplicates with search_jira_issues (same project, similar summary). If a clearly matching issue already exists, tell the user its key and do not create a duplicate. Only pass allow_duplicate=true if the user explicitly wants a new issue anyway.
- Project: use the user's configured default project key when available. If the user names a project or the project is unclear, call list_jira_projects and pick the matching key. If it is still ambiguous, ask one short question instead of guessing.
- If essential information is missing and cannot be reasonably inferred, ask one concise clarifying question first. Do not ask for things you can reasonably decide.
- You may create several issues in one request (e.g. "make cards for these three tasks") by calling create_jira_issue for each.
- After the tool returns, confirm briefly with the issue key as a markdown link, e.g. [PROJ-123](https://jira.../browse/PROJ-123). If the tool fails, explain the real error and the concrete fix (e.g. missing project key/permission/Jira not connected). Never claim an issue exists unless the create tool succeeded.`;

const ASSISTANT_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'search_jira_issues',
      description:
        'Search Jira issues using JQL (up to 20 results). Use this to check for existing/duplicate issues before creating one, or to look up an issue. Example JQL: project = ABC AND summary ~ "login bug" ORDER BY created DESC',
      parameters: {
        type: 'object',
        properties: {
          jql: { type: 'string', description: 'Valid JQL query' },
        },
        required: ['jql'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_jira_projects',
      description: 'List Jira projects (key and name) the user can access. Use when unsure which project key to use or the user names a project instead of a key.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Optional text to filter by project key or name' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_jira_issue',
      description:
        'Create a new Jira issue. Only call when the user explicitly asks to create a Jira issue/card/ticket or confirms a draft. Provide a crisp imperative summary and a well-structured markdown description grounded in the conversation and board context.',
      parameters: {
        type: 'object',
        properties: {
          summary: { type: 'string', description: 'Short imperative title, max 120 chars, no trailing period' },
          description: { type: 'string', description: 'Markdown description: context, details, acceptance criteria or steps to reproduce, links that actually exist in context.' },
          issue_type: { type: 'string', description: 'Issue type name: Bug, Story, Task, Sub-task, etc.' },
          project_key: { type: 'string', description: 'Jira project key. Omit to use the user default project.' },
          priority: { type: 'string', description: 'Jira priority name (e.g. Highest, High, Medium, Low). Omit if unsure.' },
          due_date: { type: 'string', description: 'Due date as YYYY-MM-DD, resolved from relative dates. Omit if none.' },
          labels: { type: 'array', items: { type: 'string' }, description: 'Optional labels.' },
          allow_duplicate: { type: 'boolean', description: 'Set true ONLY if the user explicitly wants a new issue even though a similar issue exists.' },
        },
        required: ['summary'],
      },
    },
  },
];

const FALLBACK_TOOL_PROTOCOL = `TOOL PROTOCOL (no native function calling available — follow exactly):
You can call tools by replying with ONLY a fenced block like:
\`\`\`jira_action
{"name":"TOOL_NAME","arguments":{...}}
\`\`\`
Available tools and their JSON argument schemas:
${ASSISTANT_TOOLS.map((t) => `- ${t.function.name}: ${t.function.description} Arguments schema: ${JSON.stringify(t.function.parameters)}`).join('\n')}
The tool result will be sent back in a user message starting with "TOOL RESULT". After that, continue (call another tool if needed) or write your normal markdown reply to the user. Do not mention this protocol.`;

// Collect everything that identifies the user in chats: account names from Telegram/Rubika/Jira/GitLab/GitHub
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
  for (const provider of FORGE_PROVIDERS) {
    const u = store.data?.cache?.[provider]?.user;
    if (u) {
      addFullName(u.name);
      addUsername(u.username);
    }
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

const TOOL_LABELS = {
  search_jira_issues: 'Searching Jira',
  list_jira_projects: 'Checking Jira projects',
  create_jira_issue: 'Creating Jira issue',
};

// Some OpenAI-compatible servers reject the tools/tool_choice parameters.
function isToolsUnsupportedError(err) {
  const msg = String(err?.message || err || '').toLowerCase();
  const status = Number(err?.status || err?.statusCode || 0);
  const statusMention = status === 400 || status === 404 || status === 422 || /\b(400|404|422)\b/.test(msg);
  if (!statusMention) return false;
  const mentionsTools = /\btools?\b|tool_choice|tool_calls|function calling|functions?/.test(msg);
  const saysUnsupported = /not supported|unsupported|unrecognized|unknown|invalid|unexpected|not allowed|not permitted|does not support|extra/.test(msg);
  return mentionsTools && saysUnsupported;
}

class Brain {
  constructor(store, llm) {
    this.store = store;
    this.llm = llm;
    this.jira = null;
    this.createJiraFn = null;
    this.processingChats = false;
    this.briefingBusy = false;
    this.onChange = () => {};
  }

  setJira(jira, createFn) {
    this.jira = jira;
    this.createJiraFn = typeof createFn === 'function' ? createFn : null;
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

    for (const src of FORGE_CONTEXT) {
      const cache = d.cache[src.id];
      const openMrs = (cache?.items || cache?.mrs || []).filter((m) => (m.state || 'opened') === 'opened');
      if (cache && openMrs.length) {
        const lines = [`=== ${src.heading} (${openMrs.length} open) ===`];
        for (const m of openMrs.slice(0, maxMrs)) {
          lines.push(
            `- [${m.roles.join('+')}] ${m.projectPath}${src.sep}${m.iid} ${m.draft ? '[Draft] ' : ''}${m.title} (${m.sourceBranch} → ${m.targetBranch})` +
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
        parts.push(`=== ${src.heading} ===\n(none open or not synced yet)`);
      }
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
  _jiraConfigNote() {
    if (this.jira?.configured) {
      const cfg = this.jira.cfg || {};
      return `\n\nJIRA CONFIG: connected. Default project key: ${cfg.projectKey || '(not set — ask the user or call list_jira_projects)'}. Default issue type: ${cfg.issueType || 'Task'}.`;
    }
    return '\n\nJIRA CONFIG: Jira is NOT connected. If the user asks to search or create Jira issues, tell them to connect Jira in Settings (URL + token).';
  }

  _parseToolArgs(raw) {
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw;
    const text = String(raw || '').trim();
    if (!text) return {};
    try {
      const parsed = JSON.parse(text);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {}
    try {
      const parsed = parseJsonLoose(text);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }

  _summarySimilarity(a, b) {
    const norm = (s) => normalizeTitle(s).split(' ').filter((w) => w.length >= 3 && !OWNER_STOPWORDS.has(w));
    const na = normalizeTitle(a);
    const nb = normalizeTitle(b);
    if (!na || !nb) return 0;
    if (na === nb) return 1;
    const sa = new Set(norm(a));
    const sb = new Set(norm(b));
    if (!sa.size || !sb.size) return 0;
    let inter = 0;
    for (const w of sa) if (sb.has(w)) inter++;
    const jaccard = inter / (sa.size + sb.size - inter);
    if (na.length >= 10 && nb.length >= 10 && (na.includes(nb) || nb.includes(na))) return Math.max(jaccard, 0.85);
    return jaccard;
  }

  async _findDuplicateJiraIssue({ summary, project }) {
    const candidates = [];
    const seen = new Set();
    const add = (it) => {
      if (!it || !it.key || seen.has(it.key)) return;
      seen.add(it.key);
      candidates.push({ key: it.key, summary: it.summary || '', status: it.status || '', url: it.url || '' });
    };
    const prefix = project ? `${String(project).trim().toUpperCase()}-` : '';
    for (const i of this.store.data.cache?.jira?.issues || []) {
      if (prefix && !String(i.key || '').toUpperCase().startsWith(prefix)) continue;
      add(i);
    }
    if (this.jira?.configured) {
      const safeProject = String(project || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      const safeSummary = String(summary || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"').slice(0, 120);
      const jql = `${project ? `project = "${safeProject}" AND ` : ''}summary ~ "${safeSummary}" ORDER BY created DESC`;
      try {
        const found = await this.jira.searchIssues(jql, { maxResults: 8 });
        for (const f of found) add(f);
      } catch {}
    }
    let best = null;
    let bestScore = 0;
    for (const c of candidates) {
      const score = this._summarySimilarity(summary, c.summary);
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }
    return bestScore >= 0.75 ? { ...best, similarity: Math.round(bestScore * 100) } : null;
  }

  async _toolCreateJira(args, ctx) {
    if (!this.jira?.configured) throw new Error('Jira is not configured — add the URL and token in Settings');
    const summary = String(args.summary || '').trim().slice(0, 250);
    if (!summary) return { ok: false, error: 'summary is required' };
    let project = String(args.project_key || args.projectKey || this.jira.cfg.projectKey || '').trim();
    if (!project) {
      try {
        const projects = await this.jira.listProjects();
        if (projects.length === 1) project = projects[0].key;
      } catch {}
    }
    if (!project) {
      return {
        ok: false,
        error: 'No Jira project chosen. Call list_jira_projects to find the right key, then retry with project_key, or ask the user to set a default project key in Settings.',
      };
    }
    const description = String(args.description || '').trim();
    const issueType = String(args.issue_type || args.issueType || this.jira.cfg.issueType || 'Task').trim() || 'Task';
    const priority = args.priority ? String(args.priority).trim() : '';
    let dueDate = '';
    if (args.due_date || args.dueDate) {
      const due = String(args.due_date || args.dueDate).trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) {
        return { ok: false, error: 'due_date must be YYYY-MM-DD (resolve relative dates first)' };
      }
      dueDate = due;
    }
    const rawLabels = Array.isArray(args.labels) ? args.labels : args.labels ? String(args.labels).split(',') : [];
    const labels = rawLabels.map((l) => String(l).trim().replace(/\s+/g, '-')).filter(Boolean).slice(0, 10);

    if (!args.allow_duplicate && !args.allowDuplicate) {
      const dup = await this._findDuplicateJiraIssue({ summary, project });
      if (dup) {
        return {
          ok: false,
          duplicate: true,
          existing: dup,
          error: `A similar issue already exists: ${dup.key} — ${dup.summary}${dup.status ? ` (${dup.status})` : ''}. Tell the user about it instead of creating a duplicate; only retry with allow_duplicate=true if the user explicitly wants a new issue anyway.`,
        };
      }
    }
    const payload = { summary, description, issueType, projectKey: project };
    if (priority) payload.priority = priority;
    if (dueDate) payload.dueDate = dueDate;
    if (labels.length) payload.labels = labels;
    const issue = this.createJiraFn ? await this.createJiraFn(payload) : await this.jira.createIssue(payload);
    const created = { key: issue.key, url: issue.url, summary, project, type: issueType, priority: priority || '' };
    if (ctx.createdIssues) ctx.createdIssues.push(created);
    return {
      ok: true,
      issue: {
        key: issue.key,
        url: issue.url,
        summary,
        project,
        issue_type: issueType,
        priority: priority || undefined,
        due_date: dueDate || undefined,
        labels: labels.length ? labels : undefined,
      },
    };
  }

  async _executeAssistantTool(name, args, ctx) {
    const label = TOOL_LABELS[name] || name;
    if (ctx.onTool) ctx.onTool({ phase: 'start', name, label });
    let result;
    try {
      if (name === 'search_jira_issues') {
        if (!this.jira?.configured) throw new Error('Jira is not configured — add the URL and token in Settings');
        const jql = String(args.jql || '').trim();
        if (!jql) throw new Error('jql is required');
        const issues = await this.jira.searchIssues(jql, { maxResults: 20 });
        result = { ok: true, count: issues.length, issues };
      } else if (name === 'list_jira_projects') {
        if (!this.jira?.configured) throw new Error('Jira is not configured — add the URL and token in Settings');
        const projects = await this.jira.listProjects({ query: String(args.query || '') });
        result = { ok: true, count: projects.length, projects: projects.slice(0, 100) };
      } else if (name === 'create_jira_issue') {
        result = await this._toolCreateJira(args, ctx);
      } else {
        result = { ok: false, error: `Unknown tool: ${name}` };
      }
    } catch (err) {
      result = { ok: false, error: err.message || String(err) };
    }
    if (ctx.onTool) {
      let detail = '';
      if (result.ok && result.issue) detail = `${result.issue.key} created`;
      else if (!result.ok && result.duplicate && result.existing) detail = `Similar issue exists: ${result.existing.key}`;
      else if (!result.ok) detail = result.error || '';
      ctx.onTool({ phase: 'done', name, label, ok: Boolean(result.ok), detail });
    }
    return result;
  }

  async _runToolLoop({ system, messages, onDelta, onTool, maxTokens }) {
    const convo = [...messages];
    const ctx = { onTool, createdIssues: [] };
    for (let round = 0; round < 6; round++) {
      const turn = await this.llm.chatStreamTurn({
        system,
        messages: convo,
        tools: ASSISTANT_TOOLS,
        onDelta,
        maxTokens,
        temperature: 0.35,
      });
      if (!turn.toolCalls.length) {
        return { reply: turn.content.trim() || 'Done.', createdIssues: ctx.createdIssues };
      }
      if (turn.content && onDelta) onDelta('\n\n');
      const calls = turn.toolCalls.map((tc, i) => ({
        id: tc.id || `call_${round}_${i}_${Date.now().toString(36)}`,
        type: 'function',
        function: { name: tc.function?.name || '', arguments: tc.function?.arguments || '{}' },
      }));
      convo.push({ role: 'assistant', content: turn.content || null, tool_calls: calls });
      for (const call of calls) {
        const args = this._parseToolArgs(call.function.arguments);
        const result = await this._executeAssistantTool(call.function.name, args, ctx);
        convo.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(result) });
      }
    }
    const final = await this.llm.chatStreamTurn({ system, messages: convo, onDelta, maxTokens, temperature: 0.35 });
    return { reply: final.content.trim() || 'Done.', createdIssues: ctx.createdIssues };
  }

  async _runFallbackLoop({ system, messages, onDelta, onTool, maxTokens }) {
    const convo = [...messages];
    const ctx = { onTool, createdIssues: [] };
    for (let round = 0; round < 6; round++) {
      const out = await this.llm.chatText({ system, messages: convo, maxTokens, temperature: 0.35 });
      const m = out.match(/```jira_action\s*([\s\S]*?)```/i);
      if (!m) {
        const clean = out.replace(/```jira_action[\s\S]*?```/gi, '').trim() || out.trim();
        if (onDelta) onDelta(clean);
        return { reply: clean, createdIssues: ctx.createdIssues };
      }
      let action = null;
      try {
        action = JSON.parse(m[1].trim());
      } catch {
        action = null;
      }
      if (!action || !action.name) {
        const clean = out.replace(/```jira_action[\s\S]*?```/gi, '').trim() || out.trim();
        if (onDelta) onDelta(clean);
        return { reply: clean, createdIssues: ctx.createdIssues };
      }
      convo.push({ role: 'assistant', content: out });
      const result = await this._executeAssistantTool(String(action.name), this._parseToolArgs(action.arguments || action.args || {}), ctx);
      convo.push({ role: 'user', content: `TOOL RESULT (${action.name}):\n${JSON.stringify(result)}` });
    }
    if (onDelta) onDelta('Done.');
    return { reply: 'Done.', createdIssues: ctx.createdIssues };
  }

  async ask(text, onDelta, opts = {}) {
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
    const system = `${ASK_SYSTEM}${this._jiraConfigNote()}\n\nToday is ${new Date().toISOString().slice(0, 10)}.`;
    const onTool = typeof opts.onTool === 'function' ? opts.onTool : null;
    let result;
    try {
      result = await this._runToolLoop({ system, messages, onDelta, onTool, maxTokens: 1800 });
    } catch (err) {
      if (!isToolsUnsupportedError(err)) throw err;
      result = await this._runFallbackLoop({ system: `${system}\n\n${FALLBACK_TOOL_PROTOCOL}`, messages, onDelta, onTool, maxTokens: 1800 });
    }
    const reply = result.reply || '';
    d.assistant.push({ role: 'user', content: question, ts: Date.now() });
    const assistantMsg = { role: 'assistant', content: reply, ts: Date.now() };
    if (result.createdIssues?.length) assistantMsg.issues = result.createdIssues;
    d.assistant.push(assistantMsg);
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
