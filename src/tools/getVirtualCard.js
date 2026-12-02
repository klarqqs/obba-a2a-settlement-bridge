export const schema = {
  type: 'function',
  function: {
    name: 'get_virtual_card',
    description: 'Return the active Obba virtual dollar card: holder, masked number, expiry, and card balance.',
    parameters: { type: 'object', properties: {} }
  }
};

export function getVirtualCard(book) {
  return { ...book.virtualCard, asOf: new Date().toISOString() };
}
