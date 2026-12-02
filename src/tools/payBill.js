import { checkLimits } from '../safety/limits.js';
import { balances } from '../ledger/store.js';

export const schema = {
  type: 'function',
  function: {
    name: 'pay_bill',
    description: 'Propose an airtime, data or bill payment. Does not pay. The user confirms with a passcode you will not see.',
    parameters: {
      type: 'object',
      properties: {
        biller: { type: 'string' },
        product: { type: 'string', enum: ['airtime', 'data', 'electricity', 'tv'] },
        amount: { type: 'number' },
        customerRef: { type: 'string', description: 'Phone number or meter number' }
      },
      required: ['biller', 'product', 'amount']
    }
  }
};

export function payBill(book, args = {}, userId = 'inspector') {
  const amount = Number(args.amount);
  if (!amount || amount <= 0) return { status: 'REJECTED', reason: 'Amount must be greater than zero.' };
  const ref = String(args.customerRef || '');
  const pending = {
    id: `bill_${Date.now()}`,
    idempotencyKey: '',
    kind: 'bill',
    amount,
    currency: 'NGN',
    recipientName: args.biller,
    bank: args.product,
    accountLast4: ref.replace(/\D/g, '').slice(-4) || '0000',
    customerRefLast4: ref.replace(/\D/g, '').slice(-4),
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
    instruction: 'Repeat biller, product, reference last four and amount, then ask for the passcode. Do not say it is paid.',
    summary: {
      recipientName: pending.recipientName,
      bank: pending.bank,
      accountLast4: pending.accountLast4,
      amount: pending.amount,
      currency: 'NGN'
    }
  };
}
