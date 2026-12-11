// Pure rules for two-player Wall Go II. No DOM and no timers.
// An AI opponent can use the same functions: allLegalMoves, movePiece,
// legalWalls, and placeWall. UI code in js/ui.js owns clicks and the clock.
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.WallGo = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var SIZE = 7;
  var TURN_SECONDS = 90;
  var DIR_NAMES = ["N", "E", "S", "W"];
  var DIRS = {
    N: { dr: -1, dc: 0 },
    E: { dr: 0, dc: 1 },
    S: { dr: 1, dc: 0 },
    W: { dr: 0, dc: -1 },
  };
  var LEFT = { N: "W", E: "N", S: "E", W: "S" };
  var RIGHT = { N: "E", E: "S", S: "W", W: "N" };
  var PLAYER_NAMES = ["Coral", "Indigo"];

  function playerName(player) {
    return PLAYER_NAMES[player] || "Player";
  }

  function coordLabel(r, c) {
    return "ABCDEFG"[c] + String(r + 1);
  }

  function edgeKey(kind, r, c) {
    return kind + ":" + r + ":" + c;
  }

  function describeEdge(key) {
    var parts = String(key).split(":");
    var kind = parts[0];
    var r = Number(parts[1]);
    var c = Number(parts[2]);
    if (kind === "v") {
      return "between " + coordLabel(r, c) + " and " + coordLabel(r, c + 1);
    }
    return "between " + coordLabel(r, c) + " and " + coordLabel(r + 1, c);
  }

  function inBounds(r, c) {
    return Number.isInteger(r) && Number.isInteger(c) && r >= 0 && c >= 0 && r < SIZE && c < SIZE;
  }

  function edgeBetween(r, c, dir) {
    if (dir === "N") {
      if (r === 0) return null;
      return { key: edgeKey("h", r - 1, c) };
    }
    if (dir === "S") {
      if (r === SIZE - 1) return null;
      return { key: edgeKey("h", r, c) };
    }
    if (dir === "W") {
      if (c === 0) return null;
      return { key: edgeKey("v", r, c - 1) };
    }
    if (dir === "E") {
      if (c === SIZE - 1) return null;
      return { key: edgeKey("v", r, c) };
    }
    return null;
  }

  function wallSet(state) {
    return new Set(state.walls);
  }

  function cloneState(state) {
    return {
      phase: state.phase,
      current: state.current,
      firstPlayer: state.firstPlayer,
      pieces: state.pieces.map(function (p) {
        return { id: p.id, player: p.player, kind: p.kind, r: p.r, c: p.c };
      }),
      walls: state.walls.slice(),
      placementQueue: (state.placementQueue || []).slice(),
      placementIndex: state.placementIndex,
      nextSquareId: state.nextSquareId,
      pending: state.pending
        ? {
            pieceId: state.pending.pieceId,
            from: { r: state.pending.from.r, c: state.pending.from.c },
            to: { r: state.pending.to.r, c: state.pending.to.c },
          }
        : null,
      result: state.result
        ? {
            winner: state.result.winner,
            reason: state.result.reason,
            scores: state.result.scores.slice(),
            largest: state.result.largest.slice(),
            contested: state.result.contested,
            neutral: state.result.neutral,
          }
        : null,
      log: (state.log || []).slice(),
    };
  }

  function createGame(options) {
    var opts = options || {};
    var firstPlayer = opts.firstPlayer === 1 ? 1 : 0;
    // Columns A–G, rows 1–7 from the top.
    // Coral (player 0): B2 and F6. Indigo (player 1): F2 and B6.
    // These pairs stay with the colours, whoever is chosen to move first.
    return {
      phase: "placement",
      current: firstPlayer,
      firstPlayer: firstPlayer,
      pieces: [
        { id: "c-round-b2", player: 0, kind: "round", r: 1, c: 1 },
        { id: "c-round-f6", player: 0, kind: "round", r: 5, c: 5 },
        { id: "i-round-f2", player: 1, kind: "round", r: 1, c: 5 },
        { id: "i-round-b6", player: 1, kind: "round", r: 5, c: 1 },
      ],
      walls: [],
      placementQueue: [firstPlayer, 1 - firstPlayer, 1 - firstPlayer, firstPlayer],
      placementIndex: 0,
      nextSquareId: 0,
      pending: null,
      result: null,
      log: [],
    };
  }

  function pieceById(state, id) {
    for (var i = 0; i < state.pieces.length; i++) {
      if (state.pieces[i].id === id) return state.pieces[i];
    }
    return null;
  }

  function occupiedMap(pieces, ignoreId) {
    var map = new Map();
    for (var i = 0; i < pieces.length; i++) {
      var p = pieces[i];
      if (p.id === ignoreId) continue;
      map.set(p.r + ":" + p.c, p);
    }
    return map;
  }

  function hasWall(walls, r, c, dir) {
    var edge = edgeBetween(r, c, dir);
    if (!edge) return true;
    return walls.has(edge.key);
  }

  function openSidesFrom(walls, r, c) {
    var sides = [];
    for (var i = 0; i < DIR_NAMES.length; i++) {
      var dir = DIR_NAMES[i];
      var edge = edgeBetween(r, c, dir);
      if (!edge) continue;
      if (!walls.has(edge.key)) sides.push({ dir: dir, key: edge.key });
    }
    return sides;
  }

  function openSides(state, r, c) {
    return openSidesFrom(wallSet(state), r, c);
  }

  function canStep(walls, occ, r, c, dir) {
    if (hasWall(walls, r, c, dir)) return null;
    var d = DIRS[dir];
    var nr = r + d.dr;
    var nc = c + d.dc;
    if (!inBounds(nr, nc)) return null;
    if (occ.has(nr + ":" + nc)) return null;
    return { r: nr, c: nc };
  }

  function destinationsFor(kind, walls, occ, r, c) {
    var dests = [];
    var seen = new Set();
    function add(cell) {
      var k = cell.r + ":" + cell.c;
      if (seen.has(k)) return;
      seen.add(k);
      dests.push(cell);
    }
    if (kind === "square") {
      for (var i = 0; i < DIR_NAMES.length; i++) {
        var dir = DIR_NAMES[i];
        var first = canStep(walls, occ, r, c, dir);
        if (!first) continue;
        add(first);
        var second = canStep(walls, occ, first.r, first.c, dir);
        if (second) add(second);
      }
      return dests;
    }
    for (var n = 0; n < DIR_NAMES.length; n++) {
      var step = DIR_NAMES[n];
      var mid = canStep(walls, occ, r, c, step);
      if (!mid) continue;
      add(mid);
      var turns = [LEFT[step], RIGHT[step]];
      for (var t = 0; t < turns.length; t++) {
        var land = canStep(walls, occ, mid.r, mid.c, turns[t]);
        if (land) add(land);
      }
    }
    return dests;
  }

  // A legal landing square must have an open inner edge to build on.
  // Entering a square already crosses an open inner edge, so a reachable
  // square always has at least that side free. The filter is still applied.
  function legalDestinationsForPiece(state, piece) {
    var walls = wallSet(state);
    var occ = occupiedMap(state.pieces, piece.id);
    var raw = destinationsFor(piece.kind, walls, occ, piece.r, piece.c);
    var out = [];
    for (var i = 0; i < raw.length; i++) {
      if (openSidesFrom(walls, raw[i].r, raw[i].c).length > 0) out.push(raw[i]);
    }
    return out;
  }

  function emptySquares(state) {
    var occ = occupiedMap(state.pieces);
    var cells = [];
    for (var r = 0; r < SIZE; r++) {
      for (var c = 0; c < SIZE; c++) {
        if (!occ.has(r + ":" + c)) cells.push({ r: r, c: c });
      }
    }
    return cells;
  }

  function flood(walls, sr, sc, set) {
    var stack = [[sr, sc]];
    set.add(sr + ":" + sc);
    while (stack.length) {
      var cur = stack.pop();
      var r = cur[0];
      var c = cur[1];
      for (var i = 0; i < DIR_NAMES.length; i++) {
        var dir = DIR_NAMES[i];
        if (hasWall(walls, r, c, dir)) continue;
        var d = DIRS[dir];
        var nr = r + d.dr;
        var nc = c + d.dc;
        if (!inBounds(nr, nc)) continue;
        var k = nr + ":" + nc;
        if (set.has(k)) continue;
        set.add(k);
        stack.push([nr, nc]);
      }
    }
  }

  function largestComponent(walls, owner, player) {
    var seen = new Set();
    var best = 0;
    for (var r = 0; r < SIZE; r++) {
      for (var c = 0; c < SIZE; c++) {
        if (owner[r][c] !== player) continue;
        var start = r + ":" + c;
        if (seen.has(start)) continue;
        var size = 0;
        var stack = [[r, c]];
        seen.add(start);
        while (stack.length) {
          var cur = stack.pop();
          size += 1;
          for (var i = 0; i < DIR_NAMES.length; i++) {
            var dir = DIR_NAMES[i];
            if (hasWall(walls, cur[0], cur[1], dir)) continue;
            var d = DIRS[dir];
            var nr = cur[0] + d.dr;
            var nc = cur[1] + d.dc;
            if (!inBounds(nr, nc) || owner[nr][nc] !== player) continue;
            var k = nr + ":" + nc;
            if (seen.has(k)) continue;
            seen.add(k);
            stack.push([nr, nc]);
          }
        }
        if (size > best) best = size;
      }
    }
    return best;
  }

  function analyze(state) {
    var walls = wallSet(state);
    var reach = [new Set(), new Set()];
    for (var i = 0; i < state.pieces.length; i++) {
      var p = state.pieces[i];
      flood(walls, p.r, p.c, reach[p.player]);
    }
    var grid = [];
    var owner = [];
    var scores = [0, 0];
    var contested = 0;
    var neutral = 0;
    for (var r = 0; r < SIZE; r++) {
      var row = [];
      var orow = [];
      for (var c = 0; c < SIZE; c++) {
        var k = r + ":" + c;
        var a = reach[0].has(k);
        var b = reach[1].has(k);
        if (a && b) {
          row.push("both");
          orow.push(null);
          contested += 1;
        } else if (a) {
          row.push(0);
          orow.push(0);
          scores[0] += 1;
        } else if (b) {
          row.push(1);
          orow.push(1);
          scores[1] += 1;
        } else {
          row.push("none");
          orow.push(null);
          neutral += 1;
        }
      }
      grid.push(row);
      owner.push(orow);
    }
    return {
      grid: grid,
      scores: scores,
      largest: [largestComponent(walls, owner, 0), largestComponent(walls, owner, 1)],
      contested: contested,
      neutral: neutral,
      separated: contested === 0,
    };
  }

  function decideWinner(scores, largest) {
    if (scores[0] !== scores[1]) return scores[0] > scores[1] ? 0 : 1;
    if (largest[0] !== largest[1]) return largest[0] > largest[1] ? 0 : 1;
    return "draw";
  }

  function endGame(state, terr, reason) {
    var next = cloneState(state);
    next.phase = "gameover";
    next.pending = null;
    next.result = {
      winner: decideWinner(terr.scores, terr.largest),
      reason: reason,
      scores: terr.scores.slice(),
      largest: terr.largest.slice(),
      contested: terr.contested,
      neutral: terr.neutral,
    };
    return next;
  }

  function allLegalMoves(state) {
    if (state.phase !== "select") return [];
    var moves = [];
    for (var i = 0; i < state.pieces.length; i++) {
      var p = state.pieces[i];
      if (p.player !== state.current) continue;
      var dests = legalDestinationsForPiece(state, p);
      for (var d = 0; d < dests.length; d++) {
        moves.push({ pieceId: p.id, r: dests[d].r, c: dests[d].c });
      }
    }
    return moves;
  }

  function maybeSkip(state) {
    if (state.phase !== "select") return state;
    if (allLegalMoves(state).length > 0) return state;
    var skipped = state.current;
    var next = cloneState(state);
    next.current = 1 - state.current;
    if (allLegalMoves(next).length === 0) {
      next.log = state.log.concat(["Neither player can move. The game ends."]);
      next.current = state.current;
      return endGame(next, analyze(next), "deadlock");
    }
    next.log = state.log.concat([
      playerName(skipped) + " has no legal move. The turn passes.",
    ]);
    return next;
  }

  function finishTurn(state) {
    var terr = analyze(state);
    if (terr.separated) return endGame(state, terr, "separated");
    return maybeSkip(state);
  }

  function advance(state) {
    if (!state || state.phase === "gameover" || state.phase === "placement" || state.phase === "wall") {
      return state;
    }
    return maybeSkip(state);
  }

  function placeSquare(state, r, c, meta) {
    if (state.phase !== "placement") throw new Error("Not in placement");
    if (!inBounds(r, c)) throw new Error("Out of bounds");
    if (occupiedMap(state.pieces).has(r + ":" + c)) throw new Error("Occupied");
    var next = cloneState(state);
    var id = "sq" + state.nextSquareId;
    next.pieces.push({ id: id, player: state.current, kind: "square", r: r, c: c });
    next.nextSquareId = state.nextSquareId + 1;
    next.placementIndex = state.placementIndex + 1;
    var timeout = meta && meta.timeout;
    var line = timeout
      ? playerName(state.current) + " ran out of time. A square was placed at random on " + coordLabel(r, c) + "."
      : playerName(state.current) + " placed a square on " + coordLabel(r, c) + ".";
    next.log = state.log.concat([line]);
    if (next.placementIndex >= next.placementQueue.length) {
      next.phase = "select";
      next.current = state.firstPlayer;
      return maybeSkip(next);
    }
    next.current = next.placementQueue[next.placementIndex];
    return next;
  }

  function legalMoves(state, pieceId) {
    if (state.phase !== "select") return [];
    var piece = pieceById(state, pieceId);
    if (!piece || piece.player !== state.current) return [];
    return legalDestinationsForPiece(state, piece);
  }

  function movePiece(state, pieceId, r, c) {
    if (state.phase !== "select") throw new Error("Not in select");
    var piece = pieceById(state, pieceId);
    if (!piece || piece.player !== state.current) throw new Error("Not your piece");
    if (!inBounds(r, c)) throw new Error("Out of bounds");
    var dests = legalDestinationsForPiece(state, piece);
    var ok = false;
    for (var i = 0; i < dests.length; i++) {
      if (dests[i].r === r && dests[i].c === c) ok = true;
    }
    if (!ok) throw new Error("Illegal move");
    var next = cloneState(state);
    var moved = null;
    for (var p = 0; p < next.pieces.length; p++) {
      if (next.pieces[p].id === pieceId) moved = next.pieces[p];
    }
    next.pending = {
      pieceId: pieceId,
      from: { r: piece.r, c: piece.c },
      to: { r: r, c: c },
    };
    moved.r = r;
    moved.c = c;
    next.phase = "wall";
    return next;
  }

  function legalWalls(state) {
    if (state.phase !== "wall" || !state.pending) return [];
    var piece = pieceById(state, state.pending.pieceId);
    if (!piece) return [];
    return openSides(state, piece.r, piece.c);
  }

  function placeWall(state, edge, meta) {
    if (state.phase !== "wall" || !state.pending) throw new Error("Not in wall phase");
    var key = typeof edge === "string" ? edge : edge.key;
    var legal = legalWalls(state);
    var allowed = false;
    for (var i = 0; i < legal.length; i++) {
      if (legal[i].key === key) allowed = true;
    }
    if (!allowed) throw new Error("Illegal wall");
    var piece = pieceById(state, state.pending.pieceId);
    var from = state.pending.from;
    var to = state.pending.to;
    var next = cloneState(state);
    next.walls = state.walls.concat([key]);
    next.pending = null;
    next.phase = "select";
    next.current = 1 - state.current;
    var line =
      playerName(state.current) +
      " moved a " +
      piece.kind +
      " piece from " +
      coordLabel(from.r, from.c) +
      " to " +
      coordLabel(to.r, to.c) +
      " and walled " +
      describeEdge(key) +
      ".";
    if (meta && meta.timeout) line += " The wall was chosen at random.";
    next.log = state.log.concat([line]);
    return finishTurn(next);
  }

  function timeoutWallChoices(state) {
    var choices = [];
    if (state.phase !== "select") return choices;
    for (var i = 0; i < state.pieces.length; i++) {
      var p = state.pieces[i];
      if (p.player !== state.current) continue;
      var sides = openSides(state, p.r, p.c);
      for (var s = 0; s < sides.length; s++) choices.push(sides[s]);
    }
    return choices;
  }

  function pick(items, random) {
    var n = items.length;
    if (!n) return null;
    var index = Math.floor(Number(random()) * n);
    if (!Number.isFinite(index) || index < 0) index = 0;
    if (index >= n) index = n - 1;
    return items[index];
  }

  function applyTimeout(state, rng) {
    if (!state || state.phase === "gameover") return state;
    var random = typeof rng === "function" ? rng : Math.random;
    if (state.phase === "placement") {
      var cells = emptySquares(state);
      var cell = pick(cells, random);
      if (!cell) return state;
      return placeSquare(state, cell.r, cell.c, { timeout: true });
    }
    if (state.phase === "wall") {
      var sides = legalWalls(state);
      if (!sides.length) {
        var stuck = cloneState(state);
        var from = state.pending.from;
        for (var i = 0; i < stuck.pieces.length; i++) {
          if (stuck.pieces[i].id === state.pending.pieceId) {
            stuck.pieces[i].r = from.r;
            stuck.pieces[i].c = from.c;
          }
        }
        stuck.pending = null;
        stuck.phase = "select";
        stuck.current = 1 - state.current;
        stuck.log = state.log.concat([
          playerName(state.current) +
            " ran out of time, but the landing square has no open side. The move is cancelled and the turn passes.",
        ]);
        return finishTurn(stuck);
      }
      return placeWall(state, pick(sides, random).key, { timeout: true });
    }
    var choices = timeoutWallChoices(state);
    if (!choices.length) {
      var passed = cloneState(state);
      passed.current = 1 - state.current;
      passed.log = state.log.concat([
        playerName(state.current) +
          " ran out of time, but none of their pieces has an open side. The turn passes.",
      ]);
      return maybeSkip(passed);
    }
    var edge = pick(choices, random);
    var next = cloneState(state);
    next.walls = state.walls.concat([edge.key]);
    next.current = 1 - state.current;
    next.log = state.log.concat([
      playerName(state.current) +
        " ran out of time before moving. The piece stayed, and a wall was placed at random " +
        describeEdge(edge.key) +
        ".",
    ]);
    return finishTurn(next);
  }

  function createSession(options) {
    var state = createGame(options);
    var past = [];
    function commit(next) {
      past.push(state);
      state = next;
      return state;
    }
    return {
      getState: function () {
        return state;
      },
      canUndo: function () {
        return past.length > 0;
      },
      undo: function () {
        if (!past.length) return state;
        state = past.pop();
        return state;
      },
      placeSquare: function (r, c) {
        return commit(placeSquare(state, r, c));
      },
      movePiece: function (id, r, c) {
        return commit(movePiece(state, id, r, c));
      },
      placeWall: function (key) {
        return commit(placeWall(state, key));
      },
      timeout: function (rng) {
        if (state.phase === "gameover") return state;
        return commit(applyTimeout(state, rng));
      },
      restart: function (opts) {
        past.length = 0;
        state = createGame(opts || { firstPlayer: state.firstPlayer });
        return state;
      },
    };
  }

  return {
    SIZE: SIZE,
    TURN_SECONDS: TURN_SECONDS,
    PLAYER_NAMES: PLAYER_NAMES,
    playerName: playerName,
    coordLabel: coordLabel,
    edgeKey: edgeKey,
    describeEdge: describeEdge,
    createGame: createGame,
    createSession: createSession,
    placeSquare: placeSquare,
    movePiece: movePiece,
    placeWall: placeWall,
    applyTimeout: applyTimeout,
    legalMoves: legalMoves,
    allLegalMoves: allLegalMoves,
    legalWalls: legalWalls,
    openSides: openSides,
    timeoutWallChoices: timeoutWallChoices,
    emptySquares: emptySquares,
    analyze: analyze,
    decideWinner: decideWinner,
    advance: advance,
    cloneState: cloneState,
  };
});
