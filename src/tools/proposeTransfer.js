import { balances } from '../ledger/store.js';
import { checkLimits } from '../safety/limits.js';
import { resolveBeneficiary } from './resolveBeneficiary.js';

export const schema = {
  type: 'function',
  function: {
    name: 'propose_transfer',
    description: 'Prepare a transfer, a USD to NGN conversion, or virtual dollar card funding. Money moves only after the passcode check, which you cannot see, and then settles on HSK Chain.',
    parameters: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['transfer', 'conversion', 'card_fund'] },
        amount: { type: 'number' },
        currency: { type: 'string', enum: ['USD', 'NGN', 'USDT'] },
        toCurrency: { type: 'string', enum: ['USD', 'NGN', 'USDT'] },
        recipientName: { type: 'string' },
        bank: { type: 'string' },
        accountNumber: { type: 'string' }
      },
      required: ['kind', 'amount', 'currency']
    }
  }
};

export function proposeTransfer(book, args = {}, userId = 'inspector') {
  const amount = Number(args.amount);
  const currency = args.currency;
  if (!amount || amount <= 0) return { status: 'REJECTED', reason: 'Amount must be greater than zero.' };

  const pending = {
    id: `tr_${Date.now()}`,
    idempotencyKey: '',
    kind: args.kind || 'transfer',
    amount,
    currency,
    toCurrency: args.toCurrency || null,
    status: 'pending_passcode',
    createdAt: new Date().toISOString()
  };
  pending.idempotencyKey = pending.id;

  if (pending.kind === 'transfer') {
    const resolved = resolveBeneficiary(book, args);
    if (!resolved.verified) return { status: 'REJECTED', ...resolved };
    pending.recipientName = resolved.recipientName;
    pending.bank = resolved.bank;
    pending.accountLast4 = resolved.accountLast4;
    pending.newBeneficiary = resolved.newBeneficiary;
  } else if (pending.kind === 'card_fund') {
    pending.recipientName = book.virtualCard.cardHolder;
    pending.bank = 'Obba Virtual Dollar Card';
    pending.accountLast4 = '8841';
    pending.currency = 'USD';
  } else {
    pending.recipientName = `${currency} to ${args.toCurrency || 'NGN'} conversion`;
    pending.bank = 'Obba FX';
    pending.accountLast4 = '0000';
    const ngnOut = Math.round(amount * book.fx.mid);
    pending.conversionOut = { amount: ngnOut, currency: args.toCurrency || 'NGN' };
  }

  const limits = checkLimits(book, pending);
  if (!limits.ok) return { status: 'REJECTED', reason: limits.reason, balances: balances(book) };

  book.pending[userId] = pending;
  book.transfers.push(pending);

  return {
    status: 'PENDING_PASSCODE',
    instruction: 'Repeat the summary, then ask the user to reply with their 4-digit passcode. Do not say the money has moved.',
    summary: {
      recipientName: pending.recipientName,
      bank: pending.bank,
      accountLast4: pending.accountLast4,
      amount: pending.amount,
      currency: pending.currency,
      conversionOut: pending.conversionOut || null
    }
  };
}
