import { balances, roundMoney, spentTodayNgn } from '../ledger/store.js';

export const DAILY_LIMIT_NGN = 500000;

export function toNgn(book, amount, currency) {
  if (currency === 'NGN') return Number(amount);
  if (currency === 'USD' || currency === 'USDT') return Number(amount) * book.fx.mid;
  return Number(amount) * book.fx.mid;
}

export function checkLimits(book, pending) {
  if (pending.kind === 'hk_remittance') {
    const ngn = pending.ngnEquivalent || 0;
    if (spentTodayNgn(book) + ngn > DAILY_LIMIT_NGN) {
      return {
        ok: false,
        reason: `That would pass today's limit of ₦${DAILY_LIMIT_NGN.toLocaleString()}. Nothing was sent.`
      };
    }
    return { ok: true };
  }

  const wallet = balances(book);
  const available = wallet[pending.currency] ?? 0;
  if (available < pending.amount) {
    return {
      ok: false,
      reason: `Your ${pending.currency} balance is ${available.toLocaleString()}, which is not enough for ${pending.amount.toLocaleString()} ${pending.currency}.`
    };
  }

  const nextSpend = spentTodayNgn(book) + toNgn(book, pending.amount, pending.currency);
  if (nextSpend > DAILY_LIMIT_NGN) {
    return {
      ok: false,
      reason: `That would pass today's limit of ₦${DAILY_LIMIT_NGN.toLocaleString()}. Nothing was sent.`
    };
  }

  return { ok: true, available: roundMoney(available) };
}
