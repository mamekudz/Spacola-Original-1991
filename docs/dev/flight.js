"use strict";

// Fixed simulation step. These flight parameters are provisional.
class Flight {
    constructor() {
        this.x = 0;
        this.y = 0;
        this.vx = 0;
        this.vy = 0;
        this.heading = 0;
        this.shots = [];
        this.returnHeight = 0;
        this.shieldTicks = 5 * TIMER_HZ;
    }

    BeginReturn() {
        this.returnHeight = 600;
        this.shieldTicks = 0;
    }

    AdvanceReturn() {
        if (!this.returnHeight) return false;
        this.returnHeight -= 3;
        if (this.returnHeight !== 192) return false;
        this.returnHeight = 0;
        this.shieldTicks = 10 * TIMER_HZ;
        return true;
    }

    AdvanceShots(_dt) {
        for (const shot of this.shots) {
            shot.x += shot.vx * _dt;
            shot.y += shot.vy * _dt;
            shot.life -= _dt;
        }
        this.shots = this.shots.filter(_shot => _shot.life > 0);
    }

    Step(_controls, _dt) {
        if (_controls.aim !== null) {
            // $16124..$1619E (PRG file offsets): up to two 8/256-turn steps.
            const difference = (_controls.aim - this.heading + 48) % 32 - 16;
            this.heading = (this.heading + Math.max(-2, Math.min(2, difference)) + 32) % 32;
        }
        const angle = this.heading * Math.PI / 16;
        const dx = Math.sin(angle);
        const dy = -Math.cos(angle);
        if (_controls.thrust) {
            this.vx += dx * 90 * _dt;
            this.vy += dy * 90 * _dt;
        }
        this.x += this.vx * _dt;
        this.y += this.vy * _dt;
        this.AdvanceShots(_dt);
        if (!_controls.fire) return false;
        const length = Math.hypot(_controls.x, _controls.y);
        const shotX = length ? _controls.x / length : dx;
        const shotY = length ? _controls.y / length : dy;
        this.shots.push({ x: this.x, y: this.y,
            vx: this.vx + shotX * 240, vy: this.vy + shotY * 240,
            life: 1.6 });
        return true;
    }
}

// $177EC: sign quadrants and integer ratio comparisons from the original angle routine.
function MouseHeading(_x, _y) {
    if (!_x && !_y) return null;
    const x = Math.abs(_x);
    const y = Math.abs(_y);
    const thresholds = [3, 10, 17, 26, 38, 70, 102, 320];
    let sector = 0;
    while (sector < thresholds.length && x * 32 > y * thresholds[sector]) sector++;
    if (_y < 0) return _x < 0 ? (32 - sector) % 32 : sector;
    return _x < 0 ? 16 + sector : 16 - sector;
}
