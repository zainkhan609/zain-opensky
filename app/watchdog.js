// Watchdog for a bar stuck on "Working".
//
// A model turn can stall with no error at all: the provider holds the
// turn open, deltas trickle, or a round trip never returns, and the
// person just watches "Working" while nothing happens. The provider
// deadlines are long (Gemini 30s, chat completions 90s, local models
// 120s) and some reset on every streamed character, so they do not
// bound a stall the person can see.
//
// This watches for real progress only — a turn starting, a screenshot
// taken, a batch of actions running, a step executing — never for
// streamed commentary. If none of that happens for `limitMs` while a
// task is busy, it fires once so main.js can cancel the stalled turn
// and carry on by itself from a fresh screenshot with the saved task
// and progress notes (the auto-resume cap still bounds repeats, so a
// model that stalls every time ends on the Paused sheet, not in an
// endless Working loop). While a review question is open or nothing
// is busy, the clock resets instead of firing: waiting for the
// person is not a stall.
class StallWatchdog {
  constructor({
    limitMs = 25000,
    checkMs = 1000,
    onStall = () => {},
    active = () => true,
    now = () => Date.now(),
    setTimer = setInterval,
    clearTimer = clearInterval,
  } = {}) {
    this.limitMs = limitMs;
    this.checkMs = checkMs;
    this.onStall = onStall;
    this.active = active;
    this.now = now;
    this.setTimer = setTimer;
    this.clearTimer = clearTimer;
    this.last = null;
    this.timer = undefined;
  }

  // Local models legitimately think far longer than a cloud turn.
  setLimit(limitMs) {
    if (Number.isFinite(limitMs) && limitMs > 0) this.limitMs = limitMs;
  }

  // Real progress happened. Starts watching if it wasn't already.
  beat() {
    this.last = this.now();
    if (this.timer === undefined) {
      this.timer = this.setTimer(() => this.check(), this.checkMs);
      this.timer?.unref?.();
    }
  }

  stop() {
    if (this.timer !== undefined) this.clearTimer(this.timer);
    this.timer = undefined;
    this.last = null;
  }

  // Returns true when it fired. Fires at most once per stall: the
  // timer stops, and only new progress (beat) re-arms it.
  check() {
    if (this.last === null) return false;
    const at = this.now();
    if (!this.active()) {
      // Idle, listening, or waiting on the person: not a stall, and
      // the wait must not count against the next turn.
      this.last = at;
      return false;
    }
    if (at - this.last < this.limitMs) return false;
    const stalledFor = at - this.last;
    this.stop();
    this.onStall(stalledFor);
    return true;
  }
}

module.exports = { StallWatchdog };
