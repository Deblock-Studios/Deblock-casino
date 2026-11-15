/* =========================================================================
   LUXE ROYALE — coquille de l'application : navigation, solde, vues annexes
   ========================================================================= */
(function () {
  'use strict';

  var C = window.Casino;
  var el = C.el;
  var fmt = C.fmt;

  var ORDER = ['blackjack', 'roulette', 'slots', 'poker', 'baccarat', 'dice', 'crash', 'mines'];
  var INVEST = ['market'];
  var ACCOUNT = ['account'];
  var ALL = ORDER.concat(INVEST, ACCOUNT);
  var EXTRA = {
    stats: { name: 'Statistiques', icon: '📊', tagline: 'Votre performance, jeu par jeu.' },
    leaderboard: { name: 'Classement', icon: '🏆', tagline: 'Les 10 meilleurs gains réalisés sur cet appareil.' },
    history: { name: 'Historique', icon: '🧾', tagline: 'Les 120 dernières parties jouées.' }
  };

  var games = C.getGames();
  var viewsHost = document.getElementById('views');
  var nav = document.getElementById('nav');
  var sidebar = document.getElementById('sidebar');
  var overlay = document.getElementById('overlay');
  var viewTitle = document.getElementById('viewTitle');
  var balanceValue = document.getElementById('balanceValue');
  var claimBtn = document.getElementById('claimBtn');
  var soundBtn = document.getElementById('soundBtn');

  var sections = {};
  var navItems = {};
  var refreshers = {};
  var current = null;

  /* ---------------------------------------------------------------- nav */
  function navItem(id, label, icon, tag) {
    var b = el('button', 'nav-item');
    b.type = 'button';
    b.dataset.view = id;
    b.innerHTML =
      '<span class="nav-icon">' + icon + '</span>' +
      '<span class="nav-text">' + label + '</span>' +
      '<span class="nav-tag">' + (tag || '') + '</span>';
    b.addEventListener('click', function () { C.sound.click(); show(id); });
    navItems[id] = b;
    return b;
  }

  var groupGames = el('div', 'nav-group');
  groupGames.appendChild(el('span', 'nav-group-label', 'Jeux'));
  ORDER.forEach(function (id) {
    var g = games[id];
    if (!g) return;
    var info = C.GAME_INFO[id] || { name: id, icon: '•' };
    groupGames.appendChild(navItem(id, g.name || info.name, g.icon || info.icon, g.tag || ''));
  });

  var groupInvest = el('div', 'nav-group');
  groupInvest.appendChild(el('span', 'nav-group-label', 'Investissement'));
  INVEST.forEach(function (id) {
    var g = games[id];
    if (!g) return;
    groupInvest.appendChild(navItem(id, g.name, g.icon, g.tag || ''));
  });

  var groupAccount = el('div', 'nav-group');
  groupAccount.appendChild(el('span', 'nav-group-label', 'Mon compte'));
  ACCOUNT.forEach(function (id) {
    var g = games[id];
    if (!g) return;
    groupAccount.appendChild(navItem(id, g.name, g.icon, g.tag || ''));
  });
  Object.keys(EXTRA).forEach(function (id) {
    groupAccount.appendChild(navItem(id, EXTRA[id].name, EXTRA[id].icon, ''));
  });

  nav.appendChild(groupGames);
  nav.appendChild(groupInvest);
  nav.appendChild(groupAccount);

  /* -------------------------------------------------------------- vues */
  function makeSection(id, info) {
    var sec = el('section', 'view');
    sec.dataset.view = id;
    sec.innerHTML =
      '<div class="view-head">' +
        '<div>' +
          '<h2>' + info.name + '</h2>' +
          '<p>' + info.tagline + '</p>' +
        '</div>' +
        '<div class="view-head-icon">' + info.icon + '</div>' +
      '</div>' +
      '<div class="view-body"></div>';
    viewsHost.appendChild(sec);
    sections[id] = sec;
    return sec.querySelector('.view-body');
  }

  ALL.forEach(function (id) {
    var g = games[id];
    if (!g) return;
    var meta = C.GAME_INFO[id] || { name: g.name, tagline: g.tagline, icon: g.icon };
    var info = {
      name: g.name || meta.name,
      tagline: g.tagline || meta.tagline,
      icon: g.icon || meta.icon
    };
    var body = makeSection(id, info);
    try {
      g.mount(body);
    } catch (err) {
      console.error('Montage du jeu ' + id + ' impossible', err);
      body.innerHTML = '<div class="panel"><p class="muted">Ce jeu n’a pas pu être chargé.</p></div>';
    }
  });

  Object.keys(EXTRA).forEach(function (id) {
    var body = makeSection(id, EXTRA[id]);
    var render = id === 'stats' ? renderStats : id === 'leaderboard' ? renderLeaderboard : renderHistory;
    refreshers[id] = function () {
      body.innerHTML = '';
      body.appendChild(render());
    };
  });

  function show(id) {
    if (!sections[id]) id = ALL[0];
    current = id;
    Object.keys(sections).forEach(function (k) {
      sections[k].classList.toggle('active', k === id);
    });
    Object.keys(navItems).forEach(function (k) {
      navItems[k].classList.toggle('active', k === id);
    });
    var info = C.GAME_INFO[id] || EXTRA[id] || { name: id };
    viewTitle.textContent = (games[id] && games[id].name) || info.name;
    document.title = viewTitle.textContent + ' — Luxe Royale';
    if (refreshers[id]) refreshers[id]();
    if (history.replaceState) history.replaceState(null, '', '#' + id);
    else window.location.hash = id;
    closeDrawer();
  }

  window.addEventListener('hashchange', function () {
    var id = window.location.hash.replace('#', '');
    if (id && id !== current) show(id);
  });

  /* ------------------------------------------------------------ topbar */
  C.subscribe(function (s) {
    balanceValue.textContent = fmt(s.balance);
    balanceValue.classList.toggle('low', s.balance < 100);
  });

  var claimTimer = null;
  function paintClaim() {
    var remaining = C.claimStatus();
    if (remaining > 0) {
      claimBtn.disabled = true;
      claimBtn.textContent = '⏳ ' + Math.ceil(remaining / 1000) + 's';
      if (!claimTimer) {
        claimTimer = setInterval(function () {
          var r = C.claimStatus();
          if (r <= 0) {
            clearInterval(claimTimer);
            claimTimer = null;
            claimBtn.disabled = false;
            claimBtn.textContent = '+ ' + fmt(C.CLAIM_AMOUNT);
          } else {
            claimBtn.textContent = '⏳ ' + Math.ceil(r / 1000) + 's';
          }
        }, 500);
      }
    } else {
      claimBtn.disabled = false;
      claimBtn.textContent = '+ ' + fmt(C.CLAIM_AMOUNT);
      if (claimTimer) { clearInterval(claimTimer); claimTimer = null; }
    }
  }

  claimBtn.addEventListener('click', function () {
    var res = C.claimCredits();
    if (!res.ok) {
      C.sound.error();
      C.toast('Crédits déjà récupérés. Réessayez dans ' + Math.ceil(res.remaining / 1000) + ' s.', 'info');
    }
    paintClaim();
  });
  paintClaim();
  setInterval(paintClaim, 1000);

  function paintSound() {
    var on = C.state.settings.sound;
    soundBtn.textContent = on ? '🔊 Sons activés' : '🔇 Sons coupés';
    soundBtn.classList.toggle('is-off', !on);
  }
  soundBtn.addEventListener('click', function () {
    C.state.settings.sound = !C.state.settings.sound;
    C.save();
    paintSound();
    if (C.state.settings.sound) { C.sound.click(); C.toast('Sons activés', 'info'); }
    else C.toast('Sons coupés', 'info');
  });
  paintSound();
  C.subscribe(paintSound);

  document.getElementById('resetBtn').addEventListener('click', function () {
    C.sound.click();
    C.resetProgress();
  });

  /* ------------------------------------------------------------ drawer */
  function openDrawer() {
    sidebar.classList.add('open');
    overlay.classList.add('show');
  }
  function closeDrawer() {
    sidebar.classList.remove('open');
    overlay.classList.remove('show');
  }
  document.getElementById('menuBtn').addEventListener('click', function () {
    C.sound.click();
    if (sidebar.classList.contains('open')) closeDrawer(); else openDrawer();
  });
  overlay.addEventListener('click', closeDrawer);

  /* ------------------------------------------------- vues annexes */
  function statCard(label, value, cls) {
    return '<div class="stat ' + (cls || '') + '">' +
      '<span class="stat-label">' + label + '</span>' +
      '<span class="stat-value">' + value + '</span>' +
    '</div>';
  }

  function renderStats() {
    var s = C.state.stats;
    var wrap = el('div', 'stack');
    var net = C.round(s.returned - s.wagered);
    var winRate = s.games ? Math.round((s.wins / s.games) * 100) : 0;
    var rtp = s.wagered ? Math.round((s.returned / s.wagered) * 100) : 0;

    var grid = el('div', 'panel');
    grid.innerHTML =
      '<div class="panel-title">Vue d’ensemble</div>' +
      '<div class="stat-grid">' +
        statCard('Parties jouées', fmt(s.games)) +
        statCard('Victoires', fmt(s.wins), 'good') +
        statCard('Défaites', fmt(s.losses), 'bad') +
        statCard('Égalités', fmt(s.pushes)) +
        statCard('Taux de victoire', winRate + ' %') +
        statCard('Total misé', fmt(s.wagered)) +
        statCard('Total récupéré', fmt(s.returned)) +
        statCard('Résultat net', (net >= 0 ? '+' : '') + fmt(net), net >= 0 ? 'good' : 'bad') +
        statCard('Meilleur gain', '+' + fmt(s.bestWin), 'good') +
        statCard('Plus grosse perte', fmt(s.worstLoss), 'bad') +
        statCard('Retour au joueur', rtp + ' %') +
        statCard('Crédits récupérés', fmt(s.claimed)) +
      '</div>';
    wrap.appendChild(grid);

    var table = el('div', 'panel');
    var rows = Object.keys(C.GAME_INFO).map(function (id) {
      var g = s.perGame[id];
      if (!g || !g.played) return '';
      var gnet = C.round(g.returned - g.wagered);
      return '<tr>' +
        '<td>' + C.GAME_INFO[id].icon + ' ' + C.GAME_INFO[id].name + '</td>' +
        '<td>' + fmt(g.played) + '</td>' +
        '<td class="good">' + fmt(g.wins) + '</td>' +
        '<td class="bad">' + fmt(g.losses) + '</td>' +
        '<td>' + fmt(g.wagered) + '</td>' +
        '<td class="' + (gnet >= 0 ? 'good' : 'bad') + '">' + (gnet >= 0 ? '+' : '') + fmt(gnet) + '</td>' +
      '</tr>';
    }).join('');

    table.innerHTML =
      '<div class="panel-title">Détail par jeu</div>' +
      (rows
        ? '<div class="table-scroll"><table class="data-table"><thead><tr>' +
            '<th>Jeu</th><th>Parties</th><th>Gains</th><th>Pertes</th><th>Misé</th><th>Net</th>' +
          '</tr></thead><tbody>' + rows + '</tbody></table></div>'
        : '<p class="muted">Aucune partie enregistrée pour le moment. Choisissez un jeu dans le menu pour commencer.</p>');
    wrap.appendChild(table);
    return wrap;
  }

  function renderLeaderboard() {
    var wrap = el('div', 'stack');
    var board = C.state.leaderboard || [];
    var panel = el('div', 'panel');
    if (!board.length) {
      panel.innerHTML = '<div class="panel-title">Classement local</div>' +
        '<p class="muted">Aucun gain enregistré. Votre premier gain positif apparaîtra ici automatiquement.</p>';
    } else {
      panel.innerHTML =
        '<div class="panel-title">Top 10 des gains</div>' +
        '<ol class="leaderboard">' +
          board.map(function (e, i) {
            var medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : (i + 1) + '.';
            return '<li class="lb-row ' + (i === 0 ? 'lb-first' : '') + '">' +
              '<span class="lb-rank">' + medal + '</span>' +
              '<span class="lb-game">' + (C.GAME_INFO[e.game] ? C.GAME_INFO[e.game].icon + ' ' + C.GAME_INFO[e.game].name : e.game) + '</span>' +
              '<span class="lb-detail">' + (e.detail || '') + '</span>' +
              '<span class="lb-net">+' + fmt(e.net) + '</span>' +
            '</li>';
          }).join('') +
        '</ol>' +
        '<p class="muted small">Classement enregistré sur cet appareil uniquement (LocalStorage).</p>';
    }
    wrap.appendChild(panel);
    return wrap;
  }

  function renderHistory() {
    var wrap = el('div', 'stack');
    var history = C.state.history || [];
    var panel = el('div', 'panel');
    if (!history.length) {
      panel.innerHTML = '<div class="panel-title">Historique des parties</div>' +
        '<p class="muted">Aucune partie jouée pour l’instant.</p>';
    } else {
      var dateFmt = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
      panel.innerHTML =
        '<div class="panel-title">Historique des parties <span class="panel-count">' + history.length + '</span></div>' +
        '<div class="history-list">' +
          history.map(function (h) {
            var info = C.GAME_INFO[h.game] || { icon: '•', name: h.game };
            return '<div class="history-row ' + (h.net > 0 ? 'is-win' : h.net < 0 ? 'is-lose' : 'is-push') + '">' +
              '<span class="h-icon">' + info.icon + '</span>' +
              '<span class="h-main"><b>' + info.name + '</b><small>' + (h.detail || '—') + '</small></span>' +
              '<span class="h-time">' + dateFmt.format(new Date(h.time)) + '</span>' +
              '<span class="h-bet">Mise ' + fmt(h.bet) + '</span>' +
              '<span class="h-net">' + (h.net > 0 ? '+' : '') + fmt(h.net) + '</span>' +
            '</div>';
          }).join('') +
        '</div>';
    }
    wrap.appendChild(panel);
    return wrap;
  }

  /* --------------------------------------------------------- démarrage */
  var start = window.location.hash.replace('#', '');
  show(sections[start] ? start : 'blackjack');
})();
