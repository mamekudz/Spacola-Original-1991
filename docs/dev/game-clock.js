"use strict";

// Align original game frames with a stable monitor cadence, as in Bolo Classic 1986.
class GameClock {
    constructor() {
        this.smooth30 = false;
        this.Reset();
    }

    SetSmooth30(enabled) {
        this.smooth30 = enabled;
        this.divisor = this.CadenceDivisor();
    }

    CadenceDivisor() {
        if (!this.period) return 0;
        for (const hz of this.smooth30 ? [GAME_HZ, 30] : [GAME_HZ]) {
            const divisor = Math.round(1000 / (hz * this.period));
            if (Math.abs(divisor * this.period * hz / 1000 - 1) <= 0.02) return divisor;
        }
        return 0;
    }

    Reset() {
        this.last = null;
        this.samples = [];
        this.period = 0;
        this.divisor = 0;
        this.remainder = 0;
    }

    Measure(interval) {
        if (interval <= 0 || interval > 100) {
            this.samples.length = 0;
            this.period = 0;
            this.divisor = 0;
            return;
        }
        this.samples.push(interval);
        if (this.samples.length < 60) return;
        const sorted = this.samples.sort((a, b) => a - b);
        const median = (sorted[29] + sorted[30]) / 2;
        const stable = sorted.filter(value => Math.abs(value - median) < median * 0.07);
        this.samples.length = 0;
        this.period = stable.length < 54 ? 0 : stable.reduce((sum, value) => sum + value, 0) / stable.length;
        this.divisor = this.CadenceDivisor();
    }

    Advance(now) {
        if (this.last === null) {
            this.last = now;
            return 0;
        }
        const stepMs = 1000 / GAME_HZ;
        const interval = now - this.last;
        this.last = now;
        this.Measure(interval);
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
