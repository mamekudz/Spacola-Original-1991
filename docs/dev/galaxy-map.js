"use strict";

class GalaxyMap {
    constructor(_canvas, _galaxy, _image, _choose, _drawHeading) {
        this.canvas = _canvas;
        this.ctx = _canvas.getContext("2d");
        this.galaxy = _galaxy;
        this.image = _image;
        this.drawHeading = _drawHeading;
        this.stars = new Starfield();
        this.cells = _galaxy.MapCells();
        _image.addEventListener("load", () => { if (!_canvas.hidden) this.Draw(); });
        _canvas.addEventListener("pointermove", event => {
            this.keyboardFocus = false;
            const box = _canvas.getBoundingClientRect();
            this.pointer = event.pointerType === "touch" ? null : {
                x: Math.floor((event.clientX - box.left) * _canvas.width / box.width),
                y: Math.floor((event.clientY - box.top) * _canvas.height / box.height)
            };
            const cell = this.CellAt(event);
            if (cell >= 0) this.focus = cell;
            this.Draw();
        });
        _canvas.addEventListener("pointerleave", () => {
            this.pointer = null;
            this.Draw();
        });
        _canvas.addEventListener("click", event => {
            event.stopPropagation();
            const cell = this.CellAt(event);
            if (cell >= 0 && this.galaxy.CanEnter(this.cells[cell])) _choose(this.cells[cell]);
        });
        _canvas.addEventListener("keydown", event => {
            const offsets = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8 };
            if (event.code in offsets) {
                this.keyboardFocus = true;
                this.pointer = null;
                this.focus = Math.max(0, Math.min(63, this.focus + offsets[event.code]));
                this.Draw();
            } else if (["Space", "Enter"].includes(event.code)) {
                if (this.galaxy.CanEnter(this.cells[this.focus])) _choose(this.cells[this.focus]);
            } else return;
            event.preventDefault();
            event.stopPropagation();
        });
    }

    CellAt(_event) {
        const box = this.canvas.getBoundingClientRect();
        const x = Math.floor(((_event.clientX - box.left) * 504 / box.width - 184) / 16);
        const y = Math.floor(((_event.clientY - box.top) * 384 / box.height - 128) / 16);
        return x >= 0 && x < 8 && y >= 0 && y < 8 ? y * 8 + x : -1;
    }

    Open(_id) {
        this.focus = this.cells.indexOf(_id);
        this.keyboardFocus = false;
        this.pointer = null;
        this.canvas.style.cursor = "";
        this.canvas.hidden = false;
        this.canvas.focus();
        this.Draw();
    }

    Draw() {
        const ctx = this.ctx;
        ctx.fillStyle = "black";
        ctx.fillRect(0, 0, 504, 384);
        ctx.fillStyle = "white";
        this.stars.Draw(ctx, 0, 0);
        ctx.fillStyle = "black";
        ctx.fillRect(168, 112, 160, 208);
        const tile = (id, x, y) => {
            const frame = EFFECT_SHAPES.map[id - 1];
            if (this.image.naturalWidth) ctx.drawImage(this.image, frame.x, frame.y, frame.w, frame.h, x, y, frame.w, frame.h);
        };
        // SP_LEVEL panel pieces from the existing atlas, in 16-pixel cells.
        for (let y = -1; y <= 11; y++) {
            for (let x = -1; x <= 8; x++) {
                let sprite;
                if (y === -1) sprite = x === -1 ? 6 : x === 8 ? 8 : 7;
                else if (y === 11) sprite = x === -1 ? 12 : x === 8 ? 14 : 13;
                else if (x === -1) sprite = 9;
                else if (x === 8) sprite = 11;
                else if (y >= 8) sprite = 10;
                else {
                    const id = this.cells[y * 8 + x];
                    sprite = this.galaxy.systems[id - 1].delivered ? 2 : this.galaxy.CanEnter(id) ? 3 : 5;
                }
                tile(sprite, 184 + x * 16, 128 + y * 16);
            }
        }
        // The unmasked button carries its own dither and dark silhouette.
        ctx.fillRect(232, 272, 32, 32);
        tile(15, 232, 272);
        if (this.keyboardFocus) {
            ctx.strokeStyle = "white";
            ctx.strokeRect(184.5 + this.focus % 8 * 16, 128.5 + Math.floor(this.focus / 8) * 16, 15, 15);
        }
        this.drawHeading(ctx, GameText("Choose the next solar system") + ":");
        const showPointer = this.pointer && this.image.naturalWidth;
        this.canvas.style.cursor = showPointer ? "none" : "";
        if (showPointer) tile(1, this.pointer.x, this.pointer.y);
    }
}
