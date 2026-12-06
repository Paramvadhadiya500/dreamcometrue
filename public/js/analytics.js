// Cloudflare Web Analytics (visits per day, pages, countries; no cookies) for the student pages only.
// Loaded ONLY on the real site, so the laptop, the tests and a demo copy never send fake visits.
// The token is not a secret: every visitor can read it in the page source. Not on admin.html or scorer.html:
// the admin page keeps its login in localStorage and must not run scripts from another site.
// The student pages' Content-Security-Policy (server.js) allows exactly these two Cloudflare addresses.
(function () {
  const REAL_SITE = ["spoural.in", "www.spoural.in"];
  if (!REAL_SITE.includes(location.hostname)) return;
  const s = document.createElement("script");
  s.defer = true;
  s.src = "https://static.cloudflareinsights.com/beacon.min.js";
  s.setAttribute("data-cf-beacon", '{"token": "5da0cb1835c54d36a29f06d88adf034b"}');
  document.head.appendChild(s);
})();
