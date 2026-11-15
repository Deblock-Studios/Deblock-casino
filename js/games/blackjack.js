/* =========================================================================
   BLACKJACK — règles classiques, 6 jeux, banque sur 17, blackjack 3:2
   ========================================================================= */
(function () {
  'use strict';
  var C = window.Casino;
  var el = C.el, fmt = C.fmt;

  var SUITS = [
    { sym: '♠', color: 'black' }, { sym: '♥', color: 'red' },
    { sym: '♦', color: 'red' }, { sym: '♣', color: 'black' }
  ];
  var RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

  function buildShoe() {
    var shoe = [];
    for (var d = 0; d < 6; d++) {
      for (var s = 0; s < SUITS.length; s++) {
        for (var r = 0; r < RANKS.length; r++) {
          shoe.push({ rank: RANKS[r], suit: SUITS[s].sym, color: SUITS[s].color });
        }
      }
    }
    return C.shuffle(shoe);
  }

  function cardPoints(card) {
    if (card.rank === 'A') return 11;
    if (card.rank === 'J' || card.rank === 'Q' || card.rank === 'K') return 10;
    return Number(card.rank);
  }
  function rankKey(card) {
    if (card.rank === 'J' || card.rank === 'Q' || card.rank === 'K') return '10';
    return card.rank;
  }

  function handTotal(cards) {
    var total = 0, aces = 0;
    for (var i = 0; i < cards.length; i++) {
      if (cards[i].rank === 'A') { total += 11; aces++; }
      else total += cardPoints(cards[i]);
    }
    while (total > 21 && aces > 0) { total -= 10; aces--; }
    return total;
  }
  function isSoft(cards) {
    var total = 0, aces = 0;
    for (var i = 0; i < cards.length; i++) {
      if (cards[i].rank === 'A') { total += 11; aces++; }
      else total += cardPoints(cards[i]);
    }
    while (total > 21 && aces > 0) { total -= 10; aces--; }
    return aces > 0 && total <= 21;
  }

  function cardEl(card, hidden) {
    var node = el('div', 'pcard deal');
    if (hidden) {
      node.className += ' back';
      node.innerHTML = '<span class="pcard-back-mark">♠</span>';
      return node;
    }
    if (card.color === 'red') node.className += ' red';
    node.innerHTML =
      '<span class="pcorner tl"><b>' + card.rank + '</b><i>' + card.suit + '</i></span>' +
      '<span class="pcenter">' + card.suit + '</span>' +
      '<span class="pcorner br"><b>' + card.rank + '</b><i>' + card.suit + '</i></span>';
    return node;
  }

  C.registerGame({
    id: 'blackjack',
    name: 'Blackjack',
    icon: '♠',
    tag: '21',
    tagline: C.GAME_INFO.blackjack.tagline,
    mount: function (root) {
      root.innerHTML =
        '<div class="game-grid bj-layout">' +
          '<div class="panel table-panel bj-felt">' +
            '<div class="hand-block">' +
              '<div class="hand-head"><span class="hand-label">Banque</span><span class="hand-total" data-dealer-total></span></div>' +
              '<div class="cards-row" data-dealer></div>' +
            '</div>' +
            '<div class="table-center"><span class="table-msg" data-msg>Placez votre mise puis distribuez les cartes.</span></div>' +
            '<div class="hand-block player">' +
              '<div class="hand-head"><span class="hand-label">Vous</span><span class="hand-total" data-player-total></span></div>' +
              '<div class="hands-row" data-player></div>' +
            '</div>' +
          '</div>' +
          '<aside class="panel side-panel">' +
            '<div class="panel-title">Votre mise</div>' +
            '<div data-bet></div>' +
            '<div class="action-stack" data-actions>' +
              '<button class="btn btn-gold btn-lg" data-act="deal" type="button">Distribuer</button>' +
              '<div class="action-row">' +
                '<button class="btn btn-outline" data-act="hit" type="button">Tirer</button>' +
                '<button class="btn btn-outline" data-act="stand" type="button">Rester</button>' +
              '</div>' +
              '<div class="action-row">' +
                '<button class="btn btn-outline" data-act="double" type="button">Doubler</button>' +
                '<button class="btn btn-outline" data-act="split" type="button">Split</button>' +
              '</div>' +
              '<button class="btn btn-gold btn-lg" data-act="new" type="button">Nouvelle main</button>' +
            '</div>' +
            '<div class="info-box">' +
              '<div class="info-line"><span>Blackjack</span><b>paie 3 : 2</b></div>' +
              '<div class="info-line"><span>Banque</span><b>tire à 16, reste à 17</b></div>' +
              '<div class="info-line"><span>Jeux de cartes</span><b>6 jeux mélangés</b></div>' +
            '</div>' +
          '</aside>' +
        '</div>';

      var dealerRow = root.querySelector('[data-dealer]');
      var dealerTotal = root.querySelector('[data-dealer-total]');
      var playerRow = root.querySelector('[data-player]');
      var playerTotal = root.querySelector('[data-player-total]');
      var msg = root.querySelector('[data-msg]');
      var actions = root.querySelector('[data-actions]');

      var shoe = buildShoe();
      var round = null;
      var busy = false;

      var betCtrl = C.betControl(root.querySelector('[data-bet]'), {
        min: 10, step: 10, value: 100,
        chips: [100, 500, 1000, 2500],
        label: 'Mise de départ'
      });

      function btn(act) { return actions.querySelector('[data-act="' + act + '"]'); }

      function setPhase(phase) {
        var map = {
          idle: ['deal'],
          player: ['hit', 'stand', 'double', 'split'],
          dealer: [],
          settled: ['new']
        };
        actions.querySelectorAll('button').forEach(function (b) {
          b.classList.toggle('hidden', map[phase].indexOf(b.dataset.act) === -1);
        });
        if (phase === 'player') {
          var h = currentHand();
          var canDouble = h && h.cards.length === 2 && !h.doubled && C.state.balance >= h.bet;
          var canSplit = h && h.cards.length === 2 && round.hands.length < 2 &&
            rankKey(h.cards[0]) === rankKey(h.cards[1]) && C.state.balance >= h.bet;
          btn('double').disabled = !canDouble;
          btn('split').disabled = !canSplit;
        }
        betCtrl.setEnabled(phase === 'idle' || phase === 'settled');
        if (phase === 'idle') btn('deal').disabled = C.state.balance < 10;
      }

      function currentHand() {
        if (!round) return null;
        return round.hands[round.activeIdx] || null;
      }

      function renderDealer() {
        dealerRow.innerHTML = '';
        dealerTotal.textContent = '';
        if (!round) return;
        round.dealer.forEach(function (card, i) {
          dealerRow.appendChild(cardEl(card, round.hidden && i === 1));
        });
        if (round.hidden) {
          dealerTotal.textContent = round.dealer.length ? handTotal([round.dealer[0]]) + ' + ?' : '';
        } else {
          dealerTotal.textContent = round.dealer.length ? handTotal(round.dealer) + (isSoft(round.dealer) ? ' · souple' : '') : '';
        }
      }

      function handBlockNode(hand, idx) {
        var wrap = el('div', 'hand' + (idx === round.activeIdx && round.phase === 'player' ? ' active' : '') +
          (hand.result === 'win' ? ' won' : hand.result === 'lose' ? ' lost' : hand.result === 'push' ? ' push' : ''));
        var row = el('div', 'cards-row');
        hand.cards.forEach(function (card) { row.appendChild(cardEl(card, false)); });
        wrap.appendChild(row);
        var label = el('div', 'hand-foot');
        var total = handTotal(hand.cards);
        label.innerHTML = '<b>' + total + '</b>' +
          (isSoft(hand.cards) && total <= 21 ? ' <span class="soft">souple</span>' : '') +
          (total > 21 ? ' <span class="bust">bust</span>' : '') +
          (hand.doubled ? ' <span class="tag">doublé</span>' : '') +
          (hand.blackjack ? ' <span class="tag gold">blackjack</span>' : '') +
          '<span class="hand-bet">' + fmt(hand.bet) + '</span>';
        wrap.appendChild(label);
        return wrap;
      }

      function renderPlayer() {
        playerRow.innerHTML = '';
        if (!round) {
          playerRow.appendChild(el('div', 'empty-hand', 'Aucune carte en jeu'));
          playerTotal.textContent = '';
          return;
        }
        round.hands.forEach(function (hand, idx) {
          playerRow.appendChild(handBlockNode(hand, idx));
        });
        var h = currentHand();
        if (round.phase === 'player' && h) {
          var t = handTotal(h.cards);
          playerTotal.textContent = t + (isSoft(h.cards) ? ' · souple' : '');
        } else {
          playerTotal.textContent = '';
        }
      }

      function render() {
        renderDealer();
        renderPlayer();
        setPhase(round ? round.phase : 'idle');
      }

      function say(text, cls) {
        msg.textContent = text;
        msg.className = 'table-msg' + (cls ? ' ' + cls : '');
      }

      function hand(i) { return round.hands[i]; }

      function draw() {
        if (shoe.length < 20) shoe = buildShoe();
        return shoe.pop();
      }

      /* ---------------------------------------------------------- mains */
      function deal() {
        if (busy) return;
        var bet = betCtrl.getValue();
        if (bet < 10) { C.toast('Mise minimale : 10 crédits', 'info'); C.sound.error(); return; }
        if (!C.startBet(bet)) { C.toast('Solde insuffisant pour cette mise', 'info'); C.sound.error(); return; }

        round = {
          hands: [{ cards: [], bet: bet, done: false, doubled: false, split: false, blackjack: false, result: null }],
          dealer: [], activeIdx: 0, hidden: true, phase: 'player', staked: bet
        };
        busy = true;

        var seq = [
          function () { round.hands[0].cards.push(draw()); C.sound.card(); render(); },
          function () { round.dealer.push(draw()); C.sound.card(); render(); },
          function () { round.hands[0].cards.push(draw()); C.sound.card(); render(); },
          function () { round.dealer.push(draw()); C.sound.card(); render(); }
        ];
        seq.forEach(function (fn, i) { setTimeout(fn, 120 + i * 260); });

        setTimeout(function () {
          var p = hand(0);
          p.blackjack = handTotal(p.cards) === 21;
          var dealerBJ = handTotal(round.dealer) === 21;
          if (p.blackjack || dealerBJ) {
            round.hidden = false;
            render();
            if (p.blackjack && dealerBJ) {
              finishSingle(p, 'push', 'Double blackjack : égalité.');
            } else if (p.blackjack) {
              finishSingle(p, 'blackjack', 'Blackjack ! Vous êtes payé 3 : 2.');
            } else {
              finishSingle(p, 'lose', 'La banque a un blackjack.');
            }
            return;
          }
          busy = false;
          say('À vous de jouer : tirez, restez, doublez ou splitez.');
          render();
        }, 120 + 4 * 260);
      }

      function finishSingle(hnd, kind, text) {
        var payout = 0;
        if (kind === 'blackjack') { hnd.result = 'win'; payout = C.round(hnd.bet * 2.5); }
        else if (kind === 'push') { hnd.result = 'push'; payout = hnd.bet; }
        else { hnd.result = 'lose'; payout = 0; }

        round.phase = 'settled';
        round.hidden = false;
        busy = false;
        render();
        say(text, payout > hnd.bet ? 'win' : payout === hnd.bet ? '' : 'lose');
        C.settle({
          game: 'blackjack',
          bet: round.staked,
          payout: payout,
          detail: 'Blackjack · ' + handTotal(hnd.cards) + ' vs ' + handTotal(round.dealer)
        });
      }

      function hit() {
        if (busy || !round || round.phase !== 'player') return;
        var h = currentHand();
        if (!h) return;
        h.cards.push(draw());
        C.sound.card();
        var t = handTotal(h.cards);
        if (t > 21) {
          h.done = true;
          render();
          say('Bust à ' + t + '. La main est perdue.', 'lose');
          setTimeout(nextHand, 650);
        } else if (t === 21) {
          render();
          setTimeout(stand, 400);
        } else {
          render();
        }
      }

      function stand() {
        if (busy || !round || round.phase !== 'player') return;
        var h = currentHand();
        if (!h) return;
        h.done = true;
        nextHand();
      }

      function double() {
        if (busy || !round || round.phase !== 'player') return;
        var h = currentHand();
        if (!h || h.cards.length !== 2) return;
        if (!C.startBet(h.bet)) { C.toast('Solde insuffisant pour doubler', 'info'); C.sound.error(); return; }
        round.staked = C.round(round.staked + h.bet);
        h.bet = C.round(h.bet * 2);
        h.doubled = true;
        h.cards.push(draw());
        C.sound.chip();
        C.sound.card();
        h.done = true;
        render();
        if (handTotal(h.cards) > 21) say('Bust à ' + handTotal(h.cards) + ' après le double.', 'lose');
        else say('Carte doublée : ' + handTotal(h.cards) + '.');
        setTimeout(nextHand, 700);
      }

      function split() {
        if (busy || !round || round.phase !== 'player') return;
        var h = currentHand();
        if (!h || h.cards.length !== 2 || round.hands.length >= 2) return;
        if (rankKey(h.cards[0]) !== rankKey(h.cards[1])) return;
        if (!C.startBet(h.bet)) { C.toast('Solde insuffisant pour spliter', 'info'); C.sound.error(); return; }

        round.staked = C.round(round.staked + h.bet);
        var moved = h.cards.pop();
        var second = {
          cards: [moved], bet: h.bet, done: false, doubled: false, split: true, blackjack: false, result: null
        };
        h.split = true;
        h.blackjack = false;
        round.hands.splice(round.activeIdx + 1, 0, second);
        h.cards.push(draw());
        second.cards.push(draw());
        C.sound.card();
        render();
        say('Main splittée. Jouez la première main.');
        if (handTotal(h.cards) === 21) setTimeout(stand, 450);
      }

      function nextHand() {
        if (!round) return;
        var idx = round.activeIdx;
        round.hands[idx].done = true;
        var nxt = idx + 1;
        while (nxt < round.hands.length && round.hands[nxt].done) nxt++;
        if (nxt < round.hands.length) {
          round.activeIdx = nxt;
          render();
          say('Deuxième main : à vous.');
          if (handTotal(round.hands[nxt].cards) === 21) setTimeout(stand, 500);
        } else {
          dealerPlay();
        }
      }

      function dealerPlay() {
        round.phase = 'dealer';
        round.hidden = false;
        busy = true;
        render();
        say('La banque joue…');

        function step() {
          var total = handTotal(round.dealer);
          if (total < 17) {
            round.dealer.push(draw());
            C.sound.card();
            render();
            setTimeout(step, 620);
          } else {
            setTimeout(resolveRound, 550);
          }
        }
        setTimeout(step, 650);
      }

      function resolveRound() {
        var dTotal = handTotal(round.dealer);
        var payout = 0;
        var results = [];

        round.hands.forEach(function (h, i) {
          var pTotal = handTotal(h.cards);
          var kind, gain;
          if (pTotal > 21) { kind = 'lose'; gain = 0; }
          else if (h.blackjack) { kind = 'win'; gain = C.round(h.bet * 2.5); }
          else if (dTotal > 21) { kind = 'win'; gain = C.round(h.bet * 2); }
          else if (pTotal > dTotal) { kind = 'win'; gain = C.round(h.bet * 2); }
          else if (pTotal < dTotal) { kind = 'lose'; gain = 0; }
          else { kind = 'push'; gain = h.bet; }
          h.result = kind;
          payout = C.round(payout + gain);
          results.push((round.hands.length > 1 ? 'Main ' + (i + 1) + ' ' : '') + pTotal + ' vs ' + dTotal);
        });

        round.phase = 'settled';
        busy = false;
        render();

        var net = C.round(payout - round.staked);
        if (net > 0) say('Victoire ! Vous récupérez ' + fmt(payout) + ' crédits.', 'win');
        else if (net < 0) say('La banque l’emporte (' + dTotal + ').', 'lose');
        else say('Égalité : mise remboursée.');

        C.settle({
          game: 'blackjack',
          bet: round.staked,
          payout: payout,
          detail: results.join(' / ')
        });
      }

      function newRound() {
        round = null;
        busy = false;
        say('Nouvelle main. Placez votre mise.');
        render();
      }

      actions.addEventListener('click', function (e) {
        var b = e.target.closest('button');
        if (!b || b.disabled) return;
        C.sound.click();
        var act = b.dataset.act;
        if (act === 'deal') deal();
        else if (act === 'hit') hit();
        else if (act === 'stand') stand();
        else if (act === 'double') double();
        else if (act === 'split') split();
        else if (act === 'new') newRound();
      });

      C.subscribe(function () { if (!round) setPhase('idle'); });

      round = null;
      render();
    }
  });
})();
