import { lockReveal, maskedAccount } from '../safety/reveal.js';

export const schema = {
  type: 'function',
  function: {
    name: 'get_account_details',
    description: 'Look up the virtual receiving account that matches the sender country: Hong Kong is HKD, the US is USD, the UK is GBP, and the EU is EUR. Returns the bank name and last four digits only.',
    parameters: {
      type: 'object',
      properties: { currency: { type: 'string', enum: ['HKD', 'USD', 'EUR', 'GBP', 'AED', 'NGN'] } },
      required: ['currency']
    }
  }
};

export function getAccountDetails(book, args = {}, userId = 'inspector') {
  const masked = maskedAccount(args.currency);
  if (!masked) return { found: false, reason: `No ${args.currency || 'that'} virtual account is open.` };
  const gate = lockReveal(book, userId, `${masked.currency}_ACCOUNT`);
  return { found: true, ...masked, ...gate };
}
