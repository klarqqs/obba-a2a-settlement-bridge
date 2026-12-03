import { balances } from '../ledger/store.js';

export const schema = {
  type: 'function',
  function: {
    name: 'get_balance',
    description: 'Return each wallet balance for the authenticated user. Call this whenever the user asks how much they have.',
    parameters: { type: 'object', properties: {} }
  }
};

export function getBalance(book) {
  return {
    balances: balances(book),
    userName: book.userName || 'there',
    fxRate: book.fx.mid,
    asOf: new Date().toISOString()
  };
}
