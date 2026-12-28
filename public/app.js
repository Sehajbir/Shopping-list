(() => {
  const state = {
    users: [],
    activeUserId: null,
    masterApiKey: null,
    items: [],
    feedbackTimer: null
  };

  // DOM references
  const userSelect = document.getElementById('userSelect');
  const addForm = document.getElementById('addForm');
  const itemNameInput = document.getElementById('itemNameInput');
  const itemQtyInput = document.getElementById('itemQtyInput');
  const addBtn = document.getElementById('addBtn');
  const feedbackBanner = document.getElementById('feedbackBanner');

  const activeList = document.getElementById('activeList');
  const shoppedList = document.getElementById('shoppedList');
  const activeSectionCount = document.getElementById('activeSectionCount');
  const shoppedSectionCount = document.getElementById('shoppedSectionCount');

  const metricToBuy = document.getElementById('metricToBuy');
  const metricShopped = document.getElementById('metricShopped');
  const metricTotal = document.getElementById('metricTotal');

  // Modal elements
  const siriModal = document.getElementById('siriModal');
  const openSiriBtn = document.getElementById('openSiriBtn');
  const closeSiriBtn = document.getElementById('closeSiriBtn');
  const activeKeyValue = document.getElementById('activeKeyValue');
  const copyKeyBtn = document.getElementById('copyKeyBtn');
  const curlAddBlock = document.getElementById('curlAddBlock');
  const curlGetBlock = document.getElementById('curlGetBlock');
  const addUserForm = document.getElementById('addUserForm');
  const newUserNameInput = document.getElementById('newUserNameInput');

  function getActiveUser() {
    return state.users.find((u) => u.id === state.activeUserId) || state.users[0] || null;
  }

  function getAuthHeaders() {
    const user = getActiveUser();
    const key = user?.apiKey || state.masterApiKey;
    return {
      'Content-Type': 'application/json',
      'X-API-Key': key || ''
    };
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatRemaining(ms) {
    if (ms === null || ms === undefined) return '';
    if (ms <= 0) return 'Clearing soon';
    const totalMinutes = Math.ceil(ms / 60000);
    const hours = Math.floor(totalMinutes / 60);
    const mins = totalMinutes % 60;
    if (hours > 0) {
      return `${hours}h ${String(mins).padStart(2, '0')}m left`;
    }
    return `${mins}m left`;
  }

  function showFeedback(message, type = '') {
    if (state.feedbackTimer) clearTimeout(state.feedbackTimer);
    feedbackBanner.textContent = message;
    feedbackBanner.className = 'feedback-banner' + (type ? ` is-${type}` : '');
    if (message) {
      state.feedbackTimer = setTimeout(() => {
        feedbackBanner.textContent = '';
        feedbackBanner.className = 'feedback-banner';
      }, 4500);
    }
  }

  function renderUserSelect() {
    userSelect.innerHTML = state.users
      .map((u) => `<option value="${escapeHtml(u.id)}"${u.id === state.activeUserId ? ' selected' : ''}>${escapeHtml(u.name)}</option>`)
      .join('');
    updateSiriGuide();
  }

  function updateSiriGuide() {
    const user = getActiveUser();
    const key = user?.apiKey || state.masterApiKey || '<YOUR_API_KEY>';
    const origin = window.location.origin;

    activeKeyValue.textContent = key;

    curlAddBlock.textContent =
`curl -X POST "${origin}/api/addItem" \\
  -H "Content-Type: application/json" \\
  -H "X-API-Key: ${key}" \\
  -d '{"name": "Oat Milk", "quantity": "1"}'`;

    curlGetBlock.textContent =
`curl -X GET "${origin}/api/getAllItems" \\
  -H "X-API-Key: ${key}"`;
  }

  function createRowHTML(item) {
    const checkIcon = item.shopped
      ? `<svg width="13" height="13" viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="2.5 7.5 5.5 10.5 11.5 3.5"/></svg>`
      : '';

    const remainingMs = item.shopped && item.expiresAt
      ? Math.max(0, item.expiresAt - Date.now())
      : null;

    const expiryMarkup = item.shopped
      ? `<span class="expiry-pill" data-expires="${item.expiresAt}">${escapeHtml(formatRemaining(remainingMs))}</span>`
      : '';

    const qtyMarkup = item.quantity && item.quantity !== '1'
      ? `<span class="item-qty">&times; ${escapeHtml(item.quantity)}</span>`
      : '';

    return `
      <li class="ledger-row${item.shopped ? ' is-shopped' : ''}" data-id="${escapeHtml(item.id)}">
        <button
          type="button"
          class="check-btn"
          data-action="toggle"
          aria-label="${item.shopped ? 'Mark as not shopped' : 'Mark as shopped'}: ${escapeHtml(item.name)}"
          aria-pressed="${item.shopped ? 'true' : 'false'}"
        >${checkIcon}</button>
        <div class="item-main">
          <div class="item-name-line">
            <span class="item-name">${escapeHtml(item.name)}</span>
            ${qtyMarkup}
          </div>
          <div class="item-meta">
            <span class="added-by-tag">Added by ${escapeHtml(item.addedBy || 'Household')}</span>
          </div>
        </div>
        ${expiryMarkup}
        <button
          type="button"
          class="delete-btn"
          data-action="delete"
          aria-label="Remove ${escapeHtml(item.name)}"
          title="Remove item"
        >&times;</button>
      </li>
    `;
  }

  function renderItems() {
    const activeItems = state.items.filter((i) => !i.shopped);
    const shoppedItems = state.items.filter((i) => i.shopped);

    metricToBuy.textContent = String(activeItems.length);
    metricShopped.textContent = String(shoppedItems.length);
    metricTotal.textContent = String(state.items.length);

    activeSectionCount.textContent = `${activeItems.length} ${activeItems.length === 1 ? 'item' : 'items'}`;
    shoppedSectionCount.textContent = `${shoppedItems.length} ${shoppedItems.length === 1 ? 'item' : 'items'}`;

    activeList.innerHTML = activeItems.length
      ? activeItems.map(createRowHTML).join('')
      : `<li class="empty-state">Nothing to pick up right now.</li>`;

    shoppedList.innerHTML = shoppedItems.length
      ? shoppedItems.map(createRowHTML).join('')
      : `<li class="empty-state">No shopped items waiting to clear.</li>`;
  }

  async function fetchItems() {
    const res = await fetch('/api/getAllItems', {
      method: 'GET',
      headers: getAuthHeaders()
    });
    if (!res.ok) {
      throw new Error('Failed to load shopping list.');
    }
    const data = await res.json();
    state.items = data.items || [];
    renderItems();
  }

  async function handleAddItem(event) {
    event.preventDefault();
    const name = itemNameInput.value.trim();
    const quantity = itemQtyInput.value.trim();
    if (!name) return;

    addBtn.disabled = true;
    try {
      const res = await fetch('/api/addItem', {
        method: 'POST',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          name,
          quantity: quantity || '1'
        })
      });
      const data = await res.json();
      if (!res.ok) {
        showFeedback(data.message || 'Could not add item.', 'exists');
        return;
      }

      if (data.status === 'already exists') {
        showFeedback(`"${name}" — already exists on the list.`, 'exists');
      } else {
        showFeedback(`"${name}" — added by ${getActiveUser()?.name || 'Household'}.`, 'added');
        itemNameInput.value = '';
        itemQtyInput.value = '';
      }
      await fetchItems();
      itemNameInput.focus();
    } catch (err) {
      showFeedback('Network error. Please try again.', 'exists');
    } finally {
      addBtn.disabled = false;
    }
  }

  async function handleListClick(event) {
    const btn = event.target.closest('button[data-action]');
    if (!btn) return;
    const row = btn.closest('.ledger-row');
    if (!row) return;
    const id = row.dataset.id;
    const action = btn.dataset.action;

    if (action === 'toggle') {
      const res = await fetch(`/api/items/${encodeURIComponent(id)}/toggle`, {
        method: 'PATCH',
        headers: getAuthHeaders()
      });
      if (res.ok) {
        await fetchItems();
      }
    } else if (action === 'delete') {
      const res = await fetch(`/api/items/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: getAuthHeaders()
      });
      if (res.ok) {
        await fetchItems();
      }
    }
  }

  async function handleAddUser(event) {
    event.preventDefault();
    const name = newUserNameInput.value.trim();
    if (!name) return;

    const res = await fetch('/api/users', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: JSON.stringify({ name })
    });
    const data = await res.json();
    if (!res.ok) {
      showFeedback(data.message || 'Could not add user.', 'exists');
      return;
    }
    state.users.push(data.user);
    state.activeUserId = data.user.id;
    localStorage.setItem('pantry_active_user', state.activeUserId);
    newUserNameInput.value = '';
    renderUserSelect();
    showFeedback(`Switched to new member: ${data.user.name}`, 'added');
  }

  // Update 4-hour countdown timers every 30 seconds
  function tickCountdowns() {
    let needsRefresh = false;
    const now = Date.now();
    document.querySelectorAll('.expiry-pill[data-expires]').forEach((el) => {
      const expiresAt = Number(el.dataset.expires);
      const remaining = expiresAt - now;
      if (remaining <= 0) {
        needsRefresh = true;
      } else {
        el.textContent = formatRemaining(remaining);
      }
    });
    if (needsRefresh) {
      fetchItems().catch(() => {});
    }
  }

  async function init() {
    try {
      const bootRes = await fetch('/api/bootstrap');
      const boot = await bootRes.json();
      state.masterApiKey = boot.masterApiKey;
      state.users = boot.users || [];

      const savedUserId = localStorage.getItem('pantry_active_user');
      const validSaved = state.users.find((u) => u.id === savedUserId);
      state.activeUserId = validSaved ? validSaved.id : (state.users[0]?.id || null);

      renderUserSelect();
      await fetchItems();
    } catch (err) {
      showFeedback('Could not connect to server.', 'exists');
    }

    // Event bindings
    userSelect.addEventListener('change', () => {
      state.activeUserId = userSelect.value;
      localStorage.setItem('pantry_active_user', state.activeUserId);
      updateSiriGuide();
    });

    addForm.addEventListener('submit', handleAddItem);
    activeList.addEventListener('click', handleListClick);
    shoppedList.addEventListener('click', handleListClick);
    addUserForm.addEventListener('submit', handleAddUser);

    openSiriBtn.addEventListener('click', () => {
      updateSiriGuide();
      siriModal.classList.add('is-open');
    });

    closeSiriBtn.addEventListener('click', () => {
      siriModal.classList.remove('is-open');
    });

    siriModal.addEventListener('click', (e) => {
      if (e.target === siriModal) {
        siriModal.classList.remove('is-open');
      }
    });

    copyKeyBtn.addEventListener('click', async () => {
      const key = activeKeyValue.textContent;
      try {
        await navigator.clipboard.writeText(key);
        const prev = copyKeyBtn.textContent;
        copyKeyBtn.textContent = 'Copied';
        setTimeout(() => { copyKeyBtn.textContent = prev; }, 1500);
      } catch {
        // Fallback ignored
      }
    });

    setInterval(tickCountdowns, 30 * 1000);
  }

  init();
})();
