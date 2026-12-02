import axios from 'axios';
import { systemPrompt } from './prompt.js';
import { redactArgs, runTool, tools } from '../tools/index.js';

const MODEL = () => process.env.AI_MODEL || 'grok-4.7';
const BASE = () => process.env.AI_BASE_URL || 'https://api.x.ai/v1';

async function complete(messages, log) {
  log('LLM_REASONING', `Calling ${MODEL()} with banking tools`);
  const response = await axios.post(
    `${BASE()}/chat/completions`,
    { model: MODEL(), messages, tools, tool_choice: 'auto' },
    { headers: { Authorization: `Bearer ${process.env.AI_API_KEY}` }, timeout: 45000 }
  );
  return response.data.choices[0].message;
}

export async function runAgent({ message, history, book, userId, log }) {
  const messages = [
    { role: 'system', content: systemPrompt() },
    ...history.slice(-8),
    { role: 'user', content: message }
  ];
  const called = [];

  for (let turn = 0; turn < 4; turn += 1) {
    const choice = await complete(messages, log);
    const calls = choice.tool_calls || [];
    if (calls.length === 0) {
      return { reply: choice.content || '', called };
    }

    messages.push(choice);
    for (const call of calls) {
      const raw = call.function.arguments || '{}';
      const args = typeof raw === 'string' ? JSON.parse(raw) : raw;
      called.push(call.function.name);
      log('TOOL_INVOKED', call.function.name, redactArgs(args));
      const output = runTool(call.function.name, args, book, userId);
      log('TOOL_RESULT', call.function.name, output);
      messages.push({
        role: 'tool',
        tool_call_id: call.id,
        content: JSON.stringify(output)
      });
    }
  }

  return { reply: 'I could not finish that. Ask me again in one line.', called };
}
