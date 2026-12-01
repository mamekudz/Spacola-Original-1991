"use strict";

class Cockpit {
    constructor(_canvas) {
        this.ctx = _canvas.getContext("2d");
        this.base = document.querySelector(".cockpit");
        this.last = "";
    }

    Draw(_atlas, _galaxy, _cell, _sector, _statusFrame) {
        if (!_atlas.naturalWidth || !this.base.naturalWidth) return;
        const values = [_galaxy.code, String(_galaxy.score).padStart(7, "0"), String(_galaxy.lives).padStart(2, "0"),
            String(_cell % 8) + String(Math.floor(_cell / 8)), _sector, _statusFrame];
        const system = _galaxy.current;
        const cargoType = (system.id - 1) >> 3;
        const key = [...values, cargoType, system.cargo, gameLanguage.locale].join("/");
        if (this.last === key) return;
        this.last = key;
        const ctx = this.ctx;
        const description = GameText("Score <score/> · Ships <lives/> · Cargo <cargo/>",
            { score: _galaxy.score, lives: _galaxy.lives, cargo: system.cargo });
        ctx.canvas.setAttribute("aria-label", description);
        ctx.clearRect(0, 0, 120, 240);
        ctx.drawImage(this.base, 520, 160, 120, 240, 0, 0, 120, 240);
        function Glyph(_id, _x, _y) {
            const f = EFFECT_SHAPES.display[_id - 1];
            ctx.drawImage(_atlas, f.x, f.y, f.w, f.h, _x + f.ox - 520, _y + f.oy - 160, f.w, f.h);
        }
        function Digits(_text, _x, _y) {
            ctx.globalCompositeOperation = "difference";
            for (const c of _text) {
                if (c !== "0") {
                    Glyph(1, _x, _y);
                    Glyph(1 + parseInt(c, 16), _x, _y);
                }
                _x += 16;
            }
            ctx.globalCompositeOperation = "source-over";
        }
        Digits(values[0], 568, 165);
        Digits(values[1], 520, 365);
        Digits(values[2], 544, 245);
        Digits(values[3], 536, 205);
        Digits(_sector, 600, 205);
        ctx.globalCompositeOperation = "difference";
        const cargo = EFFECT_SHAPES["cargo" + cargoType][0];
        for (let i = 0; i < Math.min(7, system.cargo); i++) {
            // $153D6 XORs out the empty tile before XORing in the full ware bitmap.
            // In the monochrome PAC, a cleared bit is white. Atlas ink toggles it black.
            ctx.globalCompositeOperation = "source-over";
            ctx.fillStyle = "white";
            ctx.fillRect(i * 16, 120, cargo.w, cargo.h);
            ctx.globalCompositeOperation = "difference";
            ctx.drawImage(_atlas, cargo.x, cargo.y, cargo.w, cargo.h, i * 16, 120, cargo.w, cargo.h);
        }
        // $158DA and $1597E: the inactive timer leaves the original panel intact.
        if (_statusFrame) Glyph(_statusFrame, 608, 256);
        ctx.globalCompositeOperation = "source-over";
    }
}

function DrawThrusters(_draw, _atlas, _heading, _tick, _x, _y) {
    const phase = Math.floor(_tick / 2) % 4;
    const offsets = [[[-6,5],[-7,5],[-7,6],[-6,6]], [[7,5],[6,5],[6,6],[7,6]]];
    const sine = SHIP_SINE[_heading], cosine = SHIP_SINE[(_heading + 8) & 31];
    const shape = EFFECT_SHAPES.thruster[(phase % 2) * 32 + _heading];
    for (const nozzle of offsets) {
        const [x, y] = nozzle[phase];
        _draw(_x + ((x * cosine - y * sine) >> 16),
            _y + ((x * sine + y * cosine) >> 16), shape, _atlas);
    }
}
