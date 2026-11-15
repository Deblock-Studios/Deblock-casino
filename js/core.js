/* =========================================================================
   LUXE ROYALE — noyau du casino virtuel
   État, économie virtuelle, persistance LocalStorage, son, helpers d'UI.
   Aucune dépendance externe.
   ========================================================================= */
window.Casino = (function () {
  'use strict';

  var KEY = 'luxe_royale_casino_v1';
  var START_BALANCE = 10000;
  var CLAIM_AMOUNT = 2500;
  var CLAIM_COOLDOWN = 30000;
  var HISTORY_LIMIT = 120;
  var LEADERBOARD_LIMIT = 10;

  var GAME_INFO = {
    blackjack: { name: 'Blackjack', icon: '♠', tagline: 'Atteignez 21 sans dépasser. Tirer, rester, doubler, split.' },
    roulette:  { name: 'Roulette', icon: '🎡', tagline: 'Roulette européenne, 37 numéros et paris multiples.' },
    slots:     { name: 'Machines à sous', icon: '🎰', tagline: 'Trois machines, trois univers, des multiplicateurs.' },
    poker:     { name: "Poker Texas Hold'em", icon: '🃏', tagline: 'Duels heads-up contre des bots, mains complètes.' },
    baccarat:  { name: 'Baccarat', icon: '👑', tagline: 'Punto banco classique : joueur, banque ou égalité.' },
    dice:      { name: 'Dice', icon: '🎲', tagline: 'Pariez au-dessus ou en-dessous de la cible.' },
    crash:     { name: 'Crash', icon: '🚀', tagline: 'Encaissez avant l’explosion du multiplicateur.' },
    mines:     { name: 'Mines', icon: '💣', tagline: 'Révélez les cases sûres, évitez les mines.' }
  };

  /* ---------------------------------------------------------------------
     Utilitaires
     --------------------------------------------------------------------- */
  var nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });

  function round(n) { return Math.round(n * 100) / 100; }
  function fmt(n) { return nf.format(round(n)); }

  function rand() {
    if (window.crypto && window.crypto.getRandomValues) {
      var a = new Uint32Array(1);
      window.crypto.getRandomValues(a);
      return a[0] / 4294967296;
    }
    return Math.random();
  }
  function randInt(n) { return Math.floor(rand() * n); }
  function pick(arr) { return arr[randInt(arr.length)]; }
  function shuffle(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = randInt(i + 1);
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }
  function clamp(v, min, max) { return Math.min(max, Math.max(min, v)); }

  function el(tag, cls, html) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (html !== undefined) node.innerHTML = html;
    return node;
  }

  /* ---------------------------------------------------------------------
     État persistant
     --------------------------------------------------------------------- */
  function defaultState() {
    return {
      balance: START_BALANCE,
      lastClaim: 0,
      stats: {
        games: 0, wins: 0, losses: 0, pushes: 0,
        wagered: 0, returned: 0, bestWin: 0, worstLoss: 0, claimed: 0,
        perGame: {}
      },
      history: [],
      leaderboard: [],
      settings: { sound: true },
      created: Date.now()
    };
  }

  function load() {
    var base = defaultState();
    try {
      var raw = localStorage.getItem(KEY);
      if (!raw) return base;
      var s = JSON.parse(raw);
      if (!s || typeof s !== 'object') return base;
      if (typeof s.balance === 'number' && isFinite(s.balance)) base.balance = Math.max(0, round(s.balance));
      if (typeof s.lastClaim === 'number') base.lastClaim = s.lastClaim;
      if (s.stats && typeof s.stats === 'object') {
        Object.keys(base.stats).forEach(function (k) {
          if (k === 'perGame') return;
          if (typeof s.stats[k] === 'number') base.stats[k] = s.stats[k];
        });
        if (s.stats.perGame && typeof s.stats.perGame === 'object') base.stats.perGame = s.stats.perGame;
      }
      if (Array.isArray(s.history)) base.history = s.history.slice(0, HISTORY_LIMIT);
      if (Array.isArray(s.leaderboard)) base.leaderboard = s.leaderboard.slice(0, LEADERBOARD_LIMIT);
      if (s.settings && typeof s.settings === 'object') {
        base.settings.sound = s.settings.sound !== false;
      }
      if (s.created) base.created = s.created;
      return base;
    } catch (e) {
      return base;
    }
  }

  var state = load();

  function save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) { /* quota / mode privé : on continue en mémoire */ }
  }

  var listeners = [];
  var betControls = [];
  function subscribe(fn) { listeners.push(fn); fn(state); }
  function emit() {
    for (var i = 0; i < listeners.length; i++) {
      try { listeners[i](state); } catch (e) { console.error(e); }
    }
    for (var j = 0; j < betControls.length; j++) {
      try { betControls[j].refresh(); } catch (e) {}
    }
  }

  function gameLabel(id) { return (GAME_INFO[id] && GAME_INFO[id].name) || id; }

  /* ---------------------------------------------------------------------
     Son (Web Audio API généré, aucun fichier externe)
     --------------------------------------------------------------------- */
  var sound = {
    ctx: null,
    ensure: function () {
      if (!state.settings.sound) return null;
      if (!this.ctx) {
        try {
          var AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return null;
          this.ctx = new AC();
        } catch (e) { return null; }
      }
      if (this.ctx.state === 'suspended') { try { this.ctx.resume(); } catch (e) {} }
      return this.ctx;
    },
    tone: function (freq, dur, type, vol, when) {
      var ctx = this.ensure();
      if (!ctx) return;
      var t0 = ctx.currentTime + (when || 0);
      var o = ctx.createOscillator();
      var g = ctx.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(vol || 0.05, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g);
      g.connect(ctx.destination);
      o.start(t0);
      o.stop(t0 + dur + 0.03);
    },
    slide: function (from, to, dur, type, vol) {
      var ctx = this.ensure();
      if (!ctx) return;
      var t0 = ctx.currentTime;
      var o = ctx.createOscillator();
      var g = ctx.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(from, t0);
      o.frequency.linearRampToValueAtTime(to, t0 + dur);
      g.gain.setValueAtTime(vol || 0.05, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(ctx.destination);
      o.start(t0); o.stop(t0 + dur + 0.03);
    },
    click: function () { this.tone(520, 0.05, 'triangle', 0.035); },
    chip: function () { this.tone(1180, 0.05, 'square', 0.025); this.tone(1560, 0.04, 'square', 0.015, 0.03); },
    card: function () { this.tone(240, 0.07, 'triangle', 0.04); },
    spin: function () { this.slide(180, 900, 1.2, 'sawtooth', 0.02); },
    tick: function () { this.tone(1400, 0.025, 'square', 0.012); },
    win: function () {
      var self = this;
      [523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) {
        self.tone(f, 0.22, 'triangle', 0.06, i * 0.075);
      });
    },
    bigwin: function () {
      var self = this;
      [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].forEach(function (f, i) {
        self.tone(f, 0.3, 'triangle', 0.07, i * 0.07);
      });
      this.tone(261.63, 0.9, 'sine', 0.05, 0.05);
    },
    lose: function () { this.slide(300, 110, 0.5, 'sawtooth', 0.045); },
    boom: function () { this.slide(180, 40, 0.7, 'sawtooth', 0.09); },
    cash: function () { this.tone(880, 0.1, 'triangle', 0.05); this.tone(1320, 0.18, 'triangle', 0.04, 0.09); },
    error: function () { this.tone(180, 0.12, 'square', 0.04); }
  };

  /* ---------------------------------------------------------------------
     Toasts, effets visuels, dialogues
     --------------------------------------------------------------------- */
  function toast(message, kind) {
    var host = document.getElementById('toasts');
    if (!host) return;
    var t = el('div', 'toast toast-' + (kind || 'info'));
    t.innerHTML = '<span class="toast-dot"></span><span>' + message + '</span>';
    host.appendChild(t);
    setTimeout(function () { t.classList.add('out'); }, 2400);
    setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 2900);
  }

  var fxBusy = false;
  function flash(kind, amount) {
    if (kind !== 'win' && kind !== 'lose') return;
    var layer = document.getElementById('fx');
    if (!layer) return;

    var burst = el('div', 'fx-burst fx-' + kind);
    var text = el('div', 'fx-text');
    text.textContent = (kind === 'win' ? '+' : '−') + ' ' + fmt(Math.abs(amount)) + ' cr.';
    burst.appendChild(text);

    var isBig = kind === 'win' && amount >= 1000;
    if (isBig) burst.classList.add('is-big');
    burst.appendChild(el('div', 'fx-sub', kind === 'win' ? (isBig ? 'JACKPOT !' : 'GAIN') : 'PERTE'));

    var count = isBig ? 26 : 12;
    for (var i = 0; i < count; i++) {
      var p = el('span', 'fx-particle');
      var ang = (Math.PI * 2 * i) / count + rand() * 0.4;
      var dist = 120 + rand() * (isBig ? 320 : 160);
      p.style.setProperty('--tx', Math.cos(ang) * dist + 'px');
      p.style.setProperty('--ty', Math.sin(ang) * dist + 'px');
      p.style.animationDelay = (rand() * 0.12) + 's';
      burst.appendChild(p);
    }

    layer.appendChild(burst);
    setTimeout(function () { if (burst.parentNode) burst.parentNode.removeChild(burst); }, 1600);

    if (kind === 'win') {
      if (isBig) sound.bigwin(); else sound.win();
      document.body.classList.add('pulse-win');
      setTimeout(function () { document.body.classList.remove('pulse-win'); }, 500);
    } else {
      sound.lose();
      document.body.classList.add('shake');
      setTimeout(function () { document.body.classList.remove('shake'); }, 400);
    }
    fxBusy = false;
  }

  function confirmDialog(opts) {
    return new Promise(function (resolve) {
      var layer = document.getElementById('modal');
      if (!layer) { resolve(window.confirm(opts.message || '')); return; }
      layer.innerHTML =
        '<div class="modal-card" role="dialog" aria-modal="true">' +
          '<h3>' + (opts.title || 'Confirmer') + '</h3>' +
          '<p>' + (opts.message || '') + '</p>' +
          '<div class="modal-actions">' +
            '<button class="btn btn-outline" data-no type="button">' + (opts.cancel || 'Annuler') + '</button>' +
            '<button class="btn ' + (opts.danger ? 'btn-danger' : 'btn-gold') + '" data-yes type="button">' + (opts.ok || 'Confirmer') + '</button>' +
          '</div>' +
        '</div>';
      layer.classList.remove('hidden');

      function close(val) {
        layer.classList.add('hidden');
        layer.innerHTML = '';
        resolve(val);
      }
      layer.querySelector('[data-yes]').addEventListener('click', function () { sound.click(); close(true); });
      layer.querySelector('[data-no]').addEventListener('click', function () { sound.click(); close(false); });
      layer.addEventListener('click', function (e) { if (e.target === layer) close(false); });
      document.addEventListener('keydown', function esc(e) {
        if (e.key === 'Escape') { document.removeEventListener('keydown', esc); close(false); }
      });
    });
  }

  /* ---------------------------------------------------------------------
     Économie virtuelle
     --------------------------------------------------------------------- */
  function startBet(amount) {
    amount = round(amount);
    if (!(amount > 0) || amount > state.balance + 1e-9) return false;
    state.balance = round(state.balance - amount);
    save();
    emit();
    return true;
  }

  function addCredits(amount) {
    if (!(amount > 0)) return;
    state.balance = round(state.balance + amount);
    save();
    emit();
  }

  function spend(amount) {
    amount = round(amount);
    if (!(amount > 0) || amount > state.balance + 1e-9) return false;
    state.balance = round(state.balance - amount);
    save();
    emit();
    return true;
  }

  var resetHooks = [];
  function onReset(fn) { resetHooks.push(fn); }

  function settle(opts) {
    var id = opts.game;
    var bet = round(Math.max(0, opts.bet || 0));
    var payout = round(Math.max(0, opts.payout || 0));
    var net = round(payout - bet);

    state.balance = round(state.balance + payout);

    var st = state.stats;
    st.games += 1;
    st.wagered = round(st.wagered + bet);
    st.returned = round(st.returned + payout);
    if (net > 0) st.wins++;
    else if (net < 0) st.losses++;
    else st.pushes++;
    if (net > st.bestWin) st.bestWin = net;
    if (net < st.worstLoss) st.worstLoss = net;

    var g = st.perGame[id];
    if (!g) g = st.perGame[id] = { played: 0, wins: 0, losses: 0, pushes: 0, wagered: 0, returned: 0, best: 0 };
    g.played++;
    g.wagered = round(g.wagered + bet);
    g.returned = round(g.returned + payout);
    if (net > 0) g.wins++;
    else if (net < 0) g.losses++;
    else g.pushes++;
    if (net > g.best) g.best = net;

    state.history.unshift({
      game: id, bet: bet, payout: payout, net: net,
      detail: opts.detail || '', time: Date.now()
    });
    if (state.history.length > HISTORY_LIMIT) state.history.length = HISTORY_LIMIT;

    if (net > 0) {
      state.leaderboard.push({ game: id, net: net, bet: bet, detail: opts.detail || '', time: Date.now() });
      state.leaderboard.sort(function (a, b) { return b.net - a.net; });
      if (state.leaderboard.length > LEADERBOARD_LIMIT) state.leaderboard.length = LEADERBOARD_LIMIT;
    }

    save();
    emit();
    if (net !== 0) flash(net > 0 ? 'win' : 'lose', net);
    return net;
  }

  function claimStatus() {
    return Math.max(0, CLAIM_COOLDOWN - (Date.now() - (state.lastClaim || 0)));
  }

  function claimCredits() {
    var remaining = claimStatus();
    if (remaining > 0) return { ok: false, remaining: remaining };
    state.lastClaim = Date.now();
    state.balance = round(state.balance + CLAIM_AMOUNT);
    state.stats.claimed = round(state.stats.claimed + CLAIM_AMOUNT);
    save();
    emit();
    toast('+' + fmt(CLAIM_AMOUNT) + ' crédits virtuels ajoutés', 'win');
    sound.cash();
    return { ok: true, remaining: CLAIM_COOLDOWN };
  }

  async function resetProgress() {
    var ok = await confirmDialog({
      title: 'Réinitialiser la progression ?',
      message: 'Le solde revient à ' + fmt(START_BALANCE) + ' crédits et l’historique, les statistiques ainsi que le classement sont effacés. Cette action est définitive.',
      ok: 'Tout réinitialiser',
      danger: true
    });
    if (!ok) return false;
    state = defaultState();
    save();
    emit();
    for (var i = 0; i < resetHooks.length; i++) {
      try { resetHooks[i](); } catch (e) { console.error(e); }
    }
    toast('Progression réinitialisée', 'info');
    setTimeout(function () { window.location.reload(); }, 700);
    return true;
  }

  /* ---------------------------------------------------------------------
     Contrôle de mise réutilisable
     --------------------------------------------------------------------- */
  function betControl(host, opts) {
    opts = opts || {};
    var cfg = {
      min: opts.min || 10,
      step: opts.step || 10,
      value: opts.value || 100,
      chips: opts.chips || [100, 500, 1000, 5000],
      label: opts.label || 'Mise',
      onChange: opts.onChange || null
    };

    var wrap = el('div', 'bet-control');
    wrap.innerHTML =
      '<div class="bet-head">' +
        '<span class="bet-label">' + cfg.label + '</span>' +
        '<span class="bet-max">max <b>0</b></span>' +
      '</div>' +
      '<div class="bet-row">' +
        '<button class="step-btn" data-quick="dec" type="button" aria-label="Diminuer">−</button>' +
        '<input class="bet-input" type="number" inputmode="numeric" step="10" min="' + cfg.min + '" value="' + cfg.value + '" aria-label="' + cfg.label + '">' +
        '<button class="step-btn" data-quick="inc" type="button" aria-label="Augmenter">+</button>' +
      '</div>' +
      '<div class="chip-row">' +
        cfg.chips.map(function (c) { return '<button class="chip-btn" data-chip="' + c + '" type="button">' + fmt(c) + '</button>'; }).join('') +
        '<button class="chip-btn chip-max" data-quick="max" type="button">MAX</button>' +
        '<button class="chip-btn" data-quick="half" type="button">½</button>' +
        '<button class="chip-btn" data-quick="double" type="button">×2</button>' +
      '</div>';

    var input = wrap.querySelector('.bet-input');
    var maxLabel = wrap.querySelector('.bet-max b');
    var disabled = false;

    function maxAllowed() { return Math.max(0, Math.floor(state.balance)); }
    function sanitize(v) {
      v = Number(v);
      if (!isFinite(v)) v = cfg.min;
      v = Math.floor(v);
      return clamp(v, cfg.min, Math.max(cfg.min, maxAllowed()));
    }
    function setValue(v, silent) {
      input.value = sanitize(v);
      if (!silent && cfg.onChange) cfg.onChange(Number(input.value));
    }
    function getValue() { return sanitize(input.value); }
    function refresh() {
      var max = maxAllowed();
      maxLabel.textContent = fmt(max);
      input.max = String(Math.max(cfg.min, max));
      if (!disabled) {
        if (Number(input.value) > max) input.value = String(Math.max(0, max));
        wrap.classList.toggle('is-broke', max < cfg.min);
      }
    }
    function setEnabled(on) {
      disabled = !on;
      wrap.classList.toggle('is-disabled', !on);
      wrap.querySelectorAll('button, input').forEach(function (n) { n.disabled = !on; });
    }
    function step(dir) {
      var cur = getValue();
      var inc = dir > 0 ? (cur >= 1000 ? 500 : cfg.step) : -(cur > 1000 ? 500 : cfg.step);
      sound.click();
      setValue(cur + inc);
    }

    wrap.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b || disabled) return;
      if (b.dataset.quick === 'inc') return step(1);
      if (b.dataset.quick === 'dec') return step(-1);
      if (b.dataset.quick === 'max') { sound.chip(); return setValue(maxAllowed()); }
      if (b.dataset.quick === 'half') { sound.chip(); return setValue(Math.floor(getValue() / 2)); }
      if (b.dataset.quick === 'double') { sound.chip(); return setValue(getValue() * 2); }
      if (b.dataset.chip) { sound.chip(); setValue(Number(b.dataset.chip)); }
    });
    input.addEventListener('input', function () { refresh(); if (cfg.onChange) cfg.onChange(Number(input.value) || 0); });
    input.addEventListener('blur', function () { setValue(input.value); });

    host.appendChild(wrap);
    var api = {
      el: wrap,
      getValue: function () { return getValue(); },
      setValue: setValue,
      refresh: refresh,
      setEnabled: setEnabled,
      disable: function () { setEnabled(false); },
      enable: function () { setEnabled(true); }
    };
    setValue(cfg.value, true);
    refresh();
    betControls.push(api);
    return api;
  }

  /* ---------------------------------------------------------------------
     Registre des jeux
     --------------------------------------------------------------------- */
  var games = {};
  function registerGame(def) {
    games[def.id] = def;
  }
  function getGames() { return games; }

  /* ---------------------------------------------------------------------
     API publique
     --------------------------------------------------------------------- */
  return {
    // constantes
    START_BALANCE: START_BALANCE,
    CLAIM_AMOUNT: CLAIM_AMOUNT,
    GAME_INFO: GAME_INFO,
    // état
    get state() { return state; },
    save: save,
    subscribe: subscribe,
    emit: emit,
    // helpers
    el: el,
    fmt: fmt,
    round: round,
    clamp: clamp,
    rand: rand,
    randInt: randInt,
    pick: pick,
    shuffle: shuffle,
    gameLabel: gameLabel,
    // économie
    startBet: startBet,
    settle: settle,
    addCredits: addCredits,
    spend: spend,
    onReset: onReset,
    claimCredits: claimCredits,
    claimStatus: claimStatus,
    resetProgress: resetProgress,
    // UI
    sound: sound,
    toast: toast,
    flash: flash,
    confirmDialog: confirmDialog,
    betControl: betControl,
    // jeux
    registerGame: registerGame,
    getGames: getGames
  };
})();
