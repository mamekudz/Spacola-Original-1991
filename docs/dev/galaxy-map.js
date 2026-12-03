"use strict";

// Only a fresh game click may recapture the pointer after Escape or focus loss.
const gameMouse = {
    released: false,
    target: null,
    locked: false,
    async Request(canvas) {
        if (this.released) return;
        this.target = canvas;
        try {
            // Use the browser's standard relative input and native Escape handling.
            await canvas.requestPointerLock();
        } catch (error) {
            if (this.target === canvas) this.target = null;
            throw error;
        }
    },
    Exit() {
        this.locked = false;
        this.target = null;
        if (document.pointerLockElement) document.exitPointerLock();
    }
};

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
        _canvas.addEventListener("mousemove", event => {
            this.keyboardFocus = false;
            if (document.pointerLockElement !== _canvas || event.pointerType === "touch") return;
            this.pointer ??= this.FocusPoint();
            this.pointer.x = Math.max(0, Math.min(_canvas.width - 1, this.pointer.x + event.movementX));
            this.pointer.y = Math.max(0, Math.min(_canvas.height - 1, this.pointer.y + event.movementY));
            const cell = this.CellAt(this.pointer);
            if (cell >= 0) this.focus = cell;
            this.Draw();
        });
        document.addEventListener("pointerlockchange", () => {
            if (_canvas.hidden) return;
            if (document.pointerLockElement === _canvas) {
                this.pointer = this.FocusPoint();
                this.Draw();
                return;
            }
            this.pointer = null;
            this.Draw();
        });
        _canvas.addEventListener("click", event => {
            event.stopPropagation();
            const touch = event.pointerType === "touch" || event.sourceCapabilities?.firesTouchEvents;
            if (!touch && document.pointerLockElement !== _canvas && _canvas.requestPointerLock && !this.captureFailed) {
                gameMouse.released = false;
                this.Capture();
                return;
            }
            const box = _canvas.getBoundingClientRect();
            const point = !touch && this.pointer ? this.pointer : {
                x: (event.clientX - box.left) * _canvas.width / box.width,
                y: (event.clientY - box.top) * _canvas.height / box.height
            };
            const cell = this.CellAt(point);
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

    Capture() {
        this.captureFailed = false;
        if (this.canvas.requestPointerLock) gameMouse.Request(this.canvas).catch(() => { this.captureFailed = true; });
    }

    FocusPoint() {
        return { x: 192 + this.focus % 8 * 16, y: 136 + Math.floor(this.focus / 8) * 16 };
    }

    CellAt(point) {
        const x = Math.floor((point.x - 184) / 16);
        const y = Math.floor((point.y - 128) / 16);
        return x >= 0 && x < 8 && y >= 0 && y < 8 ? y * 8 + x : -1;
    }

    Open(_id, capture) {
        this.focus = this.cells.indexOf(_id);
        this.keyboardFocus = false;
        this.pointer = null;
        this.canvas.style.cursor = "";
        this.canvas.hidden = false;
        this.canvas.focus();
        if (capture && !gameMouse.released) this.Capture();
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
