import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createLedger, balances } from '../src/ledger/store.js';
import { gatePasscode } from '../src/safety/passcode.js';
import { consumerWords, revealTypesFor, sealReply, unlockReveal } from '../src/safety/reveal.js';
import { getAccountDetails } from '../src/tools/getAccountDetails.js';
import { getVirtualCard } from '../src/tools/getVirtualCard.js';
import { proposeTransfer } from '../src/tools/proposeTransfer.js';
import { speakTool } from '../src/agent/loop.js';
import { stageGlobalPayout } from '../src/tools/stageGlobalPayout.js';
import { stageHkRemittance } from '../src/tools/stageHkRemittance.js';
import { executePending } from '../src/payments/executor.js';

test('a pending transfer does not move money', () => {
  const book = createLedger();
  const before = balances(book);
  const result = proposeTransfer(book, {
    kind: 'transfer',
    amount: 2000,
    currency: 'NGN',
    recipientName: 'Philip',
    bank: 'OPay'
  }, 'user-1');
  assert.equal(result.status, 'PENDING_PASSCODE');
  assert.equal(result.summary.recipientName, 'Philip Okonkwo');
  assert.equal(result.summary.accountLast4, '4721');
  assert.deepEqual(balances(book), before);
});

test('an unknown account is refused', () => {
  const book = createLedger();
  const result = proposeTransfer(book, {
    kind: 'transfer',
    amount: 2000,
    currency: 'NGN',
    bank: 'OPay',
    accountNumber: '0000000000'
  }, 'user-1');
  assert.equal(result.status, 'REJECTED');
  assert.equal(book.pending['user-1'], undefined);
});

test('the passcode never stays in text sent to the model', () => {
  const book = createLedger();
  proposeTransfer(book, { kind: 'transfer', amount: 2000, currency: 'NGN', recipientName: 'Philip', bank: 'OPay' }, 'user-1');
  const gated = gatePasscode('1234', { pending: book.pending['user-1'], passcode: book.passcode });
  assert.equal(gated.kind, 'passcode');
  assert.equal(gated.ok, true);
  assert.equal(gated.modelText, '[redacted]');

  const leaked = gatePasscode('my pin is 1234 please', { pending: null, passcode: book.passcode });
  assert.equal(leaked.modelText.includes('1234'), false);
});

test('1,000 HKD quotes ₦173,967 and does not touch the NGN wallet', async () => {
  const book = createLedger();
  const staged = stageHkRemittance(book, {
    amountHkd: 1000,
    recipientName: 'Kemi',
    recipientBank: 'OPay',
    accountNumber: '8131208415'
  }, 'user-hk');
  assert.equal(staged.status, 'PENDING_PASSCODE');
  assert.equal(staged.summary.recipientName, 'Kolawole Oluwafemi');
  assert.equal(staged.summary.usd, 128.2);
  assert.equal(staged.summary.ngn, 173967);
  assert.equal(balances(book).NGN, 42000);

  const log = () => {};
  const settle = async () => ({ txHash: '0xabc123', explorerUrl: 'https://testnet-explorer.hskchain.net/tx/0xabc123' });
  const done = await executePending(book, 'user-hk', log, settle);
  assert.match(done.reply, /173,967/);
  assert.match(done.reply, /\$0\.00/);
  assert.match(done.reply, /2–5 business days/);
  assert.equal(balances(book).NGN, 42000);
  assert.equal(done.explorerUrl, 'https://testnet-explorer.hskchain.net/tx/0xabc123');
  assert.equal(done.reply.split(done.explorerUrl).length - 1, 1);
});

test('a wrong passcode does not pay, and a second success does not pay twice', async () => {
  const book = createLedger();
  proposeTransfer(book, { kind: 'transfer', amount: 2000, currency: 'NGN', recipientName: 'Philip', bank: 'OPay' }, 'user-1');
  const wrong = gatePasscode('9999', { pending: book.pending['user-1'], passcode: book.passcode });
  assert.equal(wrong.ok, false);
  assert.equal(balances(book).NGN, 42000);

  const logs = [];
  const log = (step, detail) => logs.push({ step, detail });
  const settle = async () => ({ txHash: '0xabc', explorerUrl: 'https://alt.technology/0xabc' });
  const first = await executePending(book, 'user-1', log, settle);
  assert.equal(first.ok, true);
  assert.equal(balances(book).NGN, 40000);

  book.pending['user-1'] = book.transfers[0];
  const second = await executePending(book, 'user-1', log);
  assert.equal(second.duplicate, true);
  assert.equal(balances(book).NGN, 40000);
  assert.equal(book.movements.length, 1);
});

test('account and card tools never return full numbers, and the prompt never contains the passcode', () => {
  const book = createLedger();
  const account = getAccountDetails(book, { currency: 'USD' }, 'user-1');
  assert.equal(account.status, 'LOCKED_AWAITING_PIN');
  assert.equal(account.accountLast4, '9482');
  assert.equal(JSON.stringify(account).includes('8492019482'), false);
  assert.equal(JSON.stringify(account).includes('026073150'), false);

  const card = getVirtualCard(book, {}, 'user-1');
  assert.equal(card.maskedPan, '4532 •••• •••• 8841');
  assert.equal(JSON.stringify(card).includes('8910'), false);
  assert.equal(JSON.stringify(card).includes('842'), false);
  assert.deepEqual(book.pendingReveal['user-1'], ['USD_ACCOUNT', 'VIRTUAL_CARD']);
  const prompt = readFileSync(new URL('../src/agent/prompt.js', import.meta.url), 'utf8');
  assert.equal(prompt.includes('1234'), false);
  assert.equal(/\bstage[d]?|staging|\bmock\b|\bdemo\b|simulated/i.test(prompt), false);
  assert.equal(consumerWords('this is staged as USDT').includes('staged'), false);
  assert.deepEqual(revealTypesFor('Check Balance'), []);
  assert.deepEqual(revealTypesFor('Convert my USD balance to Naira and send to OPay'), []);
});

test('a leaked account number is stripped, and the passcode unlocks it once', () => {
  const book = createLedger();
  book.locale['user-1'] = 'english';
  book.pendingReveal['user-1'] = revealTypesFor('Give me my USD account details and show my debit card');
  const sealed = sealReply('Your routing is 026073150 and the card is 4532 8910 4421 8841, CVV 842.', book, 'user-1');
  assert.equal(sealed.includes('026073150'), false);
  assert.equal(sealed.includes('4532 8910 4421 8841'), false);
  assert.match(sealed, /passcode/);

  const wrong = gatePasscode('9999', {
    pending: null,
    pendingReveal: book.pendingReveal['user-1'],
    passcode: book.passcode
  });
  assert.equal(wrong.ok, false);
  assert.equal(book.pendingReveal['user-1'].length, 2);

  const opened = unlockReveal(book, 'user-1');
  assert.match(opened, /8492019482/);
  assert.match(opened, /4532 8910 4421 8841/);
  assert.equal(book.pendingReveal['user-1'], undefined);
  assert.equal(opened.includes('842'), false);
  assert.match(opened, /Security Notice/);
});

test('Hong Kong inbound locks the HKD account and only the passcode reveals it', () => {
  const book = createLedger();
  assert.deepEqual(revealTypesFor('I want to receive money from Hong Kong'), ['HKD_ACCOUNT']);
  assert.deepEqual(revealTypesFor('Send 1,000 HKD from Hong Kong to OPay'), []);

  const locked = getAccountDetails(book, { currency: 'HKD' }, 'user-hk');
  assert.equal(locked.bankName, 'Bank of China (Hong Kong) Limited');
  assert.equal(locked.accountLast4, '4821');
  assert.equal(JSON.stringify(locked).includes('884-920-194821'), false);
  assert.equal(JSON.stringify(locked).includes('10948271'), false);

  book.locale['user-hk'] = 'english';
  const opened = unlockReveal(book, 'user-hk');
  assert.match(opened, /884-920-194821/);
  assert.match(opened, /10948271/);
  assert.match(opened, /Never share your 4-digit passcode/);
  assert.equal(opened.includes('842'), false);
});

test('two dollars to Hong Kong quotes 15.60 HKD and waits for the beneficiary', () => {
  const book = createLedger();
  const before = balances(book);
  const partial = stageGlobalPayout(book, {
    destinationCountry: 'Hong Kong',
    sourceAmount: 2,
    sourceCurrency: 'USD',
    targetCurrency: 'HKD'
  }, 'user-hk');
  assert.equal(partial.status, 'NEEDS_DETAILS');
  assert.equal(partial.quote.targetValue, 15.6);
  assert.equal(book.pending['user-hk'], undefined);
  assert.deepEqual(balances(book), before);

  const staged = stageGlobalPayout(book, {
    destinationCountry: 'Hong Kong',
    recipientName: 'Wei Chen',
    bankOrRail: 'HSBC Hong Kong',
    accountIdentifier: '849201948',
    sourceAmount: 2,
    sourceCurrency: 'USD',
    targetCurrency: 'HKD'
  }, 'user-hk');
  assert.equal(staged.status, 'PENDING_PASSCODE');
  assert.equal(staged.summary.targetAmount, 15.6);
  assert.equal(staged.summary.accountIdentifier, '849201948');
  assert.deepEqual(balances(book), before);

  const ghana = stageGlobalPayout(book, {
    destinationCountry: 'Ghana',
    sourceAmount: 2,
    sourceCurrency: 'USDT',
    targetCurrency: 'GHS'
  }, 'user-gh');
  assert.equal(ghana.status, 'NEEDS_DETAILS');
  assert.equal(ghana.quote.targetValue, 30.6);
});

test('a USDC payout reduces the USD balance shown on the receipt', async () => {
  const book = createLedger();
  const staged = stageGlobalPayout(book, {
    destinationCountry: 'Nigeria',
    recipientName: 'Kolawole Oluwafemi',
    bankOrService: 'OPay',
    accountOrMeter: '8131208415',
    amount: 2,
    sourceCurrency: 'USDC',
    targetCurrency: 'NGN'
  }, 'user-usdc');
  assert.equal(staged.status, 'PENDING_PASSCODE');
  assert.equal(book.pending['user-usdc'].debitCurrency, 'USD');
  assert.equal(book.pending['user-usdc'].debitAmount, 2);
  const settle = async () => ({ txHash: '0xabc', explorerUrl: 'https://testnet-explorer.hskchain.net/tx/0xabc' });
  const done = await executePending(book, 'user-usdc', () => {}, settle);
  assert.equal(balances(book).USD, 148.2);
  assert.match(done.reply, /\$148\.20 USD/);
  const balanceReply = speakTool('get_balance', {
    balances: { USD: 150.2, NGN: 42000, USDT: 85 },
    userName: 'Kolawole',
    fxRate: 1357
  });
  const rateReply = speakTool('get_rate', { available: true, pair: 'USD/NGN', mid: 1357 });
  assert.match(rateReply, /₦1,357 per \$1/);
  assert.equal(rateReply.includes('USD/NGN:'), false);
  assert.match(balanceReply, /Hey Kolawole/);
  assert.match(balanceReply, /\$150\.20/);
  assert.equal(balanceReply.includes('USD 150.2'), false);
  const spoken = speakTool('prepare_hsp_payment', staged);
  assert.match(spoken, /Tap Confirm/);
  assert.equal(/\bstaged\b/i.test(spoken), false);

  const cardOnly = createLedger();
  cardOnly.pendingReveal['user-card'] = ['VIRTUAL_CARD'];
  const card = unlockReveal(cardOnly, 'user-card');
  assert.match(card, /Never share your card number, CVV, passcode, or private keys/);
  assert.equal(card.includes('receiving details'), false);
});
