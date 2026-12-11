/* =========================================================================
   LUXE ROYALE — COMPTE
   Authentification Supabase via le module Deblock (js/vendor/deblock-auth.js),
   sauvegarde du profil (solde, statistiques, portefeuille boursier) sur le
   compte, et classement des comptes.
   ========================================================================= */
(function () {
  'use strict';

  var C = window.Casino;
  var el = C.el;
  var fmt = C.fmt;

  var ACC_KEY = 'luxe_royale_accounts_v1';
  var SYNC_DELAY = 2500;

  var state = {
    user: null,
    mode: 'login',
    busy: false,
    notice: null,
    error: null,
    remote: null,
    lastSync: 0,
    offeredRemote: null,
    ready: false
  };

  var host = null;
  var ui = {};
  var syncTimer = null;
  var lastPayload = '';

  function auth() { return window.Deblock || null; }

  /* Tables SQL optionnelles (voir sql/casino-tables.sql) : null = inconnu. */
  var tables = { profiles: null, leaderboard: null };
  var globalRows = null;

  function restUrl(path) {
    var d = auth();
    if (!d || !d.getSupabaseUrl) return null;
    var base = d.getSupabaseUrl();
    return base ? base + '/rest/v1/' + path : null;
  }

  function restHeaders(extra) {
    var d = auth();
    if (!d || !d.getApiHeaders) return {};
    var h = d.getApiHeaders() || {};
    if (extra) Object.keys(extra).forEach(function (k) { h[k] = extra[k]; });
    return h;
  }

  function restFetch(path, opts) {
    var url = restUrl(path);
    if (!url) return Promise.reject(new Error('client indisponible'));
    var o = opts || {};
    o.headers = restHeaders(o.headers);
    if (o.body && !o.headers['Content-Type']) o.headers['Content-Type'] = 'application/json';
    return fetch(url, o);
  }

  function tableExists(name) {
    return restFetch(name + '?select=*&limit=0')
      .then(function (r) { return r.status === 200 || r.status === 206; })
      .catch(function () { return false; });
  }

  function detectTables() {
    if (!signedIn()) return Promise.resolve();
    return Promise.all([tableExists('casino_profiles'), tableExists('casino_leaderboard')])
      .then(function (res) {
        tables.profiles = res[0];
        tables.leaderboard = res[1];
        render();
      });
  }

  function signedIn() {
    var d = auth();
    return !!(d && d.getUser && d.getUser());
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function displayName(user) {
    if (!user) return '';
    var m = user.user_metadata || {};
    return m.display_name || m.username || (user.email || '').split('@')[0] || 'Joueur';
  }

  function initials(name) {
    var s = String(name || '?').trim();
    return s.slice(0, 1).toUpperCase();
  }

  function when(ts) {
    if (!ts) return '—';
    try {
      return new Date(ts).toLocaleString('fr-FR', {
        day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit'
      });
    } catch (e) { return '—'; }
  }

  /* ------------------------------------------------------- registre local */
  function loadAccounts() {
    try {
      var raw = localStorage.getItem(ACC_KEY);
      var s = raw ? JSON.parse(raw) : null;
      return s && typeof s === 'object' ? s : {};
    } catch (e) { return {}; }
  }

  function saveAccounts(map) {
    try { localStorage.setItem(ACC_KEY, JSON.stringify(map)); } catch (e) {}
  }

  function recordAccount() {
    var user = auth() && auth().getUser();
    if (!user) return;
    var map = loadAccounts();
    map[user.id] = {
      name: displayName(user),
      email: user.email || '',
      bestWin: C.state.stats.bestWin,
      net: C.round(C.state.stats.returned - C.state.stats.wagered),
      balance: C.state.balance,
      updatedAt: Date.now()
    };
    saveAccounts(map);
  }

  function accountRows() {
    var map = loadAccounts();
    var rows = Object.keys(map).map(function (id) {
      var a = map[id];
      return {
        id: id,
        name: a.name || 'Joueur',
        bestWin: Number(a.bestWin) || 0,
        net: Number(a.net) || 0,
        balance: Number(a.balance) || 0,
        updatedAt: a.updatedAt || 0
      };
    });
    rows.sort(function (a, b) { return b.bestWin - a.bestWin; });
    return rows;
  }

  /* ------------------------------------------------------------- profil */
  function buildPayload() {
    var s = C.state;
    var market = window.CasinoMarket ? window.CasinoMarket.snapshot() : null;
    return {
      v: 1,
      balance: s.balance,
      stats: {
        games: s.stats.games,
        wins: s.stats.wins,
        losses: s.stats.losses,
        pushes: s.stats.pushes,
        wagered: s.stats.wagered,
        returned: s.stats.returned,
        bestWin: s.stats.bestWin,
        worstLoss: s.stats.worstLoss,
        claimed: s.stats.claimed
      },
      leaderboard: s.leaderboard.slice(0, 10),
      market: market,
      savedAt: Date.now()
    };
  }

  function applyRemote(data) {
    if (!data) return;
    var s = C.state;
    if (typeof data.balance === 'number' && isFinite(data.balance)) {
      s.balance = Math.max(0, C.round(data.balance));
    }
    if (data.stats && typeof data.stats === 'object') {
      Object.keys(s.stats).forEach(function (k) {
        if (k === 'perGame') return;
        if (typeof data.stats[k] === 'number' && isFinite(data.stats[k])) s.stats[k] = data.stats[k];
      });
    }
    if (Array.isArray(data.leaderboard)) s.leaderboard = data.leaderboard.slice(0, 10);
    C.save();
    C.emit();
    if (window.CasinoMarket && data.market) window.CasinoMarket.restore(data.market);
    recordAccount();
    C.toast('Profil restauré depuis votre compte.', 'win');
  }

  function payloadDiffers(remote) {
    if (!remote) return false;
    var local = buildPayload();
    if (typeof remote.balance !== 'number') return false;
    return Math.abs(remote.balance - local.balance) > 0.009 ||
      (remote.stats && remote.stats.games !== local.stats.games);
  }

  function sync(manual) {
    var d = auth();
    if (!d || !d.getUser()) return Promise.resolve(false);
    var data = buildPayload();
    var json = JSON.stringify(data);
    if (!manual && json.slice(0, -20) === lastPayload.slice(0, -20)) return Promise.resolve(true);
    if (!manual && manual !== undefined) { /* pas de doublon */ }

    return persist(data).then(function () {
      lastPayload = json;
      state.lastSync = data.savedAt;
      state.remote = data;
      state.error = null;
      recordAccount();
      render();
      updateTopbar();
      if (tables.leaderboard) loadGlobalRanking();
      if (manual) C.toast('Profil enregistré sur votre compte.', 'win');
      return true;
    }).catch(function (err) {
      state.error = 'Enregistrement impossible : ' + authMessage(err);
      render();
      return false;
    });
  }

  /* Écrit le profil : table SQL si elle existe, sinon métadonnées du compte. */
  function persist(data) {
    var d = auth();
    var user = d && d.getUser();
    if (!user) return Promise.resolve(false);
    var jobs = [];

    if (tables.profiles) {
      jobs.push(restFetch('casino_profiles?on_conflict=user_id', {
        method: 'POST',
        headers: { 'Prefer': 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({ user_id: user.id, payload: data, updated_at: new Date().toISOString() })
      }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); }));
    }

    if (tables.leaderboard) {
      jobs.push(restFetch('casino_leaderboard?on_conflict=user_id', {
        method: 'POST',
        headers: { 'Prefer': 'resolution=merge-duplicates,return=minimal' },
        body: JSON.stringify({
          user_id: user.id,
          pseudo: displayName(user),
          best_win: C.state.stats.bestWin,
          net: C.round(C.state.stats.returned - C.state.stats.wagered),
          balance: C.state.balance,
          games: C.state.stats.games,
          updated_at: new Date().toISOString()
        })
      }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); }));
    }

    if (!jobs.length) jobs.push(d.updateProfile({ casino: data }));

    return Promise.all(jobs).then(function () { return true; });
  }

  /* Lit le profil distant (table SQL en priorité, sinon métadonnées). */
  function loadRemoteProfile(user) {
    var fromMeta = (user && user.user_metadata && user.user_metadata.casino) || null;
    if (!tables.profiles) return Promise.resolve(fromMeta);
    return restFetch('casino_profiles?user_id=eq.' + encodeURIComponent(user.id) + '&select=payload')
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (rows) {
        if (Array.isArray(rows) && rows[0] && rows[0].payload && typeof rows[0].payload === 'object') {
          return rows[0].payload;
        }
        return fromMeta;
      })
      .catch(function () { return fromMeta; });
  }

  function loadGlobalRanking() {
    if (!tables.leaderboard) { globalRows = null; return Promise.resolve(); }
    return restFetch('casino_leaderboard?select=pseudo,best_win,net,balance,games,user_id&order=best_win.desc&limit=10')
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (rows) {
        globalRows = Array.isArray(rows) && rows.length ? rows : null;
        render();
      })
      .catch(function () { globalRows = null; });
  }

  function scheduleSync() {
    if (!signedIn()) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(function () { sync(false); }, SYNC_DELAY);
  }

  /* --------------------------------------------------------------- erreurs */
  function authMessage(err) {
    var m = (err && (err.message || err.error_description || err.msg)) || 'Erreur inconnue.';
    if (/Invalid login credentials/i.test(m)) return 'E-mail ou mot de passe incorrect.';
    if (/Email not confirmed/i.test(m)) return 'Confirmez votre e-mail (lien reçu par mail) avant de vous connecter.';
    if (/already registered|already exists/i.test(m)) return 'Un compte existe déjà avec cet e-mail.';
    if (/Password should be at least/i.test(m)) return 'Mot de passe trop court : 6 caractères minimum.';
    if (/rate limit|too many/i.test(m)) return 'Trop de tentatives. Réessayez dans une minute.';
    if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Réseau indisponible. Vérifiez votre connexion.';
    return m;
  }

  /* ------------------------------------------------------------------- vue */
  function mount(root) {
    host = root;
    root.innerHTML = '<div data-el="body"></div>';
    ui.body = root.querySelector('[data-el="body"]');

    root.addEventListener('click', onClick);
    root.addEventListener('submit', onSubmit);

    render();
    C.subscribe(function () { scheduleSync(); });
    boot();
  }

  function boot() {
    var tries = 0;
    (function wait() {
      if (!window.Deblock) {
        tries++;
        if (tries > 60) { state.ready = false; render(); return; }
        setTimeout(wait, 200);
        return;
      }
      window.Deblock.ready().then(function () {
        state.ready = true;
        if (!window.Deblock.getClient()) { render(); return; }
        window.Deblock.onAuthStateChanged(function (user) {
          var was = state.user ? state.user.id : null;
          state.user = user;
          if (user) {
            if (was !== user.id) {
              detectTables()
                .then(function () { return loadRemoteProfile(user); })
                .then(function (profile) {
                  state.remote = profile || null;
                  if (profile && was !== user.id) {
                    state.offeredRemote = payloadDiffers(profile) ? profile : null;
                  }
                  lastPayload = profile ? JSON.stringify(profile) : '';
                  recordAccount();
                  loadGlobalRanking();
                  render();
                });
              C.toast('Connecté : ' + displayName(user), 'win');
              autoLinkDiscord();
            }
          } else {
            state.remote = null;
            state.offeredRemote = null;
            globalRows = null;
            tables.profiles = null;
            tables.leaderboard = null;
          }
          render();
          updateTopbar();
        });
        render();
        updateTopbar();
      });
    })();
  }

  /* Dans l'activité Discord : dès que le compte Deblock est ouvert,
   * on enregistre le lien Discord <-> compte Deblock sans clic
   * supplémentaire. Les prochaines ouvertures se connectent seules. */
  function autoLinkDiscord() {
    var dx = window.LuxeDiscord;
    if (!dx || !dx.state || !dx.state.inDiscord) return;
    if (dx.isLinked()) return;
    dx.linkAccount().then(function () {
      C.toast('Discord lié à votre compte Deblock. Prochaine ouverture : connexion automatique.', 'win');
      if (host) render();
    }).catch(function (err) {
      var msg = (err && err.message) || String(err);
      console.warn('[Compte] liaison Discord automatique impossible :', msg);
      /* On ne cache pas l'échec : sans ce message, le joueur croit être
       * lié et doit se reconnecter à chaque ouverture. */
      C.toast('Liaison Discord impossible : ' + msg, 'error');
      state.error = 'Liaison Discord impossible : ' + msg;
      if (host) render();
      /* Une seule nouvelle tentative : la session Deblock peut arriver
       * juste après ce premier essai. */
      setTimeout(function () {
        var d = window.Deblock;
        if (!d || !d.getUser || !d.getUser()) return;
        if (dx.isLinked()) return;
        dx.linkAccount().then(function () {
          C.toast('Discord lié à votre compte Deblock.', 'win');
        }).catch(function (e2) {
          console.warn('[Compte] 2e liaison Discord impossible :', e2 && e2.message);
        });
      }, 3000);
    });
  }

  function updateTopbar() {
    var nameEl = document.getElementById('accountName');
    var avEl = document.getElementById('accountAvatar');
    if (!nameEl || !avEl) return;
    var user = auth() && auth().getUser();
    if (user) {
      nameEl.textContent = displayName(user);
      avEl.textContent = initials(displayName(user));
    } else {
      nameEl.textContent = 'Connexion';
      avEl.textContent = '👤';
    }
  }

  /* ---------------------------------------------------------- interactions */
  function onClick(e) {
    var tab = e.target.closest('[data-tab]');
    if (tab) {
      state.mode = tab.dataset.tab;
      state.notice = null;
      state.error = null;
      render();
      return;
    }
    var act = e.target.closest('[data-act]');
    if (!act) return;
    var a = act.dataset.act;

    if (a === 'discord-link') {
      var dx = window.LuxeDiscord;
      if (!dx) { state.error = 'Activité Discord indisponible.'; render(); return; }
      act.disabled = true;
      /* On est déjà connecté au compte Deblock : le bot vérifie l’identité
       * Discord (code OAuth2) et enregistre le lien. Pas de mot de passe. */
      dx.linkAccount().then(function () {
        state.notice = 'Discord lié : à chaque ouverture de l’activité, votre compte Deblock sera connecté automatiquement.';
        render();
      }).catch(function (err) {
        act.disabled = false;
        state.error = 'Liaison impossible : ' + (err && err.message ? err.message : err);
        render();
      });
    } else if (a === 'discord-unlink') {
      var du = window.LuxeDiscord;
      if (!du) return;
      act.disabled = true;
      du.unlinkAccount().then(function () {
        state.notice = 'Liaison Discord retirée. Votre compte Deblock reste intact.';
        render();
      }).catch(function (err) {
        act.disabled = false;
        state.error = 'Déliaison impossible : ' + (err && err.message ? err.message : err);
        render();
      });
    } else if (a === 'save') {
      act.disabled = true;
      sync(true).then(function () { if (host) render(); });
    } else if (a === 'reload') {
      if (state.remote) applyRemote(state.remote);
      else C.toast('Aucun profil enregistré sur ce compte.', 'info');
      state.offeredRemote = null;
      render();
    } else if (a === 'accept-remote') {
      applyRemote(state.offeredRemote);
      state.offeredRemote = null;
      sync(true);
      render();
    } else if (a === 'keep-local') {
      state.offeredRemote = null;
      sync(true);
      render();
    } else if (a === 'logout') {
      var d = auth();
      if (!d) return;
      d.logout().then(function () {
        state.user = null;
        state.remote = null;
        state.offeredRemote = null;
        lastPayload = '';
        C.toast('Déconnecté.', 'info');
        render();
        updateTopbar();
      }).catch(function (err) { C.toast(authMessage(err), 'error'); });
    }
  }

  function onSubmit(e) {
    var form = e.target.closest('.acct-form');
    if (!form) return;
    e.preventDefault();
    var d = auth();
    if (!d) { state.error = 'Module d’authentification indisponible (connexion requise).'; render(); return; }

    var email = (form.querySelector('[name="email"]') || {}).value || '';
    var pass = (form.querySelector('[name="password"]') || {}).value || '';
    var pseudo = (form.querySelector('[name="pseudo"]') || {}).value || '';
    email = email.trim();
    pass = pass.trim();
    pseudo = pseudo.trim();

    state.error = null;
    state.notice = null;

    if (!email || email.indexOf('@') < 1) { state.error = 'Entrez une adresse e-mail valide.'; render(); return; }
    if (pass.length < 6) { state.error = 'Le mot de passe doit contenir au moins 6 caractères.'; render(); return; }
    if (state.mode === 'signup' && pseudo.length < 3) { state.error = 'Choisissez un pseudo (3 caractères minimum).'; render(); return; }

    state.busy = true;
    render();

    var run = state.mode === 'signup'
      ? d.signUp(email, pass, pseudo)
      : d.login(email, pass);

    run.then(function (res) {
      state.busy = false;
      state.user = d.getUser();
      if (!state.user) {
        state.notice = 'Compte créé. Un e-mail de confirmation vient de partir : cliquez sur le lien, puis connectez-vous ici.';
        state.mode = 'login';
      } else {
        state.notice = null;
      }
      render();
      updateTopbar();
    }).catch(function (err) {
      state.busy = false;
      state.error = authMessage(err);
      render();
    });
  }

  /* ---------------------------------------------------------------- rendu */
  function render() {
    if (!ui.body) return;
    var d = auth();
    var user = d && d.getUser ? d.getUser() : null;
    state.user = user;
    ui.body.innerHTML = !state.ready
      ? '<div class="panel acct-card"><p class="acct-lead">Chargement du module de compte…</p></div>'
      : (user ? renderSignedIn(user) : renderSignedOut());
    updateTopbar();
  }

  function renderSignedOut() {
    var signup = state.mode === 'signup';
    return '<div class="acct-grid">' +
      '<div class="panel acct-card">' +
        '<div class="acct-tabs">' +
          '<button type="button" data-tab="login" class="' + (signup ? '' : 'active') + '">Connexion</button>' +
          '<button type="button" data-tab="signup" class="' + (signup ? 'active' : '') + '">Créer un compte</button>' +
        '</div>' +
        '<h3 class="acct-h3">' + (signup ? 'Nouveau compte' : 'Se connecter') + '</h3>' +
        '<p class="acct-lead">Votre solde de crédits virtuels, vos statistiques et votre portefeuille boursier ' +
          'sont enregistrés sur votre compte, et restaurés à chaque connexion.</p>' +
        '<form class="acct-form" autocomplete="on">' +
          (signup ? '<label class="acct-field">Pseudo<input type="text" name="pseudo" maxlength="24" placeholder="Votre nom de joueur" required></label>' : '') +
          '<label class="acct-field">E-mail<input type="email" name="email" placeholder="vous@exemple.com" required></label>' +
          '<label class="acct-field">Mot de passe<input type="password" name="password" minlength="6" placeholder="6 caractères minimum" required></label>' +
          '<button class="btn btn-gold acct-submit" type="submit"' + (state.busy ? ' disabled' : '') + '>' +
            (state.busy ? 'Patientez…' : (signup ? 'Créer mon compte' : 'Se connecter')) +
          '</button>' +
        '</form>' +
        (state.error ? '<p class="acct-msg error">' + state.error + '</p>' : '') +
        (state.notice ? '<p class="acct-msg ok">' + state.notice + '</p>' : '') +
        '<p class="acct-note">Compte hébergé par Supabase (projet Deblock Auth). Le compte est indépendant du casino : ' +
          'aucune donnée bancaire, aucun argent réel, aucune transaction.</p>' +
      '</div>' +
      '<div class="panel acct-card">' +
        '<h3 class="acct-h3">Ce que le compte conserve</h3>' +
        '<ul class="acct-list">' +
          '<li>Le solde de crédits virtuels et les statistiques de jeu</li>' +
          '<li>Les positions boursières, leur PRU et le P&amp;L réalisé</li>' +
          '<li>Vos 10 meilleurs gains, restaurés sur n’importe quel appareil</li>' +
        '</ul>' +
        '<h3 class="acct-h3 acct-h3-sub">Classement des comptes</h3>' +
        renderRanking(null) +
      '</div>' +
    '</div>';
  }

  function discordBlock() {
    var dx = window.LuxeDiscord;
    if (!dx || !dx.state || !dx.state.inDiscord) return '';
    var du = dx.state.user || {};
    var pseudo = esc(du.username || du.global_name || 'connecté');
    var head = '<div class="acct-discord"><b>Discord : ' + pseudo + '</b>';
    /* Lien Supabase (site Deblock) : identité Discord du compte connecté. */
    var supa = null;
    try {
      var api = window.DeblockDiscord;
      if (api && api.getIdentity && api.getProfile) {
        var identity = api.getIdentity();
        if (identity) supa = api.getProfile(identity);
      }
    } catch (e) { supa = null; }
    if (supa && supa.id && String(supa.id) === String(du.id || '')) {
      return head + '<span> Compte Deblock lié (Supabase)</span>' +
        ' <button class="btn btn-outline btn-sm" type="button" data-act="discord-unlink">Délier</button></div>';
    }
    if (dx.isLinked()) {
      return head + '<span> Compte Deblock lié</span>' +
        ' <button class="btn btn-outline btn-sm" type="button" data-act="discord-unlink">Délier</button></div>';
    }
    return head + ' <button class="btn btn-gold btn-sm" type="button" data-act="discord-link">Lier mon compte Deblock</button></div>';
  }

  function renderSignedIn(user) {
    var name = displayName(user);
    var remote = state.remote;
    var banner = '';
    if (state.offeredRemote) {
      banner = '<div class="acct-banner">' +
        '<div><b>Un profil est déjà enregistré sur ce compte.</b><br>' +
          'Solde enregistré : ' + fmt(state.offeredRemote.balance || 0) + ' crédits · ' +
          'parties : ' + ((state.offeredRemote.stats && state.offeredRemote.stats.games) || 0) + ' · ' +
          'enregistré le ' + when(state.offeredRemote.savedAt) + '</div>' +
        '<div class="acct-banner-actions">' +
          '<button class="btn btn-gold" type="button" data-act="accept-remote">Charger ce profil</button>' +
          '<button class="btn btn-outline" type="button" data-act="keep-local">Garder le profil actuel</button>' +
        '</div>' +
      '</div>';
    }

    return '<div class="acct-grid">' +
      '<div class="panel acct-card">' +
        '<div class="acct-id">' +
          '<span class="acct-avatar">' + initials(name) + '</span>' +
          '<div>' +
            '<div class="acct-id-name">' + esc(name) + '</div>' +
            '<div class="acct-id-mail">' + (user.email || '') + '</div>' +
          '</div>' +
        '</div>' +
        banner +
        '<div class="acct-rows">' +
          '<div class="acct-row"><span>Solde actuel</span><b>' + fmt(C.state.balance) + ' crédits</b></div>' +
          '<div class="acct-row"><span>Solde enregistré</span><b>' + (remote ? fmt(remote.balance || 0) + ' crédits' : '—') + '</b></div>' +
          '<div class="acct-row"><span>Dernier enregistrement</span><b>' + (state.lastSync ? when(state.lastSync) : (remote ? when(remote.savedAt) : '—')) + '</b></div>' +
          '<div class="acct-row"><span>Parties jouées</span><b>' + fmt(C.state.stats.games) + '</b></div>' +
          '<div class="acct-row"><span>Meilleur gain</span><b>' + fmt(C.state.stats.bestWin) + ' crédits</b></div>' +
        '</div>' +
        (state.error ? '<p class="acct-msg error">' + state.error + '</p>' : '') +
        '<div class="acct-actions">' +
          '<button class="btn btn-gold" type="button" data-act="save">Enregistrer maintenant</button>' +
          '<button class="btn btn-outline" type="button" data-act="reload">Recharger depuis le compte</button>' +
          '<button class="btn btn-outline btn-quiet" type="button" data-act="logout">Se déconnecter</button>' +
        '</div>' +
        (discordBlock()) +
        '<p class="acct-note">Sauvegarde automatique quelques secondes après chaque partie, achat ou vente.</p>' +
      '</div>' +
      '<div class="panel acct-card">' +
        '<h3 class="acct-h3">' + (globalRows ? 'Classement mondial' : 'Classement des comptes') + '</h3>' +
        '<p class="acct-lead">' + (globalRows
          ? 'Tous les comptes connectés, classés par meilleur gain.'
          : 'Les comptes utilisés sur cet appareil, classés par meilleur gain.') + '</p>' +
        (globalRows ? renderGlobalRanking(user.id) : renderRanking(user.id)) +
        (tables.leaderboard === false
          ? '<p class="acct-note">Le classement mondial est prêt côté site : il s’active dès que la table ' +
            '<b>casino_leaderboard</b> existe dans le projet Supabase. Le script à exécuter se trouve dans ' +
            '<b>sql/casino-tables.sql</b>.</p>'
          : '') +
      '</div>' +
    '</div>';
  }

  function renderGlobalRanking(currentId) {
    var head = '<div class="acct-rank-head"><span>#</span><span>Compte</span><span>Meilleur gain</span><span>Net</span></div>';
    var body = globalRows.map(function (r, i) {
      var medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : '#' + (i + 1);
      var me = r.user_id === currentId;
      var net = Number(r.net) || 0;
      return '<div class="acct-rank' + (me ? ' me' : '') + '">' +
        '<span class="acct-rank-pos">' + medal + '</span>' +
        '<span class="acct-rank-name">' + esc(r.pseudo || 'Joueur') + (me ? ' <em>vous</em>' : '') + '</span>' +
        '<span class="acct-rank-win">' + fmt(Number(r.best_win) || 0) + '</span>' +
        '<span class="acct-rank-net ' + (net >= 0 ? 'up' : 'down') + '">' + (net >= 0 ? '+' : '') + fmt(net) + '</span>' +
      '</div>';
    }).join('');
    return head + '<div class="acct-ranking">' + body + '</div>';
  }

  function renderRanking(currentId) {
    var rows = accountRows();
    if (!rows.length) {
      return '<p class="acct-empty">Aucun compte enregistré sur cet appareil pour le moment.</p>';
    }
    var body = rows.slice(0, 10).map(function (r, i) {
      var medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : '#' + (i + 1);
      return '<div class="acct-rank' + (r.id === currentId ? ' me' : '') + '">' +
        '<span class="acct-rank-pos">' + medal + '</span>' +
        '<span class="acct-rank-name">' + esc(r.name) + (r.id === currentId ? ' <em>vous</em>' : '') + '</span>' +
        '<span class="acct-rank-win">' + fmt(r.bestWin) + '</span>' +
        '<span class="acct-rank-net ' + (r.net >= 0 ? 'up' : 'down') + '">' + (r.net >= 0 ? '+' : '') + fmt(r.net) + '</span>' +
      '</div>';
    }).join('');
    return '<div class="acct-rank-head"><span>#</span><span>Compte</span><span>Meilleur gain</span><span>Net</span></div>' +
      '<div class="acct-ranking">' + body + '</div>';
  }

  /* ------------------------------------------------------------- init page */
  var accountBtn = document.getElementById('accountBtn');
  if (accountBtn) {
    accountBtn.addEventListener('click', function () {
      C.sound.click();
      if (window.location.hash === '#account') return;
      window.location.hash = '#account';
    });
  }

  C.registerGame({
    id: 'account',
    name: 'Compte',
    icon: '👤',
    tag: 'SYNC',
    tagline: 'Connectez-vous pour sauvegarder vos crédits, votre portefeuille et vos records sur votre compte.',
    mount: mount
  });
})();
