import { ledger } from '../ledger/store.js';
import { gatePasscode } from '../safety/passcode.js';
import { runAgent } from '../agent/loop.js';
import { executePending } from '../payments/executor.js';
import { getOnchainWallet } from '../tools/getOnchainWallet.js';

function historyFor(userId) {
  if (!ledger.history[userId]) ledger.history[userId] = [];
  return ledger.history[userId];
}

function remember(userId, userText, reply) {
  const history = historyFor(userId);
  history.push({ role: 'user', content: userText }, { role: 'assistant', content: reply });
  if (history.length > 12) ledger.history[userId] = history.slice(-12);
}

function makeLogger() {
  const logs = [];
  const log = (step, detail, payload = null) => {
    logs.push({
      time: new Date().toISOString().split('T')[1].slice(0, 8),
      step,
      detail,
      payload
    });
  };
  return { logs, log };
}

export function cancelPending(userId) {
  const had = Boolean(ledger.pending[userId]);
  delete ledger.pending[userId];
  return had;
}

export async function handleTurn({ userId = 'inspector', text, channel = 'inspector', confirm = false }) {
  const { logs, log } = makeLogger();
  const incoming = confirm ? ledger.passcode : String(text || '');
  log('WHATSAPP_INBOUND', `User message received on ${channel}`);

  const gate = gatePasscode(incoming, {
    pending: ledger.pending[userId],
    passcode: ledger.passcode
  });

  ledger.messages.push({
    userId,
    direction: 'in',
    at: new Date().toISOString(),
    body: gate.kind === 'model' ? incoming : '[redacted]',
    channel
  });

  try {
    if (gate.kind === 'passcode') {
      log(gate.ok ? 'PASSCODE_VERIFIED' : 'PASSCODE_FAILED', 'Passcode checked by code. The model did not see it.');
      const result = gate.ok
        ? await executePending(ledger, userId, log)
        : { reply: 'That passcode is not correct. Nothing was sent.' };
      remember(userId, '[passcode]', result.reply);
      ledger.messages.push({ userId, direction: 'out', at: new Date().toISOString(), body: result.reply, channel });
      return {
        reply: result.reply,
        explorerUrl: result.explorerUrl || null,
        receiptMeta: result.receiptMeta || null,
        awaitingPasscode: Boolean(ledger.pending[userId]),
        logs
      };
    }

    if (gate.kind === 'nothing_pending') {
      const reply = 'There is no payment waiting for a passcode.';
      remember(userId, '[redacted]', reply);
      return { reply, explorerUrl: null, logs };
    }

    if (!process.env.AI_API_KEY) {
      return { reply: 'The assistant model is not configured.', explorerUrl: null, logs, error: true };
    }

    const agent = await runAgent({
      message: gate.modelText,
      history: historyFor(userId),
      book: ledger,
      userId,
      log
    });
    let reply = agent.reply || 'I did not catch that. Ask me for a balance, a rate, or a transfer.';
    let explorerUrl = null;
    const asksForWallet = /wallet|on-?chain|hsk/i.test(gate.modelText) && /address/i.test(gate.modelText);
    if (asksForWallet && !reply.includes('0x')) {
      const wallet = getOnchainWallet();
      log('ONCHAIN_WALLET', wallet.address, { explorerUrl: wallet.explorerUrl });
      reply = `Your HSK Chain Testnet wallet is ${wallet.address}.\n${wallet.explorerUrl}`;
      explorerUrl = wallet.explorerUrl;
    }
    remember(userId, gate.modelText, reply);
    ledger.messages.push({ userId, direction: 'out', at: new Date().toISOString(), body: reply, channel });
    return {
      reply,
      explorerUrl,
      receiptMeta: null,
      awaitingPasscode: Boolean(ledger.pending[userId]),
      logs
    };
  } catch (error) {
    const detail = error.response?.data?.error?.message || error.message;
    log('ERROR', detail);
    return { reply: `Error: ${detail}`, explorerUrl: null, logs, error: true };
  }
}
