const OPENING = { USD: 150.2, NGN: 42000, USDT: 85 };

export const DIRECTORY = [
  { name: 'Kolawole Oluwafemi', bank: 'OPay', accountNumber: '8131208415' },
  { name: 'Philip Okonkwo', bank: 'OPay', accountNumber: '0123454721' },
  { name: 'Kolawole Paul (Dayfi/Obba)', bank: 'Safe Haven MFB', accountNumber: '0044114591' },
  { name: 'Adaeze Nwosu', bank: 'GTBank', accountNumber: '0123456789' }
];

export const VIRTUAL_CARD = {
  cardHolder: 'KOLAWOLE PAUL',
  maskedPan: '4532 •••• •••• 8841',
  expiry: '09/29',
  balanceUsd: 25,
  status: 'ACTIVE'
};

export const VIRTUAL_ACCOUNTS = {
  USD: {
    currency: 'USD',
    accountName: 'Kolawole Paul (Dayfi/Obba)',
    bankName: 'Community Federal Savings Bank',
    accountNumber: '8492019482',
    routingOrBic: '026073150'
  },
  EUR: {
    currency: 'EUR',
    accountName: 'Kolawole Paul (Dayfi/Obba)',
    bankName: 'Banking Circle EUR',
    accountNumber: 'DE89370400440532013000',
    routingOrBic: 'COBADEFFXXX'
  },
  GBP: {
    currency: 'GBP',
    accountName: 'Kolawole Paul (Dayfi/Obba)',
    bankName: 'ClearBank UK',
    accountNumber: 'GB29NWBK60161331926819',
    routingOrBic: 'NWBKGB2L'
  },
  HKD: {
    currency: 'HKD',
    accountName: 'Kolawole Paul',
    bankName: 'Bank of China (Hong Kong) Limited',
    accountNumber: '884-920-194821',
    routingOrBic: '012',
    fpsId: '10948271'
  },
  AED: {
    currency: 'AED',
    accountName: 'Kolawole Paul (Dayfi/Obba)',
    bankName: 'Zand Bank',
    accountNumber: 'AE070331234567890123456',
    routingOrBic: 'ZANDAEAA'
  },
  NGN: {
    currency: 'NGN',
    accountName: 'Kolawole Paul (Dayfi/Obba)',
    bankName: 'Safe Haven MFB',
    accountNumber: '0044114591',
    routingOrBic: '090286'
  }
};

export function createLedger() {
  return {
    userName: 'Kolawole',
    passcode: '1234',
    opening: { ...OPENING },
    fx: { base: 'USD', quote: 'NGN', mid: 1357, hkdToUsd: 0.1282 },
    movements: [],
    transfers: [],
    tickets: [],
    messages: [],
    pending: {},
    pendingReveal: {},
    locale: {},
    executed: new Set(),
    history: {},
    virtualCard: { ...VIRTUAL_CARD }
  };
}

export const ledger = createLedger();

export function roundMoney(value) {
  return Math.round(Number(value) * 100) / 100;
}

export function balances(book = ledger) {
  const totals = { ...book.opening };
  for (const movement of book.movements) {
    const sign = movement.side === 'credit' ? 1 : -1;
    totals[movement.currency] = roundMoney((totals[movement.currency] || 0) + sign * movement.amount);
  }
  return totals;
}

export function last4(accountNumber) {
  return String(accountNumber || '').replace(/\D/g, '').slice(-4);
}

export function postMovement(book, movement) {
  book.movements.push({
    id: `mov_${book.movements.length + 1}`,
    at: new Date().toISOString(),
    ...movement,
    amount: roundMoney(movement.amount)
  });
}

export function spentTodayNgn(book = ledger) {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  return book.movements.reduce((sum, movement) => {
    if (movement.side !== 'debit' || new Date(movement.at) < start) return sum;
    const ngn = movement.currency === 'NGN' ? movement.amount : movement.amount * book.fx.mid;
    return sum + ngn;
  }, 0);
}
