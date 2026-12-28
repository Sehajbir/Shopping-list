# Pantry Ledger — Central Grocery Shopping List

A central household grocery shopping list web application with secured API endpoints designed for **Siri & Apple Shortcuts**, multi-user attribution, and automatic 4-hour removal of shopped items.

## Features

- **Central multi-user list**: Multiple household members add items to one shared list; each entry displays who added it.
- **Secured API endpoints**: Protected with `X-API-Key` / `Authorization: Bearer` headers using constant-time comparison and rate limiting.
- **`GET /api/getAllItems`**: Returns all active items (pruning any shopped item older than 4 hours).
- **`POST /api/addItem`**: Internally calls `GET /api/getAllItems` first, checks for duplicates (case-insensitive), and returns `"already exists"` or `"added"`.
- **4-hour shopped expiration**: Checking off an item marks it as shopped with a live countdown timer and automatically removes it after 4 hours.
- **Siri & Apple Shortcuts Guide**: See [`SIRI_SHORTCUTS_GUIDE.md`](./SIRI_SHORTCUTS_GUIDE.md) or open the in-app **Siri & API Guide** modal.

## Run Locally

```bash
npm install
npm start
```

Open `http://localhost:3000` in your browser.
