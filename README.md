# GST Registration: working prototype

A full working version of one service, from order to GSTIN: the customer's order and tracking page, the professional's work tool, and a live metrics page. Built for the eSahayak product engineer intern take-home. Payment and the government portal are simulated.

**No dependencies.** Needs only Node.js 18 or newer.

## Run it

```bash
npm start            # http://localhost:3000
```

The first start loads 9 demo orders. To reset to a clean demo: `npm run seed`. To run the end-to-end check: `npm test`.

Settings (environment variables): `PORT` (default 3000), `PRO_PASSCODE` (default `demo123`), `DATA_DIR` (default `./data`).

## Try the whole journey (about 3 minutes)

1. **Customer:** open `/`, fill the form and pay (demo). You land on your tracking page. Upload the documents (any PDF/JPG/PNG).
2. **Professional:** open `/#/pro`, passcode `demo123`. Open your order. Approve documents (or send one back with a reason), enter an ARN like `AA320912345678X`, mark verification started, then issue a GSTIN like `29ABCDE1234F1Z5`.
3. Watch the customer page update live (it refreshes every 5 seconds). Try the chat and the "Contact support" button.
4. **Metrics:** open `/#/metrics` for the three numbers.

Existing demo customers can be found at `/#/track`, e.g. `ESG-1001` with mobile `9876500001`.

## What's in it

| Path | What |
|------|------|
| `service.js` | The service: price, steps, documents. A new service is mostly a new file like this |
| `lib.js` | Order rules, state changes, metrics |
| `server.js` | HTTP API and static server |
| `public/` | The browser app (no build step) |
| `scripts/seed.js` | Demo data, back-dated for realistic metrics |
| `scripts/smoke-test.js` | End-to-end test of the whole journey |
| `docs/JOURNEY.md` | The journey design, price and the 3 success numbers |

## Notes
- Data is stored in `data/db.json` and `data/uploads/`. Fine for a prototype; use a real database before real customers.
- Customers open their order through a secret link (or order ID plus mobile number). Professional pages need the passcode.
- Uploads: PDF/JPG/PNG up to 5 MB, checked on the server.
