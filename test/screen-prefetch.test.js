const test = require("node:test");
const assert = require("node:assert/strict");
const { ScreenPrefetch, fingerprint } = require("../app/screen-prefetch");
const { withGpu, gpuProgram } = require("../app/whisper");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const img = (byte = 7) => ({
  getSize: () => ({ width: 4, height: 2 }),
  toBitmap: () => Buffer.alloc(32, byte),
  isEmpty: () => false,
});

test("prefetch reuses only fresh matching picture", async () => {
  let now = 0;
  const pre = new ScreenPrefetch({
    capture: async () => img(),
    ttl: 900,
    now: () => now,
  });
  await pre.warm();
  now = 500;
  assert.ok(pre.take(fingerprint(img())));
  await pre.warm();
  now = 2000;
  assert.equal(pre.take(), undefined);
});

test("prefetch failure falls back silently", async () => {
  const pre = new ScreenPrefetch({
    capture: async () => {
      throw Error("no screen");
    },
  });
  await pre.warm();
  assert.equal(pre.take(), undefined);
});

test("gpu whisper only when file already present", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gpu-"));
  const list = ["whisper-server.exe", "whisper-server-compat.exe"];
  assert.deepEqual(withGpu(dir, list, "win32", "x64"), list);
  fs.writeFileSync(path.join(dir, gpuProgram), "");
  assert.deepEqual(withGpu(dir, list, "win32", "x64"), [
    gpuProgram,
    ...list,
  ]);
  assert.deepEqual(withGpu(dir, list, "linux", "x64"), list);
});
