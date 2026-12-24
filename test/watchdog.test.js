const test = require("node:test");
const assert = require("node:assert/strict");
const { StallWatchdog } = require("../app/watchdog");
const { isBulkGrid, bulkGridHint } = require("../app/bulk-text");

function harness(options = {}) {
  let at = 0;
  let timer;
  const stalls = [];
  const watchdog = new StallWatchdog({
    limitMs: 25000,
    now: () => at,
    setTimer: (fn, ms) => (timer = { fn, ms }),
    clearTimer: () => (timer = undefined),
    onStall: (ms) => stalls.push(ms),
    ...options,
  });
  return {
    watchdog,
    stalls,
    advance: (ms) => (at += ms),
    tick: () => timer?.fn(),
    armed: () => timer !== undefined,
  };
}

test("working with no progress stalls once, then needs new progress", () => {
  const h = harness();
  h.watchdog.beat();
  h.advance(24999);
  assert.equal(h.watchdog.check(), false);
  h.advance(1);
  assert.equal(h.watchdog.check(), true);
  assert.deepEqual(h.stalls, [25000]);
  // It does not keep firing: only fresh progress re-arms it.
  h.advance(60000);
  assert.equal(h.watchdog.check(), false);
  assert.equal(h.armed(), false);
  h.watchdog.beat();
  h.advance(25000);
  assert.equal(h.watchdog.check(), true);
  assert.equal(h.stalls.length, 2);
});

test("progress keeps resetting the stall clock", () => {
  const h = harness();
  h.watchdog.beat();
  for (let i = 0; i < 10; i++) {
    h.advance(20000);
    h.watchdog.beat();
    assert.equal(h.watchdog.check(), false);
  }
  assert.deepEqual(h.stalls, []);
});

test("waiting for the person or idle is not a stall", () => {
  let active = false;
  const h = harness({ active: () => active });
  h.watchdog.beat();
  h.advance(120000);
  assert.equal(h.watchdog.check(), false);
  // The wait does not count against the next turn either.
  active = true;
  h.advance(1000);
  assert.equal(h.watchdog.check(), false);
  h.advance(25000);
  assert.equal(h.watchdog.check(), true);
});

test("stop disarms and a longer local-model limit is honoured", () => {
  const h = harness();
  h.watchdog.beat();
  h.watchdog.stop();
  h.advance(60000);
  assert.equal(h.watchdog.check(), false);
  h.watchdog.setLimit(90000);
  h.watchdog.beat();
  h.advance(30000);
  assert.equal(h.watchdog.check(), false);
  h.advance(60000);
  assert.equal(h.watchdog.check(), true);
});

test("a spreadsheet block is bulk, ordinary typing is not", () => {
  assert.equal(
    isBulkGrid("Item\tAmount\nSales\t100\nTotal\t=SUM(B2:B2)"),
    true,
  );
  assert.equal(isBulkGrid("A\tB\tC\tD"), true);
  assert.equal(isBulkGrid("Subsidiary"), false);
  assert.equal(isBulkGrid("Hello\nworld"), false);
  assert.equal(isBulkGrid("one\ttab only"), false);
  assert.equal(isBulkGrid(""), false);
  assert.equal(isBulkGrid(undefined), false);
  assert.equal(isBulkGrid("x\t".repeat(3000)), false);
  assert.match(bulkGridHint, /ONE type action/);
  assert.match(bulkGridHint, /never type cell by cell/);
});
