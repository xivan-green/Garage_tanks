// ============================================================
// UI LAYER (garage)
// Рисует интерфейс, слушает клики. Вся математика — через Engine.
// Если понадобится поменять вёрстку/стиль — трогаем только этот файл.
// ============================================================

(() => {
  const tank = TANKS.e100;
  let pendingDeltas = {}; // nodeId -> сколько доп. рангов отложено (ещё не committed)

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

      tank.talentTree[branchKey].forEach((node, idx) => {
        branchDiv.appendChild(buildNodeRow(node, idx));
      });

      const hasUlt = tank.talentTree[branchKey].some(n => n.isUlt);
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

  function buildNodeRow(node, idx) {
    const div = document.createElement('div');
    div.className = 'node';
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

    refreshNodeRow(node);
    renderStats();
    renderApplyBar();
  }

  function refreshNodeRow(node) {
    const row = nodeRowEl(node);
    if (!row) return;
    const unlocked = Engine.isUnlockedForTier(node, tank.rarity);
    const isLocked = !unlocked;
    const extra = pendingDeltas[node.id] || 0;
    const totalRanks = node.ranks + extra;
    const atCap = totalRanks >= node.maxRanks;

    row.classList.toggle('locked', isLocked);
    row.classList.toggle('has-ranks', node.ranks > 0);
    row.classList.toggle('pending', extra > 0);
    row.classList.toggle('ult', !!node.isUlt);
    row.classList.toggle('maxed', atCap && !isLocked);

    row.querySelector('.node-ranks').textContent = `${totalRanks} / ${node.maxRanks}`;
    row.querySelector('.step-count').textContent = extra > 0 ? `+${extra}` : node.ranks;

    const tierMeta = RARITY_META[node.tierRequired];
    const lockEl = row.querySelector('.node-tier-lock');
    if (isLocked) {
      lockEl.innerHTML = `🔒 требуется <span style="color:${tierMeta.color}">${tierMeta.label.toLowerCase()}</span>`;
      lockEl.classList.add('is-locked-text');
    } else {
      lockEl.innerHTML = '';
      lockEl.classList.remove('is-locked-text');
    }

    // Цветной индикатор тира прямо на заклёпке — виден всегда, разблокирован узел или нет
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
  }

  window.cancelPending = cancelPending;
  window.applyPending = applyPending;

  renderHeader();
  renderTree();
  renderStats();
})();
