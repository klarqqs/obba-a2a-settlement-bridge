import { balances, roundMoney, spentTodayNgn } from '../ledger/store.js';

export const DAILY_LIMIT_NGN = 500000;

export function toNgn(book, amount, currency) {
  if (currency === 'NGN') return Number(amount);
  if (currency === 'USD' || currency === 'USDT') return Number(amount) * book.fx.mid;
  return Number(amount) * book.fx.mid;
}

export function checkLimits(book, pending) {
  if (pending.kind === 'hk_remittance' || pending.fundedOffshore) {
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
  const debitCurrency = pending.debitCurrency || pending.currency;
  const debitAmount = pending.debitAmount ?? pending.amount;
  const available = wallet[debitCurrency] ?? 0;
  if (available < debitAmount) {
    return {
      ok: false,
      reason: `Your ${debitCurrency} balance is ${available.toLocaleString()}, which is not enough for ${debitAmount.toLocaleString()} ${debitCurrency}.`
    };
  }

  const nextSpend = spentTodayNgn(book) + toNgn(book, debitAmount, debitCurrency);
  if (nextSpend > DAILY_LIMIT_NGN) {
    return {
      ok: false,
      reason: `That would pass today's limit of ₦${DAILY_LIMIT_NGN.toLocaleString()}. Nothing was sent.`
    };
  }

  return { ok: true, available: roundMoney(available) };
}
