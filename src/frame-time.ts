// What a frame has time for: a picture shows only as the screen is refreshed, so a frame that has missed its first refresh
// stands until the second however soon it is done, and the time between is lost. A push (see runPush in interaction.ts)
// claims a few ms of each frame for itself, and goes on in that lost time where its next step still fits.

const MARGIN = 2; // ms kept free before a refresh: the drawing doesn't take the same time twice
const DRAWN = 5; // how many frames before tell how long the drawing takes: the longest of them
const SEEN = 10; // how often a time between two frames must have been seen to be the screen's
const BIN = 0.5; // ms

export class FrameTime {
  private began = NaN; // this frame's refresh, as the browser gives it
  private worked = NaN; // when this frame's push was done
  private drawn: number[] = []; // how long the last frames took from there to their end
  private between = new Map<number, number>(); // how often each time between two frames has been seen, by BIN
  // The time between two refreshes (ms), read off the frames: the shortest that has come SEEN times; null before that. Kept
  // for the page's life, as a heavy row's frames all take two refreshes or three.
  refresh: number | null = null;

  // A frame begins: `at` as requestAnimationFrame gives it, the time of its refresh.
  begin(at: number) {
    const bin = Math.round((at - this.began) / BIN);
    this.began = at;
    this.worked = NaN;
    if (!(bin * BIN >= 3)) return; // the first, or two calls for one refresh
    const seen = (this.between.get(bin) ?? 0) + 1;
    if (seen <= SEEN) this.between.set(bin, seen);
    if (seen === SEEN && (this.refresh === null || bin * BIN < this.refresh)) this.refresh = bin * BIN;
  }

  // The frame's push is done, and the rest of the frame begins: what it moved is placed and drawn.
  pushed(now: number) {
    this.worked = now;
  }

  // The frame is drawn.
  end(now: number) {
    if (Number.isNaN(this.worked)) return;
    this.drawn.push(now - this.worked);
    if (this.drawn.length > DRAWN) this.drawn.shift();
  }

  // How long what follows a push takes (ms), by the frames before; null where none has been pushed in yet.
  get drawing(): number | null {
    return this.drawn.length ? Math.max(...this.drawn) : null;
  }

  // How long (ms) a push may still go on at `now` and the frame be shown at the refresh it will now be shown at anyway; null
  // where that is its first, which is not to be put at risk, or where the screen's rate or the drawing's time isn't known.
  left(now: number): number | null {
    const drawing = this.drawing;
    if (this.refresh === null || drawing === null) return null;
    const refreshes = Math.ceil((now + drawing - this.began) / this.refresh);
    return refreshes < 2 ? null : Math.max(0, this.began + refreshes * this.refresh - drawing - MARGIN - now);
  }
}
