import { VIRTUAL_ACCOUNTS, last4 } from '../ledger/store.js';

const CARD = {
  holder: 'KOLAWOLE PAUL',
  pan: '4532 8910 4421 8841',
  expiry: '09/29',
  cvv: '842'
};

const SECRET_VALUES = [
  CARD.pan,
  CARD.pan.replace(/\s/g, ''),
  CARD.cvv,
  ...Object.values(VIRTUAL_ACCOUNTS).flatMap((account) => [account.accountNumber, account.accountNumber.replace(/\D/g, ''), account.routingOrBic, account.fpsId])
].filter((value) => String(value || '').length >= 4);

const NOTICE = 'Share only these receiving details with the sender. Never share your 4-digit passcode, CVV, or private keys with anyone. Obba will never ask you to.';

export function isPidgin(text) {
  return /\b(abeg|wahala|wetin|how far|send give|make we|you fit|i wan|una)\b/i.test(String(text || ''));
}

export function revealTypesFor(text) {
  const raw = String(text || '');
  const types = [];
  if (/\b(card|cvv)\b/i.test(raw) && /\b(show|share|give|my|details|number|cvv|debit)\b/i.test(raw)) {
    types.push('VIRTUAL_CARD');
  }

  const outboundOnly = /\b(send|remit|transfer)\b/i.test(raw) && !/\b(receive|receiving|inbound)\b/i.test(raw);
  const inbound = /\b(receive|receiving|inbound|sender|virtual account|account details|fps|account)\b/i.test(raw);
  if (!outboundOnly && inbound) {
    if (/\b(hong kong|hkd|hk fps)\b/i.test(raw)) types.push('HKD_ACCOUNT');
    if (/\b(united states|usa|usd|america)\b/i.test(raw)) types.push('USD_ACCOUNT');
    if (/\b(united kingdom|britain|\buk\b|gbp|london)\b/i.test(raw)) types.push('GBP_ACCOUNT');
    if (/\b(europe|euro|\beu\b|\beur\b|germany|france)\b/i.test(raw)) types.push('EUR_ACCOUNT');
  }

  const wantsAccount = /\b(account|routing|wire|iban|sort code|bank details|fps)\b/i.test(raw);
  if (wantsAccount) {
    const currencies = [
      ['HKD', 'HKD_ACCOUNT'],
      ['USD', 'USD_ACCOUNT'],
      ['EUR', 'EUR_ACCOUNT'],
      ['GBP', 'GBP_ACCOUNT'],
      ['AED', 'AED_ACCOUNT'],
      ['NGN', 'NGN_ACCOUNT']
    ];
    for (const [code, type] of currencies) {
      if (new RegExp(`\\b${code}\\b`, 'i').test(raw) && !types.includes(type)) types.push(type);
    }
    if (!types.some((type) => type.endsWith('_ACCOUNT')) && !outboundOnly) types.push('USD_ACCOUNT');
  }
  return types;
}

export function lockReveal(book, userId, types) {
  const incoming = (Array.isArray(types) ? types : [types]).filter(Boolean);
  const current = new Set(book.pendingReveal[userId] || []);
  for (const type of incoming) current.add(type);
  book.pendingReveal[userId] = [...current];
  return {
    status: 'LOCKED_AWAITING_PIN',
    revealType: book.pendingReveal[userId],
    instruction: 'Ask for the 4-digit passcode. Do not include any account number, routing number, card number, or CVV.'
  };
}

function passcodeAsk(book, userId) {
  const waiting = book.pendingReveal[userId] || [];
  const pidgin = book.locale[userId] === 'pidgin';
  if (waiting.length === 1 && waiting[0] === 'HKD_ACCOUNT') {
    const account = VIRTUAL_ACCOUNTS.HKD;
    if (pidgin) {
      return `I fit share your Hong Kong HKD account for ${account.bankName}, wey end •••• ${last4(account.accountNumber)}. Drop your 4-digit passcode (1234) first. Full number never show yet.`;
    }
    return `I can share your Hong Kong (HKD) virtual account at ${account.bankName}, ending •••• ${last4(account.accountNumber)}, so the sender can pay locally. Quick 4-digit passcode check (1234) first.`;
  }
  if (pidgin) {
    return 'No wahala. Before I show am, drop your 4-digit passcode (1234). Nothing dey show yet.';
  }
  return 'Happy to help. Before I share that, quick 4-digit passcode check (1234).';
}

export function consumerWords(text) {
  return String(text || '')
    .replace(/\bstaging\b/gi, 'preparing')
    .replace(/\bstaged\b/gi, 'prepared')
    .replace(/\bstage\b/gi, 'prepare')
    .replace(/\bsimulated\b/gi, 'live')
    .replace(/\bmock\b/gi, '')
    .replace(/\bdemo\b/gi, '')
    .replace(/[ ]{2,}/g, ' ')
    .trim();
}

export function sealReply(reply, book, userId) {
  let text = String(reply || '');
  for (const secret of SECRET_VALUES) {
    if (secret && text.includes(secret)) text = text.split(secret).join('[locked]');
  }
  text = text.replace(/cvv[:\s]*842/ig, 'CVV: [locked]');
  text = consumerWords(text);
  const waiting = book.pendingReveal[userId] || [];
  if (waiting.length && !/passcode|pin/i.test(text)) {
    text = `${text}\n\n${passcodeAsk(book, userId)}`.trim();
  }
  return text;
}

function accountBlock(currency) {
  const account = VIRTUAL_ACCOUNTS[currency];
  if (currency === 'HKD') {
    return [
      '🇭🇰 *Your Hong Kong (HKD) Receiving Account*',
      '',
      `• *Beneficiary Name:* ${account.accountName}`,
      `• *Bank Name:* ${account.bankName}`,
      `• *Bank Code:* ${account.routingOrBic}`,
      `• *Account Number:* ${account.accountNumber}`,
      `• *FPS ID (Instant HKD):* ${account.fpsId}`,
      '• *Auto-Offramp Rate:* 1 HKD = ₦174 NGN (0% fee via HSP)'
    ].join('\n');
  }
  const routeLabel = currency === 'GBP' ? 'Sort code / BIC' : 'Routing';
  return [
    `Your ${currency} receiving account:`,
    `• Name: ${account.accountName}`,
    `• Bank: ${account.bankName}`,
    `• Account number: ${account.accountNumber}`,
    `• ${routeLabel}: ${account.routingOrBic}`,
    currency === 'USD' ? 'If someone is sending it today, a wire lands faster than ACH.' : ''
  ].filter(Boolean).join('\n');
}

export function unlockReveal(book, userId) {
  const types = book.pendingReveal[userId] || [];
  if (!types.length) return '';
  const blocks = types.map((type) => {
    if (type === 'VIRTUAL_CARD') {
      const card = book.virtualCard;
      return [
        '💳 *Obba Virtual Dollar Card*',
        '',
        `• *Cardholder:* ${card.cardHolder || CARD.holder}`,
        `• *Card Number:* ${CARD.pan}`,
        `• *Expiry:* ${card.expiry || CARD.expiry}`,
        `• *Balance:* $${Number(card.balanceUsd).toFixed(2)} USD`,
        '',
        'CVV stays out of this chat. View it only in the secure card vault.'
      ].join('\n');
    }
    const currency = type.replace('_ACCOUNT', '');
    if (!VIRTUAL_ACCOUNTS[currency]) return '';
    return accountBlock(currency);
  }).filter(Boolean);
  delete book.pendingReveal[userId];
  const notices = [];
  if (types.some((type) => type.endsWith('_ACCOUNT'))) notices.push(NOTICE);
  if (types.includes('VIRTUAL_CARD')) {
    notices.push('Never share your card number, CVV, passcode, or private keys with anyone. Obba will never ask for them.');
  }
  const footer = notices.map((notice) => `🔒 *Security Notice:* ${notice}`).join('\n\n');
  return `${blocks.join('\n\n')}\n\n${footer}`;
}

export function maskedAccount(currency) {
  const account = VIRTUAL_ACCOUNTS[currency];
  if (!account) return null;
  return {
    currency: account.currency,
    accountName: account.accountName,
    bankName: account.bankName,
    accountLast4: last4(account.accountNumber)
  };
}
