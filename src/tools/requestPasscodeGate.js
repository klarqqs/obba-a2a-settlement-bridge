import { lockReveal } from '../safety/reveal.js';

export const schema = {
  type: 'function',
  function: {
    name: 'request_passcode_gate',
    description: 'Lock a virtual card or a country-matched receiving account until the passcode check. Hong Kong is HKD_ACCOUNT, the US is USD_ACCOUNT, the UK is GBP_ACCOUNT, and the EU is EUR_ACCOUNT. You never learn the passcode.',
    parameters: {
      type: 'object',
      properties: {
        revealType: {
          type: 'string',
          enum: ['HKD_ACCOUNT', 'USD_ACCOUNT', 'EUR_ACCOUNT', 'GBP_ACCOUNT', 'AED_ACCOUNT', 'NGN_ACCOUNT', 'VIRTUAL_CARD']
        }
      },
      required: ['revealType']
    }
  }
};

export function requestPasscodeGate(book, args = {}, userId = 'inspector') {
  return lockReveal(book, userId, args.revealType);
}
