// One entry per sport. To add a sport later, add a file here and one line below.
const engines = {
  table_tennis: require("./tableTennis"),
  simple: require("./simple"),
  cricket: require("./cricket"),
  volleyball: require("./volleyball"),
  basketball: require("./basketball"),
  kabaddi: require("./kabaddi"),
  football: require("./football"),
  tug_of_war: require("./tugOfWar"),
  badminton: require("./badminton"),
  pickleball: require("./pickleball"),
  handball: require("./handball"),
  frisbee: require("./frisbee"),
  valorant: require("./stream"),     // live stream link only, no scoring
  bgmi: require("./stream"),         // live stream link only, no scoring
};

function getEngine(sport) {
  return Object.hasOwn(engines, sport) ? engines[sport] : null;
}

module.exports = { getEngine };
