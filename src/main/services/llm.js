'use strict';

const OpenAI = require('openai');

function isLocalBase(baseUrl) {
  try {
    const u = new URL(baseUrl);
    return ['localhost', '127.0.0.1', '0.0.0.0', '::1'].includes(u.hostname);
  } catch {
    return false;
  }
}

function parseJsonLoose(text) {
  if (!text) throw new Error('Empty response from the model');
  let t = String(text).trim();
  t = t.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  try {
    return JSON.parse(t);
  } catch {
    const start = t.indexOf('{');
    const end = t.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(t.slice(start, end + 1));
    }
    throw new Error('Model did not return valid JSON');
  }
}

function contentToString(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content.map((p) => (typeof p === 'string' ? p : p?.text || '')).join('');
  }
  return content == null ? '' : String(content);
}

class LLMService {
  constructor(store) {
    this.store = store;
  }

  get cfg() {
    return this.store.settings.llm;
  }

  get configured() {
    const key = this.store.getSecret('llm.apiKey');
    return Boolean(this.cfg.enabled && this.cfg.model && (key || isLocalBase(this.cfg.baseUrl)));
  }

  client() {
    const key = this.store.getSecret('llm.apiKey');
    return new OpenAI({
      apiKey: key || 'not-needed',
      baseURL: String(this.cfg.baseUrl || 'https://api.openai.com/v1').trim().replace(/\/+$/, ''),
      timeout: 180000,
      maxRetries: 1,
    });
  }

  _messages(system, messages) {
    return [{ role: 'system', content: system }, ...messages];
  }

  async chatText({ system, messages, maxTokens = 1200, temperature = 0.3 }) {
    if (!this.configured) throw new Error('AI is not configured — add an API key and model in Settings');
    const res = await this.client().chat.completions.create({
      model: this.cfg.model,
      messages: this._messages(system, messages),
      max_tokens: maxTokens,
      temperature,
    });
    return contentToString(res.choices?.[0]?.message?.content);
  }

  // One streamed assistant turn. Returns { content, toolCalls } so callers can
  // run a tool-calling loop. Without `tools` it behaves like chatStream().
  async chatStreamTurn({ system, messages, tools, toolChoice, onDelta, maxTokens = 1600, temperature = 0.4 }) {
    if (!this.configured) throw new Error('AI is not configured — add an API key and model in Settings');
    const params = {
      model: this.cfg.model,
      messages: this._messages(system, messages),
      max_tokens: maxTokens,
      temperature,
      stream: true,
    };
    if (Array.isArray(tools) && tools.length) {
      params.tools = tools;
      params.tool_choice = toolChoice || 'auto';
    }
    const stream = await this.client().chat.completions.create(params);
    let content = '';
    const slots = [];
    for await (const chunk of stream) {
      const delta = chunk.choices?.[0]?.delta || {};
      const text = contentToString(delta.content);
      if (text) {
        content += text;
        if (onDelta) onDelta(text);
      }
      if (Array.isArray(delta.tool_calls)) {
        for (const tc of delta.tool_calls) {
          const idx = Number.isInteger(tc.index) ? tc.index : 0;
          if (!slots[idx]) slots[idx] = { id: '', type: 'function', function: { name: '', arguments: '' } };
          if (tc.id) slots[idx].id = tc.id;
          if (tc.type) slots[idx].type = tc.type;
          if (tc.function?.name) slots[idx].function.name += tc.function.name;
          if (tc.function?.arguments !== undefined && tc.function?.arguments !== null) {
            const arg = tc.function.arguments;
            slots[idx].function.arguments += typeof arg === 'string' ? arg : JSON.stringify(arg);
          }
        }
      }
    }
    return { content, toolCalls: slots.filter(Boolean) };
  }

  async chatStream({ system, messages, onDelta, maxTokens = 1600, temperature = 0.4 }) {
    const turn = await this.chatStreamTurn({ system, messages, onDelta, maxTokens, temperature });
    return turn.content;
  }

  async chatJson({ system, messages, maxTokens = 2000, temperature = 0.2 }) {
    if (!this.configured) throw new Error('AI is not configured — add an API key and model in Settings');
    const client = this.client();
    const base = {
      model: this.cfg.model,
      messages: this._messages(system, messages),
      max_tokens: maxTokens,
      temperature,
    };
    let res;
    try {
      res = await client.chat.completions.create({ ...base, response_format: { type: 'json_object' } });
    } catch (err) {
      const msg = String(err?.message || '');
      // Many OpenAI-compatible servers reject response_format; retry without it.
      if (err?.status === 400 || /response_format|json_object/i.test(msg)) {
        res = await client.chat.completions.create(base);
      } else {
        throw err;
      }
    }
    return parseJsonLoose(contentToString(res.choices?.[0]?.message?.content));
  }

  async test() {
    const text = await this.chatText({
      system: 'You are a connectivity check. Reply with the single word: OK',
      messages: [{ role: 'user', content: 'ping' }],
      maxTokens: 16,
    });
    return { reply: text.trim().slice(0, 40) || 'OK' };
  }
}

module.exports = { LLMService, parseJsonLoose };
