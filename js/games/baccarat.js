/* =========================================================================
   BACCARAT — punto banco aux règles classiques (8 jeux de cartes)
   Paris : Joueur (1:1), Banque (0,95:1), Égalité (8:1)
   ========================================================================= */
(function () {
  'use strict';
  var C = window.Casino;
  var el = C.el, fmt = C.fmt;

  var SUITS = ['♠', '♥', '♦', '♣'];
  var RANK_LABEL = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K' };

  function newShoe() {
    var shoe = [];
    for (var d = 0; d < 8; d++) {
      for (var s = 0; s < SUITS.length; s++) {
        for (var r = 1; r <= 13; r++) {
          shoe.push({ r: r, s: SUITS[s], red: s === 1 || s === 2 });
        }
      }
    }
    return C.shuffle(shoe);
  }

  function valueOf(card) { return card.r >= 10 ? 0 : card.r; }
  function totalOf(cards) {
    return cards.reduce(function (s, c) { return s + valueOf(c); }, 0) % 10;
  }
  function label(r) { return RANK_LABEL[r] || String(r); }

  function cardEl(card) {
    var node = el('div', 'pcard deal');
    if (card.red) node.className += ' red';
    node.innerHTML =
      '<span class="pcorner tl"><b>' + label(card.r) + '</b><i>' + card.s + '</i></span>' +
      '<span class="pcenter">' + card.s + '</span>' +
      '<span class="pcorner br"><b>' + label(card.r) + '</b><i>' + card.s + '</i></span>';
    return node;
  }

  C.registerGame({
    id: 'baccarat',
    name: 'Baccarat',
    icon: '👑',
    tag: 'P/B/T',
    tagline: C.GAME_INFO.baccarat.tagline,
    mount: function (root) {
      root.innerHTML =
        '<div class="game-grid bac-layout">' +
          '<div class="panel bac-panel">' +
            '<div class="bac-table">' +
              '<div class="bac-hand">' +
                '<div class="bac-hand-head"><span class="hand-label">Joueur</span><span class="bac-total" data-ptotal>—</span></div>' +
                '<div class="cards-row" data-pcards></div>' +
              '</div>' +
              '<div class="bac-badge" data-badge>PUNTO BANCO</div>' +
              '<div class="bac-hand">' +
                '<div class="bac-hand-head"><span class="hand-label">Banque</span><span class="bac-total" data-btotal>—</span></div>' +
                '<div class="cards-row" data-bcards></div>' +
              '</div>' +
              '<div class="bac-msg" data-msg>Placez vos jetons puis distribuez.</div>' +
            '</div>' +
          '</div>' +

          '<aside class="panel bac-side">' +
            '<div class="panel-title">Jetons</div>' +
            '<div class="chip-picker" data-chips>' +
              [10, 50, 100, 500, 1000].map(function (v, i) {
                return '<button class="pick-chip' + (i === 2 ? ' active' : '') + '" data-value="' + v + '" type="button">' + fmt(v) + '</button>';
              }).join('') +
            '</div>' +
            '<div class="bac-bets">' +
              '<button class="bac-bet player" data-bet="player" type="button">' +
                '<span class="bb-name">Joueur</span><span class="bb-odds">1 : 1</span><span class="spot-chip"></span></button>' +
              '<button class="bac-bet banker" data-bet="banker" type="button">' +
                '<span class="bb-name">Banque</span><span class="bb-odds">0,95 : 1</span><span class="spot-chip"></span></button>' +
              '<button class="bac-bet tie" data-bet="tie" type="button">' +
                '<span class="bb-name">Égalité</span><span class="bb-odds">8 : 1</span><span class="spot-chip"></span></button>' +
            '</div>' +
            '<div class="bac-toolbar">' +
              '<span>Mise : <b data-total>0</b></span>' +
              '<button class="btn btn-outline btn-sm" data-act="clear" type="button">Effacer</button>' +
            '</div>' +
            '<button class="btn btn-gold btn-lg" data-act="deal" type="button">Distribuer</button>' +
            '<div class="panel-title sub">Dernières mains</div>' +
            '<div class="bac-history" data-history><p class="muted small">Aucune main jouée.</p></div>' +
          '</aside>' +
        '</div>';

      var pCards = root.querySelector('[data-pcards]');
      var bCards = root.querySelector('[data-bcards]');
      var pTotal = root.querySelector('[data-ptotal]');
      var bTotal = root.querySelector('[data-btotal]');
      var msg = root.querySelector('[data-msg]');
      var badge = root.querySelector('[data-badge]');
      var totalEl = root.querySelector('[data-total]');
      var dealBtn = root.querySelector('[data-act="deal"]');
      var historyEl = root.querySelector('[data-history]');

      var shoe = newShoe();
      var bets = {};
      var chip = 100;
      var dealing = false;
      var history = [];

      function stakeTotal() {
        return Object.keys(bets).reduce(function (s, k) { return s + bets[k]; }, 0);
      }

      function paint() {
        root.querySelectorAll('[data-bet]').forEach(function (node) {
          var key = node.dataset.bet;
          var c = node.querySelector('.spot-chip');
          if (bets[key]) { c.textContent = fmt(bets[key]); c.classList.add('show'); }
          else { c.textContent = ''; c.classList.remove('show'); }
          node.classList.toggle('has-bet', !!bets[key]);
        });
        root.querySelectorAll('.pick-chip').forEach(function (b) {
          b.classList.toggle('active', Number(b.dataset.value) === chip);
        });
        totalEl.textContent = fmt(stakeTotal());
        dealBtn.disabled = dealing || stakeTotal() <= 0;
      }

      function addBet(key) {
        if (dealing) return;
        if (stakeTotal() + chip > C.state.balance) { C.sound.error(); C.toast('Solde insuffisant', 'info'); return; }
        bets[key] = (bets[key] || 0) + chip;
        C.sound.chip();
        paint();
      }

      function clearBets() {
        if (dealing) return;
        bets = {};
        C.sound.click();
        paint();
      }

      function pushHistory(playerTotal, bankerTotal, outcome) {
        history.unshift({ p: playerTotal, b: bankerTotal, outcome: outcome });
        if (history.length > 10) history.pop();
        historyEl.innerHTML = history.map(function (h) {
          var txt = h.outcome === 'tie' ? 'Égalité' : h.outcome === 'player' ? 'Joueur' : 'Banque';
          return '<div class="bac-hist-row"><b>' + h.p + '</b><span>' + txt + '</span><b>' + h.b + '</b></div>';
        }).join('');
      }

      function deal() {
        if (dealing) return;
        var stake = stakeTotal();
        if (stake <= 0) { C.toast('Placez au moins un jeton', 'info'); return; }
        if (!C.startBet(stake)) { C.toast('Solde insuffisant', 'info'); C.sound.error(); return; }

        dealing = true;
        paint();
        pCards.innerHTML = '';
        bCards.innerHTML = '';
        pTotal.textContent = '—';
        bTotal.textContent = '—';
        badge.textContent = 'DISTRIBUTION';
        badge.className = 'bac-badge';
        msg.textContent = 'Distribution des cartes…';
        msg.className = 'bac-msg';
        C.sound.card();

        if (shoe.length < 20) shoe = newShoe();

        var player = [shoe.pop(), shoe.pop()];
        var banker = [shoe.pop(), shoe.pop()];
        var playerThird = null;
        var pT = totalOf(player);
        var bT = totalOf(banker);
        var steps = [];

        function showP() {
          pCards.innerHTML = '';
          player.forEach(function (c) { pCards.appendChild(cardEl(c)); });
          pTotal.textContent = totalOf(player);
        }
        function showB() {
          bCards.innerHTML = '';
          banker.forEach(function (c) { bCards.appendChild(cardEl(c)); });
          bTotal.textContent = totalOf(banker);
        }

        steps.push(function () { showP(); C.sound.card(); });
        steps.push(function () { showB(); C.sound.card(); });

        if (pT < 8 && bT < 8) {
          if (pT <= 5) {
            playerThird = shoe.pop();
            player.push(playerThird);
            steps.push(function () { showP(); C.sound.card(); });
          }
          if (playerThird === null) {
            if (bT <= 5) {
              banker.push(shoe.pop());
              steps.push(function () { showB(); C.sound.card(); });
            }
          } else {
            var t = valueOf(playerThird);
            var draw = false;
            if (bT <= 2) draw = true;
            else if (bT === 3) draw = t !== 8;
            else if (bT === 4) draw = t >= 2 && t <= 7;
            else if (bT === 5) draw = t >= 4 && t <= 7;
            else if (bT === 6) draw = t === 6 || t === 7;
            if (draw) {
              banker.push(shoe.pop());
              steps.push(function () { showB(); C.sound.card(); });
            }
          }
        }

        steps.forEach(function (fn, i) { setTimeout(fn, 90 + i * 380); });

        setTimeout(function () {
          var finalP = totalOf(player);
          var finalB = totalOf(banker);
          var outcome = finalP > finalB ? 'player' : finalB > finalP ? 'banker' : 'tie';
          pTotal.textContent = finalP;
          bTotal.textContent = finalB;

          var payout = 0;
          var wins = [];
          Object.keys(bets).forEach(function (key) {
            var amount = bets[key];
            if (key === 'player' && outcome === 'player') { payout = C.round(payout + amount * 2); wins.push('Joueur'); }
            else if (key === 'banker' && outcome === 'banker') { payout = C.round(payout + amount * 1.95); wins.push('Banque'); }
            else if (key === 'tie' && outcome === 'tie') { payout = C.round(payout + amount * 9); wins.push('Égalité'); }
          });
          if (outcome === 'tie') {
            // En cas d'égalité, les paris Joueur et Banque sont remboursés.
            if (bets.player) payout = C.round(payout + bets.player);
            if (bets.banker) payout = C.round(payout + bets.banker);
          }

          badge.textContent = outcome === 'tie' ? 'ÉGALITÉ' : outcome === 'player' ? 'JOUEUR GAGNE' : 'BANQUE GAGNE';
          badge.className = 'bac-badge ' + outcome;
          msg.textContent = 'Joueur ' + finalP + ' — Banque ' + finalB + ' · ' +
            (payout > stake ? 'Vous gagnez ' + fmt(payout) + ' crédits' : payout === stake ? 'Mise remboursée' : 'Aucun gain');
          msg.className = 'bac-msg ' + (payout > stake ? 'win' : payout === stake ? '' : 'lose');

          pushHistory(finalP, finalB, outcome);
          dealing = false;
          C.settle({
            game: 'baccarat',
            bet: stake,
            payout: payout,
            detail: 'Joueur ' + finalP + ' / Banque ' + finalB + (wins.length ? ' · ' + wins.join(' + ') : '')
          });
          bets = {};
          paint();
        }, 90 + steps.length * 380 + 300);
      }

      root.addEventListener('click', function (e) {
        var pick = e.target.closest('.pick-chip');
        if (pick) {
          chip = Number(pick.dataset.value);
          C.sound.chip();
          paint();
          return;
        }
        var spot = e.target.closest('[data-bet]');
        if (spot) { C.sound.click(); addBet(spot.dataset.bet); return; }
        var act = e.target.closest('[data-act]');
        if (!act) return;
        if (act.dataset.act === 'deal') { C.sound.click(); deal(); }
        else if (act.dataset.act === 'clear') clearBets();
      });

      C.subscribe(paint);
      paint();
    }
  });
})();
