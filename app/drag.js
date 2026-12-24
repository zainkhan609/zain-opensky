// Press-move-release dragging, for timeline editors and sliders.
//
// A video editor does not respond to clicks alone: moving a clip,
// trimming its edge, scrubbing the playhead, dragging a slider or
// selecting a range all need the button held down while the pointer
// travels, in small steps the app can follow. One jump from start to
// end is often read as a click, or the clip is dropped where the
// pointer first moved.
//
// performDrag is platform-free: the caller supplies move/button in
// whatever coordinate space its driver uses, plus a check() that
// throws on Stop/takeover. The button is always released, even when
// a check throws mid-drag, so a cancelled drag never leaves the
// person's mouse held down. Nothing is retried: if a step fails, the
// drag stops where it is and the guard/auto-resume decides from a
// fresh screenshot, without replaying the drag blindly.
const { setTimeout: sleep } = require("node:timers/promises");

// Intermediate points from `from` to `to`, ending exactly at `to`.
// More steps for longer drags, bounded so a full-screen drag still
// finishes in about a second.
function dragPath(from, to, steps) {
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  const count = steps ?? Math.min(24, Math.max(6, Math.round(distance / 40)));
  const points = [];
  for (let i = 1; i <= count; i++)
    points.push({
      x: Math.round(from.x + ((to.x - from.x) * i) / count),
      y: Math.round(from.y + ((to.y - from.y) * i) / count),
    });
  return points;
}

async function performDrag({
  from,
  to,
  move,
  button,
  check = async () => {},
  delay = sleep,
  steps,
  holdMs = 120,
  stepMs = 35,
}) {
  await check();
  await move(from);
  // Let the app notice what is under the pointer before pressing:
  // timeline clips select on hover/press, and pressing too early
  // drags whatever was selected before.
  await delay(60);
  await check();
  let down = false;
  try {
    await button(true, from);
    down = true;
    // A short hold after pressing lets the editor pick the clip up
    // before it starts moving; without it, fast drags just click.
    await delay(holdMs);
    for (const point of dragPath(from, to, steps)) {
      await check();
      await move(point);
      await delay(stepMs);
    }
    await check();
    await delay(60);
  } finally {
    if (down) await button(false, to).catch(() => {});
  }
}

// What the model is told about dragging and video editing, in the
// tool description and the central instructions.
const dragHint =
  "Use drag with x,y for the start point and x2,y2 for the end point to press, move and release: drag a clip along a video timeline, drag a clip edge to trim it, drag the playhead, a slider, a scrollbar, a selection or a window. For video editing (CapCut, Premiere, similar): click the clip first to select it, drag its body to move it, drag its left or right edge to trim, and use keyboard shortcuts for split/cut, delete, undo and play/pause instead of hunting menus; inspect the new screen after each drag before the next one, and never repeat a drag that had no visible effect — zoom the timeline or drag a shorter distance instead.";

module.exports = { dragPath, performDrag, dragHint };
