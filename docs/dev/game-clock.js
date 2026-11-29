"use strict";

// Align original game frames with a stable monitor cadence, as in Bolo Classic 1986.
class GameClock {
    constructor() { this.Reset(); }

    Reset() {
        this.last = null;
        this.samples = [];
        this.period = 0;
        this.divisor = 0;
        this.remainder = 0;
    }

    Measure(interval, stepMs) {
        if (interval <= 0 || interval > 100) {
            this.samples.length = 0;
            this.divisor = 0;
            return;
        }
        this.samples.push(interval);
        if (this.samples.length < 60) return;
        const sorted = this.samples.sort((a, b) => a - b);
        const median = (sorted[29] + sorted[30]) / 2;
        const stable = sorted.filter(value => Math.abs(value - median) < median * 0.07);
        this.samples.length = 0;
        this.divisor = 0;
        if (stable.length < 54) return;
        this.period = stable.reduce((sum, value) => sum + value, 0) / stable.length;
        const divisor = Math.round(stepMs / this.period);
        if (Math.abs(divisor * this.period / stepMs - 1) <= 0.02) this.divisor = divisor;
    }

    Advance(now) {
        if (this.last === null) {
            this.last = now;
            return 0;
        }
        const stepMs = 1000 / GAME_HZ;
        const interval = now - this.last;
        this.last = now;
        this.Measure(interval, stepMs);
        const elapsed = Math.max(0, Math.min(250, interval));
        let increment = elapsed / stepMs;
        if (this.divisor) {
            const periods = elapsed / this.period;
            const whole = Math.round(periods);
            if (Math.abs(periods - whole) < 0.25) increment = whole / this.divisor;
        }
        this.remainder += increment;
        const steps = Math.floor(this.remainder + 1e-9);
        this.remainder = Math.max(0, this.remainder - steps);
        return steps;
    }
}
