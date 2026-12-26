// The 17 teams of the event (user 2026-12-26). The points tables have exactly these teams.
// "CIVIL & EE-CSPIT" is one team.
const TEAMS = [
  "IIIM", "CMPICA", "PDPIAS", "ARIP", "MTIN", "BDIAS", "RPCP",
  "IT-CSPIT", "CE-CSPIT", "CSE-CSPIT", "EC-CSPIT", "CIVIL & EE-CSPIT", "AIML-CSPIT", "MECHANICAL-CSPIT",
  "CSE-DEPSTAR", "CE-DEPSTAR", "IT-DEPSTAR",
];

// Capitals, spaces, dashes and the order of the words do not matter: "ce cspit" and "CSPIT-CE" = "CE-CSPIT".
const keyOf = (s) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w && w !== "and").sort().join(" ");
const BY_KEY = new Map(TEAMS.map((t) => [keyOf(t), t]));

// Which of the 17 teams a typed name means, or null: "CE-CSPIT", "Rahul (CE-CSPIT)", "CE-CSPIT (Rahul)".
// Never guesses: "CSE" alone is null, because it can be CSE-CSPIT or CSE-DEPSTAR.
function teamOf(name) {
  const s = typeof name === "string" ? name : "";
  const inside = [...s.matchAll(/\(([^()]*)\)/g)].map((m) => m[1]);
  for (const part of [s, ...inside, s.replace(/\([^()]*\)/g, " ")]) {
    const team = BY_KEY.get(keyOf(part));
    if (team) return team;
  }
  return null;
}

module.exports = { TEAMS, teamOf };
