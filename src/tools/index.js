import { schema as balanceSchema, getBalance } from './getBalance.js';
import { schema as rateSchema, getRate } from './getRate.js';
import { schema as accountSchema, getAccountDetails } from './getAccountDetails.js';
import { schema as resolveSchema, resolveBeneficiary } from './resolveBeneficiary.js';
import { schema as proposeSchema, proposeTransfer } from './proposeTransfer.js';
import { schema as listSchema, listTransactions } from './listTransactions.js';
import { schema as billSchema, payBill } from './payBill.js';
import { schema as escalateSchema, escalateToHuman } from './escalateToHuman.js';
import { schema as cardSchema, getVirtualCard } from './getVirtualCard.js';
import { schema as walletSchema, getOnchainWallet } from './getOnchainWallet.js';
import { schema as hkSchema, stageHkRemittance } from './stageHkRemittance.js';
import { schema as globalSchema, stageGlobalPayout } from './stageGlobalPayout.js';
import { schema as gateSchema, requestPasscodeGate } from './requestPasscodeGate.js';
import { last4 } from '../ledger/store.js';

export const tools = [
  balanceSchema,
  rateSchema,
  accountSchema,
  resolveSchema,
  proposeSchema,
  listSchema,
  billSchema,
  escalateSchema,
  cardSchema,
  walletSchema,
  hkSchema,
  globalSchema,
  gateSchema
];

const handlers = {
  get_balance: getBalance,
  get_rate: getRate,
  get_account_details: getAccountDetails,
  resolve_beneficiary: resolveBeneficiary,
  propose_transfer: proposeTransfer,
  list_transactions: listTransactions,
  pay_bill: payBill,
  escalate_to_human: escalateToHuman,
  get_virtual_card: getVirtualCard,
  get_onchain_wallet: getOnchainWallet,
  prepare_hk_remittance: stageHkRemittance,
  prepare_hsp_payment: stageGlobalPayout,
  request_passcode_gate: requestPasscodeGate
};

export function redactArgs(args = {}) {
  const copy = { ...args };
  if (copy.accountNumber) copy.accountNumber = `••••${last4(copy.accountNumber)}`;
  if (copy.customerRef) copy.customerRef = `••••${last4(copy.customerRef)}`;
  delete copy.passcode;
  return copy;
}

export function runTool(name, args, book, userId) {
  const handler = handlers[name];
  if (!handler) return { error: `Unknown tool ${name}` };
  return handler(book, args, userId);
}
