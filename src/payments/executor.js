import { balances, postMovement, roundMoney } from '../ledger/store.js';
import { checkLimits } from '../safety/limits.js';
import { settleViaHSP } from './hsp.js';

export async function executePending(book, userId, log, settle = settleViaHSP) {
  const pending = book.pending[userId];
  if (!pending) return { ok: false, reply: 'Nothing is waiting for a passcode.' };

  if (book.executed.has(pending.idempotencyKey)) {
    log('IDEMPOTENT_REPLAY', `Transfer ${pending.idempotencyKey} already settled`);
    return {
      ok: true,
      duplicate: true,
      reply: 'That payment already went through. I will not send it again.'
    };
  }

  const limits = checkLimits(book, pending);
  if (!limits.ok) {
    log('LIMIT_BLOCKED', limits.reason);
    return { ok: false, reply: limits.reason };
  }

  const usdEquivalent = pending.usdEquivalent
    ?? (pending.currency === 'NGN' ? pending.amount / book.fx.mid : pending.amount);
  const ngnEquivalent = pending.ngnEquivalent
    ?? ((pending.currency === 'USD' || pending.currency === 'USDT')
      ? Math.round(pending.amount * book.fx.mid)
      : pending.amount);

  const started = Date.now();
  const settlement = await settle({
    serviceType: pending.kind === 'hk_remittance' ? 'HK_TO_NG_REMITTANCE' : pending.kind,
    recipient: `${pending.recipientName} · ${pending.bank} · ${pending.accountLast4}`,
    amount: pending.amount,
    currency: pending.currency,
    usdEquivalent,
    ngnEquivalent,
    fxRate: book.fx.mid,
    hkdAmount: pending.kind === 'hk_remittance' ? pending.amount : undefined,
    idempotencyKey: pending.idempotencyKey,
    log
  });
  const elapsedSeconds = ((Date.now() - started) / 1000).toFixed(1);

  const offshore = pending.kind === 'hk_remittance' || pending.fundedOffshore;
  if (offshore) {
    log('LEDGER_POSTED', 'Source funds sit outside the local wallet. No local balance was debited.', {
      idempotencyKey: pending.idempotencyKey
    });
  } else if (pending.kind === 'conversion') {
    const ngnOut = pending.conversionOut?.amount || ngnEquivalent;
    postMovement(book, { side: 'debit', currency: pending.currency, amount: pending.amount, memo: pending.idempotencyKey, transferId: pending.id });
    postMovement(book, { side: 'credit', currency: pending.conversionOut?.currency || 'NGN', amount: ngnOut, memo: pending.idempotencyKey, transferId: pending.id });
  } else {
    postMovement(book, {
      side: 'debit',
      currency: pending.debitCurrency || pending.currency,
      amount: pending.debitAmount ?? pending.amount,
      memo: pending.idempotencyKey,
      transferId: pending.id
    });
    if (pending.kind === 'card_fund') {
      book.virtualCard.balanceUsd = roundMoney(book.virtualCard.balanceUsd + pending.amount);
    }
  }

  book.executed.add(pending.idempotencyKey);
  pending.status = 'executed';
  book.pending[userId] = null;
  if (!offshore) {
    log('LEDGER_POSTED', `Debited ${pending.debitAmount ?? pending.amount} ${pending.debitCurrency || pending.currency}`, { idempotencyKey: pending.idempotencyKey });
  }

  const wallet = balances(book);
  const service = [pending.recipientName, pending.bank].filter(Boolean).join(' ');
  const accountShown = pending.kind === 'global_payout' ? pending.accountIdentifier : pending.accountLast4;
  const serviceLine = accountShown ? `${service} (${accountShown})` : service;
  const amountLine = pending.currency === 'NGN'
    ? `₦${Number(pending.amount).toLocaleString()} NGN`
    : `${Number(pending.amount).toLocaleString()} ${pending.currency}`;
  const balancesLine = `$${Number(roundMoney(wallet.USD)).toFixed(2)} USD | ₦${Math.round(wallet.NGN).toLocaleString()} NGN | Card $${Number(roundMoney(book.virtualCard.balanceUsd)).toFixed(2)}`;

  if (pending.kind === 'hk_remittance') {
    const reply = [
      '✅ *Settled via HSP on HSK Chain*',
      '',
      `• *Service:* Hong Kong → Nigeria · ${serviceLine}`,
      `• *Sent:* ${Number(pending.amount).toLocaleString()} HKD ($${Number(usdEquivalent).toFixed(2)} USDT)`,
      `• *Family received:* ₦${Math.round(ngnEquivalent).toLocaleString()} NGN`,
      `• *FX Rate:* 1 USD = ₦${book.fx.mid.toLocaleString()} NGN (0% fee)`,
      `• *On-Chain Value:* $${Number(usdEquivalent).toFixed(2)} USDT`,
      '',
      '*Obba + HSP vs a traditional wire*',
      `• *Speed:* ${elapsedSeconds}s vs 2–5 business days`,
      '• *Fee:* $0.00 (0%) vs about $35–$50',
      '• *FX spread:* 0% mid-market vs 3.5%–6%',
      '',
      '🔍 *Verify On-Chain:*',
      settlement.explorerUrl
    ].join('\n');
    return {
      ok: true,
      reply,
      explorerUrl: settlement.explorerUrl,
      txHash: settlement.txHash,
      receiptMeta: receiptCard(pending, settlement, elapsedSeconds, usdEquivalent, ngnEquivalent)
    };
  }

  if (pending.kind === 'global_payout') {
    const reply = [
      '✅ *Settled via HSP on HSK Chain*',
      '',
      `• *Service:* ${pending.destinationCountry} · ${serviceLine}`,
      `• *Amount:* ${Number(pending.amount).toLocaleString()} ${pending.displayCurrency || pending.currency} → ${Number(pending.targetAmount).toLocaleString()} ${pending.targetCurrency}`,
      `• *FX Rate:* ${Number(pending.targetAmount / pending.usdEquivalent).toFixed(2)} ${pending.targetCurrency} per $1 (0% fee)`,
      `• *On-Chain Value:* $${Number(usdEquivalent).toFixed(2)} USDT`,
      `• *Balances:* ${balancesLine}`,
      '',
      '🔍 *Verify On-Chain:*',
      settlement.explorerUrl
    ].join('\n');
    return {
      ok: true,
      reply,
      explorerUrl: settlement.explorerUrl,
      txHash: settlement.txHash,
      receiptMeta: receiptCard(pending, settlement, elapsedSeconds, usdEquivalent, ngnEquivalent)
    };
  }

  const reply = [
    '✅ *Settled via HSP on HSK Chain*',
    '',
    `• *Service:* ${serviceLine}`,
    `• *Amount:* ${amountLine}`,
    `• *FX Rate:* 1 USD = ₦${book.fx.mid.toLocaleString()} NGN (0% fee)`,
    `• *On-Chain Value:* $${Number(usdEquivalent).toFixed(2)} USDT`,
    `• *Balances:* ${balancesLine}`,
    '',
    '🔍 *Verify On-Chain:*',
    settlement.explorerUrl
  ].join('\n');
  return {
    ok: true,
    reply,
    explorerUrl: settlement.explorerUrl,
    txHash: settlement.txHash,
    receiptMeta: receiptCard(pending, settlement, elapsedSeconds, usdEquivalent, ngnEquivalent)
  };
}

function receiptCard(pending, settlement, elapsedSeconds, usdEquivalent, ngnEquivalent) {
  const title = pending.kind === 'hk_remittance' ? 'HKD to NGN Remittance' : String(pending.kind || 'Settlement').replace(/_/g, ' ');
  return {
    title,
    sent: `${Number(pending.amount).toLocaleString()} ${pending.currency} ($${Number(usdEquivalent).toFixed(2)} USDT)`,
    received: pending.targetAmount
      ? `${Number(pending.targetAmount).toLocaleString()} ${pending.targetCurrency}`
      : `NGN ${Math.round(ngnEquivalent).toLocaleString()}`,
    recipient: `${pending.recipientName} (${pending.bank} ending ${pending.accountLast4})`,
    speed: `${elapsedSeconds}s (vs 2-5 days wire)`,
    fee: '$0.00 (0% Obba + HSP fee)',
    txHash: settlement.txHash
  };
}
