"use strict";

class GalaxyMap {
    constructor(_canvas, _galaxy, _image, _choose) {
        this.canvas = _canvas;
        this.ctx = _canvas.getContext("2d");
        this.galaxy = _galaxy;
        this.image = _image;
        this.cells = _galaxy.MapCells();
        _image.addEventListener("load", () => { if (!_canvas.hidden) this.Draw(); });
        _canvas.addEventListener("pointermove", event => {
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
        const tile = (id, x, y) => {
            const frame = EFFECT_SHAPES.map[id - 1];
            if (this.image.naturalWidth) ctx.drawImage(this.image, frame.x, frame.y, frame.w, frame.h, x, y, frame.w, frame.h);
        };
        for (let y = -1; y <= 8; y++) {
            for (let x = -1; x <= 8; x++) {
                const id = this.cells[y * 8 + x];
                const inside = x >= 0 && x < 8 && y >= 0 && y < 8;
                const sprite = !inside ? 4 : this.galaxy.systems[id - 1].delivered ? 2 : this.galaxy.CanEnter(id) ? 3 : 5;
                tile(sprite, 184 + x * 16, 128 + y * 16);
            }
        }
        const x = this.focus % 8;
        const y = Math.floor(this.focus / 8);
        ctx.strokeStyle = "white";
        ctx.strokeRect(184.5 + x * 16, 128.5 + y * 16, 15, 15);
        ctx.textAlign = "center";
        ctx.font = "14px monospace";
        ctx.fillStyle = "white";
        ctx.fillText(GameText("Choose the next solar system"), 252, 50, 480);
        ctx.fillText("MC" + this.galaxy.code, 248, 94);
        const id = this.cells[this.focus];
        const status = this.galaxy.systems[id - 1].delivered ? "Delivered" : this.galaxy.CanEnter(id) ? "" : "Locked";
        ctx.fillText([GameText("System <id/>", { id }), GameText(status)].filter(Boolean).join("  /  "), 248, 300);
        const showPointer = this.pointer && this.image.naturalWidth;
        this.canvas.style.cursor = showPointer ? "none" : "";
        if (showPointer) tile(1, this.pointer.x, this.pointer.y);
    }
}
