import { balances, last4, roundMoney } from '../ledger/store.js';
import { checkLimits } from '../safety/limits.js';
import { resolveBeneficiary } from './resolveBeneficiary.js';

export const schema = {
  type: 'function',
  function: {
    name: 'stage_hk_remittance',
    description: 'Stage a Hong Kong HKD to Nigeria NGN remittance. Settles USDT on HSK Chain, then pays out to a Nigerian OPay or bank account. Does not send money. The user confirms with a passcode you will not see.',
    parameters: {
      type: 'object',
      properties: {
        amountHkd: { type: 'number', description: 'Amount in Hong Kong dollars' },
        recipientName: { type: 'string' },
        recipientBank: { type: 'string', description: 'Nigerian bank or wallet, for example OPay or GTBank' },
        accountNumber: { type: 'string', description: 'Nigerian account number' }
      },
      required: ['amountHkd', 'recipientName', 'recipientBank', 'accountNumber']
    }
  }
};

export function quoteHkd(book, amountHkd) {
  const usd = roundMoney(Number(amountHkd) * book.fx.hkdToUsd);
  const ngn = Math.round(usd * book.fx.mid);
  return { usd, ngn };
}

export function stageHkRemittance(book, args = {}, userId = 'inspector') {
  const amountHkd = Number(args.amountHkd);
  if (!amountHkd || amountHkd <= 0) return { status: 'REJECTED', reason: 'HKD amount must be greater than zero.' };

  const resolved = resolveBeneficiary(book, {
    recipientName: args.recipientName,
    bank: args.recipientBank,
    accountNumber: args.accountNumber
  });
  if (!resolved.verified) return { status: 'REJECTED', ...resolved };

  const { usd, ngn } = quoteHkd(book, amountHkd);
  const pending = {
    id: `hk_${Date.now()}`,
    idempotencyKey: '',
    kind: 'hk_remittance',
    amount: amountHkd,
    currency: 'HKD',
    usdEquivalent: usd,
    ngnEquivalent: ngn,
    recipientName: resolved.recipientName,
    bank: resolved.bank,
    accountLast4: resolved.accountLast4 || last4(args.accountNumber),
    status: 'pending_passcode',
    createdAt: new Date().toISOString()
  };
  pending.idempotencyKey = pending.id;

  const limits = checkLimits(book, pending);
  if (!limits.ok) return { status: 'REJECTED', reason: limits.reason, balances: balances(book) };

  book.pending[userId] = pending;
  book.transfers.push(pending);

  return {
    status: 'PENDING_PASSCODE',
    instruction: 'Repeat this quote exactly, then ask for the 4-digit passcode. Do not say the money has arrived.',
    quote: `${amountHkd.toLocaleString()} HKD → $${usd.toFixed(2)} USDT via HSP on HSK Chain → ₦${ngn.toLocaleString()} NGN`,
    summary: {
      recipientName: pending.recipientName,
      bank: pending.bank,
      accountLast4: pending.accountLast4,
      amountHkd,
      usd,
      ngn,
      fee: '0%',
      hkdPerUsd: book.fx.hkdToUsd,
      usdToNgn: book.fx.mid
    }
  };
}
