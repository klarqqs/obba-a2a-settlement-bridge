import test from 'node:test';
import assert from 'node:assert/strict';
import { createLedger, balances } from '../src/ledger/store.js';
import { gatePasscode } from '../src/safety/passcode.js';
import { proposeTransfer } from '../src/tools/proposeTransfer.js';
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
