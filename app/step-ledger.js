// Bounded ledger of steps already done in the current task, so
// steering, auto-resume and Carry on never repeat finished work.
// Inspired by the barge-in/step-ledger idea in engahsanali's fork
// (MIT); written for Zain's fork. Only action names and coordinates
// are kept, never typed text, so nothing private is stored.
const { createHash } = require("node:crypto");

const noiseWords =
  /^(?:um+|uh+|erm+|hmm*|ah+|cough(?:ing)?|noise|silence|music|breathing|background noise|clears throat|khansi|awaaz)$/u;

// Speech recognition sometimes returns filler or room noise. That is
// not steering and must not restart or replace the task.
function isNoise(text) {
  const words = String(text || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(/\s+/u)
    .filter(Boolean);
  if (words.join(" ") === "background noise") return true;
  return words.length > 0 && words.every((w) => noiseWords.test(w));
}

// Adaptive endpointing: a short, syntactically complete command
// ("total bi likho") settles fast; a long or trailing-off utterance
// keeps the full wait so words are not cut in half.
function endpointDelay(text, stop = false) {
  if (stop) return 250;
  const words = String(text || "")
    .trim()
    .split(/\s+/u)
    .filter(Boolean);
  if (words.length <= 4) return 350;
  if (words.length <= 8) return 550;
  return 800;
}

function stepId(step) {
  const { action, x, y, x2, y2, dy, ref } = step || {};
  return createHash("sha256")
    .update(JSON.stringify({ action, x, y, x2, y2, dy, ref }))
    .digest("hex")
    .slice(0, 16);
}

class StepLedger {
  constructor(limit = 48) {
    this.limit = limit;
    this.entries = [];
    this.count = 0;
  }
  record(step, outcome = "completed") {
    if (!step?.action) return null;
    const entry = {
      index: ++this.count,
      id: stepId(step),
      summary:
        step.action +
        (step.x != null ? ` at ${step.x},${step.y}` : "") +
        (step.dy != null ? ` dy ${step.dy}` : ""),
      outcome,
    };
    this.entries.push(entry);
    if (this.entries.length > this.limit) this.entries.shift();
    return entry;
  }
  // Drop an ordered replay of steps already done; a later identical
  // click in a new context is legitimate and stays.
  remaining(steps) {
    const done = this.entries.map((e) => e.id);
    let skip = 0;
    while (
      skip < steps.length &&
      skip < done.length &&
      stepId(steps[skip]) === done[skip]
    )
      skip++;
    return steps.slice(skip);
  }
  resumeText() {
    if (!this.entries.length) return "";
    return (
      "\nSteps already done (never repeat these): " +
      this.entries
        .map((e) => `${e.index}. ${e.summary} ${e.outcome}`)
        .join("; ")
    );
  }
  clear() {
    this.entries = [];
    this.count = 0;
  }
}

module.exports = { StepLedger, isNoise, endpointDelay, stepId };
