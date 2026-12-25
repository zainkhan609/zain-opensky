const test = require("node:test");
const assert = require("node:assert/strict");
const {
  stopCommand,
  freshUtterance,
  combinedTask,
} = require("../app/steering");

test("only an explicit stop word stops, in English, Roman Urdu and Urdu", () => {
  for (const text of [
    "stop",
    "Stop.",
    "stop listening",
    "ruko",
    "Ruk jao!",
    "rok do",
    "band karo",
    "band kar do",
    "bas karo",
    "رکو",
    "بند کرو",
  ])
    assert.equal(stopCommand(text), true, text);
});

test("talking about stopping is steering, not a stop", () => {
  for (const text of [
    "band karo wala button dabao",
    "ruko, pehle sheet kholo",
    "stop wala column delete karo",
    "ye wala band kar do aur dusra kholo",
    "sheet may total bi likho",
    "",
  ])
    assert.equal(stopCommand(text), false, text);
});

test("cumulative fragments are one utterance, new words are steering", () => {
  assert.equal(freshUtterance("sheet kholo", "sheet kholo aur"), false);
  assert.equal(freshUtterance("sheet kholo aur total", "sheet kholo"), false);
  assert.equal(freshUtterance("sheet kholo", "total bi likho"), true);
  assert.equal(freshUtterance("", "total bi likho"), true);
  assert.equal(freshUtterance("sheet kholo", "  "), false);
});

test("an update folds into the task and wins conflicts", () => {
  const combined = combinedTask(
    "AFM question sheet may solve karo",
    "answer Urdu may bi samjhao",
  );
  assert.match(combined, /AFM question sheet may solve karo/);
  assert.match(combined, /Update from the user while working: answer Urdu/);
  assert.match(combined, /let it win where it conflicts/);
  assert.match(combined, /do not repeat steps already done/);
  // Repeating the same update does not stack it twice.
  assert.equal(combinedTask(combined, "answer Urdu may bi samjhao"), combined);
  assert.equal(combinedTask("", "CapCut kholo"), "CapCut kholo");
});

test("task stop phrases stop, talking about a task does not", () => {
  for (const text of [
    "ye task band kar do",
    "task band karo",
    "is task ko band kar do",
    "kaam band kar do",
    "bas ruk jao",
  ])
    assert.equal(stopCommand(text), true, text);
  assert.equal(stopCommand("ye task band karne wala button dabao"), false);
});
