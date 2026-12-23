const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { saveTask, loadTask, clearTask } = require("../app/task-store");

test("the last task survives a restart and can be cleared", (t) => {
  const file = path.join(
    fs.mkdtempSync(path.join(os.tmpdir(), "opensky-task-")),
    "last-task.json",
  );
  t.after(() =>
    fs.rmSync(path.dirname(file), { recursive: true, force: true }),
  );
  assert.equal(loadTask(file), undefined);
  saveTask(file, "Open Chrome and play the ACCA lecture", 1000, [
    "Paused: the target changed.",
  ]);
  assert.deepEqual(loadTask(file, 2000), {
    text: "Open Chrome and play the ACCA lecture",
    progress: ["Paused: the target changed."],
  });
  // A week later the request is stale and forgotten.
  assert.equal(loadTask(file, 1000 + 8 * 24 * 60 * 60 * 1000), undefined);
  clearTask(file);
  assert.equal(loadTask(file, 2000), undefined);
  // Blank requests are never remembered.
  saveTask(file, "   ", 1000);
  assert.equal(loadTask(file, 2000), undefined);
});
