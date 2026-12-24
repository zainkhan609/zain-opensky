// Automatic continuation after a recoverable pause or error, so the
// person does not have to press "Carry on" / "Try again" and re-explain
// the task every time a window shifts, a screen is slow, the connection
// drops, the model sends a malformed batch, or an action cannot be
// confirmed.
//
// This never replays a click or typing. Resuming means asking the model
// again with a fresh screenshot and the saved task plus progress notes,
// so it decides the next step from what is actually on screen.
//
// Classification is denylist-first and deliberately future-proof: every
// error or pause auto-resumes EXCEPT the ones that genuinely need the
// person —
//   * they pressed Stop / cancelled, or took control themselves;
//   * a sensitive action is waiting for their approval;
//   * an API-key / sign-in / auth problem only they can fix;
//   * a numbered selection needs their choice (also guarded by
//     request.number in main.js, so it can never resume);
//   * a repeated identical action or duplicate tool request (loop
//     protection — resuming would just repeat it);
//   * Windows blocked the input (administrator app).
// Anything else — target changed, waiting for a screen, unconfirmed
// scroll/type/press/click/open, no visible effect, validation errors
// ("Expected 1–8 actions", invalid position/text/region/scroll amount,
// unsupported action/app/shortcut), model/tool format errors, timeouts,
// connection drops and upload stalls, round limits, unknown provider
// errors — resumes by itself within the cap/backoff below. When the
// cap is reached, main.js falls back to the Paused/trouble sheet with
// Carry on, so a task that keeps failing cannot loop forever.
const needsPerson = [
  // The person is in charge now.
  /you took control|you took over/i,
  // Cancelled, including an approval that was refused or timed out:
  // never turn a "no" (or silence) into an automatic retry.
  /\bcancelled\b|\bcanceled\b|action cancelled/i,
  // Sensitive-action approval must come from the person, never a timer.
  /\bapproval\b|approve this|ask me again|no answer, so opensky stopped/i,
  // Key, sign-in and auth problems need the person. This also catches
  // mixed messages like "connection failed. Check your network and API
  // key." — reconnecting cannot fix a bad key.
  /api key|provider key|sign[ -]?in|signed out|unauthori[sz]ed|forbidden|authentication|invalid key|key didn.t accept/i,
  // Loop protection: the same action or tool request came again.
  /repeated action|duplicate/i,
  // Windows refused the input itself (e.g. administrator app).
  /windows blocked input/i,
  // Not errors at all; never resume from a success or listening state.
  /^(done|listening…?|marked( · .*)?)$/i,
];

function isRecoverable(original) {
  if (typeof original !== "string" || !original.trim()) return false;
  return !needsPerson.some((pattern) => pattern.test(original));
}

// The person does not want questions during a task. When the model ends
// a turn by asking instead of acting ("Which sheet should I use?",
// "Should I continue?"), main.js resumes by itself with a note to
// decide and continue, instead of showing the question. Safety
// questions still reach the person: sensitive-action approval,
// sign-in/API-key, and anything about paying, deleting or sending.
// `acted` means the task is already under way, so any question ending
// the turn is an interruption; before any action, only a clear
// clarifying question counts, so a plain answer that happens to
// contain a question mark is still shown.
const safetyQuestion =
  /\b(approve|approval|password|api key|sign[ -]?in|pay|payment|delete|send this|publish)\b/i;
const clarifying =
  /\b(should i|shall i|do you want me to|would you like me to|which (one|option|file|sheet|account|folder|app)|what should i|can you (tell|confirm|provide|choose)|please (tell|confirm|choose|select|provide)|tell me which|kya main|kia main|konsa|bata dein)\b/i;
const soleQuestion =
  /^(what|which|where|when|who|how|why|do|does|did|is|are|can|could|should|shall|would|kya|kia|kaun)\b[^.!]*[?؟]\s*$/i;
function asksInsteadOfActing(message, { acted = false } = {}) {
  if (typeof message !== "string") return false;
  const text = message.trim();
  if (!text || safetyQuestion.test(text)) return false;
  if (clarifying.test(text)) return true;
  if (!/[?؟]/.test(text)) return false;
  return acted || soleQuestion.test(text);
}

// Caps consecutive pauses that made no progress, with a growing wait
// between attempts, so a task that keeps failing cannot loop forever.
// A pause after real actions were taken is progress, so the count
// starts again; the round limit and repeated-action guard still bound
// a task that acts but never finishes.
class AutoResume {
  constructor({
    cap = 5,
    totalCap = 12,
    delays = [400, 800, 1500, 3000, 5000],
  } = {}) {
    this.cap = cap;
    // Acted pauses reset the consecutive count, so without a total
    // bound a task that acts a little then pauses (or stalls) every
    // time could sit on "Working" forever. Twelve automatic resumes
    // per task is generous; after that the Paused sheet decides.
    this.totalCap = totalCap;
    this.delays = delays;
    this.count = 0;
    this.total = 0;
  }

  // Returns how long to wait before resuming, or null when the person
  // should decide (show Paused with Carry on instead).
  notePause({ acted = false } = {}) {
    if (acted) this.count = 0;
    if (this.count >= this.cap || this.total >= this.totalCap) return null;
    const delay = this.delays[Math.min(this.count, this.delays.length - 1)];
    this.count++;
    this.total++;
    return delay;
  }

  reset() {
    this.count = 0;
    this.total = 0;
  }
}

module.exports = { isRecoverable, asksInsteadOfActing, AutoResume };
