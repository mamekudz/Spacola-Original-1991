"use strict";

// Fixed simulation step for the monochrome ST version.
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
            shot.oldX = shot.x; shot.oldY = shot.y;
            if (shot.target && !shot.target.removed) {
                const dx = WorldDelta(shot.target.x - shot.x), dy = WorldDelta(shot.target.y - shot.y);
                const length = Math.hypot(dx, dy) || 1;
                shot.vx = dx * 360 / length; shot.vy = dy * 360 / length;
            }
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
            // $161EA..$1622C multiplies the table values by seven and shifts right by four.
            const ax = (7 * SHIP_SINE[this.heading]) >> 4;
            const ay = (-7 * SHIP_SINE[(this.heading + 8) & 31]) >> 4;
            this.vx += ax / 65536 * GAME_HZ * GAME_HZ * _dt;
            this.vy += ay / 65536 * GAME_HZ * GAME_HZ * _dt;
        }
        this.x += this.vx * _dt;
        this.y += this.vy * _dt;
        this.AdvanceShots(_dt);
        this.reload = Math.max(0,(this.reload || 0) - _dt);
        const gear = _controls.gear || {};
        if (!_controls.fire && !(gear.Q && _controls.held && !this.reload)) return false;
        this.reload = 5 / GAME_HZ;
        const length = Math.hypot(_controls.x, _controls.y);
        const shotX = length ? _controls.x / length : dx;
        const shotY = length ? _controls.y / length : dy;
        const speed = 11 * GAME_HZ;
        const shoot = (side,sign) => {
            const x = this.x - shotY * side, y = this.y + shotX * side;
            this.shots.push({x,y,oldX:x,oldY:y,vx:this.vx + shotX*speed*sign,vy:this.vy + shotY*speed*sign,life:(gear.L ? 25 : 15) / GAME_HZ});
        };
        const sides = gear.P ? [-4,4] : [0];
        for (const side of sides) {
            shoot(side,1);
            if (gear.B) shoot(side,-1);
        }
        if (gear.missiles > 0) {
            const targets = (_controls.targets || []).filter(ship => !ship.removed);
            shoot(0,1);
            const missile = this.shots.at(-1);
            missile.guided = true;
            if (targets.length) missile.target = targets.reduce((best,ship) => Math.hypot(ship.x-this.x,ship.y-this.y) <
                Math.hypot(best.x-this.x,best.y-this.y) ? ship : best);
            missile.life = 8;
            gear.missiles--;
        }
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
