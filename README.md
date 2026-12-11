# Wall Go II

A two-player hotseat version of **Wall Go II** (牆壁圍棋 II), the territory game from *The Devil's Plan* season 3. Both players use the same device. There is no AI opponent.

Open `index.html` in a browser. Nothing to install, and no build step.

```bash
open index.html          # macOS
xdg-open index.html      # Linux
start index.html         # Windows
```

A local static server works too:

```bash
python3 -m http.server 8080
```

Then visit `http://localhost:8080`.

The rules engine is plain JavaScript in `js/logic.js`, with no DOM. `js/ui.js` is the board, the clock, and the hotseat controls. An AI opponent can be added later by calling `allLegalMoves`, `movePiece`, `legalWalls`, and `placeWall`.

## Tests

Node is only needed to run the rules tests. The game itself does not need it.

```bash
node tests/logic.test.js
# or
npm test
```

## How to play

Coral and Indigo share one screen. The brass **Turn** badge and the line under the title say who must act. Tap a piece, tap a highlighted square, then tap a glowing edge to build the wall. **Undo** (or Ctrl/Cmd+Z) takes back the last placement, move, or wall. **New game** starts over. **Indigo first** / **Coral first** restarts with the other player placing and moving first.

Columns are A–G. Rows are 1–7 from the top.

## Rules as implemented

The board is 7×7. Walls lie on the edges between squares and do not occupy squares. The outer border counts as a wall and cannot take a placed wall.

Each player has two square pieces and two round pieces. The round pieces are already on the board:

| Player | Round pieces |
| --- | --- |
| Coral | B2 and F6 |
| Indigo | F2 and B6 |

Those squares stay with the colour, whoever moves first. The two square pieces are placed on empty squares in the order first, second, second, first. Coral moves first unless you switch it. On the show, the player with the larger territory from the three-player game moved first in the duel.

On a turn, the player must move exactly one of their own pieces. Staying put is not a choice.

- A **square** moves 1 or 2 squares in one straight orthogonal direction. A 2-square move needs the intermediate square empty, and neither step may cross a wall or a piece.
- A **round** moves 1 square orthogonally, then may turn 90° left or right and move 1 more square. It cannot move 2 squares straight. It can reach the 4 adjacent squares and the 4 diagonal squares. A diagonal is legal when at least one of the two one-bend paths is clear.
- A piece cannot move onto or through another piece, or through a wall. It also cannot land on a square that has no open side left for a wall. That move is never offered.

After the move, the player must place one wall on an open side of the landing square. Sides that already have a wall, and the board edge, are not available.

There is no wall breaker in this two-player game.

### Timer

Each placement is its own **90-second** turn. After the pieces are down, each move-and-wall turn also has 90 seconds, covering the choice of piece, the move, and the wall. The clock does not restart when you select a piece or when the piece lands. It restarts when the turn passes, and when you undo.

If time runs out:

- **Still placing:** the square piece goes on a random empty square.
- **Not yet moved:** the piece stays. A wall is placed on a random open side of one of that player's pieces. If none of their pieces has an open side, the turn passes with no wall.
- **Already moved, wall not placed:** a random open side of the landing square is walled. A legal landing square always has at least the entry edge free, so this list is not empty. If it ever were, the move would be cancelled and the turn would pass.

### No legal move

If the player to move has no legal move, the turn passes. They do not get to build a wall without moving. If neither player can move, the game ends and is scored as it stands.

### Territory and winner

Reachability for scoring uses orthogonal steps and is blocked only by walls (including the board edge). Pieces do not block the count; they only block movement.

- A square reachable by exactly one player belongs to that player. The tint on the board is that set, including during the game, under the label **Sole squares**.
- A square reachable by both players is **shared** and scores for nobody.
- A square reachable by neither player is **unclaimed** and scores for nobody.

The game ends when no square is shared, or when neither player can move. The player with more squares wins. If the totals are equal, the player whose single largest connected territory is bigger wins. Connected means orthogonally, through that player's own squares, without crossing a wall. If those sizes are equal too, the game is a draw.

## Assumptions

Checked against the episode 10 transcript and public write-ups (PUZZLTHINK, Devil's Table, Hanpann). Where those sources disagree, the choice is below.

1. **Starting squares.** PUZZLTHINK (columns A–G, rows 1–7 from the top) and Hanpann put the round pieces one square in from the corners: B2/F6 and F2/B6, not on A1/G7/G1/A7. This matches “diagonally opposite pairs”. The literal corner squares are not used.
2. **Colours, not the first-move seat, own those squares.** Who moves first is separate. Here Coral is first unless you switch it.
3. **Timeout does not play a random move.** The show’s line is that a wall is placed at random. Devil’s Table leaves the piece where it is and walls a random open side of one of that player’s pieces. PUZZLTHINK plays a random move and then a wall. This version follows the show’s line and Devil’s Table: no move on timeout. Placement timeout uses Devil’s Table’s random empty square.
4. **A stuck player skips.** They cannot stay put and only build a wall. That pass move existed in the earlier Wall Go and was removed in Wall Go II. Onyx instead lets a stuck player wall without moving; this game does not.
5. **Placement is timed** at 90 seconds as well. The broadcast line was about moving and walling. Devil’s Table also times placement.
6. **One clock covers move and wall.** Selecting a piece, or completing the move, does not refresh the 90 seconds.
7. **Undo refreshes the 90-second clock** for the restored position.
8. **Territory ignores pieces as blockers** and uses orthogonal connections only. An empty walled-off region scores for nobody. If the game ends because nobody can move while a region still holds both colours, that shared region scores for nobody.
9. **“No free side”** is handled by not offering the move. Entering a square crosses an open inner edge, which can then take the wall, so a legal landing square always has a place to build. The outer border is not a placeable wall.
10. **No wall breaker**, matching the show’s two-player rematch.

## Layout

```
index.html          open this
css/style.css
js/logic.js         rules, no DOM
js/ui.js            board, timer, hotseat
tests/logic.test.js
```
