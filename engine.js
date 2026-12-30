// ---- Table tennis rules (unchanged from Lesson 3) ----
function computeTableTennis(events, bestOf = 3) {
    const gamesToWin = Math.ceil(bestOf / 2);
    let pointsA = 0, pointsB = 0;
    let gamesA = 0, gamesB = 0;
    const finishedGames = [];
    let winner = null;

    for (const e of events) {
        if (winner) break;                       // match is over, ignore extra events
        if (e.type !== "point") continue;

        if (e.team === "A") pointsA++;
        else if (e.team === "B") pointsB++;
        else continue;

        const top = Math.max(pointsA, pointsB);
        const lead = Math.abs(pointsA - pointsB);

        if (top >= 11 && lead >= 2) {            // game finished
            if (pointsA > pointsB) gamesA++; else gamesB++;
            finishedGames.push([pointsA, pointsB]);
            pointsA = 0;
            pointsB = 0;
            if (gamesA === gamesToWin) winner = "A";
            if (gamesB === gamesToWin) winner = "B";
        }
    }

    return {
        pointsA, pointsB, gamesA, gamesB,
        bestOf,                                  // the match page shows "Game 2 of 3" (2026-12-05)
        finishedGames, winner,
        status: winner ? "finished" : "live",
    };
}

// ---- Undo handling (now works for ANY kind of event) ----
// Replays the log: every undo cancels the most recent event still counted.
// Entries UNDO never takes back: kabaddi "raid started" (shown only). UNDO takes back the newest OTHER entry,
// so a scorer who tapped "CSE raids" and then presses UNDO still takes back the last scoring entry.
// Other sports have no such entries: for them nothing changes.
const NOT_UNDOABLE = new Set(["raid_start"]);

function effectivePoints(events) {
    const stack = [];
    for (const e of events) {
        if (e.type === "undo") {
            for (let i = stack.length - 1; i >= 0; i--) {
                if (!NOT_UNDOABLE.has(stack[i].type)) { stack.splice(i, 1); break; }
            }
        } else {
            stack.push(e);
        }
    }
    return stack;
}

// how many entries UNDO can still take back (the scorer page greys UNDO out at 0)
function undoableCount(events) {
    return effectivePoints(events).filter((e) => !NOT_UNDOABLE.has(e.type)).length;
}

// true when an UNDO would take something back
function canUndo(events) {
    return undoableCount(events) > 0;
}

// ---- START MATCH (optional, every sport except cricket and football) ----
// "start" = the scorer pressed START MATCH before the first score: students see the match as LIVE (0-0).
// It never changes a score, so the sport engines never see it (scoringEvents removes it).
// UNDO takes it back like any other entry: then the match is "not started" again.
// Cricket has the toss, football KICK-OFF, handball THROW-OFF and frisbee START 1ST HALF for the same job, so there the server refuses it.
// Valorant / BGMI have no scoring at all (live by the clock, engines/stream.js).
const START = "start";
const NO_SCORING = "no scoring for this sport: it is a live stream only";
const NO_START_BUTTON = { cricket: "record the toss to start", football: "press KICK-OFF to start", handball: "press THROW-OFF to start", frisbee: "press START 1ST HALF to start", valorant: NO_SCORING, bgmi: NO_SCORING,
    table_tennis: "table tennis is never live: enter the final result after the match" };

// the entries the sport engine computes the score from (after undo, without START MATCH)
function scoringEvents(events) {
    return effectivePoints(events).filter((e) => e.type !== START);
}

// true when the match has begun: at least one entry still counts (START MATCH, a score, a toss, ...).
// Everything undone again = not started.
function hasStarted(events) {
    return effectivePoints(events).length > 0;
}

// why START MATCH is refused now, or null when it is allowed
function startProblem(sport, events) {
    if (NO_START_BUTTON[sport]) return NO_START_BUTTON[sport];
    if (hasStarted(events)) return "match already started";
    return null;
}

module.exports = { computeTableTennis, effectivePoints, canUndo, undoableCount, NOT_UNDOABLE, START, scoringEvents, hasStarted, startProblem };