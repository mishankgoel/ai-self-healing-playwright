import http from 'node:http';
import { URL } from 'node:url';

export interface DemoServerOptions {
  port?: number;
  defaultUiVersion?: 'v1' | 'v2';
  defaultBugMode?: boolean;
}

interface Product {
  id: string;
  slug: string;
  name: string;
  price: number;
  category: string;
}

const PRODUCTS: Product[] = [
  { id: '1', slug: 'headphones', name: 'Wireless Studio Headphones', price: 120, category: 'Audio' },
  { id: '2', slug: 'keyboard', name: 'Mechanical Tactile Keyboard', price: 90, category: 'Peripherals' },
  { id: '3', slug: 'mouse', name: 'Ergonomic Pro Mouse', price: 60, category: 'Peripherals' },
];

export function renderShopHtml(uiVersion: 'v1' | 'v2', bugMode: boolean): string {
  const isV2 = uiVersion === 'v2';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>NovaTech Store (${uiVersion.toUpperCase()})</title>
  <style>
    :root { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; background: #f8fafc; }
    body { margin: 0; padding: 24px; max-width: 960px; margin-inline: auto; }
    header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 24px; padding-bottom: 16px; border-bottom: 1px solid #e2e8f0; }
    .badge { font-size: 12px; padding: 4px 8px; border-radius: 999px; background: ${isV2 ? '#dbeafe' : '#e2e8f0'}; color: #1e293b; }
    .toolbar { display: flex; gap: 12px; margin-bottom: 20px; }
    input[type="text"], input[type="search"] { padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px; flex: 1; }
    button { padding: 10px 16px; border-radius: 8px; border: none; background: #2563eb; color: white; font-weight: 600; cursor: pointer; }
    button.secondary { background: #0f172a; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 16px; }
    .card { background: white; border: 1px solid #e2e8f0; border-radius: 12px; padding: 16px; display: flex; flex-direction: column; justify-content: space-between; gap: 12px; }
    .price { font-size: 18px; font-weight: 700; color: #0f172a; }
    .drawer { margin-top: 28px; background: white; border: 1px solid #cbd5e1; border-radius: 12px; padding: 20px; display: none; }
    .drawer.open { display: block; }
    .promo-row { display: flex; gap: 10px; margin-top: 12px; }
    .summary { margin-top: 16px; padding-top: 12px; border-top: 1px solid #e2e8f0; }
    .status { margin-top: 14px; padding: 12px; border-radius: 8px; display: none; }
    .status.success { display: block; background: #dcfce7; color: #166534; }
    .status.error { display: block; background: #fee2e2; color: #991b1b; }
  </style>
</head>
<body>
  <header>
    <div>
      <h1 style="margin:0;">NovaTech Store</h1>
      <span class="badge">UI ${uiVersion}${bugMode ? ' · BUG_MODE' : ''}</span>
    </div>
    ${
      isV2
        ? `<button id="bag-drawer-trigger" class="secondary" data-testid="view-bag-button" aria-label="Open shopping bag">
             Shopping Bag (<span id="bag-count">0</span>)
           </button>`
        : `<button id="cart-link" class="secondary" data-testid="open-cart-btn" aria-label="Open shopping cart">
             Cart (<span id="cart-count">0</span>)
           </button>`
    }
  </header>

  <section class="toolbar">
    ${
      isV2
        ? `<input id="catalog-filter" type="search" data-testid="catalog-search-box" name="catalogQuery" aria-label="Search catalog products" placeholder="Search catalog products..." />`
        : `<input id="search-input" type="text" data-testid="product-search" name="query" aria-label="Search products" placeholder="Search products..." />`
    }
  </section>

  <section class="grid" id="product-grid">
    ${PRODUCTS.map((p) => {
      const btnAttrs = isV2
        ? `id="bag-add-${p.slug}" data-testid="btn-bag-add-${p.slug}" aria-label="Add ${p.name} to bag"`
        : `id="add-${p.slug}" data-testid="add-to-cart-${p.slug}" aria-label="Add ${p.name} to cart"`;
      const btnLabel = isV2 ? 'Add to Bag' : 'Add to Cart';
      return `
      <article class="card" data-product-name="${p.name.toLowerCase()}" data-slug="${p.slug}">
        <div>
          <h2 style="margin:0 0 6px 0; font-size:16px;">${p.name}</h2>
          <div style="color:#64748b; font-size:13px;">${p.category}</div>
        </div>
        <div class="price">$${p.price}</div>
        <button type="button" ${btnAttrs} onclick="window.__addToCart('${p.slug}')">${btnLabel}</button>
      </article>`;
    }).join('')}
  </section>

  <section id="${isV2 ? 'bag-panel' : 'cart-panel'}" class="drawer" aria-label="Checkout summary">
    <h2 style="margin-top:0;">${isV2 ? 'Your Shopping Bag' : 'Your Cart'}</h2>
    <ul id="cart-items" style="padding-left:18px;"></ul>

    <div class="promo-row">
      ${
        isV2
          ? `<input id="voucher-input" type="text" name="discountCode" data-testid="voucher-code-field" aria-label="Discount voucher code" placeholder="Enter voucher code (try SAVE20)" />
             <button id="voucher-apply-action" type="button" data-action="apply-voucher" onclick="window.__applyPromo()">Apply Voucher</button>`
          : `<input id="promo-code" type="text" name="promo" data-testid="promo-code-input" aria-label="Promo code" placeholder="Enter promo code (try SAVE20)" />
             <button id="apply-promo-btn" type="button" data-testid="apply-promo-btn" onclick="window.__applyPromo()">Apply Promo</button>`
      }
    </div>

    <div class="summary">
      <div>Subtotal: $<span id="subtotal-amount">0</span></div>
      <div>Discount: -$<span id="discount-amount">0</span></div>
      <div style="font-size:18px; font-weight:700; margin-top:6px;">Total: $<span id="total-amount">0</span></div>
    </div>

    <div style="margin-top:16px;">
      ${
        isV2
          ? `<button id="complete-order-cta" type="button" data-testid="submit-order-button" aria-label="Complete and place order" onclick="window.__checkout()">Place Order</button>`
          : `<button id="checkout-submit" type="button" data-testid="checkout-btn" aria-label="Checkout now" onclick="window.__checkout()">Checkout</button>`
      }
    </div>

    <div id="order-status" class="status" role="status"></div>
  </section>

  <script>
    const PRODUCTS = ${JSON.stringify(PRODUCTS)};
    const BUG_MODE = ${JSON.stringify(bugMode)};
    const cart = [];
    let discountPercent = 0;

    function getCartCountEl() {
      return document.getElementById('cart-count') || document.getElementById('bag-count');
    }

    function getCartDrawerEl() {
      return document.getElementById('cart-panel') || document.getElementById('bag-panel');
    }

    function getSearchEl() {
      return document.getElementById('search-input') || document.getElementById('catalog-filter');
    }

    function getPromoInputEl() {
      return document.getElementById('promo-code') || document.getElementById('voucher-input');
    }

    function renderCart() {
      const countEl = getCartCountEl();
      if (countEl) countEl.textContent = String(cart.length);

      const listEl = document.getElementById('cart-items');
      listEl.innerHTML = cart.map(item => '<li>' + item.name + ' - $' + item.price + '</li>').join('');

      const subtotal = cart.reduce((sum, item) => sum + item.price, 0);
      const discount = Math.round((subtotal * discountPercent) / 100);
      const total = Math.max(0, subtotal - discount);

      document.getElementById('subtotal-amount').textContent = String(subtotal);
      document.getElementById('discount-amount').textContent = String(discount);
      document.getElementById('total-amount').textContent = String(total);
    }

    window.__addToCart = function(slug) {
      const product = PRODUCTS.find(p => p.slug === slug);
      if (product) {
        cart.push(product);
        renderCart();
      }
    };

    window.__applyPromo = function() {
      const input = getPromoInputEl();
      const code = (input ? input.value : '').trim().toUpperCase();
      discountPercent = code === 'SAVE20' ? 20 : 0;
      renderCart();
    };

    window.__checkout = async function() {
      const statusEl = document.getElementById('order-status');
      const total = Number(document.getElementById('total-amount').textContent || '0');
      const res = await fetch('/api/checkout' + (BUG_MODE ? '?bug=true' : ''), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: cart, total })
      });
      const payload = await res.json();
      if (!res.ok) {
        statusEl.className = 'status error';
        statusEl.textContent = 'Error: ' + (payload.error || 'Checkout failed');
        return;
      }
      statusEl.className = 'status success';
      statusEl.textContent = 'Order confirmed! Reference #' + payload.orderId + ' · Paid $' + payload.chargedTotal;
    };

    const cartTrigger = document.getElementById('cart-link') || document.getElementById('bag-drawer-trigger');
    if (cartTrigger) {
      cartTrigger.addEventListener('click', () => {
        const drawer = getCartDrawerEl();
        if (drawer) drawer.classList.toggle('open');
      });
    }

    const searchInput = getSearchEl();
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        const q = String(e.target.value || '').trim().toLowerCase();
        document.querySelectorAll('#product-grid .card').forEach(card => {
          const name = card.getAttribute('data-product-name') || '';
          card.style.display = name.includes(q) ? 'flex' : 'none';
        });
      });
    }
  </script>
</body>
</html>`;
}

export function createDemoServer(options: DemoServerOptions = {}): http.Server {
  const defaultUi = options.defaultUiVersion ?? (process.env.UI_VERSION === 'v2' ? 'v2' : 'v1');
  const defaultBug = options.defaultBugMode ?? process.env.APP_BUG_MODE === 'true';

  return http.createServer((req, res) => {
    const reqUrl = new URL(req.url ?? '/', 'http://127.0.0.1');

    if (req.method === 'GET' && reqUrl.pathname === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok' }));
      return;
    }

    if (req.method === 'POST' && reqUrl.pathname === '/api/checkout') {
      const bugParam = reqUrl.searchParams.get('bug');
      const isBug = bugParam === 'true' || (bugParam === null && defaultBug);
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', () => {
        if (isBug) {
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Payment gateway timeout (HTTP 500)' }));
          return;
        }
        const parsed = body ? (JSON.parse(body) as { total?: number; items?: unknown[] }) : {};
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            orderId: 'NV-2026-1042',
            chargedTotal: parsed.total ?? 0,
            itemCount: parsed.items?.length ?? 0,
          }),
        );
      });
      return;
    }

    if (req.method === 'GET' && reqUrl.pathname === '/') {
      const uiParam = reqUrl.searchParams.get('ui');
      const uiVersion: 'v1' | 'v2' = uiParam === 'v2' ? 'v2' : uiParam === 'v1' ? 'v1' : defaultUi;
      const bugParam = reqUrl.searchParams.get('bug');
      const bugMode = bugParam === 'true' ? true : bugParam === 'false' ? false : defaultBug;

      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(renderShopHtml(uiVersion, bugMode));
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Not found' }));
  });
}

// Start server directly when executed via `node demo-app/server.ts`
const isEntrypoint = process.argv[1]?.endsWith('server.ts') || process.argv[1]?.endsWith('server.js');
if (isEntrypoint) {
  const port = Number(process.env.PORT ?? 4173);
  const server = createDemoServer({ port });
  server.listen(port, '127.0.0.1', () => {
    console.log(`NovaTech Demo Store running at http://127.0.0.1:${port}`);
  });
}
