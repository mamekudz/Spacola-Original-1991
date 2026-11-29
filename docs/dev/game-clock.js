"use strict";

// requestAnimationFrame supplies display timestamps; simulation consumes whole 60 Hz ticks.
class GameClock {
    Reset() {
        this.origin = null;
        this.ticks = 0;
    }

    constructor() { this.Reset(); }

    Advance(now) {
        if (this.origin === null) this.origin = now;
        const ticks = Math.floor((now - this.origin) * GAME_HZ / 1000 + 1e-7);
        const elapsed = Math.min(6, Math.max(0, ticks - this.ticks));
        this.ticks = ticks;
        return elapsed;
    }
}
