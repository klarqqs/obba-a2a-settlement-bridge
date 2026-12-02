# Obba A2A Settlement Bridge (by Dayfi Technologies)

> **Autonomous WhatsApp Banking & Cross-Border Agent-to-Agent (A2A) Settlement powered by HashKey Settlement Platform (HSP) on HSK Chain.**

* **Hackathon:** HSK Chain Horizon Hackathon · Seoul Edition
* **Track:** Track 2 — Agent Payments & A2A Settlement (HSP: HashKey Settlement Platform)
* **Agent wallet (HSK testnet, chain 133):** [`0x14791697260E4c9A71f18484C9f997B308e59325`](https://testnet-explorer.hskchain.net/address/0x14791697260E4c9A71f18484C9f997B308e59325)
* **Live testnet transaction:** paste the confirmed hash here after the DoraHacks faucet funds the agent wallet — `https://testnet-explorer.hskchain.net/tx/<TX_HASH>`
* **Demo video:** add the walkthrough link after upload

---

## 1. The Problem: Friction in Cross-Border & Everyday Money

Sending money from Asia (a worker in **Hong Kong sending HKD**) to family in **Nigeria (NGN)** — or paying everyday utilities, virtual cards, and merchants — still relies on fragmented legacy rails:

* **Slow settlement:** traditional SWIFT and correspondent wires take **2–5 business days**.
* **Punitive fees and FX spreads:** senders lose **$35–$50** in wire fees plus **3.5%–6%** in hidden FX markups.
* **App fatigue:** most Web3 wallets require seed phrases, gas management, and interfaces everyday users never adopt.

---

## 2. Our Solution: WhatsApp-Native Agent-to-Agent Settlement

Built by **Dayfi Technologies** (creators of **Obba**, the WhatsApp-native banking assistant), the **Obba A2A Settlement Bridge** turns WhatsApp into a policy-enforced financial agent layer settled on **HSK Chain**.

The user stays in native **WhatsApp bottom-sheet menus**, **two-button confirmations**, and plain language. **Grok 4.7** only decides intent and which tool to call. Two agents settle the value:

1. **Obba Consumer Banking Agent (Agent A):** Holds the user's intent, enforces the 4-digit passcode and spending policy, checks the nonce, locks the mid-market FX rate (`0%` Obba fee), builds an **EIP-712 HSP Payment Mandate**, and signs it.
2. **Nigerian Off-Ramp Liquidity Agent (Agent B):** Quotes live HKD/USD → NGN terms for local rails (**OPay, Safe Haven MFB, GTBank**), **virtual dollar cards**, and **bills (Ikeja Electric, airtime, data)**, then pays out locally once HSK confirms the settlement.

The passcode never reaches the model. There is no `send_money` tool. Money moves only after the user replies with the passcode or taps Confirm, and a second confirmation of the same transfer is rejected.

---

## 3. Side-by-Side Comparison: Obba + HSP vs. Traditional Remittance

Demo corridor: **1,000 HKD → $128.20 USDT → ₦173,967** at the locked mid-market rate (`1 HKD = $0.1282`, `1 USD = ₦1,357`).

| Metric | Traditional bank wire (HKD → NGN) | Obba A2A Bridge (HSP on HSK Chain) |
| :--- | :--- | :--- |
| **Settlement speed** | 2–5 business days | **~2.5 seconds** (one HSK confirmation) |
| **Transfer fee** | $35–$50 (about 270–390 HKD) | **$0.00** |
| **FX conversion** | 3.5%–6% hidden bank spread | **0% mid-market** (`1 HKD ≈ ₦174`) |
| **User interface** | Banking portal or a seed phrase | **WhatsApp chat, bottom sheets, and receipt PNGs** |
| **Auditability** | Opaque SWIFT reference | **EIP-712 mandate plus an HSK Explorer hash** |

---

## 4. Architecture and HSP Settlement Flow

```text
+-----------------------+       1. Intent and passcode      +-----------------------------+
|   User on WhatsApp    | -------------------------------> |   Obba Consumer Agent (A)   |
| (bottom sheet / chat) | <------------------------------- |   Grok 4.7 + policy guard   |
+-----------------------+    6. Receipt PNG + HSK link     +-----------------------------+
                                                                     |           ^
                                       2. Quote (FX and rail)        |           | 3. Signed EIP-712 mandate
                                                                     v           |
+-----------------------+       5. Confirmed tx hash        +-----------------------------+
|  HSK Chain Testnet    | <------------------------------- |  Nigerian off-ramp (Agent B)|
|  (EIP-712 mandate tx) | -------------------------------> |  Idempotency + local payout |
+-----------------------+       4. Wait for 1 confirmation +-----------------------------+
```

### What the inspector shows

* **A2A_DISCOVERY** — Agent A asks Agent B for NGN liquidity.
* **TERMS_RECEIVED** — Agent B locks the HKD → USDT → NGN quote.
* **IDEMPOTENCY_CHECK** — the transfer nonce is unique. A repeat is rejected with `Duplicate mandate rejected`.
* **EIP712_MANDATE_SIGNED** — Agent A signs a typed `PaymentMandate` (`mandateId`, `payer`, `payee`, `amountWei6`, `nonce`, `expiry`) for the HashKey Settlement Platform on chain 133.
* **SETTLEMENT_CONFIRMED** — only after `tx.wait(1)`. The FX rate, mandate id, and corridor are UTF-8 JSON in the transaction calldata. The WhatsApp reply includes a clickable `https://testnet-explorer.hskchain.net/tx/...` link and a PNG receipt.

If the agent wallet has 0 HSK, settlement throws and tells you to use the DoraHacks faucet. It does not invent a hash, and it does not debit the local ledger.

---

## 5. Quick Start

### Prerequisites

* Node.js 18+
* An HSK Chain testnet wallet funded with test HSK from the DoraHacks faucet
* An xAI API key for Grok 4.7
* Meta WhatsApp Cloud API credentials, plus a public HTTPS tunnel (ngrok) so Meta can reach the webhook and fetch receipt images

### Install

```bash
git clone https://github.com/klarqqs/obba-a2a-settlement-bridge
cd obba-a2a-settlement-bridge
npm install
cp .env.example .env
```

Fill in `.env`. The RPC that resolves on this network is `https://testnet.hsk.xyz`. `https://alt.technology` does not resolve and is ignored if it is left in `HSK_RPC_URL`.

### Run

```bash
npm test
node server.js
```

Open `http://localhost:3000` for the HSP inspector. Point the Meta webhook at `https://<your-tunnel>/webhook` and set the verify token to `obba_hsk_2026`.

Demo path on WhatsApp: open the menu, tap **Send 1000 HKD to NGN**, then tap **Confirm**. The inspector logs the EIP-712 signature and, once the wallet has gas, the confirmed HSK transaction.

---

## 6. Roadmap to HSK Mainnet

* Move the liquidity settlement onto **HSK Chain mainnet** for live USDT/HKD ↔ NGN.
* Add off-ramp agents for Kenya (M-Pesa), Ghana (MTN MoMo), and South Africa.
* Bind WhatsApp daily limits to on-chain spending policies.
