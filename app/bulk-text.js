// Bulk grid text for spreadsheets and tables.
//
// Typing a table cell by cell — type, tab, type, tab, enter — costs
// one model round trip (screenshot upload, thinking, guard settle
// waits) per few cells, so a whole AFM answer crawls and the bar sits
// on "Working" while almost nothing appears. A spreadsheet accepts a
// whole block at once: tab-separated columns and newline-separated
// rows in a single paste fill every cell, formulas included.
//
// The model is told to send that block as ONE type action. This
// decides when a type action is such a block, so the executor can
// paste it through the clipboard in one go instead of sending
// thousands of paced keystrokes (15 ms apart on Windows, a 4,000
// character table would take a minute of typing alone).
//
// Only a real grid qualifies — at least one tab AND at least two
// rows, or several tabs in one row — so ordinary text, a chat
// message with a line break, or a single cell keeps the normal
// typing path with its per-character focus checks. The length cap
// matches the type-action validation limit in commands.js.
function isBulkGrid(text) {
  if (typeof text !== "string" || text.length < 5 || text.length > 5000)
    return false;
  const tabs = text.split("\t").length - 1;
  if (!tabs) return false;
  const rows = text.replace(/\r\n?/g, "\n").split("\n");
  const filled = rows.filter((row) => row.includes("\t"));
  return filled.length >= 2 || tabs >= 3;
}

// What the model is told, in the tool description and the central
// instructions, so every provider does this the same way.
const bulkGridHint =
  'For a spreadsheet, table or form, never type cell by cell (type, tab, type): click the first cell, then send the whole block in ONE type action as tab-separated columns and newline-separated rows, formulas included (for example "Item\\tAmount\\nSales\\t100\\nTotal\\t=SUM(B2:B2)"), up to about 4000 characters, then inspect the new screen before the next block.';

module.exports = { isBulkGrid, bulkGridHint };
