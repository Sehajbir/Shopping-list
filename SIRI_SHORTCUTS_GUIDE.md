# Siri & Apple Shortcuts User Guide

This guide shows how to connect **Siri** (via the Apple **Shortcuts** app) to your central Grocery Shopping List securely.

---

## 1. Security Model

Every API endpoint is protected with **API key authentication**:

- Send the key in the `X-API-Key` header (recommended for Shortcuts), **or**
- Send `Authorization: Bearer <YOUR_API_KEY>`.
- Requests without a key receive `401 Unauthorized`.
- Requests with an invalid key receive `403 Forbidden`.
- All keys are compared using constant-time comparison (`crypto.timingSafeEqual`).
- Rate limiting is enabled (`120` requests per minute per IP).

### Personal User Keys vs. Master Key

- **Personal User Key** (recommended for Siri): Each household member has their own key (visible in the app under **Siri & API Guide**). When Siri calls `/api/addItem` with Maya's key, the item is automatically labeled `Added by Maya` on the central list.
- **Master Key**: Can be set via the `API_KEY` environment variable. If you use the master key, you may optionally include `"addedBy": "Maya"` in the JSON body.

---

## 2. API Endpoints

### `GET /api/getAllItems`
Retrieves all items currently on the central shopping list. Items marked as **shopped** for more than **4 hours** are automatically removed before responding.

**Headers**
```
X-API-Key: <YOUR_API_KEY>
```

**Response (`200 OK`)**
```json
{
  "count": 2,
  "activeCount": 1,
  "shoppedCount": 1,
  "items": [
    {
      "id": "...",
      "name": "Heirloom Tomatoes",
      "category": "Produce",
      "quantity": "4",
      "addedBy": "Maya",
      "addedAt": 1735400000000,
      "shopped": false,
      "shoppedAt": null,
      "expiresAt": null,
      "remainingMs": null
    }
  ]
}
```

### `POST /api/addItem`
Internally calls `GET /api/getAllItems` first, checks if an item with the same name (case-insensitive) already exists:
- If it **exists**: returns `200 OK` with `"message": "already exists"`.
- If it **does not exist**: adds it to the central list and returns `201 Created` with `"message": "added"`.

**Headers**
```
Content-Type: application/json
X-API-Key: <YOUR_API_KEY>
```

**Body (JSON)**
```json
{
  "name": "Oat Milk",
  "quantity": "1"
}
```

**Response when new (`201 Created`)**
```json
{
  "status": "added",
  "message": "added",
  "item": { "name": "Oat Milk", "addedBy": "Maya", ... }
}
```

**Response when duplicate (`200 OK`)**
```json
{
  "status": "already exists",
  "message": "already exists",
  "item": { "name": "Oat Milk", "addedBy": "Sam", ... }
}
```

---

## 3. Setting Up "Add to Grocery List" in Apple Shortcuts

1. Open the **Shortcuts** app on your iPhone, iPad, or Mac.
2. Tap **+** to create a new Shortcut.
3. Name it something natural for Siri, such as **"Add to Grocery List"**.
4. Add Action 1: **Ask for Input**
   - Input Type: **Text**
   - Prompt: `What would you like to add to the grocery list?`
5. Add Action 2: **Get Contents of URL**
   - URL: `https://YOUR_SERVER_URL/api/addItem`
   - Tap the arrow to expand options:
     - Method: **POST**
     - Headers:
       - Key: `Content-Type` | Value: `application/json`
       - Key: `X-API-Key` | Value: `<paste your personal API key from the app>`
     - Request Body: **JSON**
       - Add field: Key `name` | Type `Text` | Value: **Provided Input**
       - (Optional) Key `quantity` | Type `Text` | Value: `1`
6. Add Action 3: **Get Dictionary Value**
   - Get **Value** for **message** in **Contents of URL**.
7. Add Action 4: **Speak Text**
   - Text: **Dictionary Value** (Siri will speak `"added"` or `"already exists"`).
8. Tap **Done**. Now say:
   > *"Hey Siri, Add to Grocery List"*

---

## 4. Setting Up "Read Grocery List" in Apple Shortcuts

1. Create a new Shortcut named **"Read Grocery List"**.
2. Add Action 1: **Get Contents of URL**
   - URL: `https://YOUR_SERVER_URL/api/getAllItems`
   - Method: **GET**
   - Header: `X-API-Key` = `<your API key>`
3. Add Action 2: **Get Dictionary Value** for key `items`.
4. Add Action 3: **Repeat with Each** item in `Dictionary Value`:
   - Inside loop: **Get Dictionary Value** for key `name` in `Repeat Item`.
   - Inside loop: **Speak Text** with that `name`.
5. Say:
   > *"Hey Siri, Read Grocery List"*
