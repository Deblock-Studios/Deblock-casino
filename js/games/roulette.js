/* =========================================================================
   ROULETTE — roulette européenne (37 numéros)
   Paris : numéros pleins, rouge/noir, pair/impair, manque/passe,
   douzaines et colonnes.
   ========================================================================= */
(function () {
  'use strict';
  var C = window.Casino;
  var el = C.el, fmt = C.fmt;

  var WHEEL_ORDER = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
  var REDS = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36];
  var STEP = 360 / 37;

  var MULT = {
    red: 1, black: 1, even: 1, odd: 1, low: 1, high: 1,
    dozen1: 2, dozen2: 2, dozen3: 2,
    col1: 2, col2: 2, col3: 2
  };
  var LABELS = {
    red: 'Rouge', black: 'Noir', even: 'Pair', odd: 'Impair', low: '1 – 18', high: '19 – 36',
    dozen1: '1re douzaine', dozen2: '2e douzaine', dozen3: '3e douzaine',
    col1: 'Colonne 1', col2: 'Colonne 2', col3: 'Colonne 3'
  };

  function isRed(n) { return REDS.indexOf(n) !== -1; }
  function pocketColor(n) { return n === 0 ? '#0d7a3c' : isRed(n) ? '#9d1b2b' : '#17171d'; }

  function isWinner(key, n) {
    if (key.charAt(0) === 'n') return Number(key.slice(1)) === n;
    switch (key) {
      case 'red': return n !== 0 && isRed(n);
      case 'black': return n !== 0 && !isRed(n);
      case 'even': return n !== 0 && n % 2 === 0;
      case 'odd': return n !== 0 && n % 2 === 1;
      case 'low': return n >= 1 && n <= 18;
      case 'high': return n >= 19 && n <= 36;
      case 'dozen1': return n >= 1 && n <= 12;
      case 'dozen2': return n >= 13 && n <= 24;
      case 'dozen3': return n >= 25 && n <= 36;
      case 'col1': return n !== 0 && (n - 1) % 3 === 0;
      case 'col2': return n !== 0 && (n - 2) % 3 === 0;
      case 'col3': return n !== 0 && n % 3 === 0;
    }
    return false;
  }
  function multiplierFor(key) {
    if (key.charAt(0) === 'n') return 35;
    return MULT[key] || 0;
  }

  C.registerGame({
    id: 'roulette',
    name: 'Roulette',
    icon: '🎡',
    tag: 'EU',
    tagline: C.GAME_INFO.roulette.tagline,
    mount: function (root) {
      var wheelGradient = WHEEL_ORDER.map(function (n, i) {
        return pocketColor(n) + ' ' + (i * STEP) + 'deg ' + ((i + 1) * STEP) + 'deg';
      }).join(', ');

      var rows = '';
      for (var r = 0; r < 12; r++) {
        for (var c = 0; c < 3; c++) {
          var n = r * 3 + c + 1;
          rows += '<button class="rl-cell ' + (isRed(n) ? 'red' : 'black') + '" data-bet="n' + n + '" type="button">' +
            '<span class="rl-num">' + n + '</span><span class="spot-chip"></span></button>';
        }
      }

      var wheelLabels = WHEEL_ORDER.map(function (n, i) {
        return '<span class="wheel-label" style="transform:rotate(' + (i * STEP + STEP / 2) + 'deg)"><i>' + n + '</i></span>';
      }).join('');

      root.innerHTML =
        '<div class="game-grid rl-layout">' +
          '<div class="panel rl-wheel-panel">' +
            '<div class="wheel-stage">' +
              '<div class="wheel-pointer"></div>' +
              '<div class="wheel" data-wheel style="background:conic-gradient(from 0deg, ' + wheelGradient + ')">' +
                wheelLabels +
              '</div>' +
              '<div class="wheel-hub"><span data-last>—</span></div>' +
              '<div class="wheel-ball" data-ball><span></span></div>' +
            '</div>' +
            '<div class="rl-readout"><span class="rl-color" data-color></span><span data-result>Faites vos jeux</span></div>' +
            '<div class="info-box tight">' +
              '<div class="info-line"><span>Numéro plein</span><b>35 : 1</b></div>' +
              '<div class="info-line"><span>Douzaine / colonne</span><b>2 : 1</b></div>' +
              '<div class="info-line"><span>Chances simples</span><b>1 : 1</b></div>' +
            '</div>' +
          '</div>' +

          '<div class="panel rl-table-panel">' +
            '<div class="rl-toolbar">' +
              '<div class="chip-picker" data-chips>' +
                [10, 50, 100, 500, 1000].map(function (v, i) {
                  return '<button class="pick-chip' + (i === 2 ? ' active' : '') + '" data-value="' + v + '" type="button">' + fmt(v) + '</button>';
                }).join('') +
              '</div>' +
              '<div class="rl-total">Mise : <b data-total>0</b></div>' +
            '</div>' +

            '<div class="rl-table">' +
              '<div class="rl-zero-wrap">' +
                '<button class="rl-zero" data-bet="n0" type="button"><span>0</span><span class="spot-chip"></span></button>' +
              '</div>' +
              '<div class="rl-grid">' + rows + '</div>' +
            '</div>' +

            '<div class="rl-outside">' +
              '<div class="rl-row dozens">' +
                '<button class="rl-spot" data-bet="dozen1" type="button">1<sup>re</sup> douzaine<span class="spot-chip"></span></button>' +
                '<button class="rl-spot" data-bet="dozen2" type="button">2<sup>e</sup> douzaine<span class="spot-chip"></span></button>' +
                '<button class="rl-spot" data-bet="dozen3" type="button">3<sup>e</sup> douzaine<span class="spot-chip"></span></button>' +
              '</div>' +
              '<div class="rl-row evens">' +
                '<button class="rl-spot" data-bet="low" type="button">1 – 18<span class="spot-chip"></span></button>' +
                '<button class="rl-spot" data-bet="even" type="button">Pair<span class="spot-chip"></span></button>' +
                '<button class="rl-spot red-bet" data-bet="red" type="button">Rouge<span class="spot-chip"></span></button>' +
                '<button class="rl-spot black-bet" data-bet="black" type="button">Noir<span class="spot-chip"></span></button>' +
                '<button class="rl-spot" data-bet="odd" type="button">Impair<span class="spot-chip"></span></button>' +
                '<button class="rl-spot" data-bet="high" type="button">19 – 36<span class="spot-chip"></span></button>' +
              '</div>' +
              '<div class="rl-row cols">' +
                '<button class="rl-spot small" data-bet="col1" type="button">Col. 1<span class="spot-chip"></span></button>' +
                '<button class="rl-spot small" data-bet="col2" type="button">Col. 2<span class="spot-chip"></span></button>' +
                '<button class="rl-spot small" data-bet="col3" type="button">Col. 3<span class="spot-chip"></span></button>' +
              '</div>' +
            '</div>' +

            '<div class="rl-actions">' +
              '<button class="btn btn-outline btn-sm" data-act="undo" type="button">Annuler le dernier</button>' +
              '<button class="btn btn-outline btn-sm" data-act="clear" type="button">Effacer</button>' +
              '<button class="btn btn-gold btn-lg" data-act="spin" type="button">Lancer la roue</button>' +
            '</div>' +
            '<p class="hint">Cliquez sur une case pour poser un jeton. Clic droit : retirer un jeton de la case. Plusieurs paris simultanés sont autorisés.</p>' +
          '</div>' +
        '</div>';

      var wheel = root.querySelector('[data-wheel]');
      var ball = root.querySelector('[data-ball]');
      var lastEl = root.querySelector('[data-last]');
      var resultEl = root.querySelector('[data-result]');
      var colorEl = root.querySelector('[data-color]');
      var totalEl = root.querySelector('[data-total]');
      var spinBtn = root.querySelector('[data-act="spin"]');

      var bets = {};
      var order = [];
      var chip = 100;
      var spinning = false;
      var wheelRot = 0;
      var ballRot = 0;

      function totalStake() {
        return Object.keys(bets).reduce(function (s, k) { return s + bets[k]; }, 0);
      }

      function paint() {
        root.querySelectorAll('[data-bet]').forEach(function (node) {
          var key = node.dataset.bet;
          var chipEl = node.querySelector('.spot-chip');
          if (!chipEl) return;
          if (bets[key]) {
            chipEl.textContent = fmt(bets[key]);
            chipEl.classList.add('show');
          } else {
            chipEl.textContent = '';
            chipEl.classList.remove('show');
          }
          node.classList.toggle('has-bet', !!bets[key]);
        });
        totalEl.textContent = fmt(totalStake());
        spinBtn.disabled = spinning || totalStake() <= 0;
        root.querySelectorAll('.pick-chip').forEach(function (b) {
          b.classList.toggle('active', Number(b.dataset.value) === chip);
        });
      }

      function addBet(key) {
        if (spinning) return;
        var total = totalStake();
        if (total + chip > C.state.balance) {
          C.sound.error();
          C.toast('Solde insuffisant pour ce jeton', 'info');
          return;
        }
        bets[key] = (bets[key] || 0) + chip;
        order.push(key);
        C.sound.chip();
        paint();
      }

      function removeBet(key) {
        if (spinning || !bets[key]) return;
        var idx = order.lastIndexOf(key);
        if (idx !== -1) order.splice(idx, 1);
        bets[key] = C.round(bets[key] - chip);
        if (bets[key] <= 0) delete bets[key];
        C.sound.click();
        paint();
      }

      function undo() {
        if (spinning || !order.length) return;
        var key = order.pop();
        bets[key] = C.round(bets[key] - chip);
        if (bets[key] <= 0) delete bets[key];
        C.sound.click();
        paint();
      }

      function clearBets() {
        if (spinning) return;
        bets = {}; order = [];
        C.sound.click();
        paint();
      }

      function spin() {
        if (spinning) return;
        var stake = totalStake();
        if (stake <= 0) { C.toast('Placez au moins un jeton', 'info'); return; }
        if (!C.startBet(stake)) { C.toast('Solde insuffisant', 'info'); C.sound.error(); return; }

        spinning = true;
        paint();
        resultEl.textContent = 'Rien ne va plus…';
        colorEl.textContent = '';
        colorEl.className = 'rl-color';
        lastEl.textContent = '?';
        C.sound.spin();

        var result = C.randInt(37);
        var idx = WHEEL_ORDER.indexOf(result);
        var center = idx * STEP + STEP / 2;
        var currentMod = ((wheelRot % 360) + 360) % 360;
        var delta = (((-center - currentMod) % 360) + 360) % 360;
        wheelRot += 360 * 5 + delta;
        ballRot -= 360 * 9;

        wheel.style.transitionDuration = '4.4s';
        wheel.style.transform = 'rotate(' + wheelRot + 'deg)';
        ball.style.transitionDuration = '4.6s';
        ball.style.transform = 'rotate(' + ballRot + 'deg)';

        setTimeout(function () { C.sound.tick(); }, 4200);

        setTimeout(function () {
          spinning = false;
          lastEl.textContent = result;
          lastEl.className = 'hub-num ' + (result === 0 ? 'green' : isRed(result) ? 'red' : 'black');
          resultEl.textContent = result + ' · ' + (result === 0 ? 'zéro' : isRed(result) ? 'rouge' : 'noir') +
            ' · ' + (result === 0 ? 'banque' : result % 2 === 0 ? 'pair' : 'impair');
          colorEl.className = 'rl-color ' + (result === 0 ? 'green' : isRed(result) ? 'red' : 'black');

          root.querySelectorAll('[data-bet]').forEach(function (node) {
            node.classList.remove('winning', 'losing');
            if (bets[node.dataset.bet]) {
              node.classList.add(isWinner(node.dataset.bet, result) ? 'winning' : 'losing');
            }
          });

          var payout = 0;
          var winKeys = [];
          Object.keys(bets).forEach(function (key) {
            if (isWinner(key, result)) {
              payout = C.round(payout + bets[key] * (multiplierFor(key) + 1));
              winKeys.push(key.charAt(0) === 'n' ? 'n°' + key.slice(1) : LABELS[key] || key);
            }
          });

          C.settle({
            game: 'roulette',
            bet: stake,
            payout: payout,
            detail: result + ' · ' + (winKeys.length ? 'gagnant : ' + winKeys.join(', ') : 'aucun pari gagnant')
          });

          paint();
          setTimeout(clearBets, 1400);
        }, 4700);
      }

      root.addEventListener('click', function (e) {
        var pickBtn = e.target.closest('.pick-chip');
        if (pickBtn) {
          chip = Number(pickBtn.dataset.value);
          C.sound.chip();
          paint();
          return;
        }
        var spot = e.target.closest('[data-bet]');
        if (spot) { C.sound.click(); addBet(spot.dataset.bet); return; }

        var act = e.target.closest('[data-act]');
        if (!act) return;
        if (act.dataset.act === 'spin') spin();
        else if (act.dataset.act === 'undo') undo();
        else if (act.dataset.act === 'clear') clearBets();
      });

      root.addEventListener('contextmenu', function (e) {
        var spot = e.target.closest('[data-bet]');
        if (!spot) return;
        e.preventDefault();
        removeBet(spot.dataset.bet);
      });

      C.subscribe(paint);
      paint();
    }
  });
})();
