/* =========================================================================
   AMELIA OTTER FUNNEL — APP.JS
   --------------------------------------------------------------------------
   Vanilla ES2020+. Loads on every page; modules self-init only if their
   target elements exist. Whole file paste-able into GHL "Custom JS" footer.
   ========================================================================= */
(() => {
  'use strict';

  /* -----------------------------------------------------------------------
     PRICING — single source of truth (matches PRD §2 + §6.2 + §6.3)
     ----------------------------------------------------------------------- */
  const PRICING = {
    bundles: {
      A: { sku: 'AO-BUNDLE-A', name: 'Story Starter',            price: 18.95, retail: 18.95, save: 0 },
      B: { sku: 'AO-BUNDLE-B', name: 'Cuddle & Read Set',        price: 34.95, retail: 38.95, save: 4 },
      C: { sku: 'AO-BUNDLE-C', name: 'Ultimate Surfboard Heist', price: 45.95, retail: 53.95, save: 8 },
    },
    bumps: {
      socks:    { sku: 'AO-BUMP-SOCKS',    label: 'Otter Socks',                   price: 12, reg: 15 },
      upgrade:  { sku: 'AO-BUMP-UPGRADE',  label: 'Upgrade to Ultimate Bundle',    price: 10, reg: null },
      wrap:     { sku: 'AO-BUMP-WRAP',     label: 'Gift wrap',                     price: 5,  reg: null },
      stickers: { sku: 'AO-BUMP-STICKERS', label: 'Extra sticker pack',            price: 4,  reg: null },
    },
    upsells: {
      plush: { sku: 'AO-UP-PLUSH', label: 'Amelia plush stuffy',     price: 17, reg: 20 },
      socks: { sku: 'AO-UP-SOCKS', label: 'Amelia Otter socks',      price: 10, reg: 15 },
      book2: { sku: 'AO-UP-BOOK2', label: '2nd Amelia Otter book',   price: 18, reg: 18.95 },
    },
    fmt: (n) => '$' + Number(n).toFixed(2),
  };

  /* -----------------------------------------------------------------------
     CART — sessionStorage-backed state across pages
     ----------------------------------------------------------------------- */
  const Cart = {
    KEY: 'ao_cart',
    read() {
      try { return JSON.parse(sessionStorage.getItem(this.KEY)) || this.blank(); }
      catch { return this.blank(); }
    },
    write(state) { sessionStorage.setItem(this.KEY, JSON.stringify(state)); return state; },
    blank() {
      return { bundle: 'C', bumpAccepted: false, bumpType: null, upsellAccepted: false, upsellType: null };
    },
    setBundle(code) {
      const s = this.read();
      s.bundle = code;
      // Reset downstream state when bundle changes
      s.bumpAccepted = false;
      s.bumpType = null;
      s.upsellAccepted = false;
      s.upsellType = null;
      return this.write(s);
    },
    setBump(accepted, type) {
      const s = this.read();
      s.bumpAccepted = accepted;
      s.bumpType = accepted ? type : null;
      // If bump = upgrade B→C, mutate the bundle
      if (accepted && type === 'upgrade' && s.bundle === 'B') {
        s.bundle = 'C';
      }
      return this.write(s);
    },
    setUpsell(accepted, type) {
      const s = this.read();
      s.upsellAccepted = accepted;
      s.upsellType = accepted ? type : null;
      return this.write(s);
    },
    /** Compute final total from cart state */
    total() {
      const s = this.read();
      let t = PRICING.bundles[s.bundle].price;
      if (s.bumpAccepted && s.bumpType && s.bumpType !== 'upgrade') t += PRICING.bumps[s.bumpType].price;
      if (s.upsellAccepted && s.upsellType) t += PRICING.upsells[s.upsellType].price;
      return Math.round(t * 100) / 100;
    },
    /** Compute total at checkout step (bundle + optional bump only) */
    checkoutTotal(includeBump) {
      const s = this.read();
      let t = PRICING.bundles[s.bundle].price;
      if (includeBump && s.bumpType && s.bumpType !== 'upgrade') t += PRICING.bumps[s.bumpType].price;
      return Math.round(t * 100) / 100;
    },
  };
  // Expose for debugging
  window.AOCart = Cart;
  window.AOPricing = PRICING;

  /* -----------------------------------------------------------------------
     URL PARAMS — share/deep-link cart state across pages
     ----------------------------------------------------------------------- */
  const Params = {
    get() {
      const u = new URLSearchParams(window.location.search);
      return {
        bundle: u.get('bundle'),
        bump:   u.get('bump'),
        upsell: u.get('upsell'),
      };
    },
    syncCartFromUrl() {
      const p = this.get();
      if (p.bundle && PRICING.bundles[p.bundle]) Cart.setBundle(p.bundle);
      if (p.bump === 'yes') {
        const s = Cart.read();
        const bumpType = bumpTypeForBundle(s.bundle);
        Cart.setBump(true, bumpType);
      }
      return Cart.read();
    },
  };

  function bumpTypeForBundle(bundle) {
    if (bundle === 'A') return 'socks';
    if (bundle === 'B') return 'upgrade';
    if (bundle === 'C') return 'wrap'; // default; alternate is 'stickers'
  }

  /** Choose upsell variant based on FINAL cart state (after bump) */
  function upsellTypeForCart(cart) {
    // Path A: anyone whose final bundle is still A → plush
    if (cart.bundle === 'A') return 'plush';
    // Path B who DECLINED upgrade → bundle stayed B → socks
    if (cart.bundle === 'B') return 'socks';
    // Bundle is now C (either chose C or upgraded from B) → 2nd book
    if (cart.bundle === 'C') return 'book2';
    return 'plush';
  }

  /* -----------------------------------------------------------------------
     NAV — add scrolled state on scroll
     ----------------------------------------------------------------------- */
  function initNav() {
    const nav = document.querySelector('.ao-nav');
    if (!nav) return;
    const onScroll = () => nav.classList.toggle('is-scrolled', window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
  }

  /* -----------------------------------------------------------------------
     BUNDLE SELECTOR — radiogroup pattern
     ----------------------------------------------------------------------- */
  function initBundleSelector() {
    const cards = document.querySelectorAll('[data-bundle]');
    if (!cards.length) return;

    const apply = (code) => {
      cards.forEach(c => c.classList.toggle('is-selected', c.dataset.bundle === code));
      Cart.setBundle(code);
      StickyBar.update();
    };

    // Initialize from existing cart, defaulting to Ultimate ('C')
    const existing = Cart.read().bundle;
    apply(existing && PRICING.bundles[existing] ? existing : 'C');

    cards.forEach(card => {
      card.addEventListener('click', (e) => {
        // If user clicked the inner CTA, scroll/navigate after select
        const isCTA = e.target.closest('[data-bundle-cta]');
        apply(card.dataset.bundle);
        if (isCTA) {
          // Navigate to checkout
          window.location.href = 'checkout.html?bundle=' + card.dataset.bundle;
        }
      });
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          apply(card.dataset.bundle);
        }
      });
      card.setAttribute('tabindex', '0');
      card.setAttribute('role', 'radio');
    });
  }

  /* -----------------------------------------------------------------------
     STICKY MOBILE BUY BAR
     ----------------------------------------------------------------------- */
  const StickyBar = {
    el: null,
    nameEl: null,
    priceEl: null,
    ctaEl: null,
    init() {
      this.el = document.querySelector('.ao-sticky-buy');
      if (!this.el) return;
      this.nameEl  = this.el.querySelector('[data-sticky-name]');
      this.priceEl = this.el.querySelector('[data-sticky-price]');
      this.ctaEl   = this.el.querySelector('[data-sticky-cta]');

      // Show after user scrolls past hero
      const onScroll = () => {
        const past = window.scrollY > window.innerHeight * 0.6;
        this.el.classList.toggle('is-visible', past);
      };
      onScroll();
      window.addEventListener('scroll', onScroll, { passive: true });

      this.update();

      this.ctaEl?.addEventListener('click', () => {
        const code = Cart.read().bundle;
        window.location.href = 'checkout.html?bundle=' + code;
      });
    },
    update() {
      if (!this.el) return;
      const s = Cart.read();
      const b = PRICING.bundles[s.bundle];
      if (this.nameEl)  this.nameEl.textContent  = b.name;
      if (this.priceEl) this.priceEl.textContent = PRICING.fmt(b.price);
    },
  };

  /* -----------------------------------------------------------------------
     ACCORDION (FAQ)
     ----------------------------------------------------------------------- */
  function initAccordions() {
    document.querySelectorAll('.ao-faq').forEach(faq => {
      const q = faq.querySelector('.ao-faq-q');
      if (!q) return;
      q.addEventListener('click', () => faq.classList.toggle('is-open'));
    });
  }

  /* -----------------------------------------------------------------------
     LIGHTBOX (sample pages)
     ----------------------------------------------------------------------- */
  function initLightbox() {
    const triggers = document.querySelectorAll('[data-lightbox]');
    if (!triggers.length) return;

    const lb = document.createElement('div');
    lb.className = 'ao-lightbox';
    lb.innerHTML = `
      <button class="ao-lightbox-close" aria-label="Close">×</button>
      <button class="ao-lightbox-nav ao-lightbox-nav--prev" aria-label="Previous">‹</button>
      <img class="ao-lightbox-img" alt="">
      <button class="ao-lightbox-nav ao-lightbox-nav--next" aria-label="Next">›</button>
    `;
    document.body.appendChild(lb);

    const imgEl = lb.querySelector('.ao-lightbox-img');
    const items = Array.from(triggers).map(t => t.querySelector('img')?.src).filter(Boolean);
    let idx = 0;
    const show = (i) => { idx = (i + items.length) % items.length; imgEl.src = items[idx]; };
    const open = (i) => { show(i); lb.classList.add('is-open'); document.body.style.overflow = 'hidden'; };
    const close = () => { lb.classList.remove('is-open'); document.body.style.overflow = ''; };

    triggers.forEach((t, i) => t.addEventListener('click', () => open(i)));
    lb.querySelector('.ao-lightbox-close').addEventListener('click', close);
    lb.querySelector('.ao-lightbox-nav--prev').addEventListener('click', () => show(idx - 1));
    lb.querySelector('.ao-lightbox-nav--next').addEventListener('click', () => show(idx + 1));
    lb.addEventListener('click', (e) => { if (e.target === lb) close(); });
    document.addEventListener('keydown', (e) => {
      if (!lb.classList.contains('is-open')) return;
      if (e.key === 'Escape') close();
      if (e.key === 'ArrowLeft') show(idx - 1);
      if (e.key === 'ArrowRight') show(idx + 1);
    });
  }

  /* -----------------------------------------------------------------------
     INTERSECTION REVEAL (scroll-triggered fade-in)
     ----------------------------------------------------------------------- */
  function initReveal() {
    const els = document.querySelectorAll('.ao-reveal');
    if (!els.length || !('IntersectionObserver' in window)) {
      els.forEach(el => el.classList.add('is-revealed'));
      return;
    }
    const io = new IntersectionObserver((entries) => {
      entries.forEach(e => {
        if (e.isIntersecting) {
          e.target.classList.add('is-revealed');
          io.unobserve(e.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -8% 0px' });
    els.forEach(el => io.observe(el));
  }

  /* -----------------------------------------------------------------------
     CHECKOUT — two-step state machine + dynamic order bump
     ----------------------------------------------------------------------- */
  function initCheckout() {
    const root = document.querySelector('[data-checkout]');
    if (!root) return;

    // Sync URL param into cart
    Params.syncCartFromUrl();

    const step1 = root.querySelector('[data-step="1"]');
    const step2 = root.querySelector('[data-step="2"]');
    const step1Form = step1?.querySelector('form');
    const step1Summary = step1?.querySelector('.ao-form-summary');
    const editLink = step1?.querySelector('[data-edit-step]');
    const step2Form = step2?.querySelector('form');

    // Render dynamic bump
    renderBump(root);
    renderSummary(root);

    // Step 1 submit → collapse, reveal Step 2
    step1Form?.addEventListener('submit', (e) => {
      e.preventDefault();
      const data = new FormData(step1Form);
      const email = data.get('email') || 'you@example.com';
      const addr = `${data.get('address') || '1 Ocean Ave'}, ${data.get('city') || 'San Diego'} ${data.get('state') || 'CA'}`;
      if (step1Summary) step1Summary.innerHTML = `<strong>${email}</strong> · ${addr} <a href="#" data-edit-step>Edit</a>`;
      step1.classList.add('is-collapsed', 'is-done');
      step2.style.display = '';
      step2.scrollIntoView({ behavior: 'smooth', block: 'start' });
      // Re-bind edit link
      step1Summary?.querySelector('[data-edit-step]')?.addEventListener('click', expandStep1);
    });

    function expandStep1(e) {
      e?.preventDefault();
      step1.classList.remove('is-collapsed', 'is-done');
      step2.style.display = 'none';
    }
    editLink?.addEventListener('click', expandStep1);

    // Initial: Step 2 hidden until Step 1 submitted
    if (step2) step2.style.display = 'none';

    // Bump toggle
    const bumpBox = root.querySelector('.ao-bump');
    bumpBox?.addEventListener('click', () => {
      const checked = !bumpBox.classList.contains('is-checked');
      bumpBox.classList.toggle('is-checked', checked);
      const bumpType = bumpBox.dataset.bumpType;
      Cart.setBump(checked, bumpType);
      renderSummary(root);
      // Update the Complete Order button total
      updateCompleteCta(root);
    });

    // Express pay buttons (inert demo — pretend successful step 1)
    root.querySelectorAll('[data-pay]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (step1Form) step1Form.dispatchEvent(new Event('submit'));
      });
    });

    // Final submit → upgrade.html
    step2Form?.addEventListener('submit', (e) => {
      e.preventDefault();
      const cart = Cart.read();
      const bumpQ = cart.bumpAccepted ? '&bump=yes' : '';
      window.location.href = 'upgrade.html?bundle=' + cart.bundle + bumpQ;
    });

    updateCompleteCta(root);
  }

  function renderBump(root) {
    const bumpBox = root.querySelector('.ao-bump');
    if (!bumpBox) return;
    const cart = Cart.read();
    const bumpType = bumpTypeForBundle(cart.bundle);
    const bump = PRICING.bumps[bumpType];
    if (!bump) return;

    bumpBox.dataset.bumpType = bumpType;
    bumpBox.dataset.sku = bump.sku;

    // Build bump content based on type
    let titleHtml, descText;
    if (bumpType === 'socks') {
      titleHtml = `<strong>YES — add Otter Socks for just $${bump.price}</strong> <s>$${bump.reg}</s>`;
      descText  = 'Pair the perfect beach-day outfit. Soft cotton, kid &amp; adult sizes.';
    } else if (bumpType === 'upgrade') {
      titleHtml = `<strong>YES — upgrade to the Ultimate Bundle for just $${bump.price} more</strong>`;
      descText  = 'Adds Otter Socks AND free U.S. shipping. Save $1 vs. choosing Ultimate from scratch.';
    } else if (bumpType === 'wrap') {
      titleHtml = `<strong>YES — add gift wrap + handwritten note for $${bump.price}</strong>`;
      descText  = 'Recycled kraft paper, sun-yellow ribbon, your message in calligraphy.';
    } else if (bumpType === 'stickers') {
      titleHtml = `<strong>YES — add an extra sticker pack for $${bump.price}</strong>`;
      descText  = '12 more die-cut vinyl stickers. The kid will use them. The dog will not be amused.';
    }

    bumpBox.innerHTML = `
      <label class="ao-bump-label">
        <span class="ao-bump-checkbox" aria-hidden="true"></span>
        <span>
          <span class="ao-bump-eyebrow">⚡ Add to your order — one-time offer</span>
          <span class="ao-bump-title">${titleHtml}</span>
          <span class="ao-bump-desc">${descText}</span>
        </span>
      </label>
    `;

    // If cart already has bump, sync
    if (cart.bumpAccepted && cart.bumpType === bumpType) bumpBox.classList.add('is-checked');
  }

  function renderSummary(root) {
    const summary = root.querySelector('[data-summary]');
    if (!summary) return;
    const cart = Cart.read();
    const b = PRICING.bundles[cart.bundle];
    const bumpHtml = (cart.bumpAccepted && cart.bumpType && cart.bumpType !== 'upgrade')
      ? `<div class="ao-summary-line ao-summary-line--bump"><span>+ ${PRICING.bumps[cart.bumpType].label}</span><strong>${PRICING.fmt(PRICING.bumps[cart.bumpType].price)}</strong></div>`
      : '';
    // For "upgrade" bump, the bundle itself has been mutated to C; show that swap visually
    const subtotal = Cart.checkoutTotal(true);
    const shipping = (cart.bundle === 'C') ? 0 : 5.95;
    const tax = +(subtotal * 0.0875).toFixed(2);
    const total = +(subtotal + shipping + tax).toFixed(2);

    summary.innerHTML = `
      <h3 class="ao-summary-h">Your order</h3>
      <div class="ao-summary-line"><span>${b.name} Bundle</span><strong>${PRICING.fmt(b.price)}</strong></div>
      <div style="font-size:.78rem;color:var(--ao-ink-soft);margin-bottom:var(--ao-sp-3);">${bundleIncludes(cart.bundle)}</div>
      ${bumpHtml}
      <hr class="ao-summary-rule">
      <div class="ao-summary-line"><span>Subtotal</span><span>${PRICING.fmt(subtotal)}</span></div>
      <div class="ao-summary-line"><span>Shipping</span><span>${shipping === 0 ? 'FREE' : PRICING.fmt(shipping)}</span></div>
      <div class="ao-summary-line"><span>Estimated tax</span><span>${PRICING.fmt(tax)}</span></div>
      <hr class="ao-summary-rule">
      <div class="ao-summary-total"><span>Total</span><span>${PRICING.fmt(total)}</span></div>
      <div class="ao-summary-meta">💳 Apple Pay, Google Pay &amp; PayPal available · 256-bit SSL</div>
    `;
  }

  function bundleIncludes(code) {
    if (code === 'A') return 'Hardcover book + free sticker pack';
    if (code === 'B') return 'Hardcover book + plush stuffy + free sticker pack';
    if (code === 'C') return 'Book + plush + socks + stickers + free U.S. shipping';
    return '';
  }

  function updateCompleteCta(root) {
    const cta = root.querySelector('[data-complete-cta]');
    if (!cta) return;
    const subtotal = Cart.checkoutTotal(true);
    const cart = Cart.read();
    const shipping = (cart.bundle === 'C') ? 0 : 5.95;
    const tax = +(subtotal * 0.0875).toFixed(2);
    const total = +(subtotal + shipping + tax).toFixed(2);
    cta.textContent = '🔒 Complete Order — ' + PRICING.fmt(total);
  }

  /* -----------------------------------------------------------------------
     UPSELL — variant routing + countdown
     ----------------------------------------------------------------------- */
  function initUpsell() {
    const root = document.querySelector('[data-upsell]');
    if (!root) return;

    Params.syncCartFromUrl();
    const cart = Cart.read();
    const upsellType = upsellTypeForCart(cart);
    const upsell = PRICING.upsells[upsellType];

    // Render variant content
    const titleEl = root.querySelector('[data-upsell-title]');
    const subEl   = root.querySelector('[data-upsell-sub]');
    const yesBtn  = root.querySelector('[data-upsell-yes]');
    const imgEl   = root.querySelector('[data-upsell-img]');
    const eyebrow = root.querySelector('[data-upsell-eyebrow]');

    const variants = {
      plush: {
        eyebrow: 'Special offer · This page only',
        title: 'Add the Amelia <em>plush</em> for just $17',
        sub:   `Normally $20. Pair the perfect bedtime hug with the book that started the heist. Same shipment, no extra shipping, saves $3 vs ordering later.`,
        img:   'assets/img/plush-real.jpg',
        cta:   `✓ YES! Add the plush for $17`,
      },
      socks: {
        eyebrow: 'Last chance · This page only',
        title: 'Slip on the <em>socks</em> for just $10',
        sub:   `Normally $15. The one piece you skipped. Cotton blend, kid &amp; adult sizes, perfect for beach days. Same shipment.`,
        img:   'assets/img/socks.png',
        cta:   `✓ YES! Add the socks for $10`,
      },
      book2: {
        eyebrow: 'Send a friend · This page only',
        title: 'Send a <em>second copy</em> as a gift for $18',
        sub:   `Normally $18.95. Wrap it, ship it to a niece, godson, or that family with the new baby. Free handwritten note included.`,
        img:   'assets/img/book-cover.jpg',
        cta:   `✓ YES! Add a 2nd book for $18`,
      },
    };
    const v = variants[upsellType];

    if (eyebrow) eyebrow.textContent = v.eyebrow;
    if (titleEl) titleEl.innerHTML = v.title;
    if (subEl)   subEl.innerHTML   = v.sub;
    if (yesBtn)  yesBtn.innerHTML  = v.cta;
    if (imgEl)   imgEl.src         = v.img;
    root.dataset.upsellSku = upsell.sku;
    root.dataset.upsellType = upsellType;

    // Buttons
    yesBtn?.addEventListener('click', () => {
      Cart.setUpsell(true, upsellType);
      window.location.href = 'thanks.html';
    });
    root.querySelector('[data-upsell-no]')?.addEventListener('click', (e) => {
      e.preventDefault();
      Cart.setUpsell(false, null);
      window.location.href = 'thanks.html';
    });

    // Countdown — 10 minutes from first arrival on this page
    initCountdown(root);
  }

  function initCountdown(root) {
    const el = root.querySelector('[data-countdown]');
    if (!el) return;
    const KEY = 'ao_upsell_deadline';
    const TEN_MIN = 10 * 60 * 1000;
    let deadline = parseInt(sessionStorage.getItem(KEY) || '0', 10);
    if (!deadline || deadline < Date.now()) {
      deadline = Date.now() + TEN_MIN;
      sessionStorage.setItem(KEY, String(deadline));
    }
    const tick = () => {
      const remaining = Math.max(0, deadline - Date.now());
      const m = Math.floor(remaining / 60000);
      const s = Math.floor((remaining % 60000) / 1000);
      el.textContent = `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
      el.classList.toggle('is-ending', remaining < 60000);
      if (remaining <= 0) clearInterval(timer);
    };
    tick();
    const timer = setInterval(tick, 1000);
  }

  /* -----------------------------------------------------------------------
     THANKS PAGE — render order summary + confetti
     ----------------------------------------------------------------------- */
  function initThanks() {
    const root = document.querySelector('[data-thanks]');
    if (!root) return;

    const cart = Cart.read();
    const summaryEl = root.querySelector('[data-thanks-summary]');
    const orderNumEl = root.querySelector('[data-order-num]');
    const subEl = root.querySelector('[data-thanks-sub]');

    if (orderNumEl) orderNumEl.textContent = '#AO-' + Math.floor(Math.random() * 90000 + 10000);

    const lines = [];
    const b = PRICING.bundles[cart.bundle];
    lines.push({ label: b.name + ' Bundle', amt: b.price });
    if (cart.bumpAccepted && cart.bumpType && cart.bumpType !== 'upgrade') {
      const bp = PRICING.bumps[cart.bumpType];
      lines.push({ label: '+ ' + bp.label, amt: bp.price });
    }
    if (cart.upsellAccepted && cart.upsellType) {
      const up = PRICING.upsells[cart.upsellType];
      lines.push({ label: '+ ' + up.label, amt: up.price });
    }
    const subtotal = lines.reduce((s, l) => s + l.amt, 0);
    const shipping = (cart.bundle === 'C') ? 0 : 5.95;
    const total = +(subtotal + shipping).toFixed(2);

    if (summaryEl) {
      summaryEl.innerHTML = lines.map(l =>
        `<div class="ao-summary-line"><span>${l.label}</span><strong>${PRICING.fmt(l.amt)}</strong></div>`
      ).join('') + `
        <div class="ao-summary-line"><span>Shipping</span><span>${shipping === 0 ? 'FREE' : PRICING.fmt(shipping)}</span></div>
        <hr class="ao-summary-rule">
        <div class="ao-summary-total"><span>Total</span><span>${PRICING.fmt(total)}</span></div>
      `;
    }

    if (subEl) {
      const days = Math.floor(Math.random() * 3) + 3;
      const arrives = new Date(Date.now() + days * 86400000);
      const fmt = arrives.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
      subEl.innerHTML = `Order <strong data-order-num>${orderNumEl?.textContent || '#AO-XXXXX'}</strong> · Arrives by <strong>${fmt}</strong>`;
    }

    // Confetti — only first paint, cookie-block on refresh within session
    const CONFETTI_KEY = 'ao_confetti_seen';
    if (!sessionStorage.getItem(CONFETTI_KEY)) {
      sessionStorage.setItem(CONFETTI_KEY, '1');
      spawnConfetti();
    }

    // SMS form (inert demo)
    root.querySelector('[data-sms-form]')?.addEventListener('submit', (e) => {
      e.preventDefault();
      e.target.innerHTML = '<p style="color:var(--ao-good);font-weight:600;">✓ You\'re in! 15% off code on its way.</p>';
    });

    // Referral copy
    root.querySelector('[data-ref-copy]')?.addEventListener('click', (e) => {
      const code = root.querySelector('[data-ref-code]')?.textContent || '';
      navigator.clipboard?.writeText(code).then(() => {
        e.target.textContent = 'Copied!';
        setTimeout(() => { e.target.textContent = 'Copy link'; }, 1800);
      });
    });
  }

  function spawnConfetti() {
    const colors = ['#FF6B6B', '#FFD93D', '#1E88B0', '#B8E5F0', '#2EA37A', '#E8B900'];
    const count = 80;
    const root = document.querySelector('[data-thanks]') || document.body;
    for (let i = 0; i < count; i++) {
      const piece = document.createElement('span');
      piece.className = 'ao-confetti';
      piece.style.left = (Math.random() * 100) + '%';
      piece.style.background = colors[Math.floor(Math.random() * colors.length)];
      piece.style.animationDelay = (Math.random() * 1.2) + 's';
      piece.style.animationDuration = (2.8 + Math.random() * 1.8) + 's';
      piece.style.transform = `rotate(${Math.random() * 360}deg)`;
      piece.style.borderRadius = Math.random() > 0.5 ? '2px' : '50%';
      root.appendChild(piece);
      setTimeout(() => piece.remove(), 5000);
    }
  }

  /* -----------------------------------------------------------------------
     INIT
     ----------------------------------------------------------------------- */
  document.addEventListener('DOMContentLoaded', () => {
    initNav();
    initBundleSelector();
    StickyBar.init();
    initAccordions();
    initLightbox();
    initReveal();
    initCheckout();
    initUpsell();
    initThanks();
  });
})();
