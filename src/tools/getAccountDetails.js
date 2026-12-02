import { VIRTUAL_ACCOUNTS, last4 } from '../ledger/store.js';

export const schema = {
  type: 'function',
  function: {
    name: 'get_account_details',
    description: 'Return the user virtual account details for one currency.',
    parameters: {
      type: 'object',
      properties: { currency: { type: 'string', enum: ['USD', 'EUR', 'GBP', 'AED', 'NGN'] } },
      required: ['currency']
    }
  }
};

export function getAccountDetails(_book, args = {}) {
  const account = VIRTUAL_ACCOUNTS[args.currency];
  if (!account) return { found: false, reason: `No ${args.currency || 'that'} virtual account is open.` };
  return {
    found: true,
    ...account,
    accountLast4: last4(account.accountNumber)
  };
}
