/* =========================================================================
   LUXE ROYALE — ACTIVITÉ DISCORD
   Quand le jeu tourne dans Discord, ce script :
   1. vérifie que la liaison est active (GET /casino/link/status)
   2. récupère le jeton Supabase du joueur lié et connecte le compte
      (Deblock.getClient().auth.setSession) — le solde / les stats du
      compte Discord sont alors restaurés comme une connexion normale.
   En dehors de Discord (site classique), ce script ne fait rien.

   Variables à adapter (voir README-DISCORD-CASINO.md) :
   - CLIENT_ID : l'ID de l'application Discord du bot (MultiCraft Info)
   - RELAY_BASE : l'URL publique du bot (proxy Discord compris)
   ========================================================================= */
(function () {
  'use strict';

  var CLIENT_ID = '1520060964920103013';
  var RELAY_BASE = 'https://aml-s9xx-box.taildd440a.ts.net/multi';
  var STORAGE_KEY = 'luxe_royale_discord_link_v1';

  var sdk = null;
  var state = { inDiscord: false, ready: false, user: null, links: null, busy: false };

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

  /* --- requête vers le bot (via le proxy Discord dans l'activité) --- */
  function relayFetch(path, opts) {
    var o = opts || {};
    o.headers = o.headers || {};
    o.headers['Content-Type'] = 'application/json';
    return fetch(RELAY_BASE + path, o);
  }

  /* --- 1. poignée de main SDK + identité Discord --- */
  function initSdk() {
    return import('./vendor/embedded-app-sdk.mjs')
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
        checkLinkedSession();
        return state;
      })
      .catch(function () {
        state.inDiscord = false;
        state.ready = true;
        return state;
      });
  }

  /* --- 2. si le joueur a déjà lié son compte, on le connecte --- */
  function checkLinkedSession() {
    var link = storageGet();
    if (!link || !link.token || !state.user || String(link.discordId) !== String(state.user.id)) return;
    relayFetch('/casino/link/status', {
      method: 'POST',
      body: JSON.stringify({ token: link.token }),
    })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        if (!data || !data.linked || !data.session) return;
        return applySupabaseSession(data.session, data.discordUser);
      })
      .catch(function () { /* hors ligne : le lien restera pour la prochaine fois */ });
  }

  function applySupabaseSession(session, discordUser) {
    var d = window.Deblock;
    if (!d || !d.getClient || !d.getClient()) return Promise.resolve(false);
    var client = d.getClient();
    return client.auth.setSession({
      access_token: session.access_token,
      refresh_token: session.refresh_token,
    }).then(function (res) {
      if (res.error) throw res.error;
      var link = storageGet() || {};
      link.discordId = String(state.user.id);
      link.token = link.token || '';
      link.linkedAt = link.linkedAt || Date.now();
      storageSet(link);
      state.links = { discordUser: discordUser || null };
      toast('Compte Discord lié : votre profil casino est restauré.', 'win');
      if (window.location.hash === '#account') window.location.reload();
      return true;
    }).catch(function (err) {
      toast('Liaison Discord : connexion au compte impossible (' + (err.message || err) + ').', 'error');
      return false;
    });
  }

  /* --- 3. actions exposées à la page Compte --- */
  function linkAccount(email, password) {
    if (!state.user) return Promise.reject(new Error('Ouvrez le casino depuis Discord pour lier votre compte.'));
    state.busy = true;
    return relayFetch('/casino/link', {
      method: 'POST',
      body: JSON.stringify({
        discordId: String(state.user.id),
        discordName: state.user.username || '',
        email: email,
        password: password,
      }),
    })
      .then(function (r) {
        return r.json().then(function (data) {
          if (!r.ok) throw new Error(data.error || ('HTTP ' + r.status));
          return data;
        });
      })
      .then(function (data) {
        state.busy = false;
        storageSet({ discordId: String(state.user.id), token: data.token, linkedAt: Date.now() });
        state.links = { discordUser: data.discordUser || null };
        if (data.session) return applySupabaseSession(data.session, data.discordUser);
        return data;
      })
      .catch(function (err) {
        state.busy = false;
        throw err;
      });
  }

  function unlinkAccount() {
    var link = storageGet();
    if (!link || !link.token) return Promise.resolve(false);
    return relayFetch('/casino/unlink', {
      method: 'POST',
      body: JSON.stringify({ token: link.token }),
    })
      .then(function (r) { return r.ok; })
      .catch(function () { return false; })
      .then(function (ok) {
        storageSet(null);
        state.links = null;
        return ok;
      });
  }

  function isLinked() {
    var link = storageGet();
    return !!(link && link.token && state.user && String(link.discordId) === String(state.user.id));
  }

  window.LuxeDiscord = {
    init: initSdk,
    state: state,
    linkAccount: linkAccount,
    unlinkAccount: unlinkAccount,
    isLinked: isLinked,
    getUser: function () { return state.user; },
  };

  /* Démarrage : ne bloque jamais le chargement du jeu classique. */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { initSdk(); });
  } else {
    initSdk();
  }
})();
