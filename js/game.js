"use strict";

const SYMBOLS = [
  { id: "cherry", name: "Cherries", image: "assets/slot-machine/slot-symbol2.png", weight: 40, multiplier: 4 },
  { id: "bell", name: "Bells", image: "assets/slot-machine/slot-symbol3.png", weight: 30, multiplier: 8 },
  { id: "seven", name: "Lucky sevens", image: "assets/slot-machine/slot-symbol1.png", weight: 20, multiplier: 35 },
  { id: "bar", name: "BAR", image: "assets/slot-machine/slot-symbol4.png", weight: 10, multiplier: 60 }
];

const REEL_IDS = ["reel-0", "reel-1", "reel-2"];
const STORAGE_KEY = "jackpot-club-arcade-v1";
const STARTING_CREDITS = 1000;
const MIN_BET = 5;
const MAX_BET = 100;
const BET_STEP = 5;
const SPIN_DURATIONS = [1500, 2050, 2600];
const CENTER_SYMBOL_INDEX = 24;
const CABINET_STATES = {
  idle: { cabinet: "slot-machine1.png", lever: "slot-machine2.png" },
  spinning: { cabinet: "slot-machine4.png", lever: "slot-machine3.png" },
  win: { cabinet: "slot-machine5.png", lever: "slot-machine3.png" }
};

const elements = {
  balance: document.querySelector("#balance"),
  sessionNet: document.querySelector("#session-net"),
  spinsPlayed: document.querySelector("#spins-played"),
  betValue: document.querySelector("#bet-value"),
  betDown: document.querySelector("#bet-down"),
  betUp: document.querySelector("#bet-up"),
  spinButton: document.querySelector("#spin-button"),
  cabinetSpin: document.querySelector("#cabinet-spin"),
  spinLabel: document.querySelector("#spin-label"),
  freeSpins: document.querySelector("#free-spins"),
  freeSpinsCount: document.querySelector("#free-spins-count"),
  noCreditNote: document.querySelector("#no-credit-note"),
  statusMessage: document.querySelector("#status-message"),
  statusLamp: document.querySelector("#status-lamp"),
  resultTitle: document.querySelector("#result-title"),
  resultDetail: document.querySelector("#result-detail"),
  lastWin: document.querySelector("#last-win"),
  cabinet: document.querySelector("#cabinet"),
  cabinetArt: document.querySelector("#cabinet-art"),
  leverArt: document.querySelector("#lever-art"),
  soundToggle: document.querySelector("#sound-toggle"),
  soundLabel: document.querySelector("#sound-label"),
  resetButton: document.querySelector("#reset-button"),
  helpButton: document.querySelector("#help-button"),
  helpModal: document.querySelector("#help-modal"),
  resetModal: document.querySelector("#reset-modal"),
  confirmReset: document.querySelector("#confirm-reset"),
  cancelReset: document.querySelector("#cancel-reset")
};

const numberFormat = new Intl.NumberFormat("en-US");
const reelElements = REEL_IDS.map((id) => document.getElementById(id));
const quickBetButtons = [...document.querySelectorAll("[data-bet-preset]")];
const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
let state = loadState();
let isSpinning = false;
let audioContext = null;

function loadState() {
  const initial = {
    balance: STARTING_CREDITS,
    bet: 10,
    net: 0,
    spins: 0,
    freeSpins: 0,
    soundEnabled: false,
    lastWin: 0,
    lastSymbol: ""
  };

  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (!saved || typeof saved !== "object") return initial;

    const safeInteger = (value, fallback, min = 0, max = 1_000_000_000) => {
      const parsed = Number(value);
      return Number.isSafeInteger(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
    };
    const requestedBet = safeInteger(saved.bet, initial.bet, MIN_BET, MAX_BET);
    return {
      balance: safeInteger(saved.balance, initial.balance),
      bet: Math.round(requestedBet / BET_STEP) * BET_STEP,
      net: safeInteger(saved.net, initial.net, -1_000_000_000, 1_000_000_000),
      spins: safeInteger(saved.spins, initial.spins),
      freeSpins: safeInteger(saved.freeSpins, initial.freeSpins, 0, 1000),
      soundEnabled: Boolean(saved.soundEnabled),
      lastWin: safeInteger(saved.lastWin, initial.lastWin),
      lastSymbol: SYMBOLS.some((symbol) => symbol.id === saved.lastSymbol) ? saved.lastSymbol : ""
    };
  } catch {
    return initial;
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Private browsing and locked-down file contexts may disable local storage.
  }
}

function formatCredits(value) {
  return numberFormat.format(value);
}

// Rejection sampling removes modulo bias when turning Web Crypto's uint32 into an integer range.
function randomInteger(maxExclusive) {
  if (!Number.isInteger(maxExclusive) || maxExclusive < 1 || maxExclusive > 0x100000000) {
    throw new RangeError("maxExclusive must be an integer between 1 and 2^32");
  }
  const range = 0x100000000;
  const limit = Math.floor(range / maxExclusive) * maxExclusive;
  const values = new Uint32Array(1);
  let value;
  do {
    window.crypto.getRandomValues(values);
    value = values[0];
  } while (value >= limit);
  return value % maxExclusive;
}

function drawSymbol() {
  const totalWeight = SYMBOLS.reduce((sum, symbol) => sum + symbol.weight, 0);
  let selection = randomInteger(totalWeight);
  for (const symbol of SYMBOLS) {
    if (selection < symbol.weight) return symbol;
    selection -= symbol.weight;
  }
  return SYMBOLS[0];
}

function symbolById(id) {
  return SYMBOLS.find((symbol) => symbol.id === id) || SYMBOLS[0];
}

function setCabinetState(stateName) {
  const machineState = CABINET_STATES[stateName] || CABINET_STATES.idle;
  elements.cabinetArt.src = `assets/slot-machine/${machineState.cabinet}`;
  elements.leverArt.src = `assets/slot-machine/${machineState.lever}`;
  elements.cabinet.dataset.state = stateName;
}

function showModal(modal) {
  modal.hidden = false;
  modal.querySelector("button")?.focus();
}

function hideModal(modal) {
  modal.hidden = true;
}

function makeSymbolCell(symbol) {
  const cell = document.createElement("div");
  cell.className = "symbol-cell";
  const image = document.createElement("img");
  image.src = symbol.image;
  image.alt = symbol.name;
  image.draggable = false;
  cell.append(image);
  return cell;
}

function makeTrack(reel, symbols, centerIndex, cellHeight) {
  const oldTrack = reel.querySelector(".reel-track");
  const track = document.createElement("div");
  track.className = "reel-track";
  track.style.setProperty("--cell-height", `${cellHeight}px`);
  symbols.forEach((symbol) => track.append(makeSymbolCell(symbol)));
  if (oldTrack) oldTrack.replaceWith(track);
  else reel.append(track);
  return track;
}

function centeredOffset(reelHeight, cellHeight, symbolIndex) {
  return Math.round((reelHeight - cellHeight) / 2 - symbolIndex * cellHeight);
}

function showIdleSymbol(reel, symbol) {
  const reelHeight = reel.clientHeight || 210;
  const cellHeight = Math.max(40, Math.round(reelHeight * 0.44));
  const symbols = [drawSymbol(), symbol, drawSymbol()];
  const track = makeTrack(reel, symbols, 1, cellHeight);
  track.style.transform = `translate3d(0, ${centeredOffset(reelHeight, cellHeight, 1)}px, 0)`;
}

function animateReel(reel, result, reelIndex) {
  const reelHeight = reel.clientHeight || 210;
  const cellHeight = Math.max(40, Math.round(reelHeight * 0.44));
  const symbols = Array.from({ length: CENTER_SYMBOL_INDEX + 5 }, () => drawSymbol());
  symbols[CENTER_SYMBOL_INDEX] = result;
  const track = makeTrack(reel, symbols, CENTER_SYMBOL_INDEX, cellHeight);
  const startOffset = centeredOffset(reelHeight, cellHeight, 0);
  const targetOffset = centeredOffset(reelHeight, cellHeight, CENTER_SYMBOL_INDEX);
  const duration = prefersReducedMotion ? 180 : SPIN_DURATIONS[reelIndex];

  reel.classList.add("is-spinning");
  track.style.transition = "none";
  track.style.transform = `translate3d(0, ${startOffset}px, 0)`;
  // Force layout so the browser registers the start position before the long reel roll.
  void track.offsetHeight;

  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      track.style.transition = `transform ${duration}ms cubic-bezier(.12, .77, .08, 1)`;
      track.style.transform = `translate3d(0, ${targetOffset}px, 0)`;
      window.setTimeout(() => {
        reel.classList.remove("is-spinning");
        resolve();
      }, duration + 45);
    });
  });
}

function setStatus(message, mode = "idle") {
  elements.statusMessage.textContent = message;
  elements.statusLamp.classList.toggle("is-spinning", mode === "spinning");
  elements.statusLamp.classList.toggle("is-win", mode === "win");
}

function render() {
  elements.balance.textContent = formatCredits(state.balance);
  elements.sessionNet.textContent = `${state.net > 0 ? "+" : ""}${formatCredits(state.net)}`;
  elements.sessionNet.classList.toggle("net-positive", state.net >= 0);
  elements.sessionNet.classList.toggle("net-negative", state.net < 0);
  elements.spinsPlayed.textContent = formatCredits(state.spins);
  elements.betValue.textContent = formatCredits(state.bet);
  elements.freeSpinsCount.textContent = formatCredits(state.freeSpins);
  elements.freeSpins.hidden = state.freeSpins === 0;
  elements.noCreditNote.hidden = state.balance >= state.bet || state.freeSpins > 0;
  elements.spinButton.disabled = isSpinning || (state.balance < state.bet && state.freeSpins === 0);
  elements.cabinetSpin.disabled = isSpinning || (state.balance < state.bet && state.freeSpins === 0);
  elements.betDown.disabled = isSpinning || state.bet <= MIN_BET;
  elements.betUp.disabled = isSpinning || state.bet >= MAX_BET;
  elements.resetButton.disabled = isSpinning;
  quickBetButtons.forEach((button) => {
    button.disabled = isSpinning;
    button.setAttribute("aria-pressed", String(Number(button.dataset.betPreset) === state.bet));
  });
  elements.spinLabel.textContent = isSpinning ? "REELS SPINNING" : state.freeSpins > 0 ? "USE BONUS SPIN" : "SPIN REELS";
  elements.soundToggle.setAttribute("aria-pressed", String(state.soundEnabled));
  elements.soundLabel.textContent = state.soundEnabled ? "SOUND ON" : "SOUND OFF";

  elements.lastWin.textContent = state.spins === 0 ? "—" : state.lastWin > 0 ? `+${formatCredits(state.lastWin)}` : "0";
  elements.lastWin.classList.toggle("has-win", state.lastWin > 0);
  if (isSpinning) {
    elements.resultTitle.textContent = "Reels in motion…";
    elements.resultDetail.textContent = "The reels stop one at a time.";
  } else if (state.lastSymbol) {
    const winningSymbol = symbolById(state.lastSymbol);
    elements.resultTitle.textContent = state.lastWin > 0 ? `${winningSymbol.name} match!` : "No match this time";
    elements.resultDetail.textContent = state.lastWin > 0
      ? state.lastSymbol === "seven"
        ? `${formatCredits(state.lastWin)} credits + 2 bonus spins`
        : `${formatCredits(state.lastWin)} credits paid · ${winningSymbol.multiplier}× wager`
      : "Three matching symbols wins the line.";
  } else if (state.spins > 0) {
    elements.resultTitle.textContent = "No match this time";
    elements.resultDetail.textContent = "Three matching symbols wins the line.";
  } else {
    elements.resultTitle.textContent = "Ready to play";
    elements.resultDetail.textContent = "Your next spin is waiting.";
  }

  document.querySelectorAll("[data-payout-symbol]").forEach((row) => {
    row.classList.toggle("is-active", row.dataset.payoutSymbol === state.lastSymbol && state.lastWin > 0);
  });
}

function playNotes(frequencies, spacing = 0.1) {
  if (!state.soundEnabled) return;
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    audioContext ||= new AudioContextClass();
    if (audioContext.state === "suspended") void audioContext.resume();
    const start = audioContext.currentTime;
    frequencies.forEach((frequency, index) => {
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      const onset = start + index * spacing;
      oscillator.type = "triangle";
      oscillator.frequency.setValueAtTime(frequency, onset);
      gain.gain.setValueAtTime(0.0001, onset);
      gain.gain.exponentialRampToValueAtTime(0.045, onset + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, onset + 0.17);
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start(onset);
      oscillator.stop(onset + 0.18);
    });
  } catch {
    // Sound is optional; audio restrictions never block a spin.
  }
}

async function spin() {
  if (isSpinning) return;
  if (state.freeSpins > 0) {
    state.freeSpins -= 1;
  } else if (state.balance >= state.bet) {
    state.balance -= state.bet;
    state.net -= state.bet;
  } else {
    setStatus("Not enough credits. Reset demo credits to play again.");
    render();
    return;
  }

  isSpinning = true;
  setCabinetState("spinning");
  elements.cabinet.classList.add("is-pulling");
  window.setTimeout(() => elements.cabinet.classList.remove("is-pulling"), 220);
  state.spins += 1;
  state.lastWin = 0;
  state.lastSymbol = "";
  elements.resultTitle.textContent = "Reels in motion…";
  elements.resultDetail.textContent = "The reels stop one at a time.";
  saveState();
  render();
  setStatus("The reels are spinning…", "spinning");
  playNotes([220], 0.1);

  const outcome = REEL_IDS.map(() => drawSymbol());
  await Promise.all(reelElements.map((reel, index) => animateReel(reel, outcome[index], index)));

  isSpinning = false;
  const isMatch = outcome.every((symbol) => symbol.id === outcome[0].id);
  if (isMatch) {
    const matchedSymbol = outcome[0];
    const payout = state.bet * matchedSymbol.multiplier;
    state.balance += payout;
    state.net += payout;
    state.lastWin = payout;
    state.lastSymbol = matchedSymbol.id;
    setCabinetState("win");
    elements.resultTitle.textContent = `${matchedSymbol.name} match!`;
    elements.resultDetail.textContent = `${formatCredits(payout)} credits paid · ${matchedSymbol.multiplier}× wager`;
    elements.cabinet.classList.add("is-winning");
    window.setTimeout(() => {
      elements.cabinet.classList.remove("is-winning");
      if (!isSpinning) setCabinetState("idle");
    }, 1600);

    if (matchedSymbol.id === "seven") {
      state.freeSpins += 2;
      elements.resultDetail.textContent = `${formatCredits(payout)} credits + 2 bonus spins`;
    }
    setStatus(`JACKPOT! Three ${matchedSymbol.name.toLowerCase()} on the center line.`, "win");
    playNotes(matchedSymbol.id === "bar" || matchedSymbol.id === "seven" ? [523, 659, 784, 1047] : [523, 659, 784], 0.11);
  } else {
    setCabinetState("idle");
    elements.resultTitle.textContent = "No match this time";
    elements.resultDetail.textContent = "Three matching symbols wins the line.";
    setStatus("No line this time. Give it another spin.");
    playNotes([196, 164], 0.12);
  }

  outcome.forEach((symbol, index) => showIdleSymbol(reelElements[index], symbol));
  saveState();
  render();
}

function changeBet(amount) {
  if (isSpinning) return;
  state.bet = Math.min(MAX_BET, Math.max(MIN_BET, state.bet + amount));
  state.bet = Math.round(state.bet / BET_STEP) * BET_STEP;
  saveState();
  render();
}

function setBet(amount) {
  if (isSpinning) return;
  state.bet = Math.min(MAX_BET, Math.max(MIN_BET, Number(amount)));
  state.bet = Math.round(state.bet / BET_STEP) * BET_STEP;
  saveState();
  render();
}

function openResetDialog() {
  showModal(elements.resetModal);
}

function closeResetDialog() {
  hideModal(elements.resetModal);
  elements.resetButton.focus();
}

function resetDemo() {
  state = {
    balance: STARTING_CREDITS,
    bet: 10,
    net: 0,
    spins: 0,
    freeSpins: 0,
    soundEnabled: state.soundEnabled,
    lastWin: 0,
    lastSymbol: ""
  };
  reelElements.forEach((reel) => showIdleSymbol(reel, drawSymbol()));
  elements.resultTitle.textContent = "Ready to play";
  elements.resultDetail.textContent = "Your next spin is waiting.";
  setStatus("Three matching symbols on the center line wins.");
  setCabinetState("idle");
  closeResetDialog();
  saveState();
  render();
}

elements.spinButton.addEventListener("click", spin);
elements.cabinetSpin.addEventListener("click", spin);
elements.betDown.addEventListener("click", () => changeBet(-BET_STEP));
elements.betUp.addEventListener("click", () => changeBet(BET_STEP));
quickBetButtons.forEach((button) => button.addEventListener("click", () => setBet(button.dataset.betPreset)));
elements.resetButton.addEventListener("click", openResetDialog);
elements.confirmReset.addEventListener("click", resetDemo);
elements.cancelReset.addEventListener("click", closeResetDialog);
elements.helpButton.addEventListener("click", () => showModal(elements.helpModal));
document.querySelectorAll("[data-close-modal]").forEach((button) => {
  button.addEventListener("click", () => {
    const modal = button.dataset.closeModal === "help" ? elements.helpModal : elements.resetModal;
    hideModal(modal);
    if (modal === elements.helpModal) elements.helpButton.focus();
    else elements.resetButton.focus();
  });
});
elements.soundToggle.addEventListener("click", () => {
  state.soundEnabled = !state.soundEnabled;
  saveState();
  render();
  if (state.soundEnabled) playNotes([659, 784], 0.1);
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    if (!elements.helpModal.hidden) {
      hideModal(elements.helpModal);
      elements.helpButton.focus();
    } else if (!elements.resetModal.hidden) {
      closeResetDialog();
    }
    return;
  }
  if (event.code !== "Space" || event.repeat) return;
  const target = event.target;
  if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(target.tagName))) return;
  event.preventDefault();
  void spin();
});

reelElements.forEach((reel) => showIdleSymbol(reel, drawSymbol()));
render();
