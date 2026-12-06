// Light / dark mode for the student pages (index.html, match.html). User decisions 2026-12-06:
// - LIGHT is the default (also on a phone set to dark: we do not follow the phone setting).
// - One button at the top ("☾ Dark" while light, "☀ Light" while dark) switches the mode.
// - The choice is saved on the phone (localStorage) and used on every student page and on the next visit.
//
// How it works: dark mode = the attribute data-theme="dark" on <html>. base.css has a
// [data-theme="dark"] block that gives the color tokens (--bg, --text, ...) their dark values,
// so every rule that uses var(--...) changes color by itself. No other file needs to know about the mode.
//
// This file is loaded in <head>, BEFORE the page is drawn: a student who chose dark never sees a white flash.
(function () {
  "use strict";
  var KEY = "theme";
  // the phone's browser bar (<meta name="theme-color">): a meta tag cannot use var(), so the values are here.
  // Same as --header in base.css for each mode: change both together.
  var BAR_COLOR = { light: "#1e3a8a", dark: "#132a47" };

  // localStorage can throw (blocked storage, some private modes): then simply light, and nothing is saved.
  function savedTheme() {
    try { return localStorage.getItem(KEY) === "dark" ? "dark" : "light"; } catch (e) { return "light"; }
  }
  function saveTheme(theme) {
    try { localStorage.setItem(KEY, theme); } catch (e) { /* not saved: the mode still changes for this page */ }
  }
  function currentTheme() {
    return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
  }

  function applyTheme(theme) {
    var root = document.documentElement;
    if (theme === "dark") root.setAttribute("data-theme", "dark");
    else root.removeAttribute("data-theme");
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", BAR_COLOR[theme]);
    // The button says what a tap DOES: in light mode "Dark", in dark mode "Light" (the icon is switched by base.css).
    var next = theme === "dark" ? "light" : "dark";
    var buttons = document.querySelectorAll("[data-theme-toggle]");
    for (var i = 0; i < buttons.length; i++) {
      var word = buttons[i].querySelector(".theme-word");
      if (word) word.textContent = next === "dark" ? "Dark" : "Light";
      buttons[i].setAttribute("aria-label", "Switch to " + next + " mode");
      buttons[i].hidden = false;   // hidden in the HTML: without this script the button would do nothing
    }
  }

  applyTheme(savedTheme());   // now, in <head>: the colors are right from the first paint

  document.addEventListener("DOMContentLoaded", function () {
    applyTheme(currentTheme());   // the buttons exist now: set their word and show them
    var buttons = document.querySelectorAll("[data-theme-toggle]");
    for (var i = 0; i < buttons.length; i++) {
      buttons[i].addEventListener("click", function () {
        var next = currentTheme() === "dark" ? "light" : "dark";
        saveTheme(next);
        applyTheme(next);
      });
    }
  });
})();
