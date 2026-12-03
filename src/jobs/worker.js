import { ledger } from '../ledger/store.js';
import { gatePasscode } from '../safety/passcode.js';
import { isPidgin, lockReveal, revealTypesFor, sealReply, unlockReveal } from '../safety/reveal.js';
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
    console.log(`[${step}] ${detail}`);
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
  const had = Boolean(ledger.pending[userId]) || Boolean(ledger.pendingReveal[userId]?.length);
  delete ledger.pending[userId];
  delete ledger.pendingReveal[userId];
  return had;
}

export async function handleTurn({ userId = 'inspector', text, channel = 'inspector', confirm = false }) {
  const { logs, log } = makeLogger();
  const incoming = confirm ? ledger.passcode : String(text || '');
  log('WHATSAPP_INBOUND', `User message received on ${channel}`);
  if (!confirm && !/^\d{4}$/.test(incoming.trim())) {
    ledger.locale[userId] = isPidgin(incoming) ? 'pidgin' : 'english';
  }

  const gate = gatePasscode(incoming, {
    pending: ledger.pending[userId],
    pendingReveal: ledger.pendingReveal[userId],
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
      if (!gate.ok) {
        const reply = ledger.locale[userId] === 'pidgin'
          ? 'That passcode no correct. Nothing show, and nothing send.'
          : 'That passcode is not correct. Nothing was revealed and nothing was sent.';
        remember(userId, '[passcode]', reply);
        return {
          reply,
          explorerUrl: null,
          receiptMeta: null,
          awaitingPasscode: true,
          logs
        };
      }

      let reply = '';
      let explorerUrl = null;
      let receiptMeta = null;
      if (ledger.pending[userId]) {
        const paid = await executePending(ledger, userId, log);
        reply = paid.reply;
        explorerUrl = paid.explorerUrl || null;
        receiptMeta = paid.receiptMeta || null;
      }
      if (ledger.pendingReveal[userId]?.length) {
        log('PIN_VERIFIED', `Unlocked ${ledger.pendingReveal[userId].join(', ')}`);
        const revealed = unlockReveal(ledger, userId);
        reply = reply ? `${reply}\n\n${revealed}` : revealed;
      }
      if (!reply) reply = 'There is nothing waiting for a passcode.';
      remember(userId, '[passcode]', reply);
      ledger.messages.push({ userId, direction: 'out', at: new Date().toISOString(), body: reply, channel });
      return {
        reply,
        explorerUrl,
        receiptMeta,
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

    const revealTypes = revealTypesFor(gate.modelText);
    if (revealTypes.length) {
      lockReveal(ledger, userId, revealTypes);
      log('REVEAL_LOCKED', `Passcode required before ${revealTypes.join(', ')}`);
    }

    const agent = await runAgent({
      message: gate.modelText,
      history: historyFor(userId),
      book: ledger,
      userId,
      log
    });
    let reply = sealReply(
      agent.reply || 'I did not catch that. Ask me for a balance, a rate, or a transfer.',
      ledger,
      userId
    );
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
      awaitingPasscode: Boolean(ledger.pending[userId] || ledger.pendingReveal[userId]?.length),
      logs
    };
  } catch (error) {
    const detail = error.response?.data?.error?.message || error.message;
    log('ERROR', detail);
    return { reply: `Error: ${detail}`, explorerUrl: null, logs, error: true };
  }
}
