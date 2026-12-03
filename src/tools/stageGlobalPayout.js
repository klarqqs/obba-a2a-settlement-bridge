import { balances, last4 } from '../ledger/store.js';
import { checkLimits } from '../safety/limits.js';
import { convertCurrency, currencyForCountry, RATES_PER_USD } from '../payments/fx.js';

export const schema = {
  type: 'function',
  function: {
    name: 'prepare_hsp_payment',
    description: 'Prepare a real payout to any country, an FX conversion, a card top-up, or a bill. Call this as soon as the destination is known, even if the recipient name, bank, or account number is still missing. Money moves only after the passcode check, which you cannot see, and then settles on HSK Chain.',
    parameters: {
      type: 'object',
      properties: {
        destinationCountry: { type: 'string', description: 'For example Hong Kong, Nigeria, United States, UK, Ghana, or Kenya' },
        recipientName: { type: 'string' },
        bankOrService: { type: 'string', description: 'Bank, HK FPS, mobile money, routing number, or wallet such as OPay or MTN MoMo' },
        accountOrMeter: { type: 'string', description: 'Account number, FPS ID, phone number, or meter number' },
        amount: { type: 'number' },
        sourceCurrency: { type: 'string', enum: ['USD', 'USDC', 'USDT', 'HKD', 'NGN', 'EUR', 'GBP'] },
        targetCurrency: { type: 'string', description: 'Local payout currency, such as HKD, NGN, USD, GBP, or EUR' }
      },
      required: ['destinationCountry', 'amount', 'sourceCurrency']
    }
  }
};

function blank(value) {
  return !String(value || '').trim();
}

export function stageGlobalPayout(book, args = {}, userId = 'inspector') {
  const sourceAmount = Number(args.amount ?? args.sourceAmount);
  const sourceCurrency = String(args.sourceCurrency || '').toUpperCase();
  const bankOrRail = args.bankOrService || args.bankOrRail;
  const accountIdentifier = args.accountOrMeter || args.accountIdentifier;
  const targetCurrency = String(args.targetCurrency || currencyForCountry(args.destinationCountry) || '').toUpperCase();
  const missing = [];
  if (blank(args.destinationCountry)) missing.push('destination country');
  if (!sourceAmount || sourceAmount <= 0) missing.push('amount');
  if (!RATES_PER_USD[sourceCurrency]) missing.push('source currency');
  if (!RATES_PER_USD[targetCurrency]) missing.push('payout currency');
  if (blank(args.recipientName)) missing.push('recipient full name');
  if (blank(bankOrRail)) missing.push('bank, FPS, or routing');
  if (blank(accountIdentifier)) missing.push('account number, FPS ID, or IBAN');

  const quote = sourceAmount > 0 && RATES_PER_USD[sourceCurrency] && RATES_PER_USD[targetCurrency]
    ? convertCurrency(sourceAmount, sourceCurrency, targetCurrency)
    : null;

  if (missing.length) {
    return {
      status: 'NEEDS_DETAILS',
      instruction: 'Give the FX quote, then ask only for the missing beneficiary details. Do not refuse the country. Do not say the money has moved.',
      missing,
      quote
    };
  }

  const identifier = String(accountIdentifier).trim();
  const drawsOnUsd = ['USD', 'USDC', 'GBP', 'EUR'].includes(sourceCurrency);
  const debitCurrency = drawsOnUsd ? 'USD' : sourceCurrency;
  const debitAmount = drawsOnUsd ? quote.usdValue : sourceAmount;
  const pending = {
    id: `gp_${Date.now()}`,
    idempotencyKey: '',
    kind: 'global_payout',
    amount: sourceAmount,
    currency: debitCurrency,
    debitCurrency,
    debitAmount,
    displayCurrency: sourceCurrency,
    recipientName: String(args.recipientName).trim(),
    bank: String(bankOrRail).trim(),
    accountIdentifier: identifier,
    accountLast4: last4(identifier) || identifier.slice(-4),
    destinationCountry: String(args.destinationCountry).trim(),
    targetCurrency,
    targetAmount: quote.targetValue,
    usdEquivalent: quote.usdValue,
    ngnEquivalent: Math.round(quote.usdValue * RATES_PER_USD.NGN),
    fundedOffshore: sourceCurrency === 'HKD',
    status: 'pending_passcode',
    createdAt: new Date().toISOString()
  };
  pending.idempotencyKey = pending.id;

  const limits = checkLimits(book, pending);
  if (!limits.ok) return { status: 'REJECTED', reason: limits.reason, balances: balances(book), quote };

  book.pending[userId] = pending;
  book.transfers.push(pending);
  return {
    status: 'PENDING_PASSCODE',
    instruction: 'Repeat the recipient, rail, account, source amount, and local payout amount, then ask for the 4-digit passcode once. Do not say the money has moved.',
    summary: {
      destinationCountry: pending.destinationCountry,
      recipientName: pending.recipientName,
      bank: pending.bank,
      accountIdentifier: pending.accountIdentifier,
      sourceAmount: pending.amount,
      sourceCurrency: pending.displayCurrency,
      targetAmount: pending.targetAmount,
      targetCurrency: pending.targetCurrency,
      usdValue: pending.usdEquivalent,
      ratePerUsd: RATES_PER_USD[targetCurrency],
      fee: '0%'
    }
  };
}
