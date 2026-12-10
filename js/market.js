/* =========================================================================
   LUXE ROYALE — BOURSE
   Investissement en crédits virtuels sur des entreprises réelles.
   Cours : Yahoo Finance, rafraîchis toutes les 60 s (relais public CORS).
   ========================================================================= */
(function () {
  'use strict';

  var C = window.Casino;
  var el = C.el;
  var fmt = C.fmt;

  var KEY = 'luxe_royale_market_v1';
  var REFRESH_MS = 60000;
  var RETRY_MS = 20000;
  var TRADES_LIMIT = 60;

  /* Entreprises suivies : identifiants Yahoo Finance, métadonnées stables. */
  var ASSETS = [
    { id: 'AAPL',   name: 'Apple',          sector: 'Technologie',      market: 'NASDAQ',             country: 'États-Unis', cur: 'USD' },
    { id: 'MSFT',   name: 'Microsoft',      sector: 'Logiciels',        market: 'NASDAQ',             country: 'États-Unis', cur: 'USD' },
    { id: 'NVDA',   name: 'NVIDIA',         sector: 'Semi-conducteurs', market: 'NASDAQ',             country: 'États-Unis', cur: 'USD' },
    { id: 'AMZN',   name: 'Amazon',         sector: 'E-commerce',       market: 'NASDAQ',             country: 'États-Unis', cur: 'USD' },
    { id: 'TSLA',   name: 'Tesla',          sector: 'Automobile',       market: 'NASDAQ',             country: 'États-Unis', cur: 'USD' },
    { id: 'GOOGL',  name: 'Alphabet',       sector: 'Internet',         market: 'NASDAQ',             country: 'États-Unis', cur: 'USD' },
    { id: 'META',   name: 'Meta Platforms', sector: 'Réseaux sociaux',  market: 'NASDAQ',             country: 'États-Unis', cur: 'USD' },
    { id: 'MC.PA',  name: 'LVMH',           sector: 'Luxe',             market: 'Euronext Paris',      country: 'France',     cur: 'EUR' },
    { id: 'TTE.PA', name: 'TotalEnergies',  sector: 'Énergie',          market: 'Euronext Paris',      country: 'France',     cur: 'EUR' },
    { id: 'ASML.AS', name: 'ASML Holding',  sector: 'Semi-conducteurs', market: 'Euronext Amsterdam',  country: 'Pays-Bas',   cur: 'EUR' }
  ];

  var BY_ID = {};
  ASSETS.forEach(function (a) { BY_ID[a.id] = a; });
  var SYMBOLS = ASSETS.map(function (a) { return a.id; });

  /* ------------------------------------------------------------- stockage */
  function blankStore() {
    return { positions: {}, trades: [], realized: 0, quotes: {}, lastOk: 0 };
  }

  var store = load();

  function load() {
    var base = blankStore();
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return base;
      var s = JSON.parse(raw);
      if (!s || typeof s !== 'object') return base;
      if (s.positions && typeof s.positions === 'object') {
        Object.keys(s.positions).forEach(function (k) {
          var p = s.positions[k];
          if (!p || !(p.qty > 0)) return;
          base.positions[k] = { qty: Math.floor(p.qty), cost: Math.max(0, Number(p.cost) || 0) };
        });
      }
      if (Array.isArray(s.trades)) base.trades = s.trades.slice(0, TRADES_LIMIT);
      if (typeof s.realized === 'number' && isFinite(s.realized)) base.realized = s.realized;
      if (s.quotes && typeof s.quotes === 'object') {
        Object.keys(s.quotes).forEach(function (k) {
          var q = s.quotes[k];
          if (!q || !(q.price > 0)) return;
          if (!BY_ID[k]) return;
          base.quotes[k] = {
            price: q.price,
            prev: q.prev > 0 ? q.prev : q.price,
            series: Array.isArray(q.series) ? q.series : [],
            high: q.high > 0 ? q.high : q.price,
            low: q.low > 0 ? q.low : q.price,
            ts: q.ts || 0
          };
        });
      }
      if (typeof s.lastOk === 'number') base.lastOk = s.lastOk;
    } catch (e) { /* stockage corrompu : on repart proprement */ }
    return base;
  }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) {}
  }

  C.onReset(function () {
    try { localStorage.removeItem(KEY); } catch (e) {}
    store = blankStore();
  });

  /* --------------------------------------------------------------- helpers */
  function priceOf(sym) {
    var q = store.quotes[sym];
    return q && q.price > 0 ? q.price : 0;
  }

  function money(v, asset) {
    if (typeof v !== 'number' || !isFinite(v)) return '—';
    return fmt(v) + ' ' + (asset && asset.cur === 'EUR' ? '€' : '$');
  }

  function pct(v) {
    if (typeof v !== 'number' || !isFinite(v)) return '—';
    return (v > 0 ? '+' : '') + v.toFixed(2).replace('.', ',') + ' %';
  }

  function clock(ts) {
    try {
      return new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch (e) { return '—'; }
  }

  function clockShort(ts) {
    try {
      return new Date(ts).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    } catch (e) { return '—'; }
  }

  function changePct(q) {
    if (!q || !q.prev) return 0;
    return ((q.price - q.prev) / q.prev) * 100;
  }

  function sparkSvg(series, up) {
    var w = 76, h = 26;
    if (!series || series.length < 3) return '<svg class="mkt-spark" viewBox="0 0 ' + w + ' ' + h + '"></svg>';
    var min = Math.min.apply(null, series);
    var max = Math.max.apply(null, series);
    var span = (max - min) || 1;
    var pts = series.map(function (v, i) {
      var x = (i / (series.length - 1)) * w;
      var y = h - 2.5 - ((v - min) / span) * (h - 5);
      return x.toFixed(1) + ',' + y.toFixed(1);
    }).join(' ');
    return '<svg class="mkt-spark" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none">' +
      '<polyline points="' + pts + '" fill="none" stroke="' + (up ? '#43d17a' : '#ff5a5f') +
      '" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/></svg>';
  }

  /* ------------------------------------------------------------------ vue */
  function mount(root) {
    var selected = Object.keys(store.positions)[0] || 'AAPL';
    var inflight = false;
    var lastAttempt = 0;
    var ui = {};

    root.innerHTML =
      '<div class="mkt-grid">' +
        '<div class="mkt-col">' +
          '<div class="panel mkt-panel">' +
            '<div class="mkt-status">' +
              '<span class="mkt-dot loading" data-el="dot"></span>' +
              '<span class="mkt-status-text" data-el="statusText">Chargement des cours…</span>' +
              '<span class="mkt-src" data-el="source">Yahoo Finance · relais public</span>' +
              '<button class="mkt-refresh" type="button" data-el="refresh">Actualiser</button>' +
            '</div>' +
            '<div class="mkt-list" data-el="list"></div>' +
            '<div class="mkt-chart-head">' +
              '<div class="mkt-chart-title" data-el="chartTitle">—</div>' +
              '<div class="mkt-chart-meta" data-el="chartMeta">—</div>' +
            '</div>' +
            '<canvas class="mkt-canvas" data-el="canvas"></canvas>' +
            '<div class="mkt-chart-foot" data-el="chartFoot"></div>' +
          '</div>' +
          '<div class="panel mkt-panel">' +
            '<h3 class="mkt-h3">Ordres exécutés</h3>' +
            '<div class="mkt-trades" data-el="trades"></div>' +
          '</div>' +
        '</div>' +
        '<div class="mkt-col mkt-side">' +
          '<div class="panel mkt-panel mkt-ticket">' +
            '<div class="mkt-asset">' +
              '<div class="mkt-asset-name" data-el="assetName">—</div>' +
              '<div class="mkt-asset-sub" data-el="assetSub">—</div>' +
              '<div class="mkt-asset-price" data-el="assetPrice">—</div>' +
              '<div class="mkt-asset-chg" data-el="assetChg">—</div>' +
            '</div>' +
            '<div class="mkt-facts" data-el="facts"></div>' +
            '<div class="mkt-trade">' +
              '<label class="mkt-label">Quantité' +
                '<input class="mkt-input" type="number" min="1" step="1" value="1" inputmode="numeric" data-el="qty">' +
              '</label>' +
              '<div class="mkt-quick">' +
                '<button type="button" data-qty="1">1</button>' +
                '<button type="button" data-qty="5">5</button>' +
                '<button type="button" data-qty="10">10</button>' +
                '<button type="button" data-qty="max">MAX</button>' +
              '</div>' +
              '<div class="mkt-estimate" data-el="estimate">—</div>' +
              '<div class="mkt-actions">' +
                '<button class="btn btn-gold" type="button" data-act="buy">Acheter</button>' +
                '<button class="btn btn-outline" type="button" data-act="sell">Vendre</button>' +
              '</div>' +
              '<p class="mkt-note">Simulation en crédits virtuels · aucune transaction réelle, aucun argent réel.</p>' +
            '</div>' +
          '</div>' +
          '<div class="panel mkt-panel">' +
            '<h3 class="mkt-h3">Portefeuille</h3>' +
            '<div data-el="positions"></div>' +
            '<div class="mkt-totals" data-el="totals"></div>' +
          '</div>' +
        '</div>' +
      '</div>';

    root.querySelectorAll('[data-el]').forEach(function (node) {
      ui[node.dataset.el] = node;
    });

    var ctx = ui.canvas.getContext('2d');
    rerender = function () { renderAll(); };

    /* ------------------------------------------------------------ actions */
    function readQty() {
      var v = parseInt(ui.qty.value, 10);
      if (!isFinite(v) || v < 1) v = 1;
      return Math.min(v, 99999);
    }

    function setQty(v) {
      var p = priceOf(selected);
      var q = Math.floor(v);
      if (!isFinite(q) || q < 1) q = 1;
      if (ui.qty) ui.qty.value = q;
      renderEstimate();
    }

    function pushTrade(side, sym, qty, price, total) {
      store.trades.unshift({ side: side, s: sym, q: qty, p: price, total: total, t: Date.now() });
      if (store.trades.length > TRADES_LIMIT) store.trades.length = TRADES_LIMIT;
    }

    function buy() {
      var asset = BY_ID[selected];
      var price = priceOf(selected);
      var qty = readQty();
      if (!price) {
        C.toast('Cours indisponible : impossible de passer un ordre pour le moment.', 'error');
        C.sound.error();
        return;
      }
      var cost = C.round(price * qty);
      if (cost > C.state.balance + 1e-9) {
        C.toast('Solde insuffisant : il manque ' + fmt(cost - C.state.balance) + ' crédits.', 'error');
        C.sound.error();
        return;
      }
      if (!C.spend(cost)) return;
      var pos = store.positions[selected] || { qty: 0, cost: 0 };
      pos.qty += qty;
      pos.cost = C.round(pos.cost + cost);
      store.positions[selected] = pos;
      pushTrade('buy', selected, qty, price, cost);
      save();
      C.sound.cash();
      C.toast('Achat : ' + qty + ' × ' + asset.name + ' pour ' + fmt(cost) + ' cr.', 'win');
      renderAll();
    }

    function sell(qty) {
      var asset = BY_ID[selected];
      var pos = store.positions[selected];
      var price = priceOf(selected);
      if (!pos || pos.qty < 1) {
        C.toast('Aucune position à vendre sur ' + asset.name + '.', 'error');
        C.sound.error();
        return;
      }
      if (!price) {
        C.toast('Cours indisponible : impossible de vendre pour le moment.', 'error');
        C.sound.error();
        return;
      }
      qty = Math.min(readQtyOr(qty), pos.qty);
      var avg = pos.cost / pos.qty;
      var proceeds = C.round(price * qty);
      var realized = C.round((price - avg) * qty);
      store.realized = C.round(store.realized + realized);
      pos.qty -= qty;
      pos.cost = C.round(Math.max(0, pos.cost - avg * qty));
      if (pos.qty <= 0) delete store.positions[selected];
      else store.positions[selected] = pos;
      C.addCredits(proceeds);
      pushTrade('sell', selected, qty, price, proceeds);
      save();
      if (realized >= 0) C.sound.win(); else C.sound.lose();
      C.toast('Vente : ' + qty + ' × ' + asset.name + ' · ' + fmt(proceeds) + ' cr. (' +
        (realized >= 0 ? '+' : '') + fmt(realized) + ' de P&L)', realized >= 0 ? 'win' : 'lose');
      renderAll();
    }

    function readQtyOr(v) {
      var q = parseInt(v, 10);
      if (!isFinite(q) || q < 1) q = readQty();
      return q;
    }

    function sellAll(sym) {
      var keep = selected;
      selected = sym;
      var pos = store.positions[sym];
      if (pos) sell(pos.qty);
      selected = keep;
    }

    /* ------------------------------------------------------------ rendus */
    function setStatus(kind, text) {
      ui.dot.className = 'mkt-dot ' + kind;
      if (text) ui.statusText.textContent = text;
    }

    function renderStatus() {
      var q = store.quotes[selected];
      if (inflight && !store.lastOk) {
        setStatus('loading', 'Connexion au flux de marché…');
        return;
      }
      if (!store.lastOk) {
        setStatus('offline', 'Cours indisponibles pour l’instant.');
        return;
      }
      var fresh = Date.now() - store.lastOk < REFRESH_MS * 2;
      if (fresh) setStatus('live', 'Cours en direct · mis à jour à ' + clock(store.lastOk));
      else setStatus('offline', 'Dernière mise à jour : ' + clock(store.lastOk));
      ui.source.textContent = 'Yahoo Finance · relais public';
    }

    function renderList() {
      ui.list.innerHTML = ASSETS.map(function (a) {
        var q = store.quotes[a.id];
        var ch = changePct(q);
        var cls = ch >= 0 ? 'up' : 'down';
        return '<button type="button" class="mkt-row' + (a.id === selected ? ' active' : '') + '" data-sym="' + a.id + '">' +
          '<span class="mkt-sym">' + a.id + '</span>' +
          '<span class="mkt-company">' + a.name + '<span class="mkt-country">' + a.country + '</span></span>' +
          '<span class="mkt-mini">' + sparkSvg(q && q.series, ch >= 0) + '</span>' +
          '<span class="mkt-price">' + (q ? money(q.price, a) : '—') + '</span>' +
          '<span class="mkt-chg ' + (q ? cls : '') + '">' + (q ? pct(ch) : '—') + '</span>' +
          '</button>';
      }).join('');
    }

    function renderAsset() {
      var a = BY_ID[selected];
      var q = store.quotes[selected];
      var ch = changePct(q);
      ui.assetName.textContent = a.name;
      ui.assetSub.textContent = a.id + ' · ' + a.market;
      ui.assetPrice.textContent = q ? money(q.price, a) : '—';
      ui.assetChg.textContent = q ? pct(ch) + ' aujourd’hui' : 'cours indisponible';
      ui.assetChg.className = 'mkt-asset-chg ' + (q ? (ch >= 0 ? 'up' : 'down') : '');
      ui.facts.innerHTML =
        '<div class="mkt-fact"><span>Secteur</span><b>' + a.sector + '</b></div>' +
        '<div class="mkt-fact"><span>Place</span><b>' + a.market + '</b></div>' +
        '<div class="mkt-fact"><span>Clôture préc.</span><b>' + (q ? money(q.prev, a) : '—') + '</b></div>' +
        '<div class="mkt-fact"><span>Plus haut / bas</span><b>' + (q ? money(q.high, a) + ' / ' + money(q.low, a) : '—') + '</b></div>';
      ui.chartTitle.textContent = a.name + ' · ' + a.id;
      ui.chartMeta.innerHTML = q
        ? '<b>' + money(q.price, a) + '</b> <span class="' + (ch >= 0 ? 'up' : 'down') + '">' + pct(ch) + '</span>'
        : '<span class="muted">cours indisponible</span>';
      ui.chartFoot.textContent = q
        ? 'Séance en cours · bougies de 5 min · ' + q.series.length + ' points · source Yahoo Finance'
        : '';
    }

    function renderEstimate() {
      var price = priceOf(selected);
      var a = BY_ID[selected];
      var qty = readQty();
      if (!price) { ui.estimate.textContent = 'Ordre estimé : —'; return; }
      var total = price * qty;
      ui.estimate.innerHTML = 'Ordre estimé : <b>' + fmt(total) + ' cr.</b>' +
        '<span class="mkt-est-sub">' + qty + ' × ' + money(price, a) + '</span>';
    }

    function renderPositions() {
      var ids = Object.keys(store.positions);
      if (!ids.length) {
        ui.positions.innerHTML = '<p class="mkt-empty">Aucune position. Choisissez une entreprise et achetez vos premières actions.</p>';
      } else {
        ui.positions.innerHTML = ids.map(function (sym) {
          var a = BY_ID[sym];
          var pos = store.positions[sym];
          var price = priceOf(sym);
          var value = price ? price * pos.qty : pos.cost;
          var pnl = price ? value - pos.cost : 0;
          var pnlPct = pos.cost > 0 ? (pnl / pos.cost) * 100 : 0;
          var avg = pos.cost / pos.qty;
          return '<div class="mkt-pos">' +
            '<div class="mkt-pos-top">' +
              '<span class="mkt-pos-name">' + (a ? a.name : sym) + ' <em>' + pos.qty + '</em></span>' +
              '<span class="mkt-pos-value">' + (price ? money(value, a) : '—') + '</span>' +
            '</div>' +
            '<div class="mkt-pos-bot">' +
              '<span class="mkt-pos-avg">PRU ' + (price ? money(avg, a) : '—') + '</span>' +
              '<span class="mkt-pos-pnl ' + (pnl >= 0 ? 'up' : 'down') + '">' +
                (pnl >= 0 ? '+' : '') + fmt(pnl) + ' cr. · ' + pct(pnlPct) +
              '</span>' +
            '</div>' +
            '<button type="button" class="mkt-pos-sell" data-sellall="' + sym + '">Tout vendre</button>' +
          '</div>';
        }).join('');
      }

      var cash = C.state.balance;
      var invested = 0;
      var value = 0;
      ids.forEach(function (sym) {
        var pos = store.positions[sym];
        invested += pos.cost;
        value += priceOf(sym) ? priceOf(sym) * pos.qty : pos.cost;
      });
      var latent = value - invested;
      ui.totals.innerHTML =
        '<div class="mkt-total-row"><span>Liquidités</span><b>' + fmt(cash) + ' cr.</b></div>' +
        '<div class="mkt-total-row"><span>Valeur du portefeuille</span><b>' + fmt(value) + ' cr.</b></div>' +
        '<div class="mkt-total-row total"><span>Patrimoine total</span><b>' + fmt(cash + value) + ' cr.</b></div>' +
        '<div class="mkt-total-row"><span>P&L latent</span><b class="' + (latent >= 0 ? 'up' : 'down') + '">' +
          (latent >= 0 ? '+' : '') + fmt(latent) + ' cr.</b></div>' +
        '<div class="mkt-total-row"><span>P&L réalisé</span><b class="' + (store.realized >= 0 ? 'up' : 'down') + '">' +
          (store.realized >= 0 ? '+' : '') + fmt(store.realized) + ' cr.</b></div>';
    }

    function renderTrades() {
      if (!store.trades.length) {
        ui.trades.innerHTML = '<p class="mkt-empty">Aucun ordre passé pour le moment.</p>';
        return;
      }
      ui.trades.innerHTML = store.trades.slice(0, 10).map(function (t) {
        var a = BY_ID[t.s];
        return '<div class="mkt-trade-item">' +
          '<span class="mkt-badge ' + (t.side === 'buy' ? 'buy' : 'sell') + '">' + (t.side === 'buy' ? 'Achat' : 'Vente') + '</span>' +
          '<span class="mkt-trade-name">' + (a ? a.name : t.s) + ' <em>×' + t.q + '</em></span>' +
          '<span class="mkt-trade-price">' + (a ? money(t.p, a) : fmt(t.p)) + '</span>' +
          '<span class="mkt-trade-total">' + fmt(t.total) + ' cr.</span>' +
          '<span class="mkt-trade-time">' + clockShort(t.t) + '</span>' +
        '</div>';
      }).join('');
    }

    function drawChart() {
      var w = ui.canvas.clientWidth;
      var h = ui.canvas.clientHeight;
      if (!w || !h) return;
      var dpr = window.devicePixelRatio || 1;
      ui.canvas.width = Math.round(w * dpr);
      ui.canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      var q = store.quotes[selected];
      var series = q && q.series ? q.series : [];
      if (series.length < 2) {
        ctx.fillStyle = 'rgba(245,240,230,.35)';
        ctx.font = '13px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(store.lastOk ? 'Série indisponible' : 'Chargement du cours…', w / 2, h / 2);
        return;
      }

      var padTop = 14, padBottom = 20, padX = 8;
      var min = Math.min.apply(null, series);
      var max = Math.max.apply(null, series);
      if (max === min) { max += 0.5; min -= 0.5; }
      var span = max - min;
      var up = series[series.length - 1] >= series[0];
      var color = up ? '#43d17a' : '#ff5a5f';

      function px(i) { return padX + (i / (series.length - 1)) * (w - padX * 2); }
      function py(v) { return padTop + (1 - (v - min) / span) * (h - padTop - padBottom); }

      // grille
      ctx.strokeStyle = 'rgba(212,175,55,.10)';
      ctx.lineWidth = 1;
      for (var g = 0; g <= 3; g++) {
        var gy = padTop + (g / 3) * (h - padTop - padBottom);
        ctx.beginPath();
        ctx.moveTo(padX, gy);
        ctx.lineTo(w - padX, gy);
        ctx.stroke();
      }

      // aire
      var grad = ctx.createLinearGradient(0, padTop, 0, h - padBottom);
      grad.addColorStop(0, up ? 'rgba(67,209,122,.28)' : 'rgba(255,90,95,.26)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.beginPath();
      ctx.moveTo(px(0), py(series[0]));
      for (var i = 1; i < series.length; i++) ctx.lineTo(px(i), py(series[i]));
      ctx.lineTo(px(series.length - 1), h - padBottom);
      ctx.lineTo(px(0), h - padBottom);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      // ligne
      ctx.beginPath();
      ctx.moveTo(px(0), py(series[0]));
      for (var j = 1; j < series.length; j++) ctx.lineTo(px(j), py(series[j]));
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.lineJoin = 'round';
      ctx.stroke();

      // dernier point
      var lx = px(series.length - 1), ly = py(series[series.length - 1]);
      ctx.beginPath();
      ctx.arc(lx, ly, 3.4, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(lx, ly, 7, 0, Math.PI * 2);
      ctx.fillStyle = up ? 'rgba(67,209,122,.18)' : 'rgba(255,90,95,.18)';
      ctx.fill();

      // échelle
      var a = BY_ID[selected];
      ctx.fillStyle = 'rgba(245,240,230,.45)';
      ctx.font = '11px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(money(max, a), padX + 2, padTop - 2);
      ctx.fillText(money(min, a), padX + 2, h - 6);
      ctx.textAlign = 'right';
      ctx.fillText(clock(q.ts), w - padX, h - 6);
    }

    function renderAll() {
      renderStatus();
      renderList();
      renderAsset();
      renderEstimate();
      renderPositions();
      renderTrades();
      drawChart();
    }

    /* ------------------------------------------------------------- réseau */
    function quoteUrl() {
      var useDiscord = window.LuxeDiscord && window.LuxeDiscord.state && window.LuxeDiscord.state.inDiscord;
      var base = useDiscord ? '/yahoo/v8/finance/spark?symbols=' : 'https://query1.finance.yahoo.com/v8/finance/spark?symbols=';
      return base + encodeURIComponent(SYMBOLS.join(',')) + '&range=1d&interval=5m';
    }

    function getJson(url, ms) {
      return new Promise(function (resolve, reject) {
        var ctrl = window.AbortController ? new AbortController() : null;
        var timer = setTimeout(function () {
          if (ctrl) { try { ctrl.abort(); } catch (e) {} }
          reject(new Error('timeout'));
        }, ms);
        fetch(url, { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined })
          .then(function (r) { return r.text(); })
          .then(function (text) {
            clearTimeout(timer);
            var i = text.indexOf('{');
            if (i < 0) throw new Error('réponse non JSON');
            resolve(JSON.parse(text.slice(i)));
          })
          .catch(function (e) { clearTimeout(timer); reject(e); });
      });
    }

    var TRANSPORTS = [
      function (u) {
        if (window.LuxeDiscord && window.LuxeDiscord.state && window.LuxeDiscord.state.inDiscord) {
          return '/jina/' + u.replace(/^https?:\/\//, '');
        }
        return 'https://r.jina.ai/' + u;
      },
      function (u) {
        if (window.LuxeDiscord && window.LuxeDiscord.state && window.LuxeDiscord.state.inDiscord) {
          return '/allorigins/raw?url=' + encodeURIComponent(u);
        }
        return 'https://api.allorigins.win/raw?url=' + encodeURIComponent(u);
      },
      function (u) {
        if (window.LuxeDiscord && window.LuxeDiscord.state && window.LuxeDiscord.state.inDiscord) {
          return '/codetabs/v1/proxy?quest=' + encodeURIComponent(u);
        }
        return 'https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(u);
      }
    ];

    function applyQuotes(json) {
      var got = 0;
      SYMBOLS.forEach(function (sym) {
        var d = json && json[sym];
        if (!d) return;
        var closes = (d.close || []).filter(function (v) { return typeof v === 'number' && isFinite(v); });
        var price = typeof d.fulldayPrice === 'number' && isFinite(d.fulldayPrice) ? d.fulldayPrice : closes[closes.length - 1];
        if (typeof price !== 'number' || !isFinite(price) || price <= 0) return;
        var prev = typeof d.previousClose === 'number' && d.previousClose > 0 ? d.previousClose
          : (typeof d.chartPreviousClose === 'number' && d.chartPreviousClose > 0 ? d.chartPreviousClose : closes[0] || price);
        store.quotes[sym] = {
          price: price,
          prev: prev,
          series: closes,
          high: closes.length ? Math.max.apply(null, closes) : price,
          low: closes.length ? Math.min.apply(null, closes) : price,
          ts: Date.now()
        };
        got++;
      });
      if (!got) throw new Error('aucun cours reçu');
      store.lastOk = Date.now();
      save();
      renderAll();
    }

    function refresh(force) {
      if (inflight) return;
      if (!force && Date.now() - lastAttempt < RETRY_MS && lastAttempt) return;
      inflight = true;
      lastAttempt = Date.now();
      setStatus('loading', 'Actualisation des cours…');

      var target = quoteUrl();
      var chain = null;
      TRANSPORTS.forEach(function (t) {
        var u = t(target);
        var step = function () { return getJson(u, 9000); };
        chain = chain ? chain.catch(step) : step();
      });

      chain
        .then(applyQuotes)
        .then(function () {
          inflight = false;
          renderStatus();
        })
        .catch(function () {
          inflight = false;
          setStatus('offline', store.lastOk
            ? 'Flux injoignable · dernières valeurs de ' + clock(store.lastOk)
            : 'Flux de marché injoignable · vérifiez votre connexion.');
          renderList();
          renderAsset();
          drawChart();
        });
    }

    /* ------------------------------------------------------------ écoute */
    ui.list.addEventListener('click', function (e) {
      var row = e.target.closest('[data-sym]');
      if (!row) return;
      selected = row.dataset.sym;
      C.sound.click();
      setQty(readQty());
      renderAll();
    });

    root.querySelector('.mkt-quick').addEventListener('click', function (e) {
      var b = e.target.closest('[data-qty]');
      if (!b) return;
      var price = priceOf(selected);
      if (b.dataset.qty === 'max') {
        setQty(price ? Math.max(1, Math.floor(C.state.balance / price)) : 1);
      } else {
        setQty(parseInt(b.dataset.qty, 10));
      }
      C.sound.click();
    });

    ui.qty.addEventListener('input', renderEstimate);
    root.querySelector('[data-act="buy"]').addEventListener('click', buy);
    root.querySelector('[data-act="sell"]').addEventListener('click', function () { sell(); });
    ui.refresh.addEventListener('click', function () { C.sound.click(); refresh(true); });

    ui.positions.addEventListener('click', function (e) {
      var b = e.target.closest('[data-sellall]');
      if (!b) return;
      C.sound.click();
      sellAll(b.dataset.sellall);
    });

    window.addEventListener('resize', drawChart);
    C.subscribe(function () {
      renderPositions();
      renderEstimate();
    });

    /* ------------------------------------------------------------ amorçage */
    renderAll();
    if (store.lastOk) renderStatus();

    var view = root.closest('.view');

    if (view && window.MutationObserver) {
      new MutationObserver(function () {
        if (view.classList.contains('active')) refresh();
      }).observe(view, { attributes: true, attributeFilter: ['class'] });
    }

    setInterval(function () {
      if (document.hidden) return;
      if (!view || !view.classList.contains('active')) return;
      if (inflight) return;
      if (Date.now() - (store.lastOk || 0) > REFRESH_MS) refresh();
    }, 5000);

    if (view && view.classList.contains('active')) refresh(true);
  }

  /* ------------------------------------------- export pour la synchro compte */
  var rerender = null;

  window.CasinoMarket = {
    snapshot: function () {
      return {
        positions: JSON.parse(JSON.stringify(store.positions)),
        realized: store.realized,
        trades: store.trades.slice(0, 12)
      };
    },
    restore: function (data) {
      if (!data || typeof data !== 'object') return;
      var next = blankStore();
      if (data.positions && typeof data.positions === 'object') {
        Object.keys(data.positions).forEach(function (k) {
          var p = data.positions[k];
          if (!p || !(p.qty > 0) || !BY_ID[k]) return;
          next.positions[k] = { qty: Math.floor(p.qty), cost: Math.max(0, Number(p.cost) || 0) };
        });
      }
      if (Array.isArray(data.trades)) next.trades = data.trades.slice(0, TRADES_LIMIT);
      if (typeof data.realized === 'number' && isFinite(data.realized)) next.realized = data.realized;
      next.quotes = store.quotes;
      next.lastOk = store.lastOk;
      store = next;
      save();
      if (rerender) rerender();
    }
  };

  C.registerGame({
    id: 'market',
    name: 'Bourse',
    icon: '📈',
    tag: 'LIVE',
    tagline: 'Investissez vos crédits virtuels sur de vraies entreprises, avec les cours du marché en direct.',
    mount: mount
  });
})();
