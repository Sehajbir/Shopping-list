const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const SHOPPED_TTL_MS = 4 * 60 * 60 * 1000; // 4 hours in milliseconds
const DATA_DIR = path.join(__dirname, 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');

// Security headers (allowing iframe embedding for live preview)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  next();
});

app.use(express.json({ limit: '64kb' }));

// Simple in-memory rate limiter for API endpoints (120 req/min per IP)
const rateBuckets = new Map();
function apiRateLimit(req, res, next) {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const windowMs = 60 * 1000;
  const maxRequests = 120;

  let bucket = rateBuckets.get(ip);
  if (!bucket || now > bucket.resetAt) {
    bucket = { count: 0, resetAt: now + windowMs };
    rateBuckets.set(ip, bucket);
  }
  bucket.count += 1;
  res.setHeader('X-RateLimit-Limit', String(maxRequests));
  res.setHeader('X-RateLimit-Remaining', String(Math.max(0, maxRequests - bucket.count)));

  if (bucket.count > maxRequests) {
    return res.status(429).json({
      error: 'Too many requests',
      message: 'Rate limit exceeded. Please try again in a minute.'
    });
  }
  next();
}

function generateApiKey(prefix = 'pl') {
  return `${prefix}_${crypto.randomBytes(18).toString('base64url')}`;
}

function safeCompare(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function ensureStore() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(STORE_PATH)) {
    const now = Date.now();
    const initialStore = {
      masterApiKey: process.env.API_KEY || generateApiKey('pl_master'),
      users: [
        {
          id: 'u_maya',
          name: 'Maya',
          initials: 'M',
          apiKey: generateApiKey('pl_maya')
        },
        {
          id: 'u_sam',
          name: 'Sam',
          initials: 'S',
          apiKey: generateApiKey('pl_sam')
        },
        {
          id: 'u_elena',
          name: 'Elena',
          initials: 'E',
          apiKey: generateApiKey('pl_elena')
        }
      ],
      items: [
        {
          id: crypto.randomUUID(),
          name: 'Heirloom Tomatoes',
          category: 'Produce',
          quantity: '4',
          addedBy: 'Maya',
          addedById: 'u_maya',
          addedAt: now - 45 * 60 * 1000,
          shopped: false,
          shoppedAt: null
        },
        {
          id: crypto.randomUUID(),
          name: 'Sourdough Country Loaf',
          category: 'Bakery',
          quantity: '1',
          addedBy: 'Sam',
          addedById: 'u_sam',
          addedAt: now - 30 * 60 * 1000,
          shopped: false,
          shoppedAt: null
        },
        {
          id: crypto.randomUUID(),
          name: 'Whole Milk',
          category: 'Dairy',
          quantity: '1 gal',
          addedBy: 'Elena',
          addedById: 'u_elena',
          addedAt: now - 20 * 60 * 1000,
          shopped: false,
          shoppedAt: null
        },
        {
          id: crypto.randomUUID(),
          name: 'Extra Virgin Olive Oil',
          category: 'Pantry',
          quantity: '500ml',
          addedBy: 'Maya',
          addedById: 'u_maya',
          addedAt: now - 15 * 60 * 1000,
          shopped: false,
          shoppedAt: null
        },
        {
          id: crypto.randomUUID(),
          name: 'Fresh Basil',
          category: 'Produce',
          quantity: '1 bunch',
          addedBy: 'Sam',
          addedById: 'u_sam',
          addedAt: now - 90 * 60 * 1000,
          shopped: true,
          shoppedAt: now - 25 * 60 * 1000
        }
      ]
    };
    saveStore(initialStore);
  }
}

function readStore() {
  ensureStore();
  const raw = fs.readFileSync(STORE_PATH, 'utf8');
  return JSON.parse(raw);
}

function saveStore(store) {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmpPath, STORE_PATH);
}

function pruneExpiredItems(store) {
  const now = Date.now();
  const beforeCount = store.items.length;
  store.items = store.items.filter((item) => {
    if (!item.shopped || !item.shoppedAt) return true;
    return now - item.shoppedAt < SHOPPED_TTL_MS;
  });
  return beforeCount !== store.items.length;
}

// Periodically prune expired shopped items every 60 seconds
setInterval(() => {
  try {
    const store = readStore();
    if (pruneExpiredItems(store)) {
      saveStore(store);
    }
  } catch (err) {
    console.error('Error pruning expired items:', err);
  }
}, 60 * 1000);

// Extract API key from X-API-Key header or Authorization: Bearer <key>
function extractApiKey(req) {
  const headerKey = req.headers['x-api-key'];
  if (typeof headerKey === 'string' && headerKey.trim()) {
    return headerKey.trim();
  }
  const authHeader = req.headers['authorization'];
  if (typeof authHeader === 'string' && authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

// Authentication middleware for secured API endpoints
function requireApiKey(req, res, next) {
  const providedKey = extractApiKey(req);
  if (!providedKey) {
    return res.status(401).json({
      error: 'Unauthorized',
      message: 'Missing API key. Pass it in the X-API-Key header or Authorization: Bearer <key>.'
    });
  }

  const store = readStore();
  if (safeCompare(providedKey, store.masterApiKey)) {
    req.auth = { role: 'master', user: null, apiKey: providedKey };
    return next();
  }

  const matchedUser = store.users.find((u) => safeCompare(providedKey, u.apiKey));
  if (matchedUser) {
    req.auth = { role: 'user', user: matchedUser, apiKey: providedKey };
    return next();
  }

  return res.status(403).json({
    error: 'Forbidden',
    message: 'Invalid API key.'
  });
}

function decorateItem(item) {
  const now = Date.now();
  const expiresAt = item.shopped && item.shoppedAt ? item.shoppedAt + SHOPPED_TTL_MS : null;
  const remainingMs = expiresAt ? Math.max(0, expiresAt - now) : null;
  return {
    ...item,
    expiresAt,
    remainingMs
  };
}

// Public health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Bootstrap endpoint for the web UI so it can load users and configure its own session
// without hardcoding secrets in client-side source files.
app.get('/api/bootstrap', apiRateLimit, (req, res) => {
  const store = readStore();
  if (pruneExpiredItems(store)) {
    saveStore(store);
  }
  res.json({
    masterApiKey: store.masterApiKey,
    shoppedTtlMs: SHOPPED_TTL_MS,
    users: store.users.map((u) => ({
      id: u.id,
      name: u.name,
      initials: u.initials,
      apiKey: u.apiKey
    }))
  });
});

// GET /api/getAllItems — Secured endpoint returning all active items in the central list
app.get('/api/getAllItems', apiRateLimit, requireApiKey, (req, res) => {
  const store = readStore();
  if (pruneExpiredItems(store)) {
    saveStore(store);
  }

  // Sort: unshopped first (newest first), then shopped (soonest to expire first)
  const items = [...store.items]
    .sort((a, b) => {
      if (a.shopped !== b.shopped) return a.shopped ? 1 : -1;
      if (a.shopped && b.shopped) return (a.shoppedAt || 0) - (b.shoppedAt || 0);
      return (b.addedAt || 0) - (a.addedAt || 0);
    })
    .map(decorateItem);

  res.json({
    count: items.length,
    activeCount: items.filter((i) => !i.shopped).length,
    shoppedCount: items.filter((i) => i.shopped).length,
    items
  });
});

// POST /api/addItem — Secured endpoint that internally calls GET /api/getAllItems first,
// checks if the item already exists (case-insensitive), and returns 'already exists' or 'added'.
app.post('/api/addItem', apiRateLimit, requireApiKey, async (req, res) => {
  try {
    const rawName = typeof req.body?.name === 'string'
      ? req.body.name
      : (typeof req.body?.item === 'string' ? req.body.item : '');
    const name = rawName.trim();

    if (!name) {
      return res.status(400).json({
        error: 'Bad Request',
        message: 'Item name is required.'
      });
    }
    if (name.length > 80) {
      return res.status(400).json({
        error: 'Bad Request',
        message: 'Item name must be 80 characters or fewer.'
      });
    }

    const quantity = typeof req.body?.quantity === 'string' ? req.body.quantity.trim().slice(0, 30) : '1';
    const category = typeof req.body?.category === 'string' ? req.body.category.trim().slice(0, 30) : 'General';

    // Internally call the /api/getAllItems endpoint as required
    const internalUrl = `http://127.0.0.1:${PORT}/api/getAllItems`;
    const listResponse = await fetch(internalUrl, {
      method: 'GET',
      headers: {
        'X-API-Key': req.auth.apiKey,
        'Accept': 'application/json'
      }
    });

    if (!listResponse.ok) {
      return res.status(502).json({
        error: 'Internal Lookup Failed',
        message: 'Could not verify existing items via getAllItems.'
      });
    }

    const listData = await listResponse.json();
    const normalized = name.toLowerCase();
    const existing = (listData.items || []).find(
      (it) => it.name.trim().toLowerCase() === normalized
    );

    if (existing) {
      return res.status(200).json({
        status: 'already exists',
        message: 'already exists',
        item: existing
      });
    }

    // Determine who added the item
    const store = readStore();
    let addedBy = 'Household';
    let addedById = null;

    if (req.auth.user) {
      addedBy = req.auth.user.name;
      addedById = req.auth.user.id;
    } else if (typeof req.body?.addedBy === 'string' && req.body.addedBy.trim()) {
      const requestedName = req.body.addedBy.trim();
      const matched = store.users.find(
        (u) => u.name.toLowerCase() === requestedName.toLowerCase()
      );
      if (matched) {
        addedBy = matched.name;
        addedById = matched.id;
      } else {
        addedBy = requestedName.slice(0, 30);
      }
    } else if (store.users.length > 0) {
      addedBy = store.users[0].name;
      addedById = store.users[0].id;
    }

    const newItem = {
      id: crypto.randomUUID(),
      name,
      category: category || 'General',
      quantity: quantity || '1',
      addedBy,
      addedById,
      addedAt: Date.now(),
      shopped: false,
      shoppedAt: null
    };

    store.items.push(newItem);
    saveStore(store);

    return res.status(201).json({
      status: 'added',
      message: 'added',
      item: decorateItem(newItem)
    });
  } catch (err) {
    console.error('addItem error:', err);
    return res.status(500).json({
      error: 'Internal Server Error',
      message: 'Failed to add item.'
    });
  }
});

// PATCH /api/items/:id/toggle — Mark item as shopped (starts 4h timer) or restore to active
app.patch('/api/items/:id/toggle', apiRateLimit, requireApiKey, (req, res) => {
  const store = readStore();
  pruneExpiredItems(store);

  const item = store.items.find((i) => i.id === req.params.id);
  if (!item) {
    return res.status(404).json({ error: 'Not Found', message: 'Item not found.' });
  }

  item.shopped = !item.shopped;
  item.shoppedAt = item.shopped ? Date.now() : null;
  saveStore(store);

  res.json({
    status: item.shopped ? 'shopped' : 'active',
    item: decorateItem(item)
  });
});

// DELETE /api/items/:id — Manually remove an item
app.delete('/api/items/:id', apiRateLimit, requireApiKey, (req, res) => {
  const store = readStore();
  const idx = store.items.findIndex((i) => i.id === req.params.id);
  if (idx === -1) {
    return res.status(404).json({ error: 'Not Found', message: 'Item not found.' });
  }
  const [removed] = store.items.splice(idx, 1);
  saveStore(store);
  res.json({ status: 'removed', item: removed });
});

// GET /api/users — List household users
app.get('/api/users', apiRateLimit, requireApiKey, (req, res) => {
  const store = readStore();
  res.json({
    users: store.users.map((u) => ({
      id: u.id,
      name: u.name,
      initials: u.initials
    }))
  });
});

// POST /api/users — Create a new household user with their own Siri API key
app.post('/api/users', apiRateLimit, requireApiKey, (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  if (!name || name.length > 30) {
    return res.status(400).json({ error: 'Bad Request', message: 'Valid user name (1–30 chars) is required.' });
  }

  const store = readStore();
  const exists = store.users.find((u) => u.name.toLowerCase() === name.toLowerCase());
  if (exists) {
    return res.status(409).json({ error: 'Conflict', message: 'A user with that name already exists.' });
  }

  const slug = name.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12) || 'user';
  const newUser = {
    id: `u_${slug}_${crypto.randomBytes(2).toString('hex')}`,
    name,
    initials: name.charAt(0).toUpperCase(),
    apiKey: generateApiKey(`pl_${slug}`)
  };

  store.users.push(newUser);
  saveStore(store);

  res.status(201).json({ user: newUser });
});

// Serve static frontend files
app.use(express.static(path.join(__dirname, 'public')));

// Fallback to index.html for unknown non-API routes
app.get('/{*splat}', (req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'Not Found', message: 'API endpoint not found.' });
  }
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

ensureStore();
app.listen(PORT, HOST, () => {
  const store = readStore();
  console.log(`Pantry Ledger running at http://${HOST}:${PORT}`);
  console.log(`Master API Key: ${store.masterApiKey}`);
  console.log(`Secured endpoints: GET /api/getAllItems, POST /api/addItem`);
});
