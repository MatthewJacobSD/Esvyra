// Apply the saved (or system) theme before the first paint so there is no flash.
// A file, not an inline script, so the Content-Security-Policy can stay script-src 'self'.
(function () {
  try {
    var saved = localStorage.getItem("esvyra:theme");
    var dark = saved ? saved === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  } catch (e) {
    document.documentElement.dataset.theme = "light";
  }
})();
