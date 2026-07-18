// ============================================================
// UI LAYER (garage)
// Рисует интерфейс, слушает клики. Вся математика — через Engine.
// Если понадобится поменять вёрстку/стиль — трогаем только этот файл.
// ============================================================

(() => {
  const tank = TANKS.e100;
  let pendingNodes = [];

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
    const stats = Engine.computeStats(tank, pendingNodes);
    Object.keys(stats).forEach(key => {
      const el = document.getElementById('stat-' + key);
      if (!el) return;
      const meta = STAT_META[key];
      const s = stats[key];
      const shown = s.hasPending ? s.preview : s.committed;
      el.innerHTML = shown + (meta.unit ? `<span class="unit">${meta.unit}</span>` : '');
      el.classList.toggle('preview', s.hasPending);
    });

    const pts = tank.talentPointsAvailable - pendingNodes.reduce((s, n) => s + n.cost, 0);
    $('#pointsLeft').textContent = pts;
  }

  function nodeEl(node) {
    return document.querySelector(`[data-node-id="${node.id}"]`);
  }

  function renderTree() {
    const container = $('#scrollArea');
    // remove existing branches (keep the hint)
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
        const unlocked = Engine.isUnlockedForTier(node, tank.rarity);
        const isLocked = node.locked || !unlocked;
        const div = document.createElement('div');
        div.className = `node ${node.allocated ? 'allocated' : ''} ${isLocked ? 'locked' : ''} ${node.isUlt ? 'ult' : ''}`;
        div.dataset.nodeId = node.id;
        div.innerHTML = `
          <div class="node-rivet">${node.isUlt ? '★' : idx + 1}</div>
          <div class="node-info">
            <div class="node-name">${node.name}</div>
            <div class="node-desc">${node.desc}</div>
          </div>
          <div class="node-cost">${node.cost}</div>
        `;
        div.addEventListener('click', () => onNodeClick(node));
        branchDiv.appendChild(div);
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
  }

  function onNodeClick(node) {
    const unlocked = Engine.isUnlockedForTier(node, tank.rarity);
    if (node.locked || !unlocked || node.allocated) return;

    const el = nodeEl(node);
    const pendingIdx = pendingNodes.indexOf(node);

    if (pendingIdx >= 0) {
      pendingNodes.splice(pendingIdx, 1);
      el.classList.remove('pending');
    } else {
      const pendingCost = pendingNodes.reduce((s, n) => s + n.cost, 0);
      if (!Engine.canAllocate(tank, node, pendingCost)) return;
      pendingNodes.push(node);
      el.classList.add('pending');
    }

    renderStats();
    renderApplyBar();
  }

  function renderApplyBar() {
    const bar = $('#applyBar');
    const totalCost = pendingNodes.reduce((s, n) => s + n.cost, 0);
    $('#pendingCount').textContent = pendingNodes.length;
    $('#pendingPoints').textContent = totalCost;
    bar.classList.toggle('visible', pendingNodes.length > 0);
  }

  function cancelPending() {
    pendingNodes.forEach(n => nodeEl(n).classList.remove('pending'));
    pendingNodes = [];
    renderStats();
    renderApplyBar();
  }

  function applyPending() {
    Engine.commitPending(tank, pendingNodes);
    pendingNodes.forEach(n => {
      const el = nodeEl(n);
      el.classList.remove('pending');
      el.classList.add('allocated');
    });
    pendingNodes = [];
    renderStats();
    renderApplyBar();
  }

  window.cancelPending = cancelPending;
  window.applyPending = applyPending;

  renderHeader();
  renderTree();
  renderStats();
})();
