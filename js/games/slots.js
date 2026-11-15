/* =========================================================================
   MACHINES À SOUS — trois machines, grilles et lignes configurables
   ========================================================================= */
(function () {
  'use strict';
  var C = window.Casino;
  var el = C.el, fmt = C.fmt;

  var MACHINES = [
    {
      id: 'sevens',
      name: 'Lucky Sevens',
      theme: 'Classique · 1 ligne',
      icon: '7️⃣',
      cols: 3, rows: 1, lines: [[0, 0, 0]], wild: null, scatter: null,
      symbols: [
        { id: 'seven', glyph: '7', cls: 'sym-red', weight: 3 },
        { id: 'bar', glyph: 'BAR', cls: 'sym-dark', weight: 6 },
        { id: 'star', glyph: '★', cls: 'sym-gold', weight: 8 },
        { id: 'diamond', glyph: '◆', cls: 'sym-blue', weight: 10 },
        { id: 'cherry', glyph: '🍒', cls: 'sym-emoji', weight: 14 },
        { id: 'bell', glyph: '🔔', cls: 'sym-emoji', weight: 16 },
        { id: 'lemon', glyph: '🍋', cls: 'sym-emoji', weight: 20 }
      ],
      pays: {
        seven: { 3: 60 }, bar: { 3: 30 }, star: { 3: 20 }, diamond: { 3: 12 },
        cherry: { 3: 8 }, bell: { 3: 5 }, lemon: { 3: 4 }
      }
    },
    {
      id: 'pharaoh',
      name: 'Golden Pharaoh',
      theme: 'Égypte · 5 lignes · joker',
      icon: '🏺',
      cols: 3, rows: 3,
      lines: [[1, 1, 1], [0, 0, 0], [2, 2, 2], [0, 1, 2], [2, 1, 0]],
      wild: 'ankh', scatter: null,
      symbols: [
        { id: 'ankh', glyph: '☥', cls: 'sym-gold', weight: 3 },
        { id: 'pharaoh', glyph: '👑', cls: 'sym-emoji', weight: 5 },
        { id: 'eye', glyph: '👁', cls: 'sym-emoji', weight: 9 },
        { id: 'scarab', glyph: '🪲', cls: 'sym-emoji', weight: 12 },
        { id: 'snake', glyph: '🐍', cls: 'sym-emoji', weight: 14 },
        { id: 'coin', glyph: '🪙', cls: 'sym-emoji', weight: 18 },
        { id: 'urn', glyph: '⚱️', cls: 'sym-emoji', weight: 20 }
      ],
      pays: {
        ankh: { 3: 80, 2: 10 }, pharaoh: { 3: 40, 2: 5 }, eye: { 3: 25, 2: 3 },
        scarab: { 3: 16, 2: 2 }, snake: { 3: 10, 2: 2 }, coin: { 3: 8, 2: 1 }, urn: { 3: 6, 2: 1 }
      }
    },
    {
      id: 'diamonds',
      name: 'Diamond Rush',
      theme: 'Luxe · 9 lignes · scatter',
      icon: '💎',
      cols: 3, rows: 3,
      lines: [[1, 1, 1], [0, 0, 0], [2, 2, 2], [0, 1, 2], [2, 1, 0], [0, 1, 0], [2, 1, 2], [1, 0, 1], [1, 2, 1]],
      wild: 'crown', scatter: { id: 'gem', count: 3, pay: 8 },
      symbols: [
        { id: 'crown', glyph: '♛', cls: 'sym-gold', weight: 3 },
        { id: 'gem', glyph: '💎', cls: 'sym-emoji', weight: 5 },
        { id: 'ring', glyph: '💍', cls: 'sym-emoji', weight: 9 },
        { id: 'heart', glyph: '♥', cls: 'sym-red', weight: 12 },
        { id: 'spade', glyph: '♠', cls: 'sym-dark', weight: 14 },
        { id: 'club', glyph: '♣', cls: 'sym-dark', weight: 16 },
        { id: 'chip', glyph: '🎰', cls: 'sym-emoji', weight: 18 }
      ],
      pays: {
        crown: { 3: 100, 2: 12 }, gem: { 3: 45, 2: 6 }, ring: { 3: 30, 2: 4 },
        heart: { 3: 18, 2: 2 }, spade: { 3: 12, 2: 2 }, club: { 3: 10, 2: 1 }, chip: { 3: 8, 2: 1 }
      }
    }
  ];

  function symMap(machine) {
    var map = {};
    machine.symbols.forEach(function (s) { map[s.id] = s; });
    return map;
  }

  function weightedPick(machine) {
    var total = machine.symbols.reduce(function (s, x) { return s + x.weight; }, 0);
    var r = C.rand() * total;
    for (var i = 0; i < machine.symbols.length; i++) {
      r -= machine.symbols[i].weight;
      if (r <= 0) return machine.symbols[i].id;
    }
    return machine.symbols[machine.symbols.length - 1].id;
  }

  function generateGrid(machine) {
    var grid = [];
    for (var c = 0; c < machine.cols; c++) {
      var reel = [];
      for (var r = 0; r < machine.rows; r++) reel.push(weightedPick(machine));
      grid.push(reel);
    }
    return grid;
  }

  function evaluate(machine, grid, bet) {
    var lineBet = bet / machine.lines.length;
    var wins = [];
    var total = 0;
    var scatterCount = 0;

    if (machine.scatter) {
      grid.forEach(function (reel) {
        reel.forEach(function (s) { if (s === machine.scatter.id) scatterCount++; });
      });
      if (scatterCount >= machine.scatter.count) {
        var scPay = C.round(bet * machine.scatter.pay);
        total += scPay;
        wins.push({ line: -1, amount: scPay, text: 'Scatter ×' + machine.scatter.pay });
      }
    }

    machine.lines.forEach(function (rows, li) {
      var syms = rows.map(function (r, c) { return grid[c][r]; });
      var target = null;
      for (var s = 0; s < syms.length; s++) {
        if (syms[s] !== machine.wild) { target = syms[s]; break; }
      }
      if (!target) target = machine.wild;

      var count = 0;
      for (var k = 0; k < syms.length; k++) {
        if (syms[k] === target || syms[k] === machine.wild) count++;
        else break;
      }

      var table = machine.pays[target];
      if (!table) return;
      var mult = table[count];
      if (!mult) return;
      var amount = C.round(lineBet * mult);
      total = C.round(total + amount);
      var sym = machine.symbols.filter(function (x) { return x.id === target; })[0];
      wins.push({
        line: li,
        cells: rows.map(function (r, c) { return c + ':' + r; }),
        amount: amount,
        text: (sym ? sym.glyph : target) + ' ×' + count + ' — ligne ' + (li + 1)
      });
    });

    return { total: total, wins: wins };
  }

  C.registerGame({
    id: 'slots',
    name: 'Machines à sous',
    icon: '🎰',
    tag: '3',
    tagline: C.GAME_INFO.slots.tagline,
    mount: function (root) {
      root.innerHTML =
        '<div class="game-grid slots-layout">' +
          '<div class="panel slots-panel">' +
            '<div class="machine-tabs" data-tabs>' +
              MACHINES.map(function (m, i) {
                return '<button class="machine-tab' + (i === 0 ? ' active' : '') + '" data-machine="' + m.id + '" type="button">' +
                  '<span class="mt-icon">' + m.icon + '</span>' +
                  '<span class="mt-name">' + m.name + '</span>' +
                  '<span class="mt-theme">' + m.theme + '</span>' +
                '</button>';
              }).join('') +
            '</div>' +

            '<div class="slots-stage">' +
              '<div class="slots-frame">' +
                '<div class="reels" data-reels></div>' +
                '<div class="frame-glow"></div>' +
              '</div>' +
              '<div class="slot-message" data-msg>Choisissez une machine et lancez les rouleaux.</div>' +
            '</div>' +

            '<div class="slots-controls">' +
              '<div data-bet></div>' +
              '<button class="btn btn-gold btn-lg spin-btn" data-act="spin" type="button">Tourner</button>' +
            '</div>' +
          '</div>' +

          '<aside class="panel slots-side">' +
            '<div class="panel-title">Table de gains <span class="panel-count" data-mult></span></div>' +
            '<div class="paytable" data-paytable></div>' +
            '<div class="info-box tight" data-machinfo></div>' +
          '</aside>' +
        '</div>';

      var reelsEl = root.querySelector('[data-reels]');
      var msg = root.querySelector('[data-msg]');
      var paytableEl = root.querySelector('[data-paytable]');
      var multEl = root.querySelector('[data-mult]');
      var machInfo = root.querySelector('[data-machinfo]');
      var spinBtn = root.querySelector('[data-act="spin"]');
      var tabs = root.querySelector('[data-tabs]');

      var machine = MACHINES[0];
      var symbols = symMap(machine);
      var grid = [];
      var spinning = false;

      var betCtrl = C.betControl(root.querySelector('[data-bet]'), {
        min: 10, step: 10, value: 100, chips: [50, 100, 500, 1000], label: 'Mise par tour'
      });

      function glyph(id) { return symbols[id] ? symbols[id].glyph : '?'; }

      function renderGrid() {
        reelsEl.innerHTML = '';
        for (var c = 0; c < machine.cols; c++) {
          var reel = el('div', 'reel');
          reel.dataset.reel = c;
          for (var r = 0; r < machine.rows; r++) {
            var cell = el('div', 'cell');
            cell.dataset.cell = c + ':' + r;
            var id = grid[c] ? grid[c][r] : weightedPick(machine);
            cell.innerHTML = '<span class="glyph ' + (symbols[id] ? symbols[id].cls : '') + '">' + (symbols[id] ? symbols[id].glyph : '?') + '</span>';
            reel.appendChild(cell);
          }
          reelsEl.appendChild(reel);
        }
      }

      function renderPaytable() {
        var rows = machine.symbols.map(function (s) {
          var p = machine.pays[s.id] || {};
          var three = p[3] ? '×' + p[3] : '—';
          var two = p[2] ? '×' + p[2] : '—';
          return '<div class="pay-row">' +
            '<span class="pay-sym ' + s.cls + '">' + s.glyph + '</span>' +
            '<span class="pay-name">' + s.id + (machine.wild === s.id ? ' · joker' : '') + (machine.scatter && machine.scatter.id === s.id ? ' · scatter' : '') + '</span>' +
            '<span class="pay-3">' + three + '</span>' +
            '<span class="pay-2">' + two + '</span>' +
          '</div>';
        }).join('');
        paytableEl.innerHTML =
          '<div class="pay-head"><span></span><span>Symbole</span><span>3</span><span>2</span></div>' + rows +
          '<div class="pay-note">Gains exprimés en multiple de la mise de ligne.</div>';
        multEl.textContent = machine.lines.length + ' ligne' + (machine.lines.length > 1 ? 's' : '');
        machInfo.innerHTML =
          '<div class="info-line"><span>Lignes actives</span><b>' + machine.lines.length + '</b></div>' +
          '<div class="info-line"><span>Mise de ligne</span><b data-linebet>—</b></div>' +
          (machine.wild ? '<div class="info-line"><span>Joker</span><b>' + machine.symbols.filter(function (s) { return s.id === machine.wild; })[0].glyph + '</b></div>' : '') +
          (machine.scatter ? '<div class="info-line"><span>Scatter</span><b>' + machine.symbols.filter(function (s) { return s.id === machine.scatter.id; })[0].glyph + ' dès 3</b></div>' : '');
      }

      function updateLineBet() {
        var b = machInfo.querySelector('[data-linebet]');
        if (b) b.textContent = fmt(C.round(betCtrl.getValue() / machine.lines.length)) + ' cr.';
      }

      function selectMachine(id) {
        if (spinning) return;
        var m = MACHINES.filter(function (x) { return x.id === id; })[0];
        if (!m) return;
        machine = m;
        symbols = symMap(machine);
        grid = [];
        tabs.querySelectorAll('.machine-tab').forEach(function (t) {
          t.classList.toggle('active', t.dataset.machine === id);
        });
        renderPaytable();
        renderGrid();
        updateLineBet();
        msg.textContent = machine.name + ' · ' + machine.theme + '. Lancez les rouleaux.';
        msg.className = 'slot-message';
        document.querySelectorAll('.slot-win-flash').forEach(function (n) { n.remove(); });
      }

      function clearHighlights() {
        reelsEl.querySelectorAll('.cell').forEach(function (cell) {
          cell.classList.remove('win');
        });
      }

      function spin() {
        if (spinning) return;
        var bet = betCtrl.getValue();
        if (bet < 10) { C.toast('Mise minimale : 10 crédits', 'info'); return; }
        if (!C.startBet(bet)) { C.toast('Solde insuffisant', 'info'); C.sound.error(); return; }

        spinning = true;
        spinBtn.disabled = true;
        msg.textContent = 'Les rouleaux tournent…';
        msg.className = 'slot-message';
        clearHighlights();
        C.sound.spin();

        grid = generateGrid(machine);
        reelsEl.querySelectorAll('.reel').forEach(function (reel) { reel.classList.add('spinning'); });

        var cycles = [];
        for (var i = 0; i < machine.cols; i++) {
          (function (index) {
            cycles[index] = setInterval(function () {
              var reelNode = reelsEl.querySelector('[data-reel="' + index + '"]');
              if (!reelNode) return;
              reelNode.querySelectorAll('.cell').forEach(function (cell) {
                var id = weightedPick(machine);
                cell.innerHTML = '<span class="glyph ' + symbols[id].cls + '">' + symbols[id].glyph + '</span>';
              });
            }, 70);
          })(i);
        }

        var settled = 0;
        for (var c = 0; c < machine.cols; c++) {
          (function (col) {
            setTimeout(function () {
              clearInterval(cycles[col]);
              var reelNode = reelsEl.querySelector('[data-reel="' + col + '"]');
              reelNode.classList.remove('spinning');
              reelNode.classList.add('stopping');
              reelNode.querySelectorAll('.cell').forEach(function (cell, row) {
                var id = grid[col][row];
                cell.innerHTML = '<span class="glyph ' + symbols[id].cls + '">' + symbols[id].glyph + '</span>';
              });
              C.sound.tick();
              setTimeout(function () { reelNode.classList.remove('stopping'); }, 320);
              settled++;
              if (settled === machine.cols) {
                setTimeout(function () { resolve(bet); }, 260);
              }
            }, 720 + col * 340);
          })(c);
        }
      }

      function resolve(bet) {
        var res = evaluate(machine, grid, bet);
        spinning = false;
        spinBtn.disabled = false;
        updateLineBet();

        if (res.total > 0) {
          res.wins.forEach(function (w) {
            if (w.cells) {
              w.cells.forEach(function (key) {
                var cell = reelsEl.querySelector('[data-cell="' + key + '"]');
                if (cell) cell.classList.add('win');
              });
            } else {
              reelsEl.querySelectorAll('.cell').forEach(function (cell) { cell.classList.add('win'); });
            }
          });
          msg.textContent = 'Gain de ' + fmt(res.total) + ' crédits · ' + res.wins.map(function (w) { return w.text; }).join(' · ');
          msg.className = 'slot-message win';
        } else {
          msg.textContent = 'Aucune ligne gagnante. Retentez votre chance.';
          msg.className = 'slot-message lose';
        }

        C.settle({
          game: 'slots',
          bet: bet,
          payout: res.total,
          detail: machine.name + ' · ' + (res.wins.length ? res.wins.map(function (w) { return w.text; }).join(', ') : 'aucun gain')
        });
      }

      tabs.addEventListener('click', function (e) {
        var t = e.target.closest('.machine-tab');
        if (!t) return;
        C.sound.click();
        selectMachine(t.dataset.machine);
      });

      spinBtn.addEventListener('click', function () { C.sound.click(); spin(); });

      root.querySelector('[data-bet]').addEventListener('click', updateLineBet);
      root.querySelector('[data-bet]').addEventListener('input', updateLineBet);

      C.subscribe(function () {
        if (!spinning) spinBtn.disabled = C.state.balance < 10;
      });

      grid = generateGrid(machine);
      renderGrid();
      renderPaytable();
      updateLineBet();
    }
  });
})();
