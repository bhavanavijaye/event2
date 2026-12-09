/** Pure helpers shared by the browser app and the unit tests (UMD: works in Node and the browser). */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Checks = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const MIN_SCHEDULE = 6, MIN_CHECKLIST = 10, TOLERANCE = 0.01;

  /** Format a number as Indian rupees, e.g. 150000 -> ₹1,50,000 */
  function inr(n) { return "₹" + Math.round(n).toLocaleString("en-IN"); }

  /** Parse model output that may be wrapped in markdown fences. Throws on invalid JSON. */
  function parseJSON(text) { return JSON.parse(String(text).replace(/```json|```/g, "").trim()); }

  /** Deterministic checks the Devil's Advocate cannot skip. Returns issues per section. */
  function hardChecks(state, totalBudget) {
    const out = { schedule: [], budget: [], checklist: [] };
    const lines = (state.budget && state.budget.items) || [];
    const sum = lines.reduce((a, x) => a + (+x.amount || 0), 0);
    if (Math.abs(sum - totalBudget) > totalBudget * TOLERANCE)
      out.budget.push(`Budget lines add up to ${inr(sum)} but the total budget is ${inr(totalBudget)}. Fix it to match exactly.`);
    if (lines.some(x => !(+x.amount > 0))) out.budget.push("A budget line has a zero or invalid amount.");
    if (((state.schedule && state.schedule.items) || []).length < MIN_SCHEDULE)
      out.schedule.push("Schedule has too few entries; add setup, arrival, main programme, food and teardown.");
    if (((state.checklist && state.checklist.items) || []).length < MIN_CHECKLIST)
      out.checklist.push("Checklist has fewer than 10 tasks.");
    return out;
  }

  /** Readiness score: 100 minus 12 per section still disputed after the final review. */
  function readiness(disputedSections) { return Math.max(0, 100 - 12 * disputedSections); }

  return { inr, parseJSON, hardChecks, readiness, MIN_SCHEDULE, MIN_CHECKLIST };
});
