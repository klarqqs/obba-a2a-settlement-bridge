import axios from 'axios';
import { systemPrompt } from './prompt.js';
import { redactArgs, runTool, tools } from '../tools/index.js';

const MODEL = () => process.env.AI_MODEL || 'grok-4.7';
const BASE = () => process.env.AI_BASE_URL || 'https://api.x.ai/v1';

async function complete(messages, log) {
  log('LLM_REASONING', `Calling ${MODEL()} with banking tools`);
  const response = await axios.post(
    `${BASE()}/chat/completions`,
    { model: MODEL(), messages, tools, tool_choice: 'auto', temperature: 0.4, max_tokens: 500 },
    { headers: { Authorization: `Bearer ${process.env.AI_API_KEY}` }, timeout: 45000 }
  );
  return response.data.choices[0].message;
}

export function speakTool(name, output) {
  if (!output || typeof output !== 'object') return null;
  if (output.status === 'REJECTED') return output.reason || 'That payment could not be prepared.';
  if (name === 'prepare_hsp_payment' && output.status === 'NEEDS_DETAILS') {
    const quote = output.quote
      ? `${output.quote.usdValue} USD → ${output.quote.targetValue} ${output.quote.to} at ${output.quote.rate} ${output.quote.to} per $1, 0% fee. `
      : '';
    return `I can send that. ${quote}I still need ${(output.missing || []).join(', ')}.`;
  }
  if (name === 'prepare_hsp_payment' && output.status === 'PENDING_PASSCODE') {
    const item = output.summary;
    return `Ready to send ${item.sourceAmount} ${item.sourceCurrency} (${item.targetAmount} ${item.targetCurrency}) to ${item.recipientName} (${item.bank} · ${item.accountIdentifier}). Tap Confirm to send it now.`;
  }
  if (name === 'prepare_hk_remittance' && output.status === 'PENDING_PASSCODE') {
    const item = output.summary;
    return `Ready to send ${Number(item.amountHkd).toLocaleString()} HKD ($${Number(item.usd).toFixed(2)} USDT) to ${item.recipientName} (${item.bank} · ${item.accountLast4}). They receive ₦${Number(item.ngn).toLocaleString()}. Tap Confirm to send it now.`;
  }
  if (output.status === 'LOCKED_AWAITING_PIN') {
    const types = output.revealType || [];
    if (types.includes('HKD_ACCOUNT') || output.currency === 'HKD') {
      const bank = output.bankName || 'Bank of China (Hong Kong)';
      const last = output.accountLast4 || '4821';
      return `Happy to help! 🇭🇰 I can unlock your Hong Kong (HKD) virtual account at *${bank}* ending •••• ${last} so your sender can pay locally via HK FPS with zero wire fees.\n\nQuick passcode check first — tap *Confirm* below to view your details. 🔒`;
    }
    return 'Happy to help. I can show that after a quick passcode check. Tap *Confirm* below. 🔒';
  }
  if (name === 'get_onchain_wallet' && output.address) {
    return `Your HSK Chain wallet is ${output.address}.\n${output.explorerUrl}`;
  }
  if (name === 'get_balance' && output.balances) {
    const wallet = output.balances;
    const who = output.userName || 'there';
    const rate = Number(output.fxRate || 0).toLocaleString();
    return [
      `Hey ${who}! 👋 Here's where your balances stand:`,
      '',
      `• *USD Wallet:* $${Number(wallet.USD).toFixed(2)}`,
      `• *Naira Wallet:* ₦${Number(wallet.NGN).toLocaleString()}`,
      `• *USDT (HSK Chain):* ${Number(wallet.USDT).toFixed(2)} USDT`,
      '',
      `Today's rate is *₦${rate}/$1* with 0% fee. Want to send money or convert some funds?`
    ].join('\n');
  }
  if (name === 'get_rate' && output.available) {
    const naira = Number(output.mid).toLocaleString();
    const perHkd = Math.round(Number(output.mid) / 7.8).toLocaleString();
    return `Today's rate is *₦${naira} per $1* (and *₦${perHkd} per HKD*). That's the live mid-market rate with *0% Obba fee*. ✅\n\nWould you like to convert some funds or make a transfer?`;
  }
  return null;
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
    const lines = [];
    for (const call of calls) {
      const raw = call.function.arguments || '{}';
      const args = typeof raw === 'string' ? JSON.parse(raw) : raw;
      called.push(call.function.name);
      log('TOOL_INVOKED', call.function.name, redactArgs(args));
      const output = runTool(call.function.name, args, book, userId);
      log('TOOL_RESULT', call.function.name, output);
      lines.push(speakTool(call.function.name, output));
      messages.push({
        role: 'tool',
        tool_call_id: call.id,
        content: JSON.stringify(output)
      });
    }

    if (lines.every(Boolean)) {
      const unique = lines.filter((line, index) => line !== lines[index - 1]);
      log('REPLY_READY', 'Banking reply sent without a second model call');
      return { reply: unique.join('\n\n'), called };
    }
  }

  return { reply: 'I could not finish that. Ask me again in one line.', called };
}
