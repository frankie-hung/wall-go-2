"use strict";

var assert = require("assert");
var WallGo = require("../js/logic.js");

var passed = 0;
var failed = 0;

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log("  ok  " + name);
  } catch (err) {
    failed += 1;
    console.error("  FAIL " + name);
    console.error(err && err.stack ? err.stack : err);
  }
}

function labels(moves) {
  return moves
    .map(function (d) {
      return WallGo.coordLabel(d.r, d.c);
    })
    .sort();
}

function pieceAt(state, r, c) {
  for (var i = 0; i < state.pieces.length; i++) {
    var p = state.pieces[i];
    if (p.r === r && p.c === c) return p;
  }
  return null;
}

function makeRng(seed) {
  var a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test("round pieces start on B2/F6 and F2/B6", function () {
  var s = WallGo.createGame();
  assert.equal(s.phase, "placement");
  assert.equal(s.current, 0);
  assert.deepStrictEqual(s.placementQueue, [0, 1, 1, 0]);
  assert.equal(WallGo.coordLabel(1, 1), "B2");
  assert.equal(WallGo.coordLabel(5, 5), "F6");
  assert.equal(WallGo.coordLabel(1, 5), "F2");
  assert.equal(WallGo.coordLabel(5, 1), "B6");
  var coral = s.pieces
    .filter(function (p) {
      return p.player === 0 && p.kind === "round";
    })
    .map(function (p) {
      return WallGo.coordLabel(p.r, p.c);
    })
    .sort();
  var indigo = s.pieces
    .filter(function (p) {
      return p.player === 1 && p.kind === "round";
    })
    .map(function (p) {
      return WallGo.coordLabel(p.r, p.c);
    })
    .sort();
  assert.deepStrictEqual(coral, ["B2", "F6"]);
  assert.deepStrictEqual(indigo, ["B6", "F2"]);
});

test("colours keep their squares when Indigo moves first", function () {
  var s = WallGo.createGame({ firstPlayer: 1 });
  assert.equal(s.current, 1);
  assert.deepStrictEqual(s.placementQueue, [1, 0, 0, 1]);
  assert.equal(pieceAt(s, 1, 1).player, 0);
  assert.equal(pieceAt(s, 5, 5).player, 0);
  assert.equal(pieceAt(s, 1, 5).player, 1);
  assert.equal(pieceAt(s, 5, 1).player, 1);
  s = WallGo.placeSquare(s, 0, 0);
  assert.equal(pieceAt(s, 0, 0).player, 1);
  assert.equal(s.current, 0);
  s = WallGo.placeSquare(s, 0, 6);
  assert.equal(pieceAt(s, 0, 6).player, 0);
  assert.equal(s.current, 0);
  s = WallGo.placeSquare(s, 6, 6);
  assert.equal(s.current, 1);
  s = WallGo.placeSquare(s, 6, 0);
  assert.equal(s.phase, "select");
  assert.equal(s.current, 1);
});

test("placement rejects occupied squares and does not record a failed click", function () {
  var session = WallGo.createSession();
  assert.throws(function () {
    session.placeSquare(1, 1);
  });
  assert.equal(session.getState().placementIndex, 0);
  assert.equal(session.canUndo(), false);
  assert.throws(function () {
    WallGo.placeSquare(WallGo.createGame(), -1, 0);
  });
  assert.throws(function () {
    WallGo.placeSquare(WallGo.createGame(), 1.5, 1);
  });
});

test("placement does not mutate the previous state", function () {
  var s = WallGo.createGame();
  var next = WallGo.placeSquare(s, 0, 0);
  assert.equal(s.pieces.length, 4);
  assert.equal(s.phase, "placement");
  assert.equal(s.placementIndex, 0);
  assert.equal(next.pieces.length, 5);
  assert.equal(next.placementIndex, 1);
  assert.equal(pieceAt(next, 0, 0).kind, "square");
});

test("published opening: D4's square and C5's square have the listed moves", function () {
  var s = WallGo.createGame();
  s = WallGo.placeSquare(s, 3, 3); // Coral D4
  s = WallGo.placeSquare(s, 2, 3); // Indigo D3
  s = WallGo.placeSquare(s, 3, 4); // Indigo E4
  s = WallGo.placeSquare(s, 4, 2); // Coral C5
  assert.equal(s.phase, "select");
  assert.equal(s.current, 0);
  var d4 = pieceAt(s, 3, 3);
  var c5 = pieceAt(s, 4, 2);
  assert.equal(d4.player, 0);
  assert.equal(c5.player, 0);
  assert.deepStrictEqual(labels(WallGo.legalMoves(s, d4.id)), ["B4", "C4", "D5", "D6"]);
  assert.deepStrictEqual(labels(WallGo.legalMoves(s, c5.id)), ["A5", "B5", "C3", "C4", "C6", "C7", "D5", "E5"]);
  var b2 = s.pieces.find(function (p) {
    return p.id === "c-round-b2";
  });
  var f6 = s.pieces.find(function (p) {
    return p.id === "c-round-f6";
  });
  assert.equal(WallGo.legalMoves(s, b2.id).length, 8);
  assert.equal(WallGo.legalMoves(s, f6.id).length, 8);
  WallGo.legalMoves(s, b2.id).forEach(function (d) {
    var dr = Math.abs(d.r - b2.r);
    var dc = Math.abs(d.c - b2.c);
    assert.equal(Math.max(dr, dc), 1);
  });
  WallGo.legalMoves(s, c5.id).forEach(function (d) {
    var dr = Math.abs(d.r - c5.r);
    var dc = Math.abs(d.c - c5.c);
    assert.ok(dr === 0 || dc === 0);
    assert.ok(dr + dc === 1 || dr + dc === 2);
  });
  assert.equal(WallGo.legalMoves(s, pieceAt(s, 2, 3).id).length, 0);
});

test("square geometry on an open board, including the edge", function () {
  var s = WallGo.createGame();
  s.phase = "select";
  s.current = 0;
  s.pieces = [{ id: "sq", player: 0, kind: "square", r: 3, c: 3 }];
  assert.deepStrictEqual(labels(WallGo.legalMoves(s, "sq")), ["B4", "C4", "D2", "D3", "D5", "D6", "E4", "F4"]);
  s.pieces = [{ id: "sq", player: 0, kind: "square", r: 0, c: 0 }];
  assert.deepStrictEqual(labels(WallGo.legalMoves(s, "sq")), ["A2", "A3", "B1", "C1"]);
});

test("round geometry reaches neighbours and diagonals, never two straight", function () {
  var s = WallGo.createGame();
  s.phase = "select";
  s.current = 0;
  s.pieces = [{ id: "rd", player: 0, kind: "round", r: 3, c: 3 }];
  assert.deepStrictEqual(labels(WallGo.legalMoves(s, "rd")), ["C3", "C4", "C5", "D3", "D5", "E3", "E4", "E5"]);
  s.pieces = [{ id: "rd", player: 0, kind: "round", r: 0, c: 0 }];
  assert.deepStrictEqual(labels(WallGo.legalMoves(s, "rd")), ["A2", "B1", "B2"]);
});

test("a wall or a piece blocks a step, and a diagonal needs one open bend", function () {
  var s = WallGo.createGame();
  s.phase = "select";
  s.current = 0;
  s.pieces = [
    { id: "sq", player: 0, kind: "square", r: 3, c: 3 },
    { id: "block", player: 1, kind: "round", r: 3, c: 4 },
  ];
  s.walls = ["h:2:3"];
  assert.deepStrictEqual(labels(WallGo.legalMoves(s, "sq")), ["B4", "C4", "D5", "D6"]);

  s.pieces = [{ id: "rd", player: 0, kind: "round", r: 3, c: 3 }];
  s.walls = ["h:2:3"];
  var withNorthWall = labels(WallGo.legalMoves(s, "rd"));
  assert.ok(withNorthWall.indexOf("D3") === -1);
  assert.ok(withNorthWall.indexOf("C3") !== -1);
  assert.ok(withNorthWall.indexOf("E3") !== -1);

  s.walls = ["h:2:3", "v:3:2"];
  var bothPaths = labels(WallGo.legalMoves(s, "rd"));
  assert.ok(bothPaths.indexOf("C3") === -1);
  assert.ok(bothPaths.indexOf("C4") === -1);
  assert.ok(bothPaths.indexOf("E3") !== -1);

  s.pieces = [
    { id: "rd", player: 0, kind: "round", r: 3, c: 3 },
    { id: "block", player: 1, kind: "square", r: 3, c: 4 },
  ];
  s.walls = ["h:2:3"];
  var blockedBend = labels(WallGo.legalMoves(s, "rd"));
  assert.ok(blockedBend.indexOf("E3") === -1);
  assert.ok(blockedBend.indexOf("E4") === -1);
  assert.ok(blockedBend.indexOf("C3") !== -1);
});

test("two-step square moves need an empty intermediate and a clear second edge", function () {
  var s = WallGo.createGame();
  s.phase = "select";
  s.current = 0;
  s.pieces = [
    { id: "sq", player: 0, kind: "square", r: 3, c: 3 },
    { id: "mid", player: 1, kind: "round", r: 3, c: 4 },
  ];
  s.walls = [];
  var moves = labels(WallGo.legalMoves(s, "sq"));
  assert.ok(moves.indexOf("E4") === -1);
  assert.ok(moves.indexOf("F4") === -1);

  s.pieces = [{ id: "sq", player: 0, kind: "square", r: 3, c: 3 }];
  s.walls = ["v:3:3"];
  moves = labels(WallGo.legalMoves(s, "sq"));
  assert.ok(moves.indexOf("E4") === -1);
  assert.ok(moves.indexOf("F4") === -1);
  assert.ok(moves.indexOf("D5") !== -1);
});

test("a sealed square cannot be entered, and a border is not a placeable wall", function () {
  var s = WallGo.createGame();
  s.phase = "select";
  s.current = 0;
  s.pieces = [{ id: "sq", player: 0, kind: "square", r: 0, c: 1 }];
  s.walls = ["v:0:0", "h:0:0"];
  assert.deepStrictEqual(labels(WallGo.legalMoves(s, "sq")), ["B2", "B3", "C1", "D1"]);
  assert.ok(labels(WallGo.legalMoves(s, "sq")).indexOf("A1") === -1);

  s.walls = [];
  s = WallGo.movePiece(s, "sq", 0, 0);
  var keys = WallGo.legalWalls(s)
    .map(function (w) {
      return w.key;
    })
    .sort();
  assert.deepStrictEqual(keys, ["h:0:0", "v:0:0"]);
  assert.throws(function () {
    WallGo.placeWall(s, "north-border");
  });
});

test("moving then walling passes the turn and blocks the new edge", function () {
  var s = WallGo.createGame();
  s = WallGo.placeSquare(s, 3, 3);
  s = WallGo.placeSquare(s, 2, 3);
  s = WallGo.placeSquare(s, 3, 4);
  s = WallGo.placeSquare(s, 4, 2);
  var d4 = pieceAt(s, 3, 3);
  s = WallGo.movePiece(s, d4.id, 5, 3);
  assert.equal(s.phase, "wall");
  assert.equal(pieceAt(s, 5, 3).id, d4.id);
  assert.ok(
    WallGo.legalWalls(s).some(function (w) {
      return w.key === "v:5:3";
    })
  );
  s = WallGo.placeWall(s, "v:5:3");
  assert.equal(s.current, 1);
  assert.equal(s.phase, "select");
  assert.ok(s.walls.indexOf("v:5:3") !== -1);
  assert.ok(s.log[s.log.length - 1].indexOf("D4") !== -1);
  assert.ok(s.log[s.log.length - 1].indexOf("D6") !== -1);
});

test("undo restores a placement, a move, and a wall", function () {
  var session = WallGo.createSession();
  session.placeSquare(0, 0);
  session.placeSquare(0, 6);
  session.placeSquare(6, 6);
  session.placeSquare(6, 0);
  var state = session.getState();
  var mover = state.pieces.find(function (p) {
    return p.id === "c-round-b2";
  });
  var dest = WallGo.legalMoves(state, mover.id).find(function (d) {
    return d.r === 2 && d.c === 2;
  });
  assert.ok(dest);
  session.movePiece(mover.id, 2, 2);
  assert.equal(session.getState().phase, "wall");
  session.undo();
  assert.equal(session.getState().phase, "select");
  assert.equal(pieceAt(session.getState(), 1, 1).id, "c-round-b2");
  session.movePiece(mover.id, 2, 2);
  var wall = WallGo.legalWalls(session.getState())[0].key;
  session.placeWall(wall);
  assert.equal(session.getState().phase, "select");
  assert.equal(session.getState().current, 1);
  session.undo();
  assert.equal(session.getState().phase, "wall");
  assert.equal(pieceAt(session.getState(), 2, 2).id, "c-round-b2");
  assert.equal(session.getState().walls.length, 0);
  session.undo();
  session.undo();
  assert.equal(session.getState().placementIndex, 3);
  assert.equal(session.canUndo(), true);
});

test("an empty board is entirely shared", function () {
  var s = WallGo.createGame();
  var terr = WallGo.analyze(s);
  assert.equal(terr.separated, false);
  assert.equal(terr.contested, 49);
  assert.deepStrictEqual(terr.scores, [0, 0]);
  assert.equal(terr.grid[0][0], "both");
});

test("pieces do not block territory, only walls do", function () {
  var s = WallGo.createGame();
  s.pieces = [
    { id: "c", player: 0, kind: "round", r: 0, c: 0 },
    { id: "i", player: 1, kind: "square", r: 0, c: 1 },
  ];
  s.walls = ["h:0:0", "h:0:1", "h:0:2", "v:0:2"];
  var terr = WallGo.analyze(s);
  assert.equal(terr.grid[0][0], "both");
  assert.equal(terr.grid[0][1], "both");
  assert.equal(terr.grid[0][2], "both");
  assert.equal(terr.grid[1][0], "none");
  assert.equal(terr.contested, 3);
  assert.equal(terr.neutral, 46);
});

test("closing the last gap ends the game and scores the two regions", function () {
  var s = WallGo.createGame();
  s.phase = "select";
  s.current = 0;
  s.pieces = [
    { id: "c-in", player: 0, kind: "round", r: 0, c: 0 },
    { id: "c-out", player: 0, kind: "square", r: 3, c: 1 },
    { id: "i1", player: 1, kind: "round", r: 0, c: 6 },
    { id: "i2", player: 1, kind: "square", r: 6, c: 6 },
  ];
  s.walls = [];
  for (var r = 0; r < 7; r++) {
    if (r !== 3) s.walls.push("v:" + r + ":0");
  }
  s = WallGo.movePiece(s, "c-out", 3, 0);
  s = WallGo.placeWall(s, "v:3:0");
  assert.equal(s.phase, "gameover");
  assert.equal(s.result.reason, "separated");
  assert.deepStrictEqual(s.result.scores, [7, 42]);
  assert.deepStrictEqual(s.result.largest, [7, 42]);
  assert.equal(s.result.winner, 1);
  assert.equal(s.result.scores[0] + s.result.scores[1] + s.result.contested + s.result.neutral, 49);
});

test("equal totals are broken by the largest region, then drawn", function () {
  assert.equal(WallGo.decideWinner([20, 20], [10, 15]), 1);
  assert.equal(WallGo.decideWinner([20, 20], [15, 10]), 0);
  assert.equal(WallGo.decideWinner([21, 20], [1, 20]), 0);
  assert.equal(WallGo.decideWinner([10, 10], [9, 9]), "draw");

  var s = WallGo.createGame();
  s.pieces = [
    { id: "c1", player: 0, kind: "round", r: 0, c: 0 },
    { id: "c2", player: 0, kind: "square", r: 6, c: 0 },
    { id: "i1", player: 1, kind: "round", r: 0, c: 5 },
    { id: "i2", player: 1, kind: "square", r: 4, c: 6 },
  ];
  var walls = [];
  for (var r = 0; r <= 2; r++) walls.push("v:" + r + ":2");
  for (var c = 0; c <= 2; c++) walls.push("h:2:" + c);
  walls.push("h:5:0", "v:6:0");
  for (var row = 0; row <= 4; row++) walls.push("v:" + row + ":4");
  walls.push("h:4:5", "h:4:6");
  s.walls = walls;
  var terr = WallGo.analyze(s);
  assert.equal(terr.separated, true);
  assert.deepStrictEqual(terr.scores, [10, 10]);
  assert.deepStrictEqual(terr.largest, [9, 10]);
  assert.equal(terr.neutral, 29);
  assert.equal(WallGo.decideWinner(terr.scores, terr.largest), 1);
  assert.equal(terr.grid[0][0], 0);
  assert.equal(terr.grid[6][0], 0);
  assert.equal(terr.grid[0][5], 1);
  assert.equal(terr.grid[3][3], "none");
});

test("a player with no move is skipped, and a double lock is a draw", function () {
  var open = WallGo.createGame();
  open.phase = "select";
  open.current = 0;
  open.pieces = [
    { id: "c", player: 0, kind: "square", r: 0, c: 0 },
    { id: "i", player: 1, kind: "round", r: 6, c: 6 },
  ];
  open.walls = ["v:0:0", "h:0:0"];
  var skipped = WallGo.advance(open);
  assert.equal(skipped.phase, "select");
  assert.equal(skipped.current, 1);
  assert.ok(skipped.log[skipped.log.length - 1].indexOf("Coral") !== -1);

  var locked = WallGo.createGame();
  locked.phase = "select";
  locked.current = 0;
  locked.pieces = [
    { id: "c", player: 0, kind: "square", r: 0, c: 0 },
    { id: "i", player: 1, kind: "round", r: 0, c: 1 },
  ];
  locked.walls = ["h:0:0", "h:0:1", "v:0:1"];
  var ended = WallGo.advance(locked);
  assert.equal(ended.phase, "gameover");
  assert.equal(ended.result.reason, "deadlock");
  assert.deepStrictEqual(ended.result.scores, [0, 0]);
  assert.equal(ended.result.contested, 2);
  assert.equal(ended.result.neutral, 47);
  assert.equal(ended.result.winner, "draw");
});

test("timeout places a square, or a wall without moving", function () {
  var placing = WallGo.createGame();
  var cells = WallGo.emptySquares(placing);
  var placed = WallGo.applyTimeout(placing, function () {
    return 0;
  });
  assert.equal(pieceAt(placed, cells[0].r, cells[0].c).kind, "square");
  assert.equal(pieceAt(placed, cells[0].r, cells[0].c).player, 0);
  assert.ok(placed.log[0].indexOf("random") !== -1);
  var lastCell = cells[cells.length - 1];
  var placedLast = WallGo.applyTimeout(placing, function () {
    return 1;
  });
  assert.equal(pieceAt(placedLast, lastCell.r, lastCell.c).kind, "square");

  var moving = WallGo.createGame();
  moving.phase = "select";
  moving.current = 0;
  var choices = WallGo.timeoutWallChoices(moving);
  assert.ok(choices.length > 0);
  choices.forEach(function (choice) {
    var mine = moving.pieces.some(function (p) {
      if (p.player !== 0) return false;
      return WallGo.openSides(moving, p.r, p.c).some(function (side) {
        return side.key === choice.key;
      });
    });
    assert.ok(mine);
  });
  var before = moving.pieces.map(function (p) {
    return p.id + "@" + p.r + "," + p.c;
  });
  var walled = WallGo.applyTimeout(moving, function () {
    return 0;
  });
  var after = walled.pieces.map(function (p) {
    return p.id + "@" + p.r + "," + p.c;
  });
  assert.deepStrictEqual(after, before);
  assert.deepStrictEqual(walled.walls, [choices[0].key]);
  assert.equal(walled.current, 1);
  assert.ok(walled.log[walled.log.length - 1].indexOf("stayed") !== -1);
});

test("timeout on the wall step picks a legal side of the landing square", function () {
  var s = WallGo.createGame();
  s.phase = "select";
  s.current = 0;
  s.pieces = [{ id: "sq", player: 0, kind: "square", r: 3, c: 3 }];
  s = WallGo.movePiece(s, "sq", 3, 4);
  var sides = WallGo.legalWalls(s).map(function (w) {
    return w.key;
  });
  var next = WallGo.applyTimeout(s, function () {
    return 0;
  });
  assert.equal(next.walls[0], sides[0]);
  assert.equal(pieceAt(next, 3, 4).id, "sq");
  assert.ok(next.log[next.log.length - 1].indexOf("random") !== -1);
  assert.notEqual(next.phase, "wall");
});

test("a timeout wall can split a locked pair into a drawn game", function () {
  var s = WallGo.createGame();
  s.phase = "select";
  s.current = 0;
  s.pieces = [
    { id: "c", player: 0, kind: "square", r: 0, c: 0 },
    { id: "i", player: 1, kind: "round", r: 0, c: 1 },
  ];
  s.walls = ["h:0:0", "h:0:1", "v:0:1"];
  var next = WallGo.applyTimeout(s, function () {
    return 0;
  });
  assert.equal(next.phase, "gameover");
  assert.equal(next.result.reason, "separated");
  assert.deepStrictEqual(next.result.scores, [1, 1]);
  assert.equal(next.result.winner, "draw");
  assert.equal(pieceAt(next, 0, 0).id, "c");
  assert.equal(pieceAt(next, 0, 1).id, "i");
});

test("random games finish with a consistent score", function () {
  for (var g = 1; g <= 24; g++) {
    var rng = makeRng(g * 97 + 3);
    var s = WallGo.createGame({ firstPlayer: g % 2 });
    var guard = 0;
    while (s.phase !== "gameover" && guard < 300) {
      guard += 1;
      if (s.phase === "placement") {
        var cells = WallGo.emptySquares(s);
        var cell = cells[Math.floor(rng() * cells.length)];
        s = WallGo.placeSquare(s, cell.r, cell.c);
      } else if (s.phase === "select") {
        var moves = WallGo.allLegalMoves(s);
        assert.ok(moves.length > 0, "game " + g + " had a select phase with no move");
        var move = moves[Math.floor(rng() * moves.length)];
        s = WallGo.movePiece(s, move.pieceId, move.r, move.c);
        assert.equal(s.phase, "wall");
      } else if (s.phase === "wall") {
        var walls = WallGo.legalWalls(s);
        assert.ok(walls.length > 0, "game " + g + " had no wall to place");
        var wall = walls[Math.floor(rng() * walls.length)];
        s = WallGo.placeWall(s, wall.key);
      }
      if (s.phase !== "gameover") {
        assert.equal(WallGo.analyze(s).separated, false, "game " + g + " stayed open after a split");
      }
    }
    assert.equal(s.phase, "gameover", "game " + g + " did not finish");
    var scores = s.result.scores;
    var largest = s.result.largest;
    assert.equal(scores[0] + scores[1] + s.result.contested + s.result.neutral, 49);
    assert.equal(s.result.winner, WallGo.decideWinner(scores, largest));
  }
});

console.log("");
if (failed) {
  console.error(failed + " failed, " + passed + " passed");
  process.exit(1);
}
console.log(passed + " passed");
