// Maze trips: Mr Rindley sends the player to fetch a cheese from the stockroom, a concentric maze with mice in it.
// Like an errand it falls between rounds and is not a round itself. Each trip owns its theme, maze settings, prize list and lines.
import { LinePicker } from './lines.js';
import { generateMaze, MazeRun } from './maze.js';

export class MazeTrip {
  /**
   * @param {object} def one maze file: { id, afterRound, theme, maze, run, prize, lines }
   * @param {() => number} rng
   */
  constructor(def, rng) {
    this.def = def;
    this.id = def.id;
    this.afterRound = def.afterRound;
    this.theme = def.theme;
    this.rng = rng;
    this.lines = new LinePicker(def.lines ?? {}, rng);
    this.reset();
  }

  reset() {
    this.lines.reset();
    this.done = false;
  }

  /** What the UI needs to know about the place being visited. */
  get view() {
    const { name, place, door, label, scene } = this.theme;
    return { id: this.id, name, place, door, label, scene };
  }

  /** The rare cheeses the stockroom can hold, as item ids. */
  get prizeIds() {
    return this.def.prize?.ids ?? [];
  }

  /** A fresh maze and a fresh set of mice. */
  begin() {
    return new MazeRun(generateMaze(this.rng, this.def.maze), this.rng, this.def.run);
  }
}

/** Knows which maze trips exist, which are done, and which one the player owes a visit to next. */
export class MazeDirector {
  constructor(defs = [], rng) {
    this.trips = defs.map((def) => new MazeTrip(def, rng));
  }

  reset() {
    for (const trip of this.trips) trip.reset();
  }

  /** The first unfinished trip due once `round` has been cleared, or null. */
  dueAfter(round) {
    return this.trips.find((t) => !t.done && t.afterRound <= round) ?? null;
  }
}
