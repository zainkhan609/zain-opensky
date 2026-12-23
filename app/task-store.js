const fs = require("node:fs");

// Remember the last unfinished request across a restart or crash, so
// "Carry on" still knows what was asked. Only the words are kept, in a
// private file next to the preferences. A week-old request is stale:
// the screen it referred to is long gone.
const maxAge = 7 * 24 * 60 * 60 * 1000;

function saveTask(file, text, now = Date.now()) {
  if (!file || typeof text !== "string" || !text.trim()) return;
  try {
    fs.writeFileSync(
      file,
      JSON.stringify({ text: text.slice(0, 2000), at: now }),
      { mode: 0o600 },
    );
  } catch {
    // Remembering is a convenience. A full disk must not stop the request.
  }
}

function loadTask(file, now = Date.now()) {
  try {
    const saved = JSON.parse(fs.readFileSync(file, "utf8"));
    if (
      typeof saved?.text !== "string" ||
      !saved.text.trim() ||
      typeof saved.at !== "number" ||
      now - saved.at > maxAge
    )
      return undefined;
    return saved.text;
  } catch {
    return undefined;
  }
}

function clearTask(file) {
  if (!file) return;
  try {
    fs.rmSync(file, { force: true });
  } catch {}
}

module.exports = { saveTask, loadTask, clearTask };
