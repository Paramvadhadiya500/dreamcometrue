// The teams of the event (user 2026-12-26). The points tables have exactly these teams:
// 17 student teams (Boys, Girls, Mix) and 16 faculty teams (Male Faculty, Female Faculty).
// "CIVIL & EE-CSPIT" is one team.
const TEAMS = [
  "IIIM", "CMPICA", "PDPIAS", "ARIP", "MTIN", "BDIAS", "RPCP",
  "IT-CSPIT", "CE-CSPIT", "CSE-CSPIT", "EC-CSPIT", "CIVIL & EE-CSPIT", "AIML-CSPIT", "MECHANICAL-CSPIT",
  "CSE-DEPSTAR", "CE-DEPSTAR", "IT-DEPSTAR",
];

const FACULTY_TEAMS = [
  "ARIP", "RPCP", "MTIN", "CMPICA", "BDIAS", "IIIM", "PDPIAS", "DEPSTAR",
  "CSPIT Civil + Mechanical + Workshop", "CSPIT CE + AIML", "CSPIT IT + CSE", "CSPIT EC + E.E. + E.M.D.",
  "CHARUSAT-A", "CHARUSAT-B", "SN Joshi Mess Staff", "CHRF",
];
const isFaculty = (category) => category === "male_faculty" || category === "female_faculty";
const teamsFor = (category) => (isFaculty(category) ? FACULTY_TEAMS : TEAMS);

// Capitals, spaces, dashes, dots and the order of the words do not matter: "ce cspit" and "CSPIT-CE" = "CE-CSPIT".
const keyOf = (s) => s.toLowerCase().replace(/\./g, "").split(/[^a-z0-9]+/).filter((w) => w && w !== "and").sort().join(" ");
const keysOf = (teams) => new Map(teams.map((t) => [keyOf(t), t]));
const STUDENT_KEYS = keysOf(TEAMS);
const FACULTY_KEYS = keysOf(FACULTY_TEAMS);

// Which team of this category a typed name means, or null: "CE-CSPIT", "Rahul (CE-CSPIT)", "CE-CSPIT (Rahul)".
// Never guesses: "CSE" alone is null, because it can be CSE-CSPIT or CSE-DEPSTAR.
function teamOf(name, category) {
  const keys = isFaculty(category) ? FACULTY_KEYS : STUDENT_KEYS;
  const s = typeof name === "string" ? name : "";
  const inside = [...s.matchAll(/\(([^()]*)\)/g)].map((m) => m[1]);
  for (const part of [s, ...inside, s.replace(/\([^()]*\)/g, " ")]) {
    const team = keys.get(keyOf(part));
    if (team) return team;
  }
  return null;
}

module.exports = { TEAMS, FACULTY_TEAMS, teamsFor, teamOf };
