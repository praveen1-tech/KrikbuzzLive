const { DEMO_MATCH_ID, ensureDemoMatch, emitBall } = require('./match.service');

const DEFAULT_INTERVAL_MS = 2500;

let isRunning = false;
let timerId = null;
let currentIntervalMs = DEFAULT_INTERVAL_MS;

/**
 * Start the always-live demo ball loop using non-overlapping scheduled ticks
 * so at least one ball is emitted every <= 3 seconds forever.
 */
async function startDemoSimulator({ intervalMs = DEFAULT_INTERVAL_MS } = {}) {
  if (isRunning) return;
  isRunning = true;
  currentIntervalMs = intervalMs;

  await ensureDemoMatch();

  const scheduleNext = (delayMs) => {
    if (!isRunning) return;
    timerId = setTimeout(tick, delayMs);
    if (typeof timerId.unref === 'function') {
      timerId.unref();
    }
  };

  const tick = async () => {
    if (!isRunning) return;
    const startedAt = Date.now();
    try {
      await emitBall(DEMO_MATCH_ID, null, { autoResetDemo: true });
    } catch (err) {
      console.error('Demo simulator tick error:', err.message);
    }
    const elapsed = Date.now() - startedAt;
    const nextDelay = Math.max(200, intervalMs - elapsed);
    scheduleNext(nextDelay);
  };

  // Emit an initial tick quickly after boot, then sustain intervalMs cadence.
  scheduleNext(Math.min(500, intervalMs));
}

function stopDemoSimulator() {
  isRunning = false;
  if (timerId) {
    clearTimeout(timerId);
    timerId = null;
  }
}

function pauseDemoSimulator() {
  stopDemoSimulator();
  return getSimulatorStatus();
}

async function resumeDemoSimulator() {
  await startDemoSimulator({ intervalMs: currentIntervalMs });
  return getSimulatorStatus();
}

function getSimulatorStatus() {
  return {
    running: isRunning,
    intervalMs: currentIntervalMs,
  };
}

module.exports = {
  startDemoSimulator,
  stopDemoSimulator,
  pauseDemoSimulator,
  resumeDemoSimulator,
  getSimulatorStatus,
};
