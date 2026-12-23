const test = require("node:test");
const assert = require("node:assert/strict");
const { isRecoverable, AutoResume } = require("../app/auto-resume");

test("recoverable pauses resume by themselves", () => {
  for (const reason of [
    "Paused · The target changed. Ask again.",
    "Paused · Waiting for a new screen.",
    "Paused · Another action is pending.",
    "Paused. Ask to continue.",
    "Paused after 60 steps. Ask to continue.",
    "Gemini Live disconnected. Start again to reconnect.",
    // Slow uplink mid-task: the session closes, so carrying on
    // reconnects and resumes the saved task instead of forgetting it.
    "Gemini Live upload stalled. Check your connection.",
    // Unconfirmed scroll mid-task: resume from a fresh screenshot
    // instead of dead-ending on OK; the scroll is never replayed.
    "I couldn’t confirm the scroll. Check whether you reached the edge or move the pointer over the list.",
  ])
    assert.equal(isRecoverable(reason), true, reason);
});

test("pauses that need the person never auto-resume", () => {
  for (const reason of [
    "Paused · You took control",
    "Paused · Click the window you want to use, then try again.",
    "Paused a repeated action. Ask to continue.",
    "Paused · Duplicate tool request.",
    "Cancelled",
    "Action cancelled",
    "Windows blocked input",
    "Check your API key. The network request failed.",
    "Gemini Live connection failed. Check your network and API key.",
    "",
    undefined,
  ])
    assert.equal(isRecoverable(reason), false, String(reason));
});

test("consecutive pauses without progress are capped with backoff", () => {
  const policy = new AutoResume();
  const waits = [];
  for (let i = 0; i < 7; i++) waits.push(policy.notePause());
  assert.deepEqual(waits, [800, 1500, 3000, 5000, 8000, null, null]);
});

test("a pause after real actions counts as progress", () => {
  const policy = new AutoResume();
  for (let i = 0; i < 5; i++) policy.notePause();
  assert.equal(policy.notePause(), null);
  // The resumed attempt typed into the spreadsheet, then paused again:
  // that is a working task, not a loop, so it may carry on.
  assert.equal(policy.notePause({ acted: true }), 800);
});

test("reset forgets earlier attempts", () => {
  const policy = new AutoResume();
  policy.notePause();
  policy.notePause();
  policy.reset();
  assert.equal(policy.notePause(), 800);
});
