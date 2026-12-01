// Live-stream-only sports (Valorant, BGMI): no scorer, no score. The admin gives a YouTube live link.
// LIVE by the clock: from the start time until the admin deletes the match (user's choice, 2026-12-01).
// Boys only. Never in the points table (no result).
//
// The engine exists so the rest of the server treats it like any sport, but it refuses EVERY scoring action.

const STREAM_SPORTS = ["valorant", "bgmi"];
const STREAM_CATEGORIES = ["boys"];
const NO_SCORING = "no scoring for this sport: it is a live stream only";

const isStreamSport = (sport) => STREAM_SPORTS.includes(sport);

// The only places a link may point to. Anything else (another site, javascript:, http://) is refused,
// so a wrong or harmful link can never reach the students' phones.
const YOUTUBE_HOSTS = ["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"];
const URL_MAX = 300;

// The cleaned link, or { error } when it is not a YouTube https link.
function checkStreamUrl(value) {
  const bad = { error: "YouTube link: paste the full link, starting with https:// (youtube.com or youtu.be)" };
  if (typeof value !== "string") return bad;
  const t = value.trim();
  if (!t) return { error: "YouTube link is required for this sport" };
  if (t.length > URL_MAX) return { error: "YouTube link is too long (at most " + URL_MAX + " characters)" };
  if (/[\s\u0000-\u001f\u007f]/.test(t)) return bad;
  let u;
  try { u = new URL(t); } catch (e) { return bad; }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return bad;
  if (!YOUTUBE_HOSTS.includes(u.hostname.toLowerCase())) return bad;
  return { url: u.href };
}

// Home page status: "live" from the start time on (no end: the admin deletes the match), else "upcoming".
function streamStatus(startTime, now) {
  return startTime && new Date(startTime).getTime() <= now ? "live" : "upcoming";
}

// ----- the engine interface (see engines/index.js) -----
function compute() {
  return { stream: true, status: "live", winner: null };
}
function validate() {
  return NO_SCORING;
}
function result() {
  return null;                       // never in the points table
}
function headline() {
  return "Watch live on YouTube";
}

module.exports = {
  compute, validate, result, headline,
  STREAM_SPORTS, STREAM_CATEGORIES, NO_SCORING, isStreamSport, checkStreamUrl, streamStatus,
};
