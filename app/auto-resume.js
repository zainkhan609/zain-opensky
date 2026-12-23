// Automatic continuation after a recoverable pause, so the person does
// not have to press "Carry on" every time the target shifts, a new screen
// is slow to arrive, the connection drops or the round limit is reached.
//
// This never replays a click or typing. Resuming means asking the model
// again with a fresh screenshot and the saved task, so it decides the
// next step from what is actually on screen. Pauses that need the person
// (they took control, a window must be chosen, an approval is pending, a
// repeated action) never resume by themselves.

// Exact pause reasons that are safe to continue from a fresh screenshot.
const recoverable = new Set([
  "Paused · The target changed. Ask again.",
  "Paused · Waiting for a new screen.",
  "Paused · Another action is pending.",
  "Paused · The pointer moved off target",
  // The round limit: continuing starts a fresh set of rounds on the
  // same saved task instead of stopping mid-job.
  "Paused. Ask to continue.",
  // The uplink backlog grew too large mid-task (slow connection while
  // streaming voice/screen). The session is closed by then, so carrying
  // on reconnects and resumes the saved task; nothing is replayed.
  "Gemini Live upload stalled. Check your connection.",
  // A scroll whose effect could not be confirmed (the list may already
  // be at its edge, or the redraw was slow). Resuming looks at a fresh
  // screenshot and lets the model decide; the scroll is never replayed.
  "I couldn’t confirm the scroll. Check whether you reached the edge or move the pointer over the list.",
]);

function isRecoverable(original) {
  if (typeof original !== "string") return false;
  if (recoverable.has(original)) return true;
  // "Paused after 60 steps. Ask to continue." (round limit, other clients)
  if (/^Paused after \d+ steps\. Ask to continue\.$/.test(original))
    return true;
  // A dropped connection, once reconnecting has already been tried.
  // Auth and key problems are not recoverable: they need the person.
  if (/API key|sign in|unauthori[sz]ed|forbidden/i.test(original)) return false;
  return /disconnected|lost the connection|connection failed|network|timed out|upload stalled|check your connection/i.test(
    original,
  );
}

// Caps consecutive pauses that made no progress, with a growing wait
// between attempts, so a task that keeps failing cannot loop forever.
// A pause after real actions were taken is progress, so the count
// starts again; the round limit and repeated-action guard still bound
// a task that acts but never finishes.
class AutoResume {
  constructor({ cap = 5, delays = [800, 1500, 3000, 5000, 8000] } = {}) {
    this.cap = cap;
    this.delays = delays;
    this.count = 0;
  }

  // Returns how long to wait before resuming, or null when the person
  // should decide (show Paused with Carry on instead).
  notePause({ acted = false } = {}) {
    if (acted) this.count = 0;
    if (this.count >= this.cap) return null;
    const delay = this.delays[Math.min(this.count, this.delays.length - 1)];
    this.count++;
    return delay;
  }

  reset() {
    this.count = 0;
  }
}

module.exports = { isRecoverable, AutoResume };
