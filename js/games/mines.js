/* =========================================================================
   MINES — révélez les cases sûres, évitez les mines, encaissez à tout moment
   ========================================================================= */
(function () {
  'use strict';
  var C = window.Casino;
  var el = C.el, fmt = C.fmt;

  var SIZE = 5;
  var CELLS = SIZE * SIZE;

  function multiplierFor(safeFound, mines) {
    var m = 0.99;
    for (var i = 0; i < safeFound; i++) {
      m *= (CELLS - i) / (CELLS - mines - i);
    }
    return m;
  }

  C.registerGame({
    id: 'mines',
    name: 'Mines',
    icon: '💣',
    tag: '25',
    tagline: C.GAME_INFO.mines.tagline,
    mount: function (root) {
      root.innerHTML =
        '<div class="game-grid mines-layout">' +
          '<div class="panel mines-panel">' +
            '<div class="mines-top">' +
              '<div class="mines-stat"><span>Multiplicateur</span><b data-mult>1,00×</b></div>' +
              '<div class="mines-stat"><span>Cases sûres</span><b data-found>0 / 22</b></div>' +
              '<div class="mines-stat"><span>Gain potentiel</span><b data-potential>—</b></div>' +
            '</div>' +
            '<div class="mines-grid" data-grid></div>' +
            '<div class="mines-msg" data-msg>Sélectionnez le nombre de mines et lancez une partie.</div>' +
          '</div>' +

          '<aside class="panel mines-side">' +
            '<div class="panel-title">Votre mise</div>' +
            '<div data-bet></div>' +
            '<div class="panel-title sub">Nombre de mines</div>' +
            '<div class="mines-picker" data-mines>' +
              [1, 3, 5, 10, 24].map(function (m, i) {
                return '<button class="pick-chip' + (i === 1 ? ' active' : '') + '" data-mines-val="' + m + '" type="button">' + m + '</button>';
              }).join('') +
            '</div>' +
            '<div class="action-stack">' +
              '<button class="btn btn-gold btn-lg" data-act="start" type="button">Lancer la partie</button>' +
              '<button class="btn btn-cash btn-lg" data-act="cash" type="button" disabled>Encaisser</button>' +
            '</div>' +
            '<div class="info-box tight" data-info></div>' +
            '<p class="hint">Chaque case sûre augmente le multiplicateur. Une mine et la mise est perdue.</p>' +
          '</aside>' +
        '</div>';

      var gridEl = root.querySelector('[data-grid]');
      var multEl = root.querySelector('[data-mult]');
      var foundEl = root.querySelector('[data-found]');
      var potentialEl = root.querySelector('[data-potential]');
      var msg = root.querySelector('[data-msg]');
      var startBtn = root.querySelector('[data-act="start"]');
      var cashBtn = root.querySelector('[data-act="cash"]');
      var minesPicker = root.querySelector('[data-mines]');
      var infoEl = root.querySelector('[data-info]');

      var betCtrl = C.betControl(root.querySelector('[data-bet]'), {
        min: 10, step: 10, value: 100, chips: [100, 500, 1000, 5000], label: 'Mise'
      });

      var mines = 3;
      var playing = false;
      var bet = 0;
      var minesSet = [];
      var revealed = [];
      var found = 0;
      var lost = false;
      var endMultiplier = null;

      var cells = [];
      for (var i = 0; i < CELLS; i++) {
        var b = el('button', 'mine-cell');
        b.type = 'button';
        b.dataset.index = i;
        b.innerHTML = '<span class="cell-face"></span>';
        gridEl.appendChild(b);
        cells.push(b);
      }

      function paintMultiplier() {
        var m = playing ? multiplierFor(found, mines) : (endMultiplier !== null ? endMultiplier : 0.99);
        multEl.textContent = (!playing && endMultiplier === 0) ? '—' : fmt(m) + '×';
        foundEl.textContent = found + ' / ' + (CELLS - mines);
        potentialEl.textContent = playing && found > 0 ? fmt(C.round(bet * m)) + ' cr.' : '—';
      }

      function paintControls() {
        startBtn.disabled = playing || C.state.balance < 10;
        startBtn.classList.toggle('hidden', playing);
        cashBtn.disabled = !playing || found === 0;
        cashBtn.classList.toggle('hidden', !playing);
        betCtrl.setEnabled(!playing);
        minesPicker.querySelectorAll('button').forEach(function (b) {
          b.disabled = playing;
        });
        root.querySelectorAll('.mine-cell').forEach(function (c) {
          c.disabled = !playing || revealed.indexOf(Number(c.dataset.index)) !== -1;
        });
        paintMultiplier();
        infoEl.innerHTML =
          '<div class="info-line"><span>Cases</span><b>25</b></div>' +
          '<div class="info-line"><span>Mines</span><b>' + mines + '</b></div>' +
          '<div class="info-line"><span>Cases sûres</span><b>' + (CELLS - mines) + '</b></div>' +
          '<div class="info-line"><span>Prochain gain</span><b>' +
            (playing && found < CELLS - mines ? fmt(multiplierFor(found + 1, mines)) + '×' : '—') + '</b></div>';
      }

      function resetGrid() {
        cells.forEach(function (c) {
          c.className = 'mine-cell';
          c.innerHTML = '<span class="cell-face"></span>';
        });
      }

      function start() {
        if (playing) return;
        bet = betCtrl.getValue();
        if (!C.startBet(bet)) { C.toast('Solde insuffisant', 'info'); C.sound.error(); return; }

        minesSet = [];
        var pool = [];
        for (var i = 0; i < CELLS; i++) pool.push(i);
        C.shuffle(pool);
        minesSet = pool.slice(0, mines);

        revealed = [];
        found = 0;
        lost = false;
        endMultiplier = null;
        playing = true;
        resetGrid();
        msg.textContent = 'Bonne chance : ' + mines + ' mine' + (mines > 1 ? 's' : '') + ' cachée' + (mines > 1 ? 's' : '') + '.';
        msg.className = 'mines-msg';
        C.sound.click();
        paintControls();
      }

      function reveal(index) {
        if (!playing || revealed.indexOf(index) !== -1) return;
        var cell = cells[index];
        revealed.push(index);

        if (minesSet.indexOf(index) !== -1) {
          // perdu
          cell.classList.add('mine', 'boom');
          cell.innerHTML = '<span class="cell-face">💣</span>';
          C.sound.boom();
          lost = true;
          playing = false;

          minesSet.forEach(function (m) {
            if (m !== index) {
              cells[m].classList.add('mine', 'revealed-mine');
              cells[m].innerHTML = '<span class="cell-face">💣</span>';
            }
          });
          revealed.forEach(function (r) {
            if (minesSet.indexOf(r) === -1) {
              cells[r].classList.add('safe');
              cells[r].innerHTML = '<span class="cell-face">💎</span>';
            }
          });

          msg.textContent = 'Mine ! Vous perdez votre mise de ' + fmt(bet) + ' crédits.';
          msg.className = 'mines-msg lose';
          endMultiplier = 0;
          C.settle({ game: 'mines', bet: bet, payout: 0, detail: found + ' case(s) sûre(s) avant la mine' });
          paintControls();
          return;
        }

        found++;
        cell.classList.add('safe', 'pop');
        cell.innerHTML = '<span class="cell-face">💎</span>';
        C.sound.chip();
        paintControls();

        if (found === CELLS - mines) {
          msg.textContent = 'Toutes les cases sûres trouvées : encaissement automatique.';
          setTimeout(cashOut, 450);
        } else {
          msg.textContent = 'Case sûre ! Multiplicateur ' + fmt(multiplierFor(found, mines)) + '×. Continuez ou encaissez.';
        }
      }

      function cashOut() {
        if (!playing || found === 0) return;
        var m = multiplierFor(found, mines);
        var payout = C.round(bet * m);
        playing = false;
        endMultiplier = m;
        msg.textContent = 'Encaissé à ' + fmt(m) + '× : +' + fmt(payout) + ' crédits.';
        msg.className = 'mines-msg win';
        C.sound.cash();

        // révéler les mines restantes
        minesSet.forEach(function (idx) {
          if (!cells[idx].classList.contains('mine')) {
            cells[idx].classList.add('mine', 'revealed-mine');
            cells[idx].innerHTML = '<span class="cell-face">💣</span>';
          }
        });

        C.settle({
          game: 'mines',
          bet: bet,
          payout: payout,
          detail: found + ' case(s) sûre(s) · ' + fmt(m) + '×'
        });
        paintControls();
      }

      gridEl.addEventListener('click', function (e) {
        var b = e.target.closest('.mine-cell');
        if (!b) return;
        reveal(Number(b.dataset.index));
      });

      minesPicker.addEventListener('click', function (e) {
        var b = e.target.closest('[data-mines-val]');
        if (!b || playing) return;
        mines = Number(b.dataset.minesVal);
        minesPicker.querySelectorAll('button').forEach(function (x) {
          x.classList.toggle('active', Number(x.dataset.minesVal) === mines);
        });
        C.sound.click();
        paintControls();
      });

      startBtn.addEventListener('click', function () { C.sound.click(); start(); });
      cashBtn.addEventListener('click', function () { C.sound.click(); cashOut(); });

      C.subscribe(function () { if (!playing) startBtn.disabled = C.state.balance < 10; });

      paintControls();
      resetGrid();
    }
  });
})();
