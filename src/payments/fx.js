export const RATES_PER_USD = {
  USD: 1,
  USDT: 1,
  USDC: 1,
  HKD: 7.8,
  NGN: 1357,
  GBP: 0.79,
  EUR: 0.92,
  GHS: 15.3,
  KES: 129
};

export function convertCurrency(amount, fromCurr, toCurr) {
  const from = RATES_PER_USD[fromCurr] || 1;
  const to = RATES_PER_USD[toCurr] || 1;
  const usdValue = Number(amount) / from;
  const targetValue = usdValue * to;
  return {
    usdValue: Number(usdValue.toFixed(4)),
    targetValue: Number(targetValue.toFixed(2)),
    rate: to,
    from: fromCurr,
    to: toCurr
  };
}

export function currencyForCountry(country) {
  const name = String(country || '').toLowerCase();
  if (/hong kong|hk\b/.test(name)) return 'HKD';
  if (/nigeria/.test(name)) return 'NGN';
  if (/united states|usa|\bus\b|america/.test(name)) return 'USD';
  if (/united kingdom|britain|\buk\b|england/.test(name)) return 'GBP';
  if (/europe|euro|germany|france|\beu\b/.test(name)) return 'EUR';
  if (/ghana/.test(name)) return 'GHS';
  if (/kenya/.test(name)) return 'KES';
  return '';
}
