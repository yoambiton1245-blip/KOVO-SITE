/**
 * Runs before the first paint (a normal, blocking script, kept tiny).
 * - "js": scripts run.
 * - "motion": the cinematic layer may run (no reduced-motion wish, no Save-Data). CSS lays out the pinned
 *   scenes only under this class, so reduced-motion visitors get a calm, ordinary page from the first frame.
 */
(function () {
  var html = document.documentElement;
  html.classList.add("js");
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var save = navigator.connection && navigator.connection.saveData;
  if (reduce || save) return;
  html.classList.add("motion");
})();
