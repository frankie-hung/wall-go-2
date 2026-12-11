// Hotseat UI for Wall Go II. Rules live in js/logic.js.
(function () {
  "use strict";

  var TURN_MS = WallGo.TURN_SECONDS * 1000;
  var app = document.getElementById("app");
  var firstPlayer = 0;
  var session = WallGo.createSession({ firstPlayer: firstPlayer });
  var selectedId = null;
  var hintText = "";
  var turnToken = 0;
  var expiry = 0;
  var timeoutHandle = 0;
  var wasOver = false;
  var modalAction = null;

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function formatTime(ms) {
    var total = Math.max(0, Math.ceil(ms / 1000));
    var minutes = Math.floor(total / 60);
    var seconds = total % 60;
    return minutes + ":" + String(seconds).padStart(2, "0");
  }

  function buildShell() {
    app.innerHTML =
      '<main class="page">' +
      '<header class="top">' +
      '<div class="brand">' +
      '<p class="eyebrow">The Devil\'s Plan · same device</p>' +
      "<h1>Wall Go II</h1>" +
      '<p class="sub">牆壁圍棋 II · two players, one screen</p>' +
      "</div>" +
      '<div class="timer-wrap">' +
      '<div id="timer" class="timer">1:30</div>' +
      '<div class="timer-caption">per turn</div>' +
      "</div>" +
      "</header>" +
      '<div class="status-block">' +
      '<p id="status" class="status" role="status"></p>' +
      '<p id="cue" class="cue"></p>' +
      "</div>" +
      '<div class="layout">' +
      '<section id="player-0" class="player p0"></section>' +
      '<section id="player-1" class="player p1"></section>' +
      '<div class="board-column">' +
      '<div class="board-frame"><div class="labeled">' +
      '<div class="label-corner"></div>' +
      '<div class="files" id="files" aria-hidden="true"></div>' +
      '<div class="ranks" id="ranks" aria-hidden="true"></div>' +
      '<div id="board" class="board"></div>' +
      "</div></div>" +
      '<p id="legend" class="legend"></p>' +
      "</div>" +
      "</div>" +
      '<div class="actions">' +
      '<button type="button" id="undo">Undo</button>' +
      '<button type="button" id="restart">New game</button>' +
      '<button type="button" id="swap">Indigo first</button>' +
      "</div>" +
      '<div id="log" class="log"></div>' +
      '<details class="rules"><summary>Rules</summary><div class="rules-body">' +
      rulesHtml() +
      "</div></details>" +
      "</main>" +
      '<div id="overlay" class="overlay hidden"></div>' +
      '<div id="modal" class="modal hidden" role="dialog" aria-modal="true" aria-labelledby="modal-text">' +
      '<div class="dialog"><p id="modal-text"></p><div class="dialog-actions">' +
      '<button type="button" id="modal-cancel">Cancel</button>' +
      '<button type="button" id="modal-confirm" class="primary">Restart</button>' +
      "</div></div></div>";

    document.getElementById("files").innerHTML = "ABCDEFG"
      .split("")
      .map(function (ch, i) {
        return '<span style="grid-column:' + (i * 2 + 1) + '">' + ch + "</span>";
      })
      .join("");
    document.getElementById("ranks").innerHTML = "1234567"
      .split("")
      .map(function (ch, i) {
        return '<span style="grid-row:' + (i * 2 + 1) + '">' + ch + "</span>";
      })
      .join("");
  }

  function rulesHtml() {
    return (
      "<h3>Setup</h3>" +
      "<p>The board is 7×7. Walls sit on the lines between squares, and the outer border is already a wall. Coral’s round pieces start on B2 and F6. Indigo’s start on F2 and B6, one square in from the opposite corners. Each player then places two square pieces on empty squares, in the order first, second, second, first.</p>" +
      "<h3>A turn</h3>" +
      "<p>Move exactly one of your own pieces. Staying put is not allowed. Then build one wall on an open side of the square that piece landed on. You have 90 seconds for the whole turn. Choosing a piece does not reset the clock, and neither does the move itself: the wall has to be built in the time that is left.</p>" +
      "<h3>Square pieces</h3>" +
      "<p>One or two squares straight up, down, left, or right. A two-square move needs the square in between empty, and neither step may cross a wall or a piece.</p>" +
      "<h3>Round pieces</h3>" +
      "<p>One square up, down, left, or right, then you may turn 90° left or right and move one more square. A round piece cannot move two squares straight. It reaches the four neighbours and the four diagonals. A diagonal is open when at least one of the two bent paths is clear.</p>" +
      "<h3>Walls</h3>" +
      "<p>You cannot move onto or through another piece, or through a wall. You cannot stop on a square with no open side left to build on. That square is never offered: stepping onto a square already crosses an open inner edge, so a legal landing square always has that side free. There is no wall breaker.</p>" +
      "<h3>Time</h3>" +
      "<p>If the clock runs out before the move, the piece stays and a wall is built on a random open side of one of your pieces. If you already moved, a random open side of the landing square is used. If you were still placing a square, it goes on a random empty square. Each placement is its own 90-second turn. Undo starts the clock over. If a player has no legal move, the turn passes with no wall. A timeout that finds no open side beside your pieces also passes.</p>" +
      "<h3>Ending</h3>" +
      "<p>The game ends when no square can be reached by both players, or when neither player can move. A square belongs to the player who can reach it from one of their pieces by orthogonal steps that do not cross a wall. Pieces do not block that count. Squares reached by both players, or by neither, score for nobody. Most squares wins. If the totals match, the larger single connected territory wins. If that matches too, the game is a draw.</p>"
    );
  }

  function bind() {
    document.getElementById("board").addEventListener("click", onBoardClick);
    document.getElementById("undo").addEventListener("click", function () {
      if (!session.canUndo()) return;
      selectedId = null;
      session.undo();
      afterAction(true);
    });
    document.getElementById("restart").addEventListener("click", function () {
      requestRestart(firstPlayer, false);
    });
    document.getElementById("swap").addEventListener("click", function () {
      requestRestart(1 - firstPlayer, false);
    });
    document.getElementById("modal-cancel").addEventListener("click", closeModal);
    document.getElementById("modal-confirm").addEventListener("click", function () {
      if (modalAction) modalAction();
    });
    document.getElementById("overlay").addEventListener("click", function (event) {
      var id = event.target.id;
      if (id === "play-again") requestRestart(firstPlayer, true);
      if (id === "swap-end") requestRestart(1 - firstPlayer, true);
      if (id === "undo-end" && session.canUndo()) {
        selectedId = null;
        session.undo();
        afterAction(true);
      }
    });
    document.addEventListener("keydown", function (event) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z" && !event.shiftKey) {
        event.preventDefault();
        document.getElementById("undo").click();
      } else if (event.key === "Escape") {
        closeModal();
      }
    });
  }

  function onBoardClick(event) {
    var state = session.getState();
    var wallBtn = event.target.closest("[data-wall]");
    var cellBtn = event.target.closest("[data-cell]");
    if (wallBtn && state.phase === "wall" && !wallBtn.disabled) {
      session.placeWall(wallBtn.getAttribute("data-wall"));
      selectedId = null;
      afterAction(true);
      return;
    }
    if (!cellBtn || cellBtn.disabled) return;
    var r = Number(cellBtn.getAttribute("data-r"));
    var c = Number(cellBtn.getAttribute("data-c"));
    if (state.phase === "placement") {
      try {
        session.placeSquare(r, c);
      } catch (err) {
        hintText = "That square is taken.";
        render();
        return;
      }
      selectedId = null;
      afterAction(true);
      return;
    }
    if (state.phase === "select") {
      var piece = pieceAt(state, r, c);
      if (piece && piece.player === state.current) {
        selectedId = piece.id;
        hintText = "";
        var count = WallGo.legalMoves(state, piece.id).length;
        if (count === 0) hintText = "That piece has nowhere legal to move.";
        render();
        return;
      }
      if (piece) {
        hintText = "That piece belongs to " + WallGo.playerName(piece.player) + ".";
        render();
        return;
      }
      if (
        selectedId &&
        WallGo.legalMoves(state, selectedId).some(function (d) {
          return d.r === r && d.c === c;
        })
      ) {
        session.movePiece(selectedId, r, c);
        selectedId = null;
        hintText = "";
        afterAction(false);
        return;
      }
      hintText = selectedId ? "Not a legal square for that piece." : "Select one of your pieces first.";
      render();
      return;
    }
    if (state.phase === "wall") {
      hintText = "Choose a glowing edge, or undo the move.";
      render();
    }
  }

  function pieceAt(state, r, c) {
    for (var i = 0; i < state.pieces.length; i++) {
      var p = state.pieces[i];
      if (p.r === r && p.c === c) return p;
    }
    return null;
  }

  function started(state) {
    return state.placementIndex > 0 || state.phase !== "placement" || session.canUndo();
  }

  function requestRestart(nextFirst, force) {
    var state = session.getState();
    var go = function () {
      firstPlayer = nextFirst;
      session.restart({ firstPlayer: firstPlayer });
      selectedId = null;
      hintText = "";
      closeModal();
      afterAction(true);
    };
    if (force || !started(state)) {
      go();
      return;
    }
    var who = WallGo.playerName(nextFirst);
    ask(
      nextFirst === firstPlayer
        ? "Start a new game? This board will be cleared."
        : "Start over with " +
            who +
            " placing and moving first? Coral stays on B2 and F6, Indigo on F2 and B6.",
      "New game",
      go
    );
  }

  function ask(text, label, action) {
    modalAction = action;
    document.getElementById("modal-text").textContent = text;
    document.getElementById("modal-confirm").textContent = label;
    document.getElementById("modal").classList.remove("hidden");
    document.getElementById("modal-cancel").focus();
  }

  function closeModal() {
    modalAction = null;
    document.getElementById("modal").classList.add("hidden");
  }

  function afterAction(resetClock) {
    hintText = "";
    if (resetClock) armTimer();
    render();
  }

  function armTimer() {
    clearTimeout(timeoutHandle);
    turnToken += 1;
    var token = turnToken;
    var state = session.getState();
    if (state.phase === "gameover") {
      paintTimer();
      return;
    }
    expiry = Date.now() + TURN_MS;
    timeoutHandle = setTimeout(function () {
      if (token !== turnToken) return;
      onTimeout();
    }, TURN_MS);
    paintTimer();
  }

  function onTimeout() {
    if (session.getState().phase === "gameover") return;
    selectedId = null;
    hintText = "";
    try {
      session.timeout();
    } catch (err) {
      console.error(err);
      hintText = "The clock ran out, but the automatic action failed.";
    }
    armTimer();
    render();
  }

  function paintTimer() {
    var el = document.getElementById("timer");
    if (!el) return;
    var state = session.getState();
    if (state.phase === "gameover") {
      el.textContent = "—";
      el.classList.remove("urgent");
      el.setAttribute("aria-label", "Game over");
      return;
    }
    var left = Math.max(0, expiry - Date.now());
    el.textContent = formatTime(left);
    el.classList.toggle("urgent", left <= 10000);
    el.setAttribute("aria-label", Math.ceil(left / 1000) + " seconds remaining");
  }

  function statusText(state) {
    var name = WallGo.playerName(state.current);
    if (state.phase === "gameover") {
      if (state.result.winner === "draw") return "Draw";
      return WallGo.playerName(state.result.winner) + " wins";
    }
    if (state.phase === "placement") {
      return name + " places a square (" + (state.placementIndex + 1) + " of 4)";
    }
    if (state.phase === "wall") return name + " builds a wall on the landing square";
    if (selectedId) {
      var piece = null;
      for (var i = 0; i < state.pieces.length; i++) {
        if (state.pieces[i].id === selectedId) piece = state.pieces[i];
      }
      if (piece) {
        var n = WallGo.legalMoves(state, piece.id).length;
        return name + " · " + piece.kind + " piece · " + n + " legal square" + (n === 1 ? "" : "s");
      }
    }
    return name + " chooses a piece to move";
  }

  function cueText(state) {
    if (hintText) return hintText;
    if (state.phase === "placement") return "Tap an empty square.";
    if (state.phase === "wall") return "Tap a glowing edge. Undo takes the move back.";
    if (state.phase === "gameover") return "Shared squares score for nobody.";
    if (!selectedId) return "Tap one of your pieces.";
    return "Tap a highlighted square.";
  }

  function renderPlayers(state, analysis) {
    for (var id = 0; id < 2; id++) {
      var el = document.getElementById("player-" + id);
      var squares = state.pieces.filter(function (p) {
        return p.player === id && p.kind === "square";
      }).length;
      var rounds = state.pieces.filter(function (p) {
        return p.player === id && p.kind === "round";
      }).length;
      var active = state.phase !== "gameover" && state.current === id;
      var winner = state.result && state.result.winner === id;
      el.className = "player p" + id + (active ? " active" : "") + (winner ? " winner" : "");
      el.innerHTML =
        '<div class="player-top"><h2>' +
        WallGo.playerName(id) +
        "</h2>" +
        (active ? '<span class="badge">Turn</span>' : "") +
        "</div>" +
        '<div class="tokens"><span class="mini square"></span><span>×' +
        squares +
        '</span><span class="mini round"></span><span>×' +
        rounds +
        "</span></div>" +
        '<div class="reach" title="Squares only this player can reach. Shared squares count for neither side.">' +
        '<span class="reach-num">' +
        analysis.scores[id] +
        '</span><span class="reach-label">' +
        (state.phase === "gameover" ? "Territory" : "Sole squares") +
        "</span></div>";
    }
  }

  function renderBoard(state, analysis) {
    var board = document.getElementById("board");
    var wallSet = new Set(state.walls);
    var lastWall = state.walls.length ? state.walls[state.walls.length - 1] : null;
    var legalDest = new Set();
    var legalWalls = new Set();
    if (state.phase === "select" && selectedId) {
      WallGo.legalMoves(state, selectedId).forEach(function (d) {
        legalDest.add(d.r + ":" + d.c);
      });
    }
    if (state.phase === "wall") {
      WallGo.legalWalls(state).forEach(function (w) {
        legalWalls.add(w.key);
      });
    }
    var origin = state.pending ? state.pending.from.r + ":" + state.pending.from.c : "";
    var landing = state.pending ? state.pending.to.r + ":" + state.pending.to.c : "";
    var html = "";
    for (var gr = 0; gr < 13; gr++) {
      for (var gc = 0; gc < 13; gc++) {
        var cellRow = gr % 2 === 0;
        var cellCol = gc % 2 === 0;
        if (cellRow && cellCol) {
          html += cellHtml(state, analysis, gr / 2, gc / 2, legalDest, origin, landing);
        } else if (cellRow) {
          html += wallHtml("v", gr / 2, (gc - 1) / 2, wallSet, legalWalls, lastWall);
        } else if (cellCol) {
          html += wallHtml("h", (gr - 1) / 2, gc / 2, wallSet, legalWalls, lastWall);
        } else {
          html += '<div class="corner"></div>';
        }
      }
    }
    board.className = "board phase-" + state.phase;
    board.innerHTML = html;
  }

  function cellHtml(state, analysis, r, c, legalDest, origin, landing) {
    var key = r + ":" + c;
    var piece = pieceAt(state, r, c);
    var owner = analysis.grid[r][c];
    var classes = ["cell"];
    if (owner === 0 || owner === 1) classes.push("own-" + owner);
    else if (owner === "none") classes.push("own-none");
    if (legalDest.has(key)) classes.push("legal");
    if (piece && piece.id === selectedId) classes.push("selected");
    if (origin === key) classes.push("origin");
    if (landing === key) classes.push("landing");
    var disabled = false;
    if (state.phase === "gameover" || state.phase === "wall") disabled = true;
    if (state.phase === "placement" && piece) disabled = true;
    var label = WallGo.coordLabel(r, c);
    if (piece) label += ", " + WallGo.playerName(piece.player) + " " + piece.kind + " piece";
    else label += ", empty";
    if (legalDest.has(key)) label += ", legal move";
    var inner = "";
    if (piece) {
      inner =
        '<span class="piece p' +
        piece.player +
        " " +
        piece.kind +
        (piece.id === selectedId ? " selected" : "") +
        '" data-kind="' +
        piece.kind +
        '" data-player="' +
        piece.player +
        '"></span>';
    }
    return (
      '<button type="button" class="' +
      classes.join(" ") +
      '" data-cell="1" data-r="' +
      r +
      '" data-c="' +
      c +
      '" aria-label="' +
      escapeHtml(label) +
      '"' +
      (disabled ? " disabled" : "") +
      ">" +
      inner +
      "</button>"
    );
  }

  function wallHtml(kind, r, c, wallSet, legalWalls, lastWall) {
    var key = WallGo.edgeKey(kind, r, c);
    var placed = wallSet.has(key);
    var legal = legalWalls.has(key);
    var classes = ["wall", kind];
    if (placed) classes.push("placed");
    if (legal) classes.push("legal");
    if (placed && key === lastWall) classes.push("fresh");
    var label = (legal ? "Build a wall " : placed ? "Wall " : "Empty edge ") + WallGo.describeEdge(key);
    return (
      '<button type="button" class="' +
      classes.join(" ") +
      '" data-wall="' +
      key +
      '" aria-label="' +
      escapeHtml(label) +
      '"' +
      (legal ? "" : " disabled") +
      '><span class="bar"></span></button>'
    );
  }

  function renderLog(state) {
    var log = document.getElementById("log");
    if (!state.log.length) {
      log.innerHTML = "<p>Moves will be listed here. Columns are A–G and rows are 1–7 from the top.</p>";
      return;
    }
    log.innerHTML = state.log
      .map(function (line) {
        return "<p>" + escapeHtml(line) + "</p>";
      })
      .join("");
    log.scrollTop = log.scrollHeight;
  }

  function renderOverlay(state) {
    var overlay = document.getElementById("overlay");
    if (state.phase !== "gameover") {
      overlay.classList.add("hidden");
      overlay.innerHTML = "";
      wasOver = false;
      return;
    }
    var res = state.result;
    var draw = res.winner === "draw";
    var winnerName = draw ? "" : WallGo.playerName(res.winner);
    var headline = draw ? "Draw" : winnerName + " wins";
    var headlineClass = draw ? "draw" : "p" + res.winner;
    var detail = draw
      ? "The totals match, and so do the largest regions."
      : res.scores[0] === res.scores[1]
        ? "The totals are equal. " + winnerName + " wins with the larger single region."
        : winnerName + " claimed more squares.";
    var reason =
      res.reason === "deadlock"
        ? "Neither player had a legal move. Shared squares score for nobody."
        : "The walls have split the board. No square is reachable by both players.";
    overlay.innerHTML =
      '<div class="overlay-card">' +
      '<p class="eyebrow">Game over</p>' +
      '<h2 class="headline ' +
      headlineClass +
      '">' +
      escapeHtml(headline) +
      "</h2>" +
      '<p class="detail">' +
      escapeHtml(detail) +
      "</p>" +
      '<p class="reason">' +
      escapeHtml(reason) +
      "</p>" +
      '<div class="final-scores">' +
      finalCard(0, res) +
      finalCard(1, res) +
      "</div>" +
      '<p class="remainder">Shared ' +
      res.contested +
      " · Unclaimed " +
      res.neutral +
      "</p>" +
      '<div class="dialog-actions">' +
      '<button type="button" id="play-again" class="primary">Play again</button>' +
      '<button type="button" id="swap-end">' +
      (firstPlayer === 0 ? "Indigo first" : "Coral first") +
      "</button>" +
      '<button type="button" id="undo-end">Undo</button>' +
      "</div></div>";
    overlay.classList.remove("hidden");
    if (!wasOver) {
      var again = document.getElementById("play-again");
      if (again) again.focus();
    }
    wasOver = true;
  }

  function finalCard(id, res) {
    var best = res.winner === id;
    return (
      '<div class="final p' +
      id +
      (best ? " best" : "") +
      '"><span>' +
      WallGo.playerName(id) +
      "</span><strong>" +
      res.scores[id] +
      "</strong><span>largest region " +
      res.largest[id] +
      "</span></div>"
    );
  }

  function render() {
    var state = session.getState();
    if (selectedId) {
      var still = false;
      for (var i = 0; i < state.pieces.length; i++) {
        var p = state.pieces[i];
        if (p.id === selectedId && state.phase === "select" && p.player === state.current) still = true;
      }
      if (!still) selectedId = null;
    }
    var analysis = WallGo.analyze(state);
    document.getElementById("status").textContent = statusText(state);
    var cue = document.getElementById("cue");
    cue.textContent = cueText(state);
    cue.className = "cue" + (hintText ? " warn" : "");
    document.getElementById("undo").disabled = !session.canUndo();
    document.getElementById("swap").textContent = firstPlayer === 0 ? "Indigo first" : "Coral first";
    document.getElementById("legend").textContent =
      "Shared " +
      analysis.contested +
      " · Unclaimed " +
      analysis.neutral +
      " · tinted squares belong to one player";
    renderPlayers(state, analysis);
    renderBoard(state, analysis);
    renderLog(state);
    renderOverlay(state);
    paintTimer();
  }

  buildShell();
  bind();
  armTimer();
  render();
  setInterval(paintTimer, 200);
})();
