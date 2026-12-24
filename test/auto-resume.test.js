const test = require("node:test");
const assert = require("node:assert/strict");
const {
  isRecoverable,
  asksInsteadOfActing,
  AutoResume,
} = require("../app/auto-resume");
const { modelSteps, maxSteps } = require("../app/commands");

// Classification table from auditing every error/pause message in
// trouble.js, main.js (finish/stop/problem), gemini.js, realtime.js,
// codex.js, commands.js validation and controls/guard.js. Everything
// recoverable resumes by itself from a fresh screenshot with the saved
// task; only needs-person messages wait for a button press.
const recoverable = [
  // Pauses (guard / main / providers)
  "Paused · The target changed. Ask again.",
  "Paused · Waiting for a new screen.",
  "Paused · Another action is pending.",
  "Paused · The pointer moved off target",
  "Paused · That action had no visible effect.",
  "Paused · Couldn’t confirm this button. No second click was sent.",
  "Paused · The completed call changed.",
  "Paused · Click the window on the shared screen, then carry on.",
  "Paused · Click the window you want to use, then try again.",
  "Paused · GNOME couldn’t confirm your keyboard layout.",
  "Paused · Open the app in Wayland mode to type.",
  "Paused. Ask to continue.",
  "Paused after 20 steps.",
  "Paused after 20 steps. Ask to continue.",
  "Paused after 60 steps. Ask to continue.",
  "No current screen. Paused.",
  "Display changed. Ask again.",
  "The active window changed.",
  "The workflow target changed.",
  "Waiting for a screen image. Retry your request.",
  "Focus a window before opening Opensky.",
  // Unconfirmed actions (trouble.js unsure + finish/stop paths)
  "I couldn’t confirm the scroll. Check whether you reached the edge or move the pointer over the list.",
  "Check the text in the field before typing again. I couldn’t confirm it appeared.",
  "Check which field has the keyboard before pressing the key again.",
  "The control didn’t confirm its new state. Check it before clicking again.",
  "Check whether the app opened behind another window.",
  "Opensky couldn’t confirm the result. It stopped to avoid a second click.",
  "Paused · An action (type) could not be confirmed.",
  "Paused · An action (press) could not be confirmed.",
  "Paused · An action (click) could not be confirmed.",
  "Paused · An app launch could not be confirmed.",
  "Did that work?",
  // Validation / model batch errors (commands.js)
  "Expected 1–8 actions",
  "Unsupported action",
  "Unsupported app",
  "Unsupported shortcut",
  "Unsupported tool request.",
  "Invalid text",
  "Invalid scroll amount",
  "Invalid position",
  "Invalid region",
  "Record 1–15 seconds",
  "The model sent an invalid response.",
  "Action did not match the spoken command.",
  "A pointing request can only draw a marker.",
  "One window only allows typing, navigation keys and verified buttons.",
  "Could not open CapCut.",
  "CapCut was not found in the Start Menu. Click its desktop or taskbar icon instead.",
  // Model / tool format errors (gemini / realtime / codex / chat)
  "Invalid Gemini Live message.",
  "Invalid Gemini Live tool call.",
  "Invalid OpenAI Realtime message.",
  "Invalid OpenAI Realtime response.",
  "Invalid Realtime tool call.",
  "Invalid tool arguments from OpenAI.",
  "Invalid tool arguments from Custom gateway.",
  "Unknown tool",
  "No response from Custom gateway.",
  "No answer from this model.",
  "The model stream failed.",
  "The model response ended early.",
  "ChatGPT ended the turn during an action.",
  "ChatGPT request interrupted.",
  "Response interrupted.",
  "Codex request failed.",
  "Expected a PNG screenshot",
  "Missing Gemini Live screen frame.",
  "Gemini Live needs a JPEG screen frame.",
  "Missing screen image.",
  "Opensky couldn’t see the screen.",
  "Screen capture timed out.",
  // Connection, timeout, stall, server (all providers)
  "Gemini Live disconnected. Start again to reconnect.",
  "Gemini Live upload stalled. Check your connection.",
  "Gemini Live timed out. Start again to retry.",
  "Gemini Live connection timed out.",
  "Gemini Live connection failed. Try again.",
  "Could not reach Gemini Live. Check your network or proxy settings.",
  "Could not resolve the Gemini Live server. Check your network and DNS.",
  "Gemini Live is temporarily unavailable. Try again shortly.",
  "Gemini Live request failed. Check model access and quota.",
  "Disconnected. Try again.",
  "Connection timed out.",
  "OpenAI Realtime connection timed out. Try again.",
  "OpenAI Realtime connection failed. Try again.",
  "Could not reach OpenAI Realtime. Check your network or proxy settings.",
  "Codex disconnected.",
  "Codex timed out during turn/start",
  "Could not launch Codex. Check the CLI installation.",
  "fetch failed",
  "The server stopped.",
  "Rate limit reached. Try again soon.",
  // Unknown future provider text must not dead-end the task either.
  "Something entirely new went wrong.",
];

const needsPerson = [
  // Stop / cancel / took control
  "Paused · You took control",
  "Paused. You took over.",
  "Cancelled",
  "Action cancelled",
  "Sign-in was cancelled.",
  // Sensitive-action approval (incl. its timeout sheet)
  "No answer, so Opensky stopped",
  // API key / sign-in / auth
  "Check your API key. The network request failed.",
  "Gemini Live connection failed. Check your network and API key.",
  "Add a Google Gemini API key in Settings.",
  "Add an OpenRouter API key in Settings.",
  "Sign in with ChatGPT in Opensky Settings.",
  "Sign in with ChatGPT in Settings first. Opensky adds the Codex CLI for you.",
  "Unauthorized",
  "Forbidden",
  // Repeated identical action / duplicate tool request (loop guard)
  "Paused a repeated action. Ask to continue.",
  "Paused · Duplicate tool request.",
  "Paused · Duplicate or missing tool ID.",
  "Paused · Duplicate or overlapping tool request.",
  // Windows blocked the input itself
  "Windows blocked input",
  "Windows blocked input to this window.",
  // Not errors
  "Done",
  "Listening…",
  "",
  "   ",
  undefined,
  null,
  42,
];

test("every recoverable error or pause resumes by itself", () => {
  for (const reason of recoverable)
    assert.equal(isRecoverable(reason), true, reason);
});

test("only needs-person pauses never auto-resume", () => {
  for (const reason of needsPerson)
    assert.equal(isRecoverable(reason), false, String(reason));
});

test("a batch over the limit runs its first actions instead of erroring", () => {
  const step = { action: "wait", effect: "none" };
  const steps = modelSteps(Array(maxSteps + 4).fill(step), null, null);
  assert.equal(steps.length, maxSteps);
});

test("an empty batch still errors, and that error is recoverable", () => {
  assert.throws(() => modelSteps([], null, null), /Expected 1–8 actions/);
  assert.equal(isRecoverable("Expected 1–8 actions"), true);
});

test("consecutive pauses without progress are capped with backoff", () => {
  const policy = new AutoResume();
  const waits = [];
  for (let i = 0; i < 7; i++) waits.push(policy.notePause());
  assert.deepEqual(waits, [400, 800, 1500, 3000, 5000, null, null]);
});

test("a pause after real actions counts as progress", () => {
  const policy = new AutoResume();
  for (let i = 0; i < 5; i++) policy.notePause();
  assert.equal(policy.notePause(), null);
  // The resumed attempt typed into the spreadsheet, then paused again:
  // that is a working task, not a loop, so it may carry on.
  assert.equal(policy.notePause({ acted: true }), 400);
});

test("acted pauses still cannot resume forever in total", () => {
  const policy = new AutoResume();
  // Each attempt acts a little, then pauses: the consecutive count
  // keeps resetting, but the total bound ends the Working loop.
  for (let i = 0; i < 12; i++)
    assert.notEqual(policy.notePause({ acted: true }), null);
  assert.equal(policy.notePause({ acted: true }), null);
  policy.reset();
  assert.equal(policy.notePause({ acted: true }), 400);
});

test("reset forgets earlier attempts", () => {
  const policy = new AutoResume();
  policy.notePause();
  policy.notePause();
  policy.reset();
  assert.equal(policy.notePause(), 400);
});

test("a model question instead of acting resumes instead of showing", () => {
  for (const message of [
    "Which sheet should I use?",
    "Should I continue with the next question?",
    "Please confirm which account to use.",
    "Tell me which file to open.",
    "Kya main agla sawal karun?",
  ])
    assert.equal(asksInsteadOfActing(message), true, message);
  // Mid-task, any question ending the turn is an interruption.
  assert.equal(
    asksInsteadOfActing("The first table is in. Want the totals too?", {
      acted: true,
    }),
    true,
  );
});

test("answers and safety questions still reach the person", () => {
  for (const message of [
    "Done",
    "The total is 73,790. The question asked for netting, so I netted it.",
    "Should I delete this file?",
    "Shall I pay this invoice?",
    "Please sign in first, then I can continue.",
    "What is your API key?",
  ])
    assert.equal(asksInsteadOfActing(message, { acted: true }), false, message);
  // Before any action, an answer containing a question mark is shown.
  assert.equal(
    asksInsteadOfActing(
      "The paper asks: what is netting? It means offsetting.",
    ),
    false,
  );
});
