"use strict";

// requestAnimationFrame supplies display timestamps; simulation consumes whole original game ticks.
class GameClock {
    Reset() {
        this.origin = null;
        this.ticks = 0;
        this.fraction = 0;
    }

    constructor() { this.Reset(); }

    Advance(now) {
        if (this.origin === null) this.origin = now;
        const position = (now - this.origin) * GAME_HZ / 1000;
        const ticks = Math.floor(position + 1e-7);
        this.fraction = Math.max(0, position - ticks);
        const elapsed = Math.min(6, Math.max(0, ticks - this.ticks));
        this.ticks = ticks;
        return elapsed;
    }
}
