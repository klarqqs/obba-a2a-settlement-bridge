import sharp from 'sharp';

function xml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function shortHash(txHash) {
  const hash = String(txHash || '');
  if (hash.length < 24) return hash || 'pending';
  return `${hash.slice(0, 14)}...${hash.slice(-8)}`;
}

export function receiptSvg(query) {
  const title = xml(query.title || 'HKD to NGN Remittance');
  const sent = xml(query.sent || '1,000 HKD ($128.20 USDT)');
  const received = xml(query.received || 'NGN 173,967');
  const recipient = xml(query.recipient || 'OPay');
  const speed = xml(query.speed || 'seconds vs 2-5 days');
  const fee = xml(query.fee || '$0.00 (0% Obba + HSP fee)');
  const hash = xml(shortHash(query.txHash));

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg width="800" height="520" viewBox="0 0 800 520" xmlns="http://www.w3.org/2000/svg">
  <rect width="800" height="520" rx="24" fill="#0B141A"/>
  <rect x="24" y="24" width="752" height="472" rx="18" fill="#111B21" stroke="#00A884" stroke-width="2"/>
  <text x="52" y="76" fill="#00A884" font-family="Arial, sans-serif" font-size="22" font-weight="700">OBBA BY DAYFI  ·  HSP SETTLEMENT RECEIPT</text>
  <rect x="560" y="48" width="188" height="34" rx="17" fill="#00A884"/>
  <text x="654" y="70" fill="#0B141A" font-family="Arial, sans-serif" font-size="14" font-weight="700" text-anchor="middle">SETTLED ON HSK</text>
  <text x="52" y="135" fill="#8696A0" font-family="Arial, sans-serif" font-size="16">${title}</text>
  <text x="52" y="182" fill="#FFFFFF" font-family="Arial, sans-serif" font-size="40" font-weight="700">${received}</text>
  <text x="52" y="214" fill="#00A884" font-family="Arial, sans-serif" font-size="18">Source: ${sent}</text>
  <line x1="52" y1="240" x2="748" y2="240" stroke="#222D34" stroke-width="2"/>
  <text x="52" y="278" fill="#8696A0" font-family="Arial, sans-serif" font-size="16">Recipient / rail</text>
  <text x="748" y="278" fill="#E9EDEF" font-family="Arial, sans-serif" font-size="16" font-weight="700" text-anchor="end">${recipient}</text>
  <text x="52" y="316" fill="#8696A0" font-family="Arial, sans-serif" font-size="16">Settlement speed</text>
  <text x="748" y="316" fill="#00A884" font-family="Arial, sans-serif" font-size="16" font-weight="700" text-anchor="end">${speed}</text>
  <text x="52" y="354" fill="#8696A0" font-family="Arial, sans-serif" font-size="16">Fee</text>
  <text x="748" y="354" fill="#E9EDEF" font-family="Arial, sans-serif" font-size="16" font-weight="700" text-anchor="end">${fee}</text>
  <rect x="52" y="385" width="696" height="82" rx="12" fill="#090D10" stroke="#222D34"/>
  <text x="72" y="416" fill="#53BDEB" font-family="Arial, sans-serif" font-size="14" font-weight="700">HSK CHAIN TESTNET  ·  HSP MANDATE</text>
  <text x="72" y="446" fill="#E9EDEF" font-family="Courier, monospace" font-size="18">${hash}</text>
</svg>`;
}

export async function receiptPng(query) {
  return sharp(Buffer.from(receiptSvg(query))).png().toBuffer();
}
