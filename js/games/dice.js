/* =========================================================================
   DICE — pari au-dessus / en-dessous d'une cible (0.00 – 99.99)
   ========================================================================= */
(function () {
  'use strict';
  var C = window.Casino;
  var el = C.el, fmt = C.fmt;

  C.registerGame({
    id: 'dice',
    name: 'Dice',
    icon: '🎲',
    tag: '×99',
    tagline: C.GAME_INFO.dice.tagline,
    mount: function (root) {
      root.innerHTML =
        '<div class="game-grid dice-layout">' +
          '<div class="panel dice-panel">' +
            '<div class="dice-track-wrap">' +
              '<div class="dice-zones">' +
                '<div class="dice-zone lose" data-lose></div>' +
                '<div class="dice-zone win" data-win></div>' +
              '</div>' +
              '<div class="dice-marker" data-marker><span data-markerlabel>—</span></div>' +
              '<div class="dice-target-pin" data-pin><span data-pinlabel>50</span></div>' +
            '</div>' +

            '<div class="dice-readout">' +
              '<div class="dice-result" data-result>—</div>' +
              '<div class="dice-result-label" data-resultlabel>Prêt à lancer</div>' +
            '</div>' +

            '<div class="dice-controls">' +
              '<div class="seg-control" data-mode>' +
                '<button class="seg active" data-mode-val="under" type="button">Sous</button>' +
                '<button class="seg" data-mode-val="over" type="button">Au-dessus</button>' +
              '</div>' +
              '<label class="slider-row">' +
                '<span>Cible</span>' +
                '<input type="range" min="2" max="98" step="1" value="50" data-target class="range">' +
                '<b data-targetval>50</b>' +
              '</label>' +
              '<div class="dice-metrics">' +
                '<div><span>Chance de gagner</span><b data-chance>50.00 %</b></div>' +
                '<div><span>Multiplicateur</span><b data-mult>1,98×</b></div>' +
                '<div><span>Gain potentiel</span><b data-potential>—</b></div>' +
              '</div>' +
            '</div>' +
          '</div>' +

          '<aside class="panel dice-side">' +
            '<div class="panel-title">Votre mise</div>' +
            '<div data-bet></div>' +
            '<button class="btn btn-gold btn-lg" data-act="roll" type="button">Lancer le dé</button>' +
            '<div class="panel-title sub">Derniers lancers</div>' +
            '<div class="roll-history" data-history><p class="muted small">Aucun lancer pour le moment.</p></div>' +
            '<div class="info-box tight">' +
              '<div class="info-line"><span>Marge maison</span><b>1 %</b></div>' +
              '<div class="info-line"><span>Plage</span><b>0,00 – 99,99</b></div>' +
            '</div>' +
          '</aside>' +
        '</div>';

      var resultEl = root.querySelector('[data-result]');
      var resultLabel = root.querySelector('[data-resultlabel]');
      var targetInput = root.querySelector('[data-target]');
      var targetVal = root.querySelector('[data-targetval]');
      var chanceEl = root.querySelector('[data-chance]');
      var multEl = root.querySelector('[data-mult]');
      var potentialEl = root.querySelector('[data-potential]');
      var winZone = root.querySelector('[data-win]');
      var loseZone = root.querySelector('[data-lose]');
      var marker = root.querySelector('[data-marker]');
      var markerLabel = root.querySelector('[data-markerlabel]');
      var pin = root.querySelector('[data-pin]');
      var pinLabel = root.querySelector('[data-pinlabel]');
      var historyEl = root.querySelector('[data-history]');
      var rollBtn = root.querySelector('[data-act="roll"]');
      var modeHost = root.querySelector('[data-mode]');

      var mode = 'under';
      var rolling = false;
      var history = [];

      var betCtrl = C.betControl(root.querySelector('[data-bet]'), {
        min: 10, step: 10, value: 100, chips: [100, 500, 1000, 5000], label: 'Mise'
      });

      function target() { return Number(targetInput.value); }
      function winChance() { return mode === 'under' ? target() : 100 - target(); }
      function multiplier() { return 99 / winChance(); }

      function paint() {
        var t = target();
        targetVal.textContent = t;
        pinLabel.textContent = t;
        pin.style.left = t + '%';

        if (mode === 'under') {
          winZone.style.left = '0%';
          winZone.style.width = t + '%';
          loseZone.style.left = t + '%';
          loseZone.style.width = (100 - t) + '%';
        } else {
          loseZone.style.left = '0%';
          loseZone.style.width = t + '%';
          winZone.style.left = t + '%';
          winZone.style.width = (100 - t) + '%';
        }

        chanceEl.textContent = winChance().toFixed(2) + ' %';
        multEl.textContent = fmt(multiplier()) + '×';
        potentialEl.textContent = fmt(C.round(betCtrl.getValue() * multiplier())) + ' cr.';
        rollBtn.disabled = rolling || C.state.balance < 10;
      }

      function addHistory(value, won) {
        history.unshift({ value: value, won: won });
        if (history.length > 12) history.pop();
        historyEl.innerHTML = history.map(function (h) {
          return '<span class="roll-chip ' + (h.won ? 'win' : 'lose') + '">' + h.value.toFixed(2) + '</span>';
        }).join('');
      }

      function roll() {
        if (rolling) return;
        var bet = betCtrl.getValue();
        if (!C.startBet(bet)) { C.toast('Solde insuffisant', 'info'); C.sound.error(); return; }

        rolling = true;
        rollBtn.disabled = true;
        resultLabel.textContent = 'Lancer en cours…';
        resultLabel.className = 'dice-result-label';
        resultEl.className = 'dice-result rolling';
        C.sound.spin();

        var final = Math.floor(C.rand() * 10000) / 100;
        var start = performance.now();
        var duration = 720;

        function frame(now) {
          var p = Math.min(1, (now - start) / duration);
          var shown = (C.rand() * 100);
          resultEl.textContent = shown.toFixed(2);
          marker.style.left = shown + '%';
          markerLabel.textContent = '';
          if (p < 1) {
            requestAnimationFrame(frame);
          } else {
            finish(final, bet);
          }
        }
        requestAnimationFrame(frame);
      }

      function finish(value, bet) {
        var won = mode === 'under' ? value < target() : value > target();
        var payout = won ? C.round(bet * multiplier()) : 0;

        rolling = false;
        resultEl.textContent = value.toFixed(2);
        resultEl.className = 'dice-result ' + (won ? 'win' : 'lose');
        marker.style.left = value + '%';
        markerLabel.textContent = value.toFixed(2);
        marker.className = 'dice-marker ' + (won ? 'win' : 'lose');
        resultLabel.textContent = won
          ? 'Gagné · ' + fmt(payout) + ' crédits (' + fmt(multiplier()) + '×)'
          : 'Perdu · le résultat est ' + (mode === 'under' ? 'au-dessus' : 'en-dessous') + ' de ' + target();
        resultLabel.className = 'dice-result-label ' + (won ? 'win' : 'lose');

        addHistory(value, won);
        C.settle({
          game: 'dice',
          bet: bet,
          payout: payout,
          detail: value.toFixed(2) + ' · ' + (mode === 'under' ? 'sous ' : 'au-dessus de ') + target()
        });
        paint();
      }

      modeHost.addEventListener('click', function (e) {
        var b = e.target.closest('[data-mode-val]');
        if (!b) return;
        mode = b.dataset.modeVal;
        modeHost.querySelectorAll('.seg').forEach(function (s) {
          s.classList.toggle('active', s.dataset.modeVal === mode);
        });
        C.sound.click();
        paint();
      });

      targetInput.addEventListener('input', function () { paint(); });
      betCtrl.el.addEventListener('click', paint);
      betCtrl.el.addEventListener('input', paint);
      rollBtn.addEventListener('click', function () { C.sound.click(); roll(); });

      C.subscribe(function () {
        if (!rolling) rollBtn.disabled = C.state.balance < 10;
      });

      paint();
    }
  });
})();
