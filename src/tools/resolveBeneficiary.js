import { DIRECTORY, last4 } from '../ledger/store.js';

export const schema = {
  type: 'function',
  function: {
    name: 'resolve_beneficiary',
    description: 'Look up a bank and account number and return the verified account name. Does not send money.',
    parameters: {
      type: 'object',
      properties: {
        bank: { type: 'string' },
        accountNumber: { type: 'string' },
        recipientName: { type: 'string', description: 'Name the user used, if they did not give an account number' }
      }
    }
  }
};

export function resolveBeneficiary(_book, args = {}) {
  const accountNumber = String(args.accountNumber || '').replace(/\D/g, '');
  const bank = String(args.bank || '').toLowerCase();
  const name = String(args.recipientName || '').toLowerCase();

  const match = DIRECTORY.find(entry => {
    if (accountNumber && entry.accountNumber === accountNumber) return true;
    if (name && entry.name.toLowerCase().includes(name) && (!bank || entry.bank.toLowerCase().includes(bank))) return true;
    if (bank && entry.bank.toLowerCase().includes(bank) && name && entry.name.toLowerCase().includes(name)) return true;
    return false;
  });

  if (!match) {
    return { verified: false, reason: 'That account is not verified. Ask the user to check the bank and account number.' };
  }

  return {
    verified: true,
    recipientName: match.name,
    bank: match.bank,
    accountLast4: last4(match.accountNumber),
    newBeneficiary: false
  };
}
