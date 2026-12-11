/* =========================================================================
   LUXE ROYALE — ACTIVITÉ DISCORD
   Quand le jeu tourne dans Discord, ce script :
   1. ouvre la session Discord du joueur (SDK Embedded App),
   2. demande un jeton Discord à usage unique (authorize, scope identify),
   3. envoie ce code au bot, qui vérifie l'identité Discord, retrouve le
      compte Deblock lié (Supabase, identité Discord) et renvoie une
      session Supabase fraîche,
   4. applique la session (auth.setSession) : le solde et les statistiques
      du compte Deblock lié sont restaurés comme une connexion normale.

   La liaison se fait une seule fois, dans la page Compte : connexion au
   compte Deblock (e-mail ou Discord), puis bouton « Lier Discord »
   (DeblockDiscord.link()). Ensuite, chaque ouverture de l'activité
   connecte le compte automatiquement, sans mot de passe.

   En dehors de Discord (site classique), ce script ne fait rien.

   Variables à adapter :
   - CLIENT_ID : l'ID de l'application Discord du bot (MultiCraft Info)
   - RELAY_BASE : l'URL publique du bot (tunnel HTTPS)
   ========================================================================= */
(function () {
  'use strict';

  var BUILD = 'v8';
  var CLIENT_ID = '1520060964920103013';
  /* Base des appels au bot.
   * - hors Discord : appel direct au bot (tunnel Tailscale).
   * - dans Discord : appel via le relais /api/casino du même site, car l'activité
   *   ne peut joindre que les adresses autorisées par le portail Discord. */
  var RELAY_DIRECT = 'https://aml-s9xx-box.taildd440a.ts.net/multi';
  var RELAY_BASE = isDiscordHost()
    ? (location.origin + '/api')
    : RELAY_DIRECT;
  var STORAGE_KEY = 'luxe_royale_discord_link_v1';

  var sdk = null;
  var state = {
    inDiscord: false,
    ready: false,
    user: null,          /* joueur Discord (SDK) */
    linked: false,       /* un compte Deblock est lié à ce Discord */
    busy: false,
    autoLoginTried: false,
    lastError: '',
    stepText: ''
  };
  var statusListeners = [];

  /* Journal visible sur l'écran de connexion : chaque étape écrit une ligne.
   * Utile quand Discord ne montre aucune fenêtre : on voit où l'étape s'arrête. */
  function step(msg) {
    state.stepText = msg;
    var s = document.getElementById('luxe-login-status');
    if (s) {
      s.className = 'status';
      s.textContent = msg;
    }
  }

  /* Un appel Discord qui ne répond jamais ne doit pas bloquer l'écran. */
  function withTimeout(promise, ms, message) {
    return new Promise(function (resolve, reject) {
      var settled = false;
      var timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        reject(new Error(message));
      }, ms);
      promise.then(function (v) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(v);
      }, function (e) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(e);
      });
    });
  }

  function storageGet() {
    try { var raw = localStorage.getItem(STORAGE_KEY); return raw ? JSON.parse(raw) : null; }
    catch (e) { return null; }
  }
  function storageSet(v) {
    try {
      if (v) localStorage.setItem(STORAGE_KEY, JSON.stringify(v));
      else localStorage.removeItem(STORAGE_KEY);
    } catch (e) {}
  }
  function toast(msg, kind) {
    if (window.Casino && window.Casino.toast) window.Casino.toast(msg, kind || 'info');
  }
  function emitStatus() {
    statusListeners.forEach(function (cb) {
      try { cb(state); } catch (e) { /* le jeu reste jouable */ }
    });
    if (typeof paintOverlay === 'function') paintOverlay();
  }
  function isDiscordHost() {
    return /discordsays\.com$/i.test(location.hostname);
  }

  /* --- requête vers le bot --- */
  function relayFetch(path, opts) {
    var o = opts || {};
    o.headers = o.headers || {};
    o.headers['Content-Type'] = 'application/json';
    return fetch(RELAY_BASE + path, o);
  }
  function relayJson(path, payload) {
    return relayFetch(path, { method: 'POST', body: JSON.stringify(payload) })
      .catch(function (e) {
        throw new Error('appel au bot impossible sur ' + RELAY_BASE + path + ' (' + e.message + ')');
      })
      .then(function (r) {
        return r.json().then(function (data) {
          if (!r.ok) throw new Error(data.error || ('HTTP ' + r.status));
          return data;
        });
      });
  }

  /* --- 1. poignée de main SDK + identité Discord --- */
  function initSdk() {
    return import('./vendor/embedded-app-sdk.mjs')
      .catch(function (e) {
        throw new Error('SDK Discord non chargé (' + ((e && e.message) || e) + ')');
      })
      .then(function (mod) {
        var DiscordSDK = mod.DiscordSDK || (mod.default && mod.default.DiscordSDK);
        if (!DiscordSDK) throw new Error('SDK Discord introuvable');
        if (mod.patchUrlMappings) {
          try {
            mod.patchUrlMappings([
              { prefix: '/supabase', target: 'rdtvftclctwfqtpkbzlf.supabase.co' },
              { prefix: '/yahoo', target: 'query1.finance.yahoo.com' },
              { prefix: '/jina', target: 'r.jina.ai' },
              { prefix: '/allorigins', target: 'api.allorigins.win' },
              { prefix: '/codetabs', target: 'api.codetabs.com' },
            ]);
          } catch (e) { /* le repli proxy direct suffit si dispo */ }
        }
        sdk = new DiscordSDK(CLIENT_ID);
        return sdk.ready();
      })
      .then(function () {
        state.inDiscord = true;
        state.user = sdk.currentUser || null;
        state.ready = true;
        document.body.classList.add('in-discord');
        emitStatus();
        maybeShowLogin();
        step('Discord prêt. Vérification du compte lié…');
        return autoLogin();
      })
      .then(function () { return state; })
      .catch(function (err) {
        state.ready = true;
        state.lastError = 'Démarrage : ' + ((err && err.message) || String(err));
        console.warn('[LuxeDiscord] init:', state.lastError);
        /* Dans Discord, l'écran doit rester visible avec l'erreur, jamais disparaître en silence. */
        if (isDiscordHost()) {
          state.inDiscord = true;
          ensureLoginOverlay();
        }
        emitStatus();
        return state;
      });
  }

  /* --- 2. jeton Discord à usage unique (code OAuth2, scope identify) ---
   * mode 'silent'  : pas de pop-up, échoue si l'utilisateur n'a pas encore autorisé.
   * mode 'popup'   : pop-up officielle Discord d'autorisation.
   * On tente d'abord en silencieux, puis on ouvre la pop-up officielle si besoin. */
  function authorizeDiscord(opts) {
    if (!sdk || !sdk.commands || typeof sdk.commands.authorize !== 'function') {
      return Promise.reject(new Error('Discord ne peut pas vérifier votre identité depuis l’activité.'));
    }
    var p = sdk.commands.authorize(opts);
    return withTimeout(p, 15000, 'Discord n’a pas répondu (délai dépassé). Cliquez de nouveau sur « Se connecter avec Discord ».').then(function (res) {
      if (!res || !res.code) throw new Error('Discord n’a pas renvoyé de code de vérification.');
      return res.code;
    });
  }
  function getDiscordCode(mode) {
    var base = {
      client_id: CLIENT_ID,
      response_type: 'code',
      state: '',
      scope: ['identify'],
    };
    if (mode === 'popup') {
      /* prompt:'consent' force la fenêtre officielle Discord d'autorisation,
       * même si l'application a déjà été autorisée auparavant. */
      return authorizeDiscord(Object.assign({}, base, { prompt: 'consent' }));
    }
    /* silencieux d'abord */
    var silent = Object.assign({}, base, { prompt: 'none' });
    return authorizeDiscord(silent).catch(function (silentErr) {
      /* Échec silencieux (pas encore autorisé, ou refus) : on ouvre la pop-up officielle. */
      console.warn('[LuxeDiscord] autorisation silencieuse impossible, ouverture de la pop-up:', silentErr && silentErr.message);
      return authorizeDiscord(base);
    });
  }

  /* --- 3. applique la session Supabase renvoyée par le bot --- */
  function applySupabaseSession(session) {
    var d = window.Deblock;
    if (!d || !d.getClient) return Promise.reject(new Error('Module de compte indisponible.'));
    return Promise.resolve(d.ready ? d.ready() : null).then(function () {
      var client = d.getClient();
      if (!client) throw new Error('Module de compte indisponible.');
      return client.auth.setSession({
        access_token: session.access_token,
        refresh_token: session.refresh_token,
      });
    }).then(function (res) {
      if (res && res.error) throw res.error;
      /* Garde une trace locale : le bouton de la page Compte sait alors
       * que ce Discord est lié, même avant le prochain statut du bot. */
      var previous = storageGet() || {};
      if (state.user) {
        storageSet({
          discordId: String(state.user.id),
          linkedAt: Date.now(),
          token: previous.token || '',
        });
      }
      state.linked = true;
      watchSession();
      pushRefreshToken(session.refresh_token);
      emitStatus();
      return true;
    });
  }

  /* --- 4. connexion automatique au compte Deblock lié --- */
  function autoLogin(force) {
    if (!state.inDiscord) return Promise.resolve(false);
    if (state.autoLoginTried && !force) return Promise.resolve(false);
    state.autoLoginTried = true;
    state.busy = true;
    state.lastError = '';
    state.stepText = '';
    emitStatus();
    /* forcé (bouton « Se connecter avec Discord ») : pop-up Discord officielle directe.
     * automatique au lancement : silencieux d'abord, pop-up si besoin. */
    var getCode = force ? function () { return getDiscordCode('popup'); } : getDiscordCode;
    step(force ? 'Ouverture de la fenêtre Discord…' : 'Autorisation Discord en cours…');
    return getCode()
      .then(function (code) {
        step('Autorisation Discord OK. Vérification du compte lié…');
        return code;
      })
      .then(function (code) {
        return relayJson('/casino/discord-login', { code: code });
      })
      .then(function (data) {
        state.busy = false;
        if (!data || !data.linked) {
          state.linked = false;
          state.lastError = 'Discord connecté, mais aucun compte Deblock n’est encore relié ici. Ouvrez « Lier mon compte Deblock » : connectez-vous une fois à Deblock, la liaison se fait ensuite toute seule.';
          emitStatus();
          hideLoginOverlayIfLinked();
          return false;
        }
        state.linked = true;
        step('Compte lié. Ouverture de votre session…');
        if (data.session) {
          return applySupabaseSession(data.session).then(function () {
            toast('Connecté via Discord : votre compte Deblock est restauré.', 'win');
            hideLoginOverlayIfLinked();
            return true;
          });
        }
        /* Lien présent mais session impossible à rouvrir (jeton expiré
         * ou révoqué). On le dit, au lieu de laisser l'écran de connexion
         * disparaître en silence. */
        if (data.needsRelink) {
          state.lastError = 'Votre session Deblock doit être renouvelée une fois. Ouvrez « Mon compte » et connectez-vous : la liaison se refait toute seule.';
          emitStatus();
          if (window.Deblock && window.Deblock.ready) {
            window.Deblock.ready().then(function () {
              if (window.Deblock.getUser && window.Deblock.getUser()) hideLoginOverlay();
            });
          }
          return false;
        }
        hideLoginOverlayIfLinked();
        emitStatus();
        return false;
      })
      .catch(function (err) {
        state.busy = false;
        var where = state.stepText ? state.stepText.replace(/…$/, '') + ' → ' : '';
        state.lastError = where + ((err && err.message) || String(err));
        console.warn('[LuxeDiscord] autoLogin:', state.lastError);
        /* Erreur utile visible seulement si l'utilisateur a demandé la connexion. */
        if (force) toast('Connexion Discord impossible : ' + state.lastError, 'error');
        emitStatus();
        return false;
      });
  }

  /* --- 5. actions de la page Compte --- */

  /* Lier : on est déjà connecté au compte Deblock (e-mail / Discord).
   * Le bot vérifie l'identité Discord et enregistre le lien. Aucun
   * mot de passe ne transite : la preuve est le code OAuth2 Discord. */
  function linkAccount() {
    var d = window.Deblock;
    var user = d && d.getUser ? d.getUser() : null;
    if (!user) return Promise.reject(new Error('Connectez-vous d’abord à votre compte Deblock (page Compte), puis liez Discord.'));
    if (!state.inDiscord) return Promise.reject(new Error('Ouvrez le casino depuis Discord pour lier votre compte.'));
    state.busy = true;
    return Promise.resolve(d.getSession ? d.getSession() : null)
      .then(function (session) {
        if (!session || !session.access_token) throw new Error('Session Deblock introuvable. Reconnectez-vous.');
        return getDiscordCode().then(function (code) {
          return relayJson('/casino/link', {
            code: code,
            accessToken: session.access_token,
            refreshToken: session.refresh_token || '',
          });
        });
      })
      .then(function (data) {
        state.busy = false;
        state.linked = true;
        var previous = storageGet() || {};
        if (state.user) {
          storageSet({
            discordId: String(state.user.id),
            linkedAt: Date.now(),
            token: data && data.token ? data.token : previous.token || '',
          });
        }
        watchSession();
        pushRefreshToken();
        emitStatus();
        return data;
      })
      .catch(function (err) {
        state.busy = false;
        state.lastError = (err && err.message) || String(err);
        throw err;
      });
  }

  /* Délier : supprime le lien côté bot. Le compte Deblock reste intact. */
  function unlinkAccount() {
    state.busy = true;
    return getDiscordCode()
      .then(function (code) {
        return relayJson('/casino/unlink', { code: code });
      })
      .then(function () {
        state.busy = false;
        state.linked = false;
        storageSet(null);
        emitStatus();
        return true;
      })
      .catch(function (err) {
        state.busy = false;
        state.lastError = (err && err.message) || String(err);
        throw err;
      });
  }

  function isLinked() {
    return !!state.linked;
  }

  /* --- synchro du jeton de session avec le bot ---
   * Le site tourne avec sa propre session Supabase et la renouvelle tout
   * seul. A chaque renouvellement, le bot doit recevoir le nouveau jeton :
   * sinon sa copie est périmée, Supabase refuse le rafraîchissement et
   * toute la session est révoquée (il faut se reconnecter). */
  var watchStarted = false;
  function watchSession() {
    if (watchStarted) return;
    var d = window.Deblock;
    if (!d || !d.getClient) return;
    var client = d.getClient();
    if (!client || !client.auth || !client.auth.onAuthStateChange) return;
    watchStarted = true;
    client.auth.onAuthStateChange(function (event, session) {
      if (!session || !session.refresh_token) return;
      if (event !== 'TOKEN_REFRESHED' && event !== 'SIGNED_IN') return;
      pushRefreshToken(session.refresh_token);
    });
  }
  function pushRefreshToken(refreshToken) {
    var saved = storageGet();
    if (!saved || !saved.token) return;
    var send = function (rt) {
      if (!rt) return;
      relayJson('/casino/link/refresh', { token: saved.token, refreshToken: rt })
        .catch(function (e) { console.warn('[LuxeDiscord] synchro du jeton :', e.message); });
    };
    if (refreshToken) { send(refreshToken); return; }
    var d = window.Deblock;
    if (d && d.getSession) {
      d.getSession().then(function (session) {
        if (session && session.refresh_token) send(session.refresh_token);
      });
    }
  }

  function onStatusChange(cb) {
    statusListeners.push(cb);
    setTimeout(function () { try { cb(state); } catch (e) {} }, 0);
    return function () {
      statusListeners = statusListeners.filter(function (f) { return f !== cb; });
    };
  }

  /* --- écran de connexion affiché dès l'ouverture dans Discord --- */
  function ensureLoginOverlay() {
    if (document.getElementById('luxe-discord-login')) return;
    var style = document.createElement('style');
    style.id = 'luxe-discord-login-style';
    style.textContent = '#luxe-discord-login{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px;background:radial-gradient(circle at 50% 30%,#1d1830 0%,#0d0b16 70%);color:#f1e9d2;font-family:system-ui,sans-serif;text-align:center}#luxe-discord-login .box{max-width:420px;width:100%;background:rgba(255,255,255,.06);border:1px solid rgba(212,175,55,.5);border-radius:20px;padding:28px 22px;box-shadow:0 20px 60px rgba(0,0,0,.5)}#luxe-discord-login h1{font-size:24px;margin:0 0 8px;color:#f3d67b}#luxe-discord-login p{font-size:14px;line-height:1.5;color:#cbbf9e;margin:0 0 18px}#luxe-discord-login .status{font-size:13px;min-height:20px;margin:14px 0 0;color:#9db4ff}#luxe-link-btn{display:block;width:100%;min-height:52px;border:0;border-radius:12px;background:linear-gradient(135deg,#f7e6a9,#d4af37);color:#1a1405;font-size:16px;font-weight:700;cursor:pointer}#luxe-link-btn:disabled{opacity:.6}#luxe-skip-btn{display:block;width:100%;min-height:44px;margin-top:10px;border:1px solid rgba(255,255,255,.25);border-radius:12px;background:transparent;color:#d8cfae;font-size:14px;cursor:pointer}#luxe-account-btn{display:none;width:100%;min-height:44px;margin-top:10px;border:1px solid rgba(212,175,55,.55);border-radius:12px;background:transparent;color:#f3d67b;font-size:14px;font-weight:600;cursor:pointer}#luxe-discord-login .err{color:#ff9a9a}';
    document.head.appendChild(style);
    var overlay = document.createElement('div');
    overlay.id = 'luxe-discord-login';
    overlay.innerHTML = '<div class="box"><h1>🎰 Luxe Royale</h1>' +
      '<p>Connectez-vous avec Discord : la fenêtre officielle Discord s’ouvrira pour autoriser le jeu. Si un compte Deblock est déjà lié à votre Discord, votre solde et vos statistiques sont restaurés.</p>' +
      '<button id="luxe-link-btn" type="button">Se connecter avec Discord</button>' +
      '<button id="luxe-account-btn" type="button">Lier mon compte Deblock</button>' +
      '<button id="luxe-skip-btn" type="button">Jouer sans liaison</button>' +
      '<p class="status" id="luxe-login-status">Vérification de la liaison…</p>' +
      '<p class="status" style="opacity:.5;font-size:11px">version ' + BUILD + '</p></div>';
    document.body.appendChild(overlay);
    var btn = overlay.querySelector('#luxe-link-btn');
    var acct = overlay.querySelector('#luxe-account-btn');
    var skip = overlay.querySelector('#luxe-skip-btn');
    var status = overlay.querySelector('#luxe-login-status');
    if (acct) acct.style.display = 'none';
    if (acct) acct.addEventListener('click', function () {
      hideLoginOverlay();
      window.location.hash = '#account';
    });
    btn.addEventListener('click', function () {
      btn.disabled = true;
      status.textContent = 'Connexion à Discord…';
      autoLogin(true).then(function (ok) {
        if (ok) hideLoginOverlay();
        else {
          btn.disabled = false;
          status.className = 'status err';
          status.textContent = state.linked
            ? 'Compte lié, mais la session n’a pas pu être ouverte.'
            : (state.lastError || 'Aucun compte Deblock lié. Liez-le d’abord dans Mon compte.');
        }
      });
    });
    skip.addEventListener('click', function () { hideLoginOverlay(); });
    paintOverlay(status, btn);
  }
  function paintOverlay(status) {
    if (!status) status = document.getElementById('luxe-login-status');
    if (!status) return;
    if (state.busy) { status.className = 'status'; status.textContent = state.stepText || 'Connexion à Discord…'; return; }
    if (state.linked) { status.textContent = 'Compte Deblock relié.'; return; }
    var acctBtn = document.getElementById('luxe-account-btn');
    if (acctBtn) acctBtn.style.display = state.lastError ? 'block' : 'none';
    if (state.lastError) {
      status.className = 'status err';
      status.textContent = state.lastError;
    } else {
      status.textContent = 'Aucun compte Deblock lié : liez-le dans Mon compte, ou jouez sans liaison.';
    }
  }
  function hideLoginOverlay() {
    var o = document.getElementById('luxe-discord-login');
    if (o) o.remove();
  }
  function hideLoginOverlayIfLinked() {
    if (state.linked) hideLoginOverlay();
  }
  function maybeShowLogin() {
    if (!state.inDiscord) return;
    ensureLoginOverlay();
    if (state.linked) { hideLoginOverlay(); return; }
    /* Session Deblock déjà ouverte dans cet onglet (elle est gardée d'une
     * ouverture à l'autre) : inutile de redemander une connexion. */
    var d = window.Deblock;
    if (d && d.ready) {
      d.ready().then(function () {
        if (!d.getUser || !d.getUser()) return;
        state.linked = true;
        watchSession();
        hideLoginOverlay();
        emitStatus();
      });
    }
  }

  function showEarlyOverlay() {
    if (!isDiscordHost()) return;
    if (!document.body) return;
    state.inDiscord = true;
    state.lastError = '';
    ensureLoginOverlay();
  }

  window.LuxeDiscord = {
    init: initSdk,
    state: state,
    linkAccount: linkAccount,
    unlinkAccount: unlinkAccount,
    isLinked: isLinked,
    autoLogin: autoLogin,
    hideLoginOverlay: hideLoginOverlay,
    showLoginOverlay: function () { maybeShowLogin(); },
    onStatusChange: onStatusChange,
    getUser: function () { return state.user; },
    /* compatibilité Deblock : profil Discord lié côté Supabase */
    deblockProfile: function () {
      var api = window.DeblockDiscord;
      if (!api) return null;
      var identity = api.getIdentity();
      return identity ? api.getProfile(identity) : null;
    },
  };

  /*
   * Écran immédiat : sur l'hôte Discord, on affiche l'écran dès le départ,
   * avant même que la poignée de main SDK réponde. Si `ready()` bloque ou
   * échoue, l'écran reste visible avec le message d'erreur.
   * Sur le site classique (deblock-casino.vercel.app), aucun écran.
   */
  showEarlyOverlay();

  /* Démarrage : ne bloque jamais le chargement du jeu classique. */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { showEarlyOverlay(); initSdk(); });
  } else {
    /* showEarlyOverlay() déjà tenté ; les scripts sont en fin de body. */
    initSdk();
  }
})();
