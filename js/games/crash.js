/* =========================================================================
   CRASH — le multiplicateur grimpe, encaissez avant l'explosion
   ========================================================================= */
(function () {
  'use strict';
  var C = window.Casino;
  var el = C.el, fmt = C.fmt;

  var RATE = 0.00012; // m = exp(RATE * ms)
  var HOUSE = 0.99;

  function crashPoint() {
    var u = C.rand();
    var raw = HOUSE / (1 - u);
    return Math.max(1, Math.floor(raw * 100) / 100);
  }

  C.registerGame({
    id: 'crash',
    name: 'Crash',
    icon: '🚀',
    tag: '×∞',
    tagline: C.GAME_INFO.crash.tagline,
    mount: function (root) {
      root.innerHTML =
        '<div class="game-grid crash-layout">' +
          '<div class="panel crash-panel">' +
            '<div class="crash-stage">' +
              '<canvas class="crash-canvas" data-canvas></canvas>' +
              '<div class="crash-overlay">' +
                '<div class="crash-mult" data-mult>1,00×</div>' +
                '<div class="crash-sub" data-sub>Placez votre mise et démarrez le vol.</div>' +
              '</div>' +
              '<div class="crash-status" data-status>EN ATTENTE</div>' +
            '</div>' +
            '<div class="crash-history" data-history></div>' +
          '</div>' +

          '<aside class="panel crash-side">' +
            '<div class="panel-title">Votre mise</div>' +
            '<div data-bet></div>' +
            '<label class="slider-row auto-row"><span>Auto-encaissement</span>' +
              '<input class="num-input" type="number" min="1.01" max="1000" step="0.1" value="2.00" data-auto>' +
              '<span class="unit">×</span>' +
            '</label>' +
            '<div class="action-stack">' +
              '<button class="btn btn-gold btn-lg" data-act="start" type="button">Démarrer le vol</button>' +
              '<button class="btn btn-cash btn-lg" data-act="cash" type="button" disabled>Encaisser</button>' +
            '</div>' +
            '<div class="crash-potential">Gain actuel : <b data-potential>—</b></div>' +
            '<div class="info-box tight">' +
              '<div class="info-line"><span>Marge maison</span><b>1 %</b></div>' +
              '<div class="info-line"><span>Auto-encaissement</span><b>dès 1,01×</b></div>' +
            '</div>' +
          '</aside>' +
        '</div>';

      var canvas = root.querySelector('[data-canvas]');
      var ctx = canvas.getContext('2d');
      var multEl = root.querySelector('[data-mult]');
      var subEl = root.querySelector('[data-sub]');
      var statusEl = root.querySelector('[data-status]');
      var historyEl = root.querySelector('[data-history]');
      var startBtn = root.querySelector('[data-act="start"]');
      var cashBtn = root.querySelector('[data-act="cash"]');
      var potentialEl = root.querySelector('[data-potential]');
      var autoInput = root.querySelector('[data-auto]');

      var betCtrl = C.betControl(root.querySelector('[data-bet]'), {
        min: 10, step: 10, value: 100, chips: [100, 500, 1000, 5000], label: 'Mise'
      });

      var running = false;
      var cashed = false;
      var settled = false;
      var crashed = false;
      var crashAt = 1;
      var multiplier = 1;
      var startTime = 0;
      var bet = 0;
      var payout = 0;
      var raf = null;
      var history = [];
      var lastCrash = null;
      var width = 0, height = 0;

      function resize() {
        var dpr = window.devicePixelRatio || 1;
        width = canvas.clientWidth || 600;
        height = canvas.clientHeight || 300;
        canvas.width = Math.floor(width * dpr);
        canvas.height = Math.floor(height * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        draw(multiplier, false);
      }
      window.addEventListener('resize', resize);

      function draw(m, exploded) {
        if (!width || !height) return;
        ctx.clearRect(0, 0, width, height);

        var padL = 44, padB = 26, padT = 14, padR = 14;
        var plotW = width - padL - padR;
        var plotH = height - padT - padB;

        // grille
        ctx.strokeStyle = 'rgba(212,175,55,0.10)';
        ctx.lineWidth = 1;
        for (var gx = 0; gx <= 4; gx++) {
          var x = padL + (plotW / 4) * gx;
          ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, height - padB); ctx.stroke();
        }
        for (var gy = 0; gy <= 4; gy++) {
          var y = padT + (plotH / 4) * gy;
          ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(width - padR, y); ctx.stroke();
        }

        var maxMult = Math.max(1.5, m * 1.25);
        var maxTime = Math.max(800, (Math.log(maxMult) / RATE));

        ctx.save();
        ctx.beginPath();
        ctx.rect(padL, padT, plotW, plotH);
        ctx.clip();

        var grad = ctx.createLinearGradient(0, padT, 0, height - padB);
        grad.addColorStop(0, exploded ? 'rgba(255,71,87,0.28)' : 'rgba(212,175,55,0.22)');
        grad.addColorStop(1, exploded ? 'rgba(255,71,87,0.02)' : 'rgba(212,175,55,0.01)');

        ctx.beginPath();
        ctx.moveTo(padL, height - padB);
        var steps = 90;
        for (var i = 0; i <= steps; i++) {
          var t = (i / steps) * Math.log(Math.max(m, 1.0001)) / RATE;
          var val = Math.exp(RATE * t);
          var px = padL + (t / maxTime) * plotW;
          var py = height - padB - ((val - 1) / (maxMult - 1)) * plotH;
          ctx.lineTo(px, py);
        }
        ctx.lineTo(padL + (Math.log(Math.max(m, 1.0001)) / RATE / maxTime) * plotW, height - padB);
        ctx.lineTo(padL, height - padB);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();

        ctx.beginPath();
        for (var j = 0; j <= steps; j++) {
          var t2 = (j / steps) * Math.log(Math.max(m, 1.0001)) / RATE;
          var val2 = Math.exp(RATE * t2);
          var px2 = padL + (t2 / maxTime) * plotW;
          var py2 = height - padB - ((val2 - 1) / (maxMult - 1)) * plotH;
          if (j === 0) ctx.moveTo(px2, py2); else ctx.lineTo(px2, py2);
        }
        ctx.strokeStyle = exploded ? '#ff4757' : '#e8c86a';
        ctx.lineWidth = 3;
        ctx.shadowColor = exploded ? '#ff4757' : '#d4af37';
        ctx.shadowBlur = 14;
        ctx.stroke();
        ctx.restore();

        // point courant
        var dotX = padL + (Math.log(Math.max(m, 1.0001)) / RATE / maxTime) * plotW;
        var dotY = height - padB - ((Math.min(m, maxMult) - 1) / (maxMult - 1)) * plotH;
        if (!exploded) {
          ctx.beginPath();
          ctx.arc(Math.min(dotX, width - padR), Math.max(dotY, padT), 5, 0, Math.PI * 2);
          ctx.fillStyle = '#ffe9a8';
          ctx.shadowColor = '#ffd166';
          ctx.shadowBlur = 18;
          ctx.fill();
          ctx.shadowBlur = 0;
        }

        // axes
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.font = '11px system-ui, sans-serif';
        ctx.textAlign = 'right';
        for (var k = 0; k <= 4; k++) {
          var valAxis = 1 + ((maxMult - 1) / 4) * (4 - k);
          ctx.fillText(valAxis.toFixed(2) + '×', padL - 6, padT + (plotH / 4) * k + 4);
        }
      }

      function paintTools() {
        startBtn.disabled = running || C.state.balance < 10;
        cashBtn.disabled = !running || cashed;
        startBtn.classList.toggle('hidden', running);
        cashBtn.classList.toggle('hidden', !running);
        potentialEl.textContent = running && !cashed ? fmt(C.round(bet * multiplier)) + ' cr.' : '—';
      }

      function pushHistory(value, exploded) {
        history.unshift(value);
        if (history.length > 12) history.pop();
        historyEl.innerHTML = history.map(function (v) {
          var cls = v < 2 ? 'low' : v < 10 ? 'mid' : 'high';
          return '<span class="crash-chip ' + cls + '">' + v.toFixed(2) + '×</span>';
        }).join('');
      }

      function loop(now) {
        if (!running) return;
        var elapsed = now - startTime;
        multiplier = Math.exp(RATE * elapsed);

        if (multiplier >= crashAt) {
          multiplier = crashAt;
          return explode();
        }

        multEl.textContent = multiplier.toFixed(2) + '×';
        multEl.className = 'crash-mult';
        draw(multiplier, false);
        paintTools();

        var auto = Number(autoInput.value);
        if (!cashed && auto >= 1.01 && multiplier >= auto) cashOut(true);

        raf = requestAnimationFrame(loop);
      }

      function start() {
        if (running) return;
        bet = betCtrl.getValue();
        if (!C.startBet(bet)) { C.toast('Solde insuffisant', 'info'); C.sound.error(); return; }

        betCtrl.disable();
        running = true;
        cashed = false;
        settled = false;
        crashed = false;
        payout = 0;
        multiplier = 1;
        crashAt = crashPoint();
        startTime = performance.now();

        statusEl.textContent = 'EN VOL';
        statusEl.className = 'crash-status flying';
        multEl.textContent = '1,00×';
        multEl.className = 'crash-mult';
        subEl.textContent = 'Le multiplicateur augmente…';
        multEl.classList.add('flying');
        paintTools();
        C.sound.spin();
        raf = requestAnimationFrame(loop);
      }

      function cashOut(auto) {
        if (!running || cashed) return;
        cashed = true;
        settled = true;
        payout = C.round(bet * multiplier);
        cashBtn.disabled = true;
        subEl.textContent = (auto ? 'Auto-encaissement' : 'Encaissé') + ' à ' + multiplier.toFixed(2) + '× · +' + fmt(payout) + ' crédits';
        subEl.className = 'crash-sub win';
        C.sound.cash();
        C.settle({
          game: 'crash',
          bet: bet,
          payout: payout,
          detail: 'Encaissé à ' + multiplier.toFixed(2) + '×'
        });
        paintTools();
      }

      function explode() {
        running = false;
        crashed = true;
        cancelAnimationFrame(raf);
        multEl.textContent = crashAt.toFixed(2) + '×';
        multEl.className = 'crash-mult crashed';
        statusEl.textContent = 'CRASH';
        statusEl.className = 'crash-status crashed';
        draw(crashAt, true);
        C.sound.boom();

        if (cashed) {
          subEl.textContent = 'Encaissé à ' + (payout / bet).toFixed(2) + '× avant le crash · +' + fmt(payout) + ' crédits';
          subEl.className = 'crash-sub win';
        } else {
          subEl.textContent = 'Crash à ' + crashAt.toFixed(2) + '× · mise perdue';
          subEl.className = 'crash-sub lose';
        }

        if (!settled) {
          C.settle({
            game: 'crash',
            bet: bet,
            payout: 0,
            detail: 'Crash à ' + crashAt.toFixed(2) + '× · non encaissé'
          });
        }

        pushHistory(crashAt, true);
        running = false;
        betCtrl.enable();
        startBtn.classList.remove('hidden');
        cashBtn.classList.add('hidden');
        startBtn.disabled = C.state.balance < 10;
        startBtn.textContent = 'Nouveau vol';
        paintTools();
      }

      startBtn.addEventListener('click', function () { C.sound.click(); start(); });
      cashBtn.addEventListener('click', function () { C.sound.click(); cashOut(false); });

      C.subscribe(function () {
        if (!running) startBtn.disabled = C.state.balance < 10;
      });

      resize();
      setTimeout(resize, 60);
      paintTools();
      multEl.textContent = '1,00×';
      statusEl.textContent = 'EN ATTENTE';
      historyEl.innerHTML = '<span class="crash-chip low">1.00×</span>';
      draw(1, false);
    }
  });
})();
