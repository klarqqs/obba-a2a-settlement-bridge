import dotenv from 'dotenv';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { attachStream, broadcast } from './src/channels/inspector.js';
import { receiptPng } from './src/channels/receipt.js';
import {
  promptForMenuChoice,
  sendButtons,
  sendImage,
  sendList,
  sendText,
  sendTyping,
  serviceMenu,
  verifySignature
} from './src/channels/whatsapp/sender.js';
import { enqueue } from './src/jobs/queue.js';
import { cancelPending, handleTurn } from './src/jobs/worker.js';
import { preprocess } from './src/preprocess/index.js';
import { agentAddress, walletStatus } from './src/payments/hsp.js';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.json({
  verify: (req, _res, buf) => {
    req.rawBody = buf;
  }
}));
app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/stream', attachStream);

app.get('/api/receipt.png', async (req, res) => {
  try {
    const png = await receiptPng(req.query);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(png);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/obba/chat', async (req, res) => {
  const result = await handleTurn({
    userId: 'inspector',
    text: req.body.message || '',
    channel: 'inspector'
  });
  res.status(result.error ? 500 : 200).json(result);
});

app.get('/webhook', (req, res) => {
  if (req.query['hub.verify_token'] === process.env.WHATSAPP_VERIFY_TOKEN) {
    return res.status(200).send(req.query['hub.challenge']);
  }
  res.sendStatus(403);
});

app.post('/webhook', (req, res) => {
  if (!verifySignature(req)) return res.sendStatus(403);
  res.sendStatus(200);
  const message = req.body.entry?.[0]?.changes?.[0]?.value?.messages?.[0];
  if (!message) return;
  enqueue(() => ingestWhatsApp(message));
});

function readIncoming(message) {
  if (message.type === 'text') return { text: message.text?.body || '', id: '' };
  if (message.type === 'interactive') {
    const button = message.interactive?.button_reply;
    const list = message.interactive?.list_reply;
    if (button) return { text: button.title, id: button.id };
    if (list) return { text: list.title, id: list.id };
  }
  return null;
}

async function showMenu(from) {
  const menu = serviceMenu();
  broadcast({
    type: 'reply',
    userText: 'menu',
    reply: menu.body,
    logs: [{ time: new Date().toISOString().split('T')[1].slice(0, 8), step: 'WHATSAPP_MENU', detail: 'Opened the service list', payload: null }]
  });
  await sendList(from, menu.body, menu.button, menu.sections);
}

async function replyOnWhatsApp(from, visibleText, result) {
  broadcast({
    type: 'reply',
    userText: visibleText,
    reply: result.reply,
    explorerUrl: result.explorerUrl,
    logs: result.logs
  });

  const body = result.explorerUrl ? `${result.reply}\n\n${result.explorerUrl}` : result.reply;
  if (result.explorerUrl && result.receiptMeta && process.env.PUBLIC_TUNNEL_URL) {
    const params = new URLSearchParams(result.receiptMeta);
    const imageUrl = `${process.env.PUBLIC_TUNNEL_URL.replace(/\/$/, '')}/api/receipt.png?${params}`;
    await sendImage(from, imageUrl, body);
    await sendButtons(from, 'Need another transfer?', [
      { id: 'open_menu', title: 'Open Menu' },
      { id: 'check_bal', title: 'Check Balance' }
    ]);
    return;
  }

  if (result.awaitingPasscode) {
    await sendButtons(from, body, [
      { id: 'confirm_tx', title: 'Confirm (1234)' },
      { id: 'cancel_tx', title: 'Cancel' }
    ]);
    return;
  }

  await sendButtons(from, body, [
    { id: 'open_menu', title: 'Open Menu' },
    { id: 'check_bal', title: 'Check Balance' }
  ]);
}

async function ingestWhatsApp(message) {
  const incoming = readIncoming(message);
  if (!incoming) {
    const prepared = preprocess(message);
    if (!prepared.directReply) return;
    await sendText(message.from, prepared.directReply);
    return;
  }

  const from = message.from;
  const choice = incoming.id;
  try {
    await sendTyping(message.id);
  } catch (error) {
    console.error('WhatsApp typing indicator:', error.response?.data?.error?.message || error.message);
  }

  try {
    if (choice === 'open_menu' || /^(hi|menu)$/i.test(incoming.text.trim())) {
      await showMenu(from);
      return;
    }

    if (choice === 'cancel_tx') {
      cancelPending(from);
      await sendButtons(from, 'Cancelled. Nothing was sent.', [
        { id: 'open_menu', title: 'Open Menu' },
        { id: 'check_bal', title: 'Check Balance' }
      ]);
      return;
    }

    const prompted = promptForMenuChoice(choice);
    const confirm = choice === 'confirm_tx';
    const text = prompted || incoming.text;
    broadcast({ type: 'typing', userText: confirm ? 'Confirm' : text });
    const result = await handleTurn({
      userId: from,
      text: confirm ? '' : text,
      channel: 'whatsapp',
      confirm
    });
    await replyOnWhatsApp(from, confirm ? 'Confirm' : text, result);
  } catch (error) {
    const detail = error.response?.data?.error?.message || error.message;
    console.error('WhatsApp send:', detail);
    try {
      await sendText(from, `I could not deliver that WhatsApp message. ${detail}`);
    } catch {
      console.error('WhatsApp fallback failed');
    }
  }
}

const port = process.env.PORT || 3000;
app.listen(port, async () => {
  console.log(`Obba agent live at http://localhost:${port}`);
  console.log(`WhatsApp webhook: http://localhost:${port}/webhook`);
  try {
    const status = await walletStatus();
    console.log(`Obba wallet: ${status.address} | chain ${status.chainId} | HSK Testnet balance: ${status.hsk} HSK`);
  } catch (error) {
    console.log(`Obba wallet: ${agentAddress()} | balance check failed: ${error.message}`);
  }
});
