# GMGN Paper Bot + Dashboard

Solana **paper simulation** bot with a **read-only** dashboard. Mock market data only — no GMGN API key, no private keys, no live trading.

## Run locally

```bash
npm install
npm test
npm run dev          # continuous paper loop + dashboard (http://127.0.0.1:3847)
```

Or build for production-style start:

```bash
npm run build
PORT=3847 npm start
```

Open `/` for the dashboard. It auto-refreshes every 3s from `GET /api/status`.

## Hosted (serverless)

The publish host is Vercel-style (no long-lived Node process). Deployment uses:

- Static files from `public/` (`vercel.json` → `framework: null`, `outputDirectory: public`)
- `api/status` — computes a **deterministic paper simulation** snapshot per request (no background loop, no secrets, no disk config reads)

Local `npm start` / `npm run dev` still run the continuous paper loop for a livelier localhost experience.

## What you see

- Clear **paper simulation** label
- Mode (always paper), equity / cash / realized & unrealized P&L
- Open positions and closed trades
- Risk limits and kill-switch state
- Recent signals and redacted logs

There are **no** UI controls to enable live trading. The dashboard never requires a signed-in viewer.

## CLI (optional, one-shot paper)

```bash
npm run paper
npm run paper -- --watch
```

## Deploy notes

Visibility (private / public / team) is chosen in the Cursor publish dialog — **private** is recommended.

Do not commit `.env` or any secrets. This app binds **no** secrets.
