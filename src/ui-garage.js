// ============================================================
// UI LAYER (garage)
// Рисует интерфейс, слушает клики. Вся математика — через Engine.
// ============================================================

(() => {
  const tank = TANKS.e100;
  let pendingDeltas = {};

  const $ = (sel) => document.querySelector(sel);

  function renderHeader() {
    const rarity = RARITY_META[tank.rarity];
    $('#rarityLabel').textContent = rarity.label;
    $('.rarity-corner-label').textContent = rarity.corner;
    document.documentElement.style.setProperty('--rarity-color', rarity.color);

    $('.tank-name').textContent = tank.name;
    $('.tank-class').textContent = tank.className;
    $('.lvl-mini-row span:first-child').textContent = `УРОВЕНЬ ${tank.level}`;
    $('.lvl-mini-row span:last-child').textContent = `${tank.xp} / ${tank.xpToNext} XP`;
    $('.xp-fill').style.width = `${(tank.xp / tank.xpToNext) * 100}%`;
  }

  function renderStats() {
    const stats = Engine.computeStats(tank, pendingDeltas);
    Object.keys(stats).forEach(key => {
      const el = document.getElementById('stat-' + key);
      if (!el) return;
      const meta = STAT_META[key];
      const s = stats[key];
      const shown = s.hasPending ? s.preview : s.committed;
      el.innerHTML = shown + (meta.unit ? `<span class="unit">${meta.unit}</span>` : '');
      el.classList.toggle('preview', s.hasPending);
    });

    const pendingCost = Object.keys(pendingDeltas).reduce((sum, id) => {
      const node = findNode(id);
      return sum + (node ? node.cost * pendingDeltas[id] : 0);
    }, 0);
    $('#pointsLeft').textContent = tank.talentPointsAvailable - pendingCost;

    renderConditionalEffects();
  }

  let condEffectsOpen = false;

  function renderConditionalEffects() {
    const box = $('#conditionalEffects');
    if (!box) return;
    const effects = Engine.activeConditionalEffects(tank, pendingDeltas);
    if (effects.length === 0) {
      box.innerHTML = '';
      box.classList.remove('visible');
      return;
    }
    box.classList.add('visible');
    box.innerHTML = `
      <div class="cond-effects-header" id="condEffectsToggle">
        <span>⚡ Срабатывают в бою (${effects.length})</span>
        <span class="cond-effects-arrow ${condEffectsOpen ? 'open' : ''}">▾</span>
      </div>
      <div class="cond-effects-body ${condEffectsOpen ? 'open' : ''}">
        ${effects.map(e => `
          <div class="cond-effect-row ${e.hasPending ? 'preview' : ''}">
            <span class="cond-effect-name">${e.node.name}${e.totalRanks > 1 ? ` ×${e.totalRanks}` : ''}</span>
            <span class="cond-effect-condition">${e.node.condition}</span>
          </div>
        `).join('')}
      </div>
    `;
    $('#condEffectsToggle').addEventListener('click', () => {
      condEffectsOpen = !condEffectsOpen;
      renderConditionalEffects();
    });
  }

  function findNode(id) {
    return Engine.allNodes(tank).find(n => n.id === id);
  }

  function nodeRowEl(node) {
    return document.querySelector(`[data-node-id="${node.id}"]`);
  }

  function renderTree() {
    const container = $('#scrollArea');
    container.querySelectorAll('.branch').forEach(b => b.remove());

    Object.keys(tank.talentTree).forEach(branchKey => {
      const meta = BRANCH_META[branchKey];
      const branchDiv = document.createElement('div');
      branchDiv.className = `branch ${branchKey}`;
      branchDiv.innerHTML = `
        <div class="branch-header">
          <div class="branch-icon">${meta.icon}</div>
          <div class="branch-title">${meta.title}</div>
        </div>
        <div class="branch-sub">${meta.sub}</div>
      `;

      tank.talentTree[branchKey].forEach((row, idx) => {
        if (row.type === 'single') {
          branchDiv.appendChild(buildNodeRow(row.node, idx, false));
        } else if (row.type === 'choice') {
          branchDiv.appendChild(buildChoiceRow(row, idx));
        }
      });

      const hasUlt = tank.talentTree[branchKey].some(r => r.type === 'single' && r.node.isUlt);
      if (hasUlt) {
        const note = document.createElement('div');
        note.className = 'lock-note';
        note.textContent = '★ Ульта доступна только фиолетовому тиру';
        branchDiv.appendChild(note);
      }

      container.appendChild(branchDiv);
    });

    refreshAllNodeRows();
  }

  function buildChoiceRow(row, idx) {
    const wrap = document.createElement('div');
    wrap.className = 'choice-row';
    wrap.innerHTML = `<div class="choice-label">Выбери одно ↓</div>`;
    const optsWrap = document.createElement('div');
    optsWrap.className = 'choice-options';
    row.options.forEach(opt => {
      optsWrap.appendChild(buildNodeRow(opt, idx, true));
    });
    wrap.appendChild(optsWrap);
    return wrap;
  }

  function buildNodeRow(node, idx, isChoiceOption) {
    const div = document.createElement('div');
    div.className = 'node' + (isChoiceOption ? ' choice-option' : '');
    div.dataset.nodeId = node.id;

    div.innerHTML = `
      <div class="node-rivet">${node.isUlt ? '★' : idx + 1}</div>
      <div class="node-info">
        <div class="node-name">${node.name}</div>
        <div class="node-desc">${node.descPerRank}</div>
        <div class="node-ranks"></div>
        <div class="node-tier-lock"></div>
      </div>
      <div class="node-stepper">
        <button class="step-btn step-minus" aria-label="Убрать ранг">−</button>
        <span class="step-count"></span>
        <button class="step-btn step-plus" aria-label="Добавить ранг">+</button>
      </div>
      <div class="node-cost">${node.cost}</div>
    `;

    div.querySelector('.step-plus').addEventListener('click', () => onStep(node, +1));
    div.querySelector('.step-minus').addEventListener('click', () => onStep(node, -1));

    return div;
  }

  function onStep(node, dir) {
    const unlocked = Engine.isUnlockedForTier(node, tank.rarity);
    if (!unlocked) return;

    const pendingCostSoFar = Object.keys(pendingDeltas).reduce((sum, id) => {
      const n = findNode(id);
      return sum + (n ? n.cost * pendingDeltas[id] : 0);
    }, 0);

    if (dir > 0) {
      if (!Engine.canIncrement(tank, node, pendingDeltas, pendingCostSoFar)) return;
      pendingDeltas[node.id] = (pendingDeltas[node.id] || 0) + 1;
    } else {
      if (!Engine.canDecrement(node, pendingDeltas)) return;
      pendingDeltas[node.id] -= 1;
      if (pendingDeltas[node.id] <= 0) delete pendingDeltas[node.id];
    }

    // choice-ряд: обновляем обе опции, т.к. блокировка партнёра могла измениться
    const row = Engine.findRow(tank, node.id);
    if (row && row.type === 'choice') {
      row.options.forEach(refreshNodeRow);
    } else {
      refreshNodeRow(node);
    }
    renderStats();
    renderApplyBar();
  }

  function refreshNodeRow(node) {
    const row = nodeRowEl(node);
    if (!row) return;
    const unlocked = Engine.isUnlockedForTier(node, tank.rarity);
    const treeRow = Engine.findRow(tank, node.id);
    const lockedByChoice = treeRow ? Engine.choiceLockedOption(treeRow, node, pendingDeltas) : null;
    const isLocked = !unlocked || (!!lockedByChoice && node.ranks === 0 && !(pendingDeltas[node.id] > 0));

    const extra = pendingDeltas[node.id] || 0;
    const totalRanks = node.ranks + extra;
    const atCap = totalRanks >= node.maxRanks;

    row.classList.toggle('locked', isLocked);
    row.classList.toggle('has-ranks', node.ranks > 0);
    row.classList.toggle('pending', extra > 0);
    row.classList.toggle('ult', !!node.isUlt);
    row.classList.toggle('maxed', atCap && !isLocked);
    row.classList.toggle('choice-locked-out', !!lockedByChoice);

    row.querySelector('.node-ranks').textContent = `${totalRanks} / ${node.maxRanks}`;
    row.querySelector('.step-count').textContent = extra > 0 ? `+${extra}` : node.ranks;

    const tierMeta = RARITY_META[node.tierRequired];
    const lockEl = row.querySelector('.node-tier-lock');
    if (!unlocked) {
      lockEl.innerHTML = `🔒 требуется <span style="color:${tierMeta.color}">${tierMeta.label.toLowerCase()}</span>`;
    } else if (lockedByChoice) {
      lockEl.innerHTML = `⛔ выбрано "${lockedByChoice.name}"`;
    } else {
      lockEl.innerHTML = '';
    }

    row.style.setProperty('--tier-dot-color', tierMeta.color);
    row.classList.toggle('tier-blue', node.tierRequired === 'blue');
    row.classList.toggle('tier-purple', node.tierRequired === 'purple');

    const minusBtn = row.querySelector('.step-minus');
    const plusBtn = row.querySelector('.step-plus');
    minusBtn.disabled = isLocked || !Engine.canDecrement(node, pendingDeltas);

    const pendingCostSoFar = Object.keys(pendingDeltas).reduce((sum, id) => {
      const n = findNode(id);
      return sum + (n ? n.cost * pendingDeltas[id] : 0);
    }, 0);
    plusBtn.disabled = isLocked || !Engine.canIncrement(tank, node, pendingDeltas, pendingCostSoFar);
  }

  function refreshAllNodeRows() {
    Engine.allNodes(tank).forEach(refreshNodeRow);
  }

  function renderApplyBar() {
    const bar = $('#applyBar');
    let count = 0, totalCost = 0;
    Object.keys(pendingDeltas).forEach(id => {
      const n = findNode(id);
      count += pendingDeltas[id];
      totalCost += pendingDeltas[id] * n.cost;
    });
    $('#pendingCount').textContent = count;
    $('#pendingPoints').textContent = totalCost;
    bar.classList.toggle('visible', count > 0);
  }

  function cancelPending() {
    const touchedNodes = Object.keys(pendingDeltas).map(findNode);
    pendingDeltas = {};
    touchedNodes.forEach(refreshNodeRow);
    renderStats();
    renderApplyBar();
  }

  function applyPending() {
    Engine.commitPending(tank, pendingDeltas);
    const touchedNodes = Object.keys(pendingDeltas).map(findNode);
    pendingDeltas = {};
    touchedNodes.forEach(refreshNodeRow);
    renderStats();
    renderApplyBar();
    Persistence.saveProgress();
  }

  function resetTree() {
    if (!confirm('Сбросить все вложенные таланты и вернуть очки?')) return;
    pendingDeltas = {};
    Engine.resetAllTalents(tank);
    refreshAllNodeRows();
    renderStats();
    renderApplyBar();
    Persistence.saveProgress();
  }

  function toggleDevMode() {
    Engine.enableDevMode(tank);
    renderHeader();
    refreshAllNodeRows();
    renderStats();
    Persistence.saveProgress();
  }

  window.cancelPending = cancelPending;
  window.applyPending = applyPending;
  window.resetTree = resetTree;
  window.toggleDevMode = toggleDevMode;

  function setupStatTapHandlers() {
    Object.keys(STAT_META).forEach(key => {
      const cell = document.getElementById('stat-' + key)?.closest('.stat-cell');
      if (!cell) return;
      cell.addEventListener('click', () => toggleStatBreakdown(key, cell));
    });
  }

  let openBreakdownKey = null;

  function toggleStatBreakdown(key, cell) {
    const existing = document.getElementById('stat-breakdown-popup');
    if (existing) existing.remove();

    if (openBreakdownKey === key) {
      openBreakdownKey = null;
      return;
    }
    openBreakdownKey = key;

    const contributors = Engine.allNodes(tank)
      .filter(n => !n.conditional && n.stat === key && n.ranks > 0);

    const popup = document.createElement('div');
    popup.id = 'stat-breakdown-popup';
    popup.className = 'stat-breakdown-popup';

    if (contributors.length === 0) {
      popup.innerHTML = `<div class="breakdown-empty">Только базовое значение, таланты не вложены</div>`;
    } else {
      popup.innerHTML = contributors.map(n => {
        const total = n.amountPerRank
          ? n.amountPerRank.slice(0, n.ranks).reduce((a,b)=>a+b,0)
          : n.amount * n.ranks;
        return `<div class="breakdown-row"><span>${n.name} ×${n.ranks}</span><span class="breakdown-val">+${total}</span></div>`;
      }).join('');
    }

    cell.appendChild(popup);

    setTimeout(() => {
      document.addEventListener('click', function closeOnce(e) {
        if (!cell.contains(e.target)) {
          const p = document.getElementById('stat-breakdown-popup');
          if (p) p.remove();
          openBreakdownKey = null;
          document.removeEventListener('click', closeOnce);
        }
      });
    }, 0);
  }

  /** Более надёжная блокировка зума по двойному тапу — мета-тег
   *  user-scalable=no не всегда соблюдается мобильными браузерами,
   *  особенно если тап приходится на интерактивный элемент (кнопку). */
  function preventDoubleTapZoom() {
    let lastTouchEnd = 0;
    document.addEventListener('touchend', (e) => {
      const now = Date.now();
      if (now - lastTouchEnd <= 350) {
        e.preventDefault();
      }
      lastTouchEnd = now;
    }, { passive: false });
  }

  Persistence.loadProgress();
  renderHeader();
  renderTree();
  renderStats();
  setupStatTapHandlers();
  preventDoubleTapZoom();
})();
