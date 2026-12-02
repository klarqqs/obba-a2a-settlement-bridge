import crypto from 'crypto';
import axios from 'axios';

function endpoint() {
  return `https://graph.facebook.com/v21.0/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`;
}

function enabled() {
  return Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
}

export function verifySignature(req) {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret) return true;
  const header = req.get('x-hub-signature-256') || '';
  const expected = `sha256=${crypto.createHmac('sha256', secret).update(req.rawBody || '').digest('hex')}`;
  const left = Buffer.from(header);
  const right = Buffer.from(expected);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

export async function sendTyping(messageId) {
  if (!enabled() || !messageId) return;
  await axios.post(
    endpoint(),
    {
      messaging_product: 'whatsapp',
      status: 'read',
      message_id: messageId,
      typing_indicator: { type: 'text' }
    },
    { headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}` } }
  );
}

export async function sendText(to, body) {
  if (!enabled()) return;
  await axios.post(
    endpoint(),
    { messaging_product: 'whatsapp', to, text: { body: clip(body, 4096) } },
    { headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}` } }
  );
}

function clip(value, max) {
  const text = String(value || '');
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

function title(value, max) {
  return Array.from(String(value || '')).slice(0, max).join('');
}

export async function sendButtons(to, bodyText, buttons) {
  if (!enabled()) return;
  await axios.post(
    endpoint(),
    {
      messaging_product: 'whatsapp',
      to,
      type: 'interactive',
      interactive: {
        type: 'button',
        body: { text: clip(bodyText, 1024) },
        action: {
          buttons: buttons.slice(0, 3).map(button => ({
            type: 'reply',
            reply: { id: button.id, title: title(button.title, 20) }
          }))
        }
      }
    },
    { headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}` } }
  );
}

export async function sendList(to, bodyText, buttonLabel, sections) {
  if (!enabled()) return;
  await axios.post(
    endpoint(),
    {
      messaging_product: 'whatsapp',
      to,
      type: 'interactive',
      interactive: {
        type: 'list',
        body: { text: clip(bodyText, 1024) },
        action: {
          button: title(buttonLabel, 20),
          sections: sections.map(section => ({
            title: title(section.title, 24),
            rows: section.rows.map(row => ({
              id: row.id,
              title: title(row.title, 24),
              description: title(row.description, 72)
            }))
          }))
        }
      }
    },
    { headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}` } }
  );
}

export async function sendImage(to, imageUrl, captionText) {
  if (!enabled()) return;
  await axios.post(
    endpoint(),
    {
      messaging_product: 'whatsapp',
      to,
      type: 'image',
      image: { link: imageUrl, caption: clip(captionText, 1024) }
    },
    { headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}` } }
  );
}

export function serviceMenu() {
  return {
    body: 'Welcome to Obba by Dayfi. Choose a service settled on HSK Chain via HSP:',
    button: 'Open Services',
    sections: [
      {
        title: 'Cross-border',
        rows: [
          { id: 'hk_remit', title: 'Send 1000 HKD to NGN', description: 'Hong Kong to OPay 8131208415 via HSP' },
          { id: 'local_opay', title: 'Send N2000 to OPay', description: 'Local payout to Philip Okonkwo' },
          { id: 'receive_usd', title: 'Receive USD account', description: 'USD virtual account and HSK wallet' }
        ]
      },
      {
        title: 'Cards and bills',
        rows: [
          { id: 'fund_card', title: 'Fund virtual card', description: 'Add 10 USD to the Obba Visa' },
          { id: 'pay_light', title: 'Pay Ikeja Electric', description: '5000 NGN for meter 3382' }
        ]
      }
    ]
  };
}

export function promptForMenuChoice(id) {
  const prompts = {
    hk_remit: 'Send 1,000 HKD from Hong Kong to OPay account 8131208415',
    local_opay: 'Send 2,000 naira to Philip on OPay',
    receive_usd: 'Show my USD virtual account and my HSK wallet address',
    fund_card: 'Fund my virtual dollar card with 10 USD',
    pay_light: 'Pay 5000 naira to Ikeja Electric meter 3382',
    check_bal: 'What is my balance and the USD to NGN rate?'
  };
  return prompts[id] || '';
}
