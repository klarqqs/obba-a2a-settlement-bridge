import { lockReveal } from '../safety/reveal.js';

export const schema = {
  type: 'function',
  function: {
    name: 'get_virtual_card',
    description: 'Return the virtual dollar card holder, masked number, expiry, and balance. The full card number and CVV stay locked until the passcode check.',
    parameters: { type: 'object', properties: {} }
  }
};

export function getVirtualCard(book, _args = {}, userId = 'inspector') {
  const card = book.virtualCard;
  const gate = lockReveal(book, userId, 'VIRTUAL_CARD');
  return {
    cardHolder: card.cardHolder,
    maskedPan: card.maskedPan,
    expiry: card.expiry,
    balanceUsd: card.balanceUsd,
    status: card.status,
    ...gate
  };
}
