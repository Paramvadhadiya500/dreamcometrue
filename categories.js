// Names of the match categories and stages (one list, used by the server and sent to the pages).
// The keys are what is stored in the database (see migrations/005_category_and_rounds.sql).

const { tieOf } = require("./engines/badminton");      // badminton: several small matches in one

const CATEGORIES = {
  boys: "Boys",
  girls: "Girls",
  male_faculty: "Male Faculty",
  female_faculty: "Female Faculty",
  mix: "Mix",
};

const STAGES = {
  group: "Group",
  quarter_final: "Quarter Final",
  semi_final: "Semi Final",
  final: "Final",
  knockout: "Knockout",          // pickleball: the rounds before the quarter final; other sports: old matches only
};

const categoryLabel = (c) => (Object.hasOwn(CATEGORIES, c) ? CATEGORIES[c] : "");

// Doubles (user 2026-12-05; table tennis: singles only since 2026-12-30): badminton can be Singles or Doubles. Same scoring rules
// (the engines count points per side A / B), so it is only a label and the team players box (2 names);
// both count in the same points table (user 2026-12-26). Stored as config.doubles = true; old matches and every other sport are singles.
const DOUBLES_SPORTS = ["badminton"];
const isDoubles = (sport, config) =>
  DOUBLES_SPORTS.includes(sport) && config !== null && typeof config === "object" && config.doubles === true;

// The words after the competition name on the pages: "Doubles", "Practice", "Doubles · Practice" or "".
const formatLabel = (sport, config, practice) =>
  [isDoubles(sport, config) && "Doubles", tieOf(sport, config) && "Team match", practice === true && "Practice"].filter(Boolean).join(" · ");

// "" for a group match (nothing to show), otherwise the round's name.
const stageLabel = (s) => (s && s !== "group" && Object.hasOwn(STAGES, s) ? STAGES[s] : "");

module.exports = { CATEGORIES, STAGES, categoryLabel, stageLabel, DOUBLES_SPORTS, isDoubles, formatLabel };
