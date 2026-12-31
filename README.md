# MyBoard

A private, local-first desktop command center (Electron) for your work:

- **Jira (self-hosted)** — your sprint issues on a board grouped by status, live status-change detection with activity + notifications, drag-and-drop transitions, issue drawer with description/comments, add comments, and a **New issue** dialog with project/type/priority/due date/labels.
- **GitLab (self-hosted)** — merge requests you authored, are assigned to, or are asked to review, with pipeline/approval/conflict status; merged MR detection.
- **Telegram & Rubika** — signs in as *you* from the app UI (phone + login code, no config files), reads recent + incoming chats. For Telegram you can pick exactly which groups/channels/private chats are read (Settings → Telegram → chat picker); everything else is ignored.
- **AI brain** — any OpenAI-compatible API. Extracts tasks, waiting-ons and follow-ups from chats (deduped, with priority/due dates), writes a daily brief, keeps a durable memory of your work, and powers a chat assistant with live context + keyword search over stored messages — the assistant can also create Jira issues (tool calling, with duplicate check, smart summary/description drafting, and a plain-text fallback for models without tool support). Extraction is identity-aware: only items about *you* become tasks — DMs to you, messages that mention your names/usernames/IDs (auto from Telegram/Rubika/Jira/GitLab + custom aliases in Settings → AI), or commitments you made yourself; requests aimed at other people are ignored (prompt rules + code-level post-filter).
- Everything is stored locally in `~/Library/Application Support/MyBoard` (secrets encrypted with the macOS keychain).

## Run

```bash
cd /Users/m1cto/Desktop/myboard
npm start
```

For **native macOS notifications** (and a real MyBoard app in the Dock), run the packaged bundle instead:

```bash
npm run package:mac     # builds dist/MyBoard.app from the local Electron
open dist/MyBoard.app
```

Under `npm start`, macOS refuses Electron's own notifications (the dev binary is unsigned), so MyBoard falls back to Script Notifications (shown as "Script Editor"). In **Settings → General** there is a **Send test notification** button and an **Open notification settings** shortcut. If no notification appears, allow **MyBoard** (packaged) or **Script Editor** (dev) in System Settings → Notifications. Notifications fire on Jira status changes, new sprint issues, review requests, merged/closed MRs, tasks extracted from chats and Saved Messages notes. MyBoard plays its own chime for each notification (toggle: Settings → General → *Play a sound with notifications*) and silences the OS banner sound so they don't double up.

First launch: open **Settings** in the sidebar and fill in:

1. **AI model** — base URL (default `https://api.openai.com/v1`), API key, model name → *Test connection* → *Save*.
2. **Jira** — URL, auth type (Personal access token / email+token), token, JQL (default: your issues in open sprints), default project key and issue type for creating issues (the token needs Create Issues permission in that project).
3. **GitLab** — URL + private token (needs `api` or `read_api` scope).
4. **Telegram** — API ID + API Hash from https://my.telegram.org/apps, phone number, Save → *Send login code* → enter code (and two-step password if enabled).
5. **Rubika** — phone number, Save → *Send Rubika code* → enter the code (and password if two-step is enabled).

## Notes

- Rubika has no official public API for reading a personal account, so MyBoard uses the same client API as web.rubika.ir via the bundled `rubika` library (`src/main/vendor/rubika-client.mjs`, rebuilt with `npm run build:rubika`).
- Jira Cloud is not the target; the app uses the Jira Server/DC REST API (`/rest/api/2/...`).
- Telegram may require a proxy/VPN depending on your network (GramJS connects directly to Telegram DCs).
- `npm run smoke` boots the app, walks every view through the real renderer, and exits — useful after changes.

## Layout

```
src/main/main.js            Electron main: windows, IPC, polling, notifications, scheduler
src/main/store.js           Local JSON store + keychain-encrypted secrets
src/main/services/jira.js   Jira REST client, sprint sync, status-change diffing
src/main/services/gitlab.js GitLab MR sync + approvals + merged detection
src/main/services/telegram.js  GramJS (MTProto) login + chat reader
src/main/services/rubika.js    Rubika client login + chat reader
src/main/services/llm.js    OpenAI-compatible client (text, JSON, streaming)
src/main/services/brain.js  Extraction prompts, daily brief, assistant context, memory
src/preload/preload.js      contextBridge API exposed to the renderer
src/renderer/               index.html, styles.css, app.js (no build step)
```
