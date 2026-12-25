const test = require("node:test");
const assert = require("node:assert/strict");
const {
  StepLedger,
  isNoise,
  endpointDelay,
} = require("../app/step-ledger");

test("ledger records bounded steps without typed text", () => {
  const ledger = new StepLedger(3);
  for (let i = 0; i < 5; i++)
    ledger.record({ action: "click", x: i, y: i, text: "secret" });
  assert.equal(ledger.entries.length, 3);
  assert.ok(!ledger.resumeText().includes("secret"));
  assert.match(ledger.resumeText(), /never repeat/);
});

test("remaining drops only an ordered replay prefix", () => {
  const ledger = new StepLedger();
  ledger.record({ action: "click", x: 1, y: 2 });
  ledger.record({ action: "press", ref: 3 });
  const steps = [
    { action: "click", x: 1, y: 2 },
    { action: "press", ref: 3 },
    { action: "click", x: 1, y: 2 },
  ];
  assert.deepEqual(ledger.remaining(steps), [steps[2]]);
});

test("noise is not steering", () => {
  for (const text of ["um", "uh hmm", "cough", "background noise"])
    assert.equal(isNoise(text), true, text);
  for (const text of ["ruko", "total bi likho", "sheet kholo"])
    assert.equal(isNoise(text), false, text);
});

test("endpointing is fast for short complete commands", () => {
  assert.equal(endpointDelay("ruko", true), 250);
  assert.equal(endpointDelay("total bi likho"), 350);
  assert.equal(
    endpointDelay("pehle sheet kholo phir total check karo"),
    550,
  );
  assert.equal(
    endpointDelay("ye lambi baat hai jo abhi khatam nahi hui aur chal rahi hai"),
    800,
  );
});
