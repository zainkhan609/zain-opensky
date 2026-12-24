const test = require("node:test");
const assert = require("node:assert/strict");
const { dragPath, performDrag, dragHint } = require("../app/drag");
const { validate, validateModel, tool } = require("../app/commands");
const { needsReview, mutates } = require("../app/controls/guard");
const { cost, needsHand } = require("../app/controls/cost");
const { instructions } = require("../app/realtime");
const { createRunner } = require("../app/headless/runner");

test("drag path travels in small steps and ends exactly at the end", () => {
  const points = dragPath({ x: 100, y: 200 }, { x: 500, y: 200 });
  assert.ok(points.length >= 6);
  assert.deepEqual(points.at(-1), { x: 500, y: 200 });
  for (let i = 1; i < points.length; i++)
    assert.ok(points[i].x > points[i - 1].x);
});

test("performDrag presses, moves, and always releases", async () => {
  const log = [];
  await performDrag({
    from: { x: 0, y: 0 },
    to: { x: 100, y: 0 },
    delay: async () => {},
    move: async (p) => log.push(["move", p.x]),
    button: async (down) => log.push(["button", down]),
  });
  assert.deepEqual(log[0], ["move", 0]);
  assert.deepEqual(log[1], ["button", true]);
  assert.deepEqual(log.at(-1), ["button", false]);
  assert.ok(log.filter(([kind]) => kind === "move").length > 3);

  // A takeover mid-drag still releases the button.
  const stopped = [];
  let checks = 0;
  await assert.rejects(
    performDrag({
      from: { x: 0, y: 0 },
      to: { x: 100, y: 0 },
      delay: async () => {},
      check: async () => {
        if (++checks > 3) throw Error("Paused · You took control");
      },
      move: async () => {},
      button: async (down) => stopped.push(down),
    }),
    /took control/,
  );
  assert.deepEqual(stopped, [true, false]);
});

test("drag is a validated, reviewed, mutating action everywhere", () => {
  const step = { action: "drag", x: 200, y: 800, x2: 600, y2: 800 };
  assert.deepEqual(validate([step]), [step]);
  assert.equal(validateModel([{ ...step, effect: "none" }]).length, 1);
  for (const bad of [
    { action: "drag", x: 200, y: 800 },
    { action: "drag", x: 200, y: 800, x2: 200, y2: 800 },
    { action: "drag", x: -1, y: 800, x2: 600, y2: 800 },
    { action: "drag", x: 200, y: 800, x2: 1200, y2: 800 },
  ])
    assert.throws(() => validate([bad]), /Invalid/);
  assert.equal(needsReview(step), true);
  assert.equal(mutates(step), true);
  // Dragging something named Delete costs like clicking it; an
  // unnamed drag with a declared effect needs a hand in review modes.
  assert.equal(
    cost({ ...step, effect: "none" }, { item: { name: "Delete clip" } }),
    "delete",
  );
  assert.equal(needsHand(step, "unknown", null), true);
  // The tool schema carries the end point, and every provider is
  // told how to edit video and paste tables in bulk.
  const props = tool.parameters.properties.steps.items.properties;
  assert.ok(props.x2 && props.y2);
  assert.match(tool.description, /drag/);
  assert.match(tool.description, /ONE type action/);
  assert.match(instructions, /CapCut/);
  assert.match(instructions, /drag its left or right edge to trim/);
  assert.match(dragHint, /split\/cut/);
});

test("headless runner drags press-move-release in screen space", async () => {
  const log = [];
  let pointer = { x: 200, y: 200 };
  const driver = {
    typing: () => false,
    move: async (p) => {
      log.push(["move", p.x, p.y]);
      pointer = p;
    },
    button: async (down, p) => log.push(["button", down, p.x, p.y]),
    click: async () => {},
    scroll: async () => {},
    press: async () => {},
    type: async () => {},
  };
  const screen = {
    bounds: async () => ({ x: 100, y: 50, width: 1280, height: 800 }),
    cursor: async () => pointer,
  };
  await createRunner({
    driver,
    screen,
    platform: "linux",
    delay: async () => {},
  }).act([{ action: "drag", x: 250, y: 750, x2: 750, y2: 750 }]);
  const buttons = log.filter(([kind]) => kind === "button");
  assert.deepEqual(buttons, [
    ["button", true, 420, 650],
    ["button", false, 1060, 650],
  ]);
  assert.ok(log.filter(([kind]) => kind === "move").length > 3);
  assert.deepEqual(log.at(-1), ["button", false, 1060, 650]);
});
