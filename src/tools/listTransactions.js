export const schema = {
  type: 'function',
  function: {
    name: 'list_transactions',
    description: 'Return recent ledger movements and their statuses.',
    parameters: {
      type: 'object',
      properties: { limit: { type: 'number' } }
    }
  }
};

const SEED = [
  { at: '2026-11-14T09:00:00.000Z', status: 'settled', description: 'Ikeja Electric meter 3382', amount: 8000, currency: 'NGN' },
  { at: '2026-11-28T15:00:00.000Z', status: 'settled', description: 'OPay Philip account 4721', amount: 15000, currency: 'NGN' }
];

export function listTransactions(book, args = {}) {
  const limit = args.limit || 8;
  const live = book.transfers.map(transfer => ({
    at: transfer.createdAt,
    status: transfer.status,
    description: `${transfer.recipientName || transfer.kind} · ${transfer.bank || ''} · ${transfer.accountLast4 || ''}`.trim(),
    amount: transfer.amount,
    currency: transfer.currency
  }));
  return { transactions: [...live].reverse().concat(SEED).slice(0, limit) };
}
