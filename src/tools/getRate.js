export const schema = {
  type: 'function',
  function: {
    name: 'get_rate',
    description: 'Return the live rate for a currency pair, with a timestamp. Call this whenever the user asks for a rate.',
    parameters: {
      type: 'object',
      properties: {
        base: { type: 'string', enum: ['USD', 'USDT'] },
        quote: { type: 'string', enum: ['NGN'] }
      },
      required: ['base', 'quote']
    }
  }
};

export function getRate(book, args = {}) {
  const base = args.base || 'USD';
  const quote = args.quote || 'NGN';
  if (quote !== 'NGN' || (base !== 'USD' && base !== 'USDT')) {
    return { available: false, reason: `No live ${base}/${quote} rate is published.` };
  }
  return {
    available: true,
    pair: `${base}/${quote}`,
    mid: book.fx.mid,
    fee: '0%',
    asOf: new Date().toISOString()
  };
}
