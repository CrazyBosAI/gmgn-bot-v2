# GMGN Paper Bot + Dashboard

Solana paper-trading bot with a **read-only** live dashboard. Mock market data only — no GMGN API key, no private keys, no live trading.

## Run locally

```bash
npm install
npm test
npm run dev          # dashboard + continuous paper loop (default http://127.0.0.1:3847)
```

Or build for production-style start:

```bash
npm run build
PORT=3847 npm start
```

Open `/` for the dashboard. It auto-refreshes every 3s from `GET /api/status`.

## What you see

- Mode (always paper), equity / cash / realized & unrealized P&L
- Open positions and closed trades
- Risk limits and kill-switch state
- Recent signals and redacted logs

There are **no** UI controls to enable live trading. The server process deletes live-trading env vars on boot and always uses `MockGmgnClient`.

## CLI (optional, one-shot paper)

```bash
npm run paper
npm run paper -- --watch
```

## Deploy notes

Visibility (private / public / team) is chosen in the Cursor publish dialog — **private** is recommended.

Do not commit `.env` or any secrets. This app binds **no** secrets.
