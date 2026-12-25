// Steering while working: Zain's rule is "kam karta rahay lakin mari
// baat sunay" — keep working and listen. Speaking or typing during a
// task does not cancel it; the new words are folded into the task
// (an addition, or a change where the latest words win) and work
// carries on. Only an explicit stop word stops: stop, ruko, band
// karo and their close forms, as the whole utterance. "Band karo
// wala button dabao" is an instruction about a button, not a stop.
const { spokenStop } = require("./languages");

const stopPhrases = new Set([
  "stop karo",
  "stop kar do",
  "stop kardo",
  "ruko",
  "ruk jao",
  "ruk ja",
  "rukjao",
  "rok do",
  "rokdo",
  "band karo",
  "band kar do",
  "band kardo",
  "bas karo",
  "bas kar do",
  "task band karo",
  "task band kar do",
  "ye task band karo",
  "ye task band kar do",
  "ya task band kar do",
  "is task ko band karo",
  "is task ko band kar do",
  "kaam band karo",
  "kaam band kar do",
  "ye kaam band kar do",
  "bas ruk jao",
  "ab ruk jao",
  "stop it",
  "stop the task",
  "رکو",
  "رک جاؤ",
  "روک دو",
  "بند کرو",
  "بند کر دو",
  "اسٹاپ",
]);

function clean(text) {
  return String(text || "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/\s+/gu, " ")
    .trim()
    .replace(/[.!?؟۔]+$/u, "")
    .trim();
}

function stopCommand(text) {
  if (typeof text !== "string") return false;
  return spokenStop(text) || stopPhrases.has(clean(text));
}

// Is this a fresh utterance, rather than more fragments of the words
// already remembered? Live transcripts arrive cumulative, so an
// extension of the current text is the same utterance still being
// spoken; anything else while a task is active is steering.
function freshUtterance(current, text) {
  const now = clean(text);
  if (!now) return false;
  const before = clean(current);
  if (!before) return true;
  return !now.startsWith(before) && !before.startsWith(now);
}

// Fold an update into the task. The original stays, the update is
// marked as the latest word, and conflicts resolve in its favour, so
// carrying on after a pause or restart still knows both.
function combinedTask(original, update) {
  const base = String(original || "").trim();
  const extra = String(update || "").trim();
  if (!base) return extra;
  if (!extra || clean(base).includes(clean(extra))) return base;
  return (
    base +
    "\nUpdate from the user while working: " +
    extra +
    "\nIncorporate this update into the task above: keep every part it does not change, let it win where it conflicts, and do not repeat steps already done."
  );
}

// Returned by the workflow hook when final spoken words were taken
// as steering, so the provider does not also submit them as a new
// request or report them as a finished reply.
const STEERED = Symbol("steered");

module.exports = { stopCommand, freshUtterance, combinedTask, STEERED };
