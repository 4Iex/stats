/**
 * Warhammer Dice Roller – script.js
 *
 * State lives entirely in memory; no page reloads, no backend.
 *
 * Die object shape:
 *   { id, sides, rawValue, displayValue, selected, lethal }
 *
 *   rawValue    – actual number rolled (1…sides)
 *   displayValue – rawValue + globalModifier (clamped to 1…sides)
 *   lethal      – true when displayValue === sides and Lethal Hits is on
 */

"use strict";

/* ============================================================
   State
   ============================================================ */
let dicePool  = [];          // current dice array
let idCounter = 0;           // monotonically increasing die id
const MAX_HISTORY = 8;
let history   = [];          // ring buffer of roll-summary strings

/* ============================================================
   DOM refs (populated after DOMContentLoaded)
   ============================================================ */
let elInput, elGrid, elHistory,
    elStatTotal, elStatSuccesses, elStatFailures, elStatLethal,
    elThreshold, elModGlobal,
    chkRerollOnes, chkRerollFailed, chkSustained, chkLethal;

/* ============================================================
   Helpers
   ============================================================ */
function rand(sides) {
  return Math.floor(Math.random() * sides) + 1;
}

function getThreshold() {
  const v = parseInt(elThreshold.value, 10);
  return isNaN(v) ? 4 : Math.max(1, v);
}

function getGlobalMod() {
  return parseInt(elModGlobal.value, 10) || 0;
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

/** Create a single die object from a raw roll */
function makeDie(sides, rawValue) {
  const gMod    = getGlobalMod();
  const display = clamp(rawValue + gMod, 1, sides);
  const thresh  = getThreshold();
  const isLethal = chkLethal.checked && display === sides;

  return {
    id:           ++idCounter,
    sides,
    rawValue,
    displayValue: display,
    selected:     false,
    lethal:       isLethal,
  };
}

/** Roll n dice with `sides` sides, applying modifiers */
function rollDice(n, sides) {
  const newDice = [];

  for (let i = 0; i < n; i++) {
    const raw  = rand(sides);
    const die  = makeDie(sides, raw);
    newDice.push(die);

    // Reroll Ones: if raw === 1, reroll once
    if (chkRerollOnes.checked && raw === 1) {
      die.rawValue    = rand(sides);
      die.displayValue = clamp(die.rawValue + getGlobalMod(), 1, sides);
      die.lethal       = chkLethal.checked && die.displayValue === sides;
    }
  }

  // Reroll Failed: reroll any dice below threshold (once)
  if (chkRerollFailed.checked) {
    const thresh = getThreshold();
    newDice.forEach(die => {
      if (die.displayValue < thresh) {
        die.rawValue     = rand(sides);
        die.displayValue = clamp(die.rawValue + getGlobalMod(), 1, sides);
        die.lethal       = chkLethal.checked && die.displayValue === sides;
      }
    });
  }

  // Sustained Hits: each max-face roll generates one extra die
  if (chkSustained.checked) {
    const maxFace   = sides;
    const bonusCount = newDice.filter(d => d.displayValue === maxFace).length;
    for (let b = 0; b < bonusCount; b++) {
      const raw = rand(sides);
      newDice.push(makeDie(sides, raw));
    }
  }

  return newDice;
}

/** Classify a die into a CSS class */
function dieClass(die) {
  if (die.lethal) return 'lethal';
  const thresh = getThreshold();
  if (die.displayValue < thresh)             return 'failure';
  if (die.displayValue === die.sides)        return 'success';
  // mid-range: between threshold and max
  return 'neutral';
}

/* ============================================================
   Parsing
   ============================================================ */
function parseNotation(input) {
  const match = input.trim().toLowerCase().match(/^(\d+)d(\d+)$/);
  if (!match) return null;
  const n     = parseInt(match[1], 10);
  const sides = parseInt(match[2], 10);
  if (n < 1 || n > 200 || sides < 2 || sides > 100) return null;
  return { n, sides };
}

/* ============================================================
   Render
   ============================================================ */
function render() {
  elGrid.innerHTML = '';

  dicePool.forEach(die => {
    const el = document.createElement('div');
    el.className  = `die ${dieClass(die)}${die.selected ? ' selected' : ''}`;
    el.textContent = die.displayValue;
    el.title       = `Click to remove  |  Right-click to select for reroll`;
    el.dataset.id  = die.id;

    // Left-click → remove die
    el.addEventListener('click', () => removeDie(die.id));

    // Right-click → toggle selection for reroll
    el.addEventListener('contextmenu', e => {
      e.preventDefault();
      toggleSelect(die.id);
    });

    elGrid.appendChild(el);
  });

  updateStats();
}

function updateStats() {
  const thresh   = getThreshold();
  const total    = dicePool.length;
  const lethal   = dicePool.filter(d => d.lethal).length;
  const successes = dicePool.filter(d => d.displayValue >= thresh || d.lethal).length;
  const failures  = dicePool.filter(d => d.displayValue < thresh && !d.lethal).length;

  elStatTotal.textContent      = `Total: ${total}`;
  elStatSuccesses.textContent  = `Successes: ${successes}`;
  elStatFailures.textContent   = `Failures: ${failures}`;
  elStatLethal.textContent     = `Lethal: ${lethal}`;
}

/* ============================================================
   Actions
   ============================================================ */
function removeDie(id) {
  dicePool = dicePool.filter(d => d.id !== id);
  render();
}

function toggleSelect(id) {
  const die = dicePool.find(d => d.id === id);
  if (die) {
    die.selected = !die.selected;
    render();
  }
}

function removeBelow() {
  const thresh = getThreshold();
  dicePool = dicePool.filter(d => d.displayValue >= thresh || d.lethal);
  render();
}

function rerollSelected() {
  dicePool.forEach(die => {
    if (!die.selected) return;
    die.rawValue     = rand(die.sides);
    die.displayValue = clamp(die.rawValue + getGlobalMod(), 1, die.sides);
    die.lethal       = chkLethal.checked && die.displayValue === die.sides;
    die.selected     = false;
  });

  // Re-apply Sustained Hits on rerolled dice that now show max face
  if (chkSustained.checked) {
    const bonus = dicePool.filter(d => d.displayValue === d.sides).length;
    // We only add bonus for *newly* max-face dice – keep it simple: just
    // add one bonus per max-face die among those that were rerolled.
    const rerolledMax = dicePool.filter(d =>
      !d.selected && d.displayValue === d.sides
    ).length;
    for (let b = 0; b < rerolledMax; b++) {
      const sides = dicePool[0]?.sides ?? 6;
      const raw   = rand(sides);
      dicePool.push(makeDie(sides, raw));
    }
  }

  render();
}

function doRoll() {
  const parsed = parseNotation(elInput.value);
  if (!parsed) {
    elInput.style.border = '2px solid var(--red-light)';
    setTimeout(() => (elInput.style.border = ''), 900);
    return;
  }

  const { n, sides } = parsed;
  const newDice = rollDice(n, sides);
  dicePool = dicePool.concat(newDice);

  addHistory(n, sides, newDice);
  animateNewDice(newDice.map(d => d.id));
  render();
}

function doReset() {
  dicePool = [];
  render();
}

/* ============================================================
   Animation helper
   ============================================================ */
function animateNewDice(ids) {
  // Brief delay so elements are in the DOM
  requestAnimationFrame(() => {
    ids.forEach((id, i) => {
      const el = elGrid.querySelector(`[data-id="${id}"]`);
      if (!el) return;
      // stagger each die slightly
      setTimeout(() => {
        el.classList.add('rolling');
        el.addEventListener('animationend', () => el.classList.remove('rolling'), { once: true });
      }, i * 30);
    });
  });
}

/* ============================================================
   History
   ============================================================ */
function addHistory(n, sides, dice) {
  const thresh     = getThreshold();
  const successes  = dice.filter(d => d.displayValue >= thresh || d.lethal).length;
  const lethal     = dice.filter(d => d.lethal).length;
  const timestamp  = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

  let summary = `[${timestamp}] ${n}d${sides} → ${dice.length} dice, ${successes} success${successes !== 1 ? 'es' : ''}`;
  if (lethal) summary += ` (${lethal} lethal)`;

  history.unshift(summary);
  if (history.length > MAX_HISTORY) history.pop();
  renderHistory();
}

function renderHistory() {
  elHistory.innerHTML = '';
  history.forEach(entry => {
    const li = document.createElement('li');
    li.textContent = entry;
    elHistory.appendChild(li);
  });
}

/* ============================================================
   Boot
   ============================================================ */
document.addEventListener('DOMContentLoaded', () => {
  elInput          = document.getElementById('dice-input');
  elGrid           = document.getElementById('dice-grid');
  elHistory        = document.getElementById('history-list');
  elStatTotal      = document.getElementById('stat-total');
  elStatSuccesses  = document.getElementById('stat-successes');
  elStatFailures   = document.getElementById('stat-failures');
  elStatLethal     = document.getElementById('stat-lethal');
  elThreshold      = document.getElementById('threshold');
  elModGlobal      = document.getElementById('mod-global');
  chkRerollOnes    = document.getElementById('mod-reroll-ones');
  chkRerollFailed  = document.getElementById('mod-reroll-failed');
  chkSustained     = document.getElementById('mod-sustained');
  chkLethal        = document.getElementById('mod-lethal');

  document.getElementById('btn-roll').addEventListener('click', doRoll);
  document.getElementById('btn-reset').addEventListener('click', doReset);
  document.getElementById('btn-remove-below').addEventListener('click', removeBelow);
  document.getElementById('btn-reroll-selected').addEventListener('click', rerollSelected);

  // Allow Enter key in input field
  elInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') doRoll();
  });

  // Re-render when threshold or global modifier changes so colours update
  elThreshold.addEventListener('input', render);
  elModGlobal.addEventListener('change', () => {
    // Recalculate displayValues for all dice with new global modifier
    dicePool.forEach(die => {
      die.displayValue = clamp(die.rawValue + getGlobalMod(), 1, die.sides);
      die.lethal       = chkLethal.checked && die.displayValue === die.sides;
    });
    render();
  });

  // Toggle lethal re-evaluates existing dice
  chkLethal.addEventListener('change', () => {
    dicePool.forEach(die => {
      die.lethal = chkLethal.checked && die.displayValue === die.sides;
    });
    render();
  });

  render();
});
