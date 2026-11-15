/* =========================================================================
   POKER — Texas Hold'em heads-up contre un bot
   Évaluateur de 7 cartes, tours d'enchères complets (préflop → river).
   ========================================================================= */
(function () {
  'use strict';
  var C = window.Casino;
  var el = C.el, fmt = C.fmt;

  var SUITS = ['♠', '♥', '♦', '♣'];
  var RANK_LABEL = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };
  var HAND_NAMES = ['Carte haute', 'Paire', 'Deux paires', 'Brelan', 'Quinte', 'Couleur', 'Full', 'Carré', 'Quinte flush'];

  function rankLabel(r) { return RANK_LABEL[r] || String(r); }
  function isRed(s) { return s === '♥' || s === '♦'; }

  function newDeck() {
    var deck = [];
    for (var s = 0; s < SUITS.length; s++) {
      for (var r = 2; r <= 14; r++) deck.push({ r: r, s: SUITS[s], red: isRed(SUITS[s]) });
    }
    return C.shuffle(deck);
  }

  function desc(a, b) { return b - a; }

  function straightHigh(ranks) {
    var set = {};
    ranks.forEach(function (r) { set[r] = true; });
    if (set[14]) set[1] = true;
    var highs = Object.keys(set).map(Number).sort(desc);
    for (var i = 0; i < highs.length; i++) {
      var h = highs[i];
      if (h < 5) continue;
      var ok = true;
      for (var k = 0; k < 5; k++) { if (!set[h - k]) { ok = false; break; } }
      if (ok) return h;
    }
    return 0;
  }

  function evaluate7(cards) {
    var counts = {}, suits = {};
    cards.forEach(function (c) {
      counts[c.r] = (counts[c.r] || 0) + 1;
      if (!suits[c.s]) suits[c.s] = [];
      suits[c.s].push(c.r);
    });

    var allDesc = Object.keys(counts).map(Number).sort(desc);
    function kickers(exclude, n) {
      return allDesc.filter(function (r) { return exclude.indexOf(r) === -1; }).slice(0, n);
    }

    var fours = [], threes = [], twos = [];
    Object.keys(counts).forEach(function (k) {
      var r = Number(k), c = counts[k];
      if (c === 4) fours.push(r);
      else if (c === 3) threes.push(r);
      else if (c === 2) twos.push(r);
    });
    fours.sort(desc); threes.sort(desc); twos.sort(desc);

    var flushSuit = null;
    Object.keys(suits).forEach(function (s) { if (suits[s].length >= 5) flushSuit = s; });

    var sfHigh = flushSuit ? straightHigh(suits[flushSuit]) : 0;
    if (sfHigh) return { rank: 8, tb: [sfHigh], name: 'Quinte flush' };

    if (fours.length) return { rank: 7, tb: [fours[0]].concat(kickers([fours[0]], 1)), name: 'Carré' };

    if (threes.length && (threes.length > 1 || twos.length)) {
      var pairRank = threes.length > 1 ? Math.max(threes[1], twos[0] || 0) : twos[0];
      return { rank: 6, tb: [threes[0], pairRank], name: 'Full' };
    }

    if (flushSuit) return { rank: 5, tb: suits[flushSuit].slice().sort(desc).slice(0, 5), name: 'Couleur' };

    var sh = straightHigh(allDesc);
    if (sh) return { rank: 4, tb: [sh], name: 'Quinte' };

    if (threes.length) return { rank: 3, tb: [threes[0]].concat(kickers([threes[0]], 2)), name: 'Brelan' };

    if (twos.length >= 2) {
      var a = twos[0], b = twos[1];
      return { rank: 2, tb: [a, b].concat(kickers([a, b], 1)), name: 'Deux paires' };
    }
    if (twos.length === 1) return { rank: 1, tb: [twos[0]].concat(kickers([twos[0]], 3)), name: 'Paire' };

    return { rank: 0, tb: allDesc.slice(0, 5), name: 'Carte haute' };
  }

  function compareEval(a, b) {
    if (a.rank !== b.rank) return a.rank - b.rank;
    var len = Math.max(a.tb.length, b.tb.length);
    for (var i = 0; i < len; i++) {
      var x = a.tb[i] || 0, y = b.tb[i] || 0;
      if (x !== y) return x - y;
    }
    return 0;
  }

  function preflopStrength(hole) {
    var hi = Math.max(hole[0].r, hole[1].r);
    var lo = Math.min(hole[0].r, hole[1].r);
    if (hi === lo) return C.clamp(0.5 + hi / 40, 0.55, 0.9);
    var s = (hi + lo) / 28;
    if (hole[0].s === hole[1].s) s += 0.07;
    if (hi - lo === 1) s += 0.05;
    if (hi - lo === 2) s += 0.02;
    if (hi >= 13 && lo >= 10) s += 0.08;
    return C.clamp(s, 0.08, 0.95);
  }

  function postflopStrength(hole, board) {
    var ev = evaluate7(hole.concat(board));
    var base = [0.12, 0.34, 0.5, 0.63, 0.73, 0.82, 0.88, 0.94, 0.98][ev.rank];
    base += ((ev.tb[0] || 0) / 14) * 0.05;
    return C.clamp(base, 0.05, 0.99);
  }

  function cardEl(card, hidden) {
    var node = el('div', 'pcard');
    if (hidden) {
      node.className += ' back';
      node.innerHTML = '<span class="pcard-back-mark">♠</span>';
      return node;
    }
    if (card.red) node.className += ' red';
    node.innerHTML =
      '<span class="pcorner tl"><b>' + rankLabel(card.r) + '</b><i>' + card.s + '</i></span>' +
      '<span class="pcenter">' + card.s + '</span>' +
      '<span class="pcorner br"><b>' + rankLabel(card.r) + '</b><i>' + card.s + '</i></span>';
    return node;
  }

  C.registerGame({
    id: 'poker',
    name: "Texas Hold'em",
    icon: '🃏',
    tag: 'BOT',
    tagline: C.GAME_INFO.poker.tagline,
    mount: function (root) {
      root.innerHTML =
        '<div class="game-grid poker-layout">' +
          '<div class="panel poker-panel">' +
            '<div class="poker-table">' +
              '<div class="seat seat-bot">' +
                '<div class="seat-info"><span class="seat-name">Bot · Dealer</span><span class="stack" data-bstack>0</span></div>' +
                '<div class="cards-row" data-bhole></div>' +
                '<div class="seat-bet" data-bbet></div>' +
              '</div>' +
              '<div class="poker-center">' +
                '<div class="pot-pill" data-pot>Pot · 0</div>' +
                '<div class="board" data-board></div>' +
                '<div class="poker-msg" data-msg>Choisissez une mise puis lancez une main.</div>' +
              '</div>' +
              '<div class="seat seat-player">' +
                '<div class="cards-row" data-phole></div>' +
                '<div class="seat-info"><span class="seat-name">Vous</span><span class="stack" data-pstack>0</span></div>' +
                '<div class="seat-bet" data-pbet></div>' +
              '</div>' +
            '</div>' +
          '</div>' +

          '<aside class="panel poker-side">' +
            '<div class="panel-title">Mise de la main</div>' +
            '<div data-bet></div>' +
            '<button class="btn btn-gold btn-lg" data-act="new" type="button">Nouvelle main</button>' +
            '<div class="poker-actions" data-pactions>' +
              '<button class="btn btn-outline" data-pact="fold" type="button">Se coucher</button>' +
              '<button class="btn btn-outline" data-pact="call" type="button">Parole</button>' +
              '<button class="btn btn-outline" data-pact="raise" type="button">Relancer</button>' +
              '<button class="btn btn-outline" data-pact="allin" type="button">Tapis</button>' +
            '</div>' +
            '<div class="raise-box" data-raisebox>' +
              '<label class="slider-row"><span>Relance à</span><input type="range" data-raise class="range"><b data-raiselabel>—</b></label>' +
            '</div>' +
            '<div class="poker-status" data-status></div>' +
            '<div class="info-box tight">' +
              '<div class="info-line"><span>Format</span><b>Heads-up</b></div>' +
              '<div class="info-line"><span>Blinds</span><b>5 % / 10 %</b></div>' +
              '<div class="info-line"><span>Votre mise = tapis</span><b>remboursé en fin de main</b></div>' +
            '</div>' +
          '</aside>' +
        '</div>';

      var pHoleEl = root.querySelector('[data-phole]');
      var bHoleEl = root.querySelector('[data-bhole]');
      var boardEl = root.querySelector('[data-board]');
      var potEl = root.querySelector('[data-pot]');
      var pStackEl = root.querySelector('[data-pstack]');
      var bStackEl = root.querySelector('[data-bstack]');
      var pBetEl = root.querySelector('[data-pbet]');
      var bBetEl = root.querySelector('[data-bbet]');
      var msgEl = root.querySelector('[data-msg]');
      var statusEl = root.querySelector('[data-status]');
      var pActions = root.querySelector('[data-pactions]');
      var raiseBox = root.querySelector('[data-raisebox]');
      var raiseInput = root.querySelector('[data-raise]');
      var raiseLabel = root.querySelector('[data-raiselabel]');
      var newBtn = root.querySelector('[data-act="new"]');

      var S = null;
      var betCtrl = C.betControl(root.querySelector('[data-bet]'), {
        min: 50, step: 50, value: 500, chips: [200, 500, 1000, 2500], label: 'Tapis de départ'
      });

      function otherOf(who) { return who === 'p' ? 'b' : 'p'; }

      function say(txt, cls) {
        msgEl.textContent = txt;
        msgEl.className = 'poker-msg' + (cls ? ' ' + cls : '');
      }

      function renderBoard() {
        boardEl.innerHTML = '';
        for (var i = 0; i < 5; i++) {
          if (S && S.board[i]) boardEl.appendChild(cardEl(S.board[i], false));
          else boardEl.appendChild(el('div', 'pcard slot'));
        }
      }

      function renderHoles() {
        pHoleEl.innerHTML = '';
        bHoleEl.innerHTML = '';
        if (!S) return;
        S.hole.p.forEach(function (c) { pHoleEl.appendChild(cardEl(c, false)); });
        S.hole.b.forEach(function (c) { bHoleEl.appendChild(cardEl(c, !S.reveal)); });
      }

      function render() {
        if (!S) {
          potEl.textContent = 'Pot · 0';
          pStackEl.textContent = fmt(betCtrl.getValue());
          bStackEl.textContent = fmt(betCtrl.getValue());
          pBetEl.textContent = '';
          bBetEl.textContent = '';
          renderBoard();
          renderHoles();
          setActions(false);
          newBtn.disabled = false;
          betCtrl.setEnabled(true);
          return;
        }

        potEl.textContent = 'Pot · ' + fmt(S.pot);
        pStackEl.textContent = fmt(S.stacks.p);
        bStackEl.textContent = fmt(S.stacks.b);
        pBetEl.textContent = S.bets.p > 0 && !S.handOver ? 'Mise ' + fmt(S.bets.p) : '';
        bBetEl.textContent = S.bets.b > 0 && !S.handOver ? 'Mise ' + fmt(S.bets.b) : '';
        renderBoard();
        renderHoles();

        var myTurn = !S.handOver && S.toAct === 'p';
        setActions(myTurn);
        betCtrl.setEnabled(!!S.handOver);
        newBtn.disabled = !S.handOver;
        root.querySelector('.seat-bot .seat-name').textContent = 'Bot' + (S.playerDealer ? ' · Dealer' : '');
        root.querySelector('.seat-player .seat-name').textContent = 'Vous' + (!S.playerDealer ? ' · Dealer' : '');
      }

      function setActions(on) {
        pActions.querySelectorAll('button').forEach(function (b) { b.disabled = !on; });
        raiseBox.classList.toggle('hidden', !on);
        if (!on) { statusEl.textContent = S && S.handOver ? 'Main terminée.' : ''; return; }
        var toCall = C.round(Math.min(S.currentBet - S.bets.p, S.stacks.p));
        var callBtn = pActions.querySelector('[data-pact="call"]');
        callBtn.textContent = toCall > 0 ? 'Suivre ' + fmt(toCall) : 'Parole';
        var stackTotal = C.round(S.bets.p + S.stacks.p);
        var minRaise = C.round(S.currentBet + S.minRaise);
        var raiseBtn = pActions.querySelector('[data-pact="raise"]');
        var canRaise = stackTotal > minRaise && S.stacks.p > (S.currentBet - S.bets.p);
        raiseBtn.disabled = !canRaise;
        raiseInput.min = String(minRaise);
        raiseInput.max = String(stackTotal);
        raiseInput.step = '1';
        if (Number(raiseInput.value) < minRaise || Number(raiseInput.value) > stackTotal) {
          raiseInput.value = String(Math.min(stackTotal, minRaise));
        }
        raiseInput.disabled = !canRaise;
        raiseLabel.textContent = canRaise ? fmt(Number(raiseInput.value)) : '—';
        statusEl.innerHTML = 'À vous de jouer · <b>' + HAND_NAMES[evaluate7(S.hole.p.concat(S.board)).rank] + '</b>';
      }

      function contribute(who, amount) {
        amount = Math.max(0, Math.min(amount, S.stacks[who]));
        if (amount <= 0) return 0;
        S.stacks[who] = C.round(S.stacks[who] - amount);
        S.bets[who] = C.round(S.bets[who] + amount);
        S.pot = C.round(S.pot + amount);
        return amount;
      }

      function startHand() {
        if (S && !S.handOver) return;
        var stake = betCtrl.getValue();
        if (stake < 50) { C.toast('Mise minimale : 50 crédits', 'info'); C.sound.error(); return; }
        if (!C.startBet(stake)) { C.toast('Solde insuffisant', 'info'); C.sound.error(); return; }

        var bb = Math.max(4, Math.round(stake * 0.1));
        var sb = Math.max(2, Math.round(bb / 2));
        var playerDealer = Math.random() < 0.5;
        var deck = newDeck();

        S = {
          stake: stake, bb: bb, sb: sb, deck: deck, board: [], reveal: false,
          hole: { p: [], b: [] },
          stacks: { p: stake, b: stake },
          bets: { p: 0, b: 0 },
          pot: 0,
          street: 0,
          currentBet: bb,
          minRaise: bb,
          needsAction: { p: true, b: true },
          toAct: playerDealer ? 'p' : 'b',
          playerDealer: playerDealer,
          handOver: false,
          lastAction: ''
        };

        S.hole.p.push(deck.pop());
        S.hole.b.push(deck.pop());
        S.hole.p.push(deck.pop());
        S.hole.b.push(deck.pop());

        if (playerDealer) {
          contribute('p', sb);
          contribute('b', bb);
        } else {
          contribute('b', sb);
          contribute('p', bb);
        }

        S.currentBet = bb;
        S.minRaise = bb;
        S.needsAction = { p: true, b: true };

        C.sound.card();
        render();
        say('Blinds ' + sb + ' / ' + bb + (playerDealer ? ' · vous êtes dealer' : ' · le bot est dealer') + '.');

        if (S.toAct === 'b') {
          say('Le bot réfléchit…');
          botTurn();
        } else {
          say('À vous d’ouvrir les enchères.');
        }
      }

      function nextStreet() {
        if (S.handOver) return;
        S.bets = { p: 0, b: 0 };
        S.currentBet = 0;
        S.minRaise = S.bb;
        S.needsAction = { p: true, b: true };
        S.street++;

        if (S.street === 1) {
          S.board.push(S.deck.pop(), S.deck.pop(), S.deck.pop());
          say('Flop distribué.', 'street');
        } else if (S.street === 2) {
          S.board.push(S.deck.pop());
          say('Turn.', 'street');
        } else if (S.street === 3) {
          S.board.push(S.deck.pop());
          say('River.', 'street');
        } else {
          return showdown();
        }

        render();
        C.sound.card();

        if (S.stacks.p === 0 || S.stacks.b === 0) {
          return runOut();
        }

        S.toAct = S.playerDealer ? 'b' : 'p';
        render();
        if (S.toAct === 'b') botTurn();
      }

      function runOut() {
        while (S.board.length < 5) {
          if (S.board.length === 0) S.board.push(S.deck.pop(), S.deck.pop(), S.deck.pop());
          else S.board.push(S.deck.pop());
        }
        S.reveal = true;
        render();
        say('Tapis complet : les cartes restantes sont distribuées.');
        setTimeout(function () { showdown(); }, 950);
      }

      function act(who, type, totalTarget) {
        if (!S || S.handOver) return;
        if (S.toAct !== who) return;
        var toCall = C.round(S.currentBet - S.bets[who]);

        if (type === 'fold') return doFold(who);

        if (type === 'check') {
          if (toCall > 0) type = 'call';
          else {
            S.needsAction[who] = false;
            S.lastAction = (who === 'p' ? 'Vous' : 'Bot') + ' : parole';
            C.sound.click();
            return afterAction(who);
          }
        }

        if (type === 'call') {
          var pay = contribute(who, Math.min(toCall, S.stacks[who]));
          S.needsAction[who] = false;
          S.lastAction = (who === 'p' ? 'Vous' : 'Bot') + ' : ' + (toCall > 0 ? 'suit ' + fmt(pay) : 'parole');
          C.sound.chip();
          return afterAction(who);
        }

        if (type === 'raise') {
          var maxTotal = C.round(S.bets[who] + S.stacks[who]);
          var target = Math.min(totalTarget, maxTotal);
          var minTotal = C.round(S.currentBet + S.minRaise);
          if (target < minTotal && maxTotal >= minTotal) target = minTotal;
          var need = C.round(target - S.bets[who]);
          if (need <= 0) return act(who, toCall > 0 ? 'call' : 'check');
          var paid = contribute(who, Math.min(need, S.stacks[who]));
          var newBet = S.bets[who];
          var raisedTo = newBet;
          var raiseSize = C.round(newBet - S.currentBet);
          if (raiseSize > 0) {
            S.minRaise = Math.max(S.minRaise, raiseSize);
            S.currentBet = newBet;
            S.needsAction = { p: true, b: true };
          }
          S.needsAction[who] = false;
          S.lastAction = (who === 'p' ? 'Vous' : 'Bot') + (S.stacks[who] === 0 ? ' : tapis ' : ' : relance à ') + fmt(raisedTo);
          C.sound.chip();
          return afterAction(who);
        }
      }

      function afterAction(who) {
        if (!S || S.handOver) return;
        var other = otherOf(who);

        if (S.bets.p === S.bets.b && !S.needsAction.p && !S.needsAction.b) return nextStreet();

        if (S.stacks.p === 0 || S.stacks.b === 0) {
          if (S.bets.p === S.bets.b) return nextStreet();
        }

        var next = S.needsAction[other] ? other : who;
        S.toAct = next;
        render();
        if (next === 'b') botTurn();
      }

      function botTurn() {
        if (!S || S.handOver) return;
        S.toAct = 'b';
        render();
        setTimeout(function () {
          if (!S || S.handOver || S.toAct !== 'b') return;
          var toCall = C.round(S.currentBet - S.bets.b);
          var strength = S.board.length ? postflopStrength(S.hole.b, S.board) : preflopStrength(S.hole.b);
          var potOdds = toCall > 0 ? toCall / (S.pot + toCall) : 0;
          var roll = C.rand();
          var canRaise = S.stacks.b > toCall + 1;

          if (toCall > 0) {
            var threshold = potOdds * (0.9 + roll * 0.8);
            if (strength < threshold && strength < 0.58) return act('b', 'fold');
            if (strength > 0.66 && canRaise && roll < 0.5) return botRaise(strength);
            if (strength > 0.5 && canRaise && roll < 0.22) return botRaise(strength);
            return act('b', 'call');
          }

          if (strength > 0.62 && canRaise && roll < 0.6) return botRaise(strength);
          if (strength < 0.32 && canRaise && roll < 0.22) return botRaise(strength);
          return act('b', 'check');
        }, 620 + C.rand() * 620);
      }

      function botRaise(strength) {
        var maxTotal = C.round(S.bets.b + S.stacks.b);
        var target;
        if (strength > 0.88 && C.rand() < 0.45) {
          target = maxTotal;
        } else {
          var inc = Math.max(S.minRaise, Math.round(S.pot * (0.5 + C.rand() * 0.5)));
          target = C.round(S.currentBet + inc);
        }
        act('b', 'raise', target);
      }

      function doFold(who) {
        var winner = otherOf(who);
        S.stacks[winner] = C.round(S.stacks[winner] + S.pot);
        var wonPot = S.pot;
        S.pot = 0;
        S.handOver = true;
        S.reveal = true;
        if (who === 'p') {
          say('Vous vous couchez. Le bot remporte ' + fmt(wonPot) + ' crédits.', 'lose');
        } else {
          say('Le bot se couche ! Vous remportez ' + fmt(wonPot) + ' crédits.', 'win');
        }
        render();
        finishHand((who === 'b' ? 'Le bot se couche' : 'Vous vous couchez') + ' · pot ' + fmt(wonPot));
      }

      function showdown() {
        if (S.handOver) return;
        S.handOver = true;
        S.reveal = true;
        var pEval = evaluate7(S.hole.p.concat(S.board));
        var bEval = evaluate7(S.hole.b.concat(S.board));
        var cmp = compareEval(pEval, bEval);
        var pot = S.pot;

        if (cmp > 0) {
          S.stacks.p = C.round(S.stacks.p + S.pot);
          say('Vous gagnez ' + fmt(pot) + ' crédits avec : ' + pEval.name + '.', 'win');
        } else if (cmp < 0) {
          S.stacks.b = C.round(S.stacks.b + S.pot);
          say('Le bot gagne avec : ' + bEval.name + ' (vous : ' + pEval.name + ').', 'lose');
        } else {
          var half = Math.floor(S.pot / 2);
          S.stacks.p = C.round(S.stacks.p + half);
          S.stacks.b = C.round(S.stacks.b + (S.pot - half));
          say('Égalité : ' + pEval.name + '. Le pot est partagé.', '');
        }
        S.pot = 0;
        render();
        finishHand(pEval.name + ' vs ' + bEval.name + ' · pot ' + fmt(pot));
      }

      function finishHand(detail) {
        render();
        C.settle({
          game: 'poker',
          bet: S.stake,
          payout: S.stacks.p,
          detail: detail
        });
      }

      pActions.addEventListener('click', function (e) {
        var b = e.target.closest('[data-pact]');
        if (!b || b.disabled || !S || S.handOver || S.toAct !== 'p') return;
        C.sound.click();
        var actName = b.dataset.pact;
        if (actName === 'fold') act('p', 'fold');
        else if (actName === 'call') act('p', S.currentBet - S.bets.p > 0 ? 'call' : 'check');
        else if (actName === 'raise') act('p', 'raise', Number(raiseInput.value));
        else if (actName === 'allin') act('p', 'raise', S.bets.p + S.stacks.p);
        render();
      });

      raiseInput.addEventListener('input', function () {
        raiseLabel.textContent = fmt(Number(raiseInput.value));
      });

      newBtn.addEventListener('click', function () {
        C.sound.click();
        if (S && !S.handOver) return;
        startHand();
      });

      C.subscribe(function () {
        if (!S || S.handOver) newBtn.disabled = C.state.balance < 50;
      });

      render();
    }
  });
})();
