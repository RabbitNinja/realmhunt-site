// Light by day and the Dusk look at night, on the visitor's own clock, like the app's Auto look.
(function () {
  var DAY_STARTS = 7, NIGHT_STARTS = 19;
  var root = document.documentElement;
  function apply() {
    var hour = new Date().getHours();
    var theme = hour >= DAY_STARTS && hour < NIGHT_STARTS ? "light" : "dark";
    if (root.dataset.theme === theme) return;
    root.dataset.theme = theme;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = getComputedStyle(root).getPropertyValue("--bg").trim();
  }
  apply();
  setInterval(apply, 60 * 1000);
})();
