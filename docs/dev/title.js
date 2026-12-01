"use strict";

class TitleSequence {
    constructor(section, atlas, switchStone, highscores) {
        this.image = section.querySelector("img");
        this.canvas = section.querySelector("canvas");
        this.ctx = this.canvas.getContext("2d");
        this.cockpit = document.querySelector(".cockpit");
        this.atlas = atlas;
        this.switchStone = switchStone;
        this.clock = new GameClock();
        document.addEventListener("visibilitychange", () => this.clock.Reset());
        this.stars = new Starfield();
        this.overlay = document.createElement("canvas");
        this.overlay.width = this.canvas.width;
        this.overlay.height = this.canvas.height;
        this.ink = this.overlay.getContext("2d");
        // Eight scanlines per mask, original monochrome PRG at $A46A.
        this.masks = ["ffffffffffffffff", "fffdff77ffddff77", "ffd5ff55ff5dff55",
            "ff55bb55ef55bb55", "ee55aa55ee55aa55", "aa55aa51aa55aa11",
            "aa44aa10aa44aa01", "aa00aa00aa002a00", "8800220088002200",
            "8000000080000000", "0000000000000000"].map(hex => {
            const tile = document.createElement("canvas");
            tile.width = tile.height = 8;
            const pixels = tile.getContext("2d");
            for (let y = 0; y < 8; y++) {
                const row = parseInt(hex.slice(2 * y, 2 * y + 2), 16);
                for (let x = 0; x < 8; x++) if (row & (128 >> x)) pixels.fillRect(x, y, 1, 1);
            }
            return this.ink.createPattern(tile, "repeat");
        });
        this.font = new Map(EFFECT_SHAPES.titleFont.map(glyph => [glyph.id, glyph]));
        // $3726..$3DC4, durations in original wait-loop iterations.
        this.pages = [
            [35, [[180, [192]]]],
            [20, [[180, [193]]]],
            [200, [[180, [194, 32, 193, 32, 195]], [220, [196]]]],
            [80, [[200, () => GameText("presents")]]],
            [200, []],
            [200, [[180, () => GameText("concept, graphics & sound")], [220, "MEINOLF SCHNEIDER"]]],
            [200, [[170, () => GameText("game programming")], [210, "THOMAS GÜDELHÖFER"], [240, "MEINOLF SCHNEIDER"]]],
            [200, [[180, () => GameText("title music")], [220, "JÜRGEN PISCOL"]]],
            [150, [[180, () => GameText("development system")], [220, "MEGAMAX MODULA-2"]]]
        ];
        const credits = this.pages.slice();
        this.credits = credits;
        const controls = [
            () => GameText("F1 or left mouse button"), () => GameText("Start game."), () => GameText("F3 or Esc"), () => GameText("End game"),
            () => GameText("F4 or Space"), () => GameText("Pause game"), "F5", () => GameText("Toggle sound."),
            "F9", () => GameText("Quick guide"), "F10", () => GameText("Return to desktop")
        ].map((text, i) => [50 + Math.floor(i / 2) * 58 + (i % 2) * 23, text]);
        this.pages.push([200, controls]);
        this.repeatFrom = this.pages.length;
        // $51FC..$529A runs the tables three times, then calls the credits.
        const tables = [];
        const list = (title, frames, offset, prices, spacing) => {
            const entries = [];
            for (const [i, price] of prices.entries()) {
                entries.push({ frame: frames[offset + i], price: "$" + price, y: 80 + i * spacing });
                tables.push([20, [[45, title]], entries.slice()]);
            }
            tables[tables.length - 1][0] += 100;
        };
        list(() => GameText("PRICE LIST"), EFFECT_SHAPES.titlePrices, 0, CARGO_PRICES, 40);
        list(() => GameText("WANTED LIST <n/>", { n: "I" }), EFFECT_SHAPES.titleWanted, 0, [50, 60, 250, 300, 80, 500, 100], 35);
        list(() => GameText("WANTED LIST <n/>", { n: "II" }), EFFECT_SHAPES.titleWanted, 7, [150, 250, 150, 100, 250, 500, 200], 35);
        list(() => GameText("WANTED LIST <n/>", { n: "III" }), EFFECT_SHAPES.titleWanted, 14, [200, 500, 2000, 100, 50, 500, 400], 35);
        list(() => GameText("BONUS LIST <n/>", { n: "I" }), EFFECT_SHAPES.titleBonus, 0, [10, 20, 5, 50, 1000, 500], 40);
        list(() => GameText("BONUS LIST <n/>", { n: "II" }), EFFECT_SHAPES.titleBonus, 6, [250, 500, 1000, 100000, 400], 40);
        tables.push([100, [[200, () => GameText("New credit for every $10000.")]]]);
        const scorePage = [100, []];
        const refreshScores = () => {
            scorePage[1] = [[50, () => GameText("H I G H S C O R E S")],
                ...highscores.rows.map(({ points, name }, i) => [90 + i * 30, "$" + points + " " + name])];
            this.drawnPage = -1;
        };
        refreshScores();
        highscores.addEventListener("change", refreshScores);
        tables.push(scorePage);
        tables.push([1000, controls]);
        this.pages.push(...tables, ...tables, ...tables, ...credits);
    }

    Codes(text) {
        if (Array.isArray(text)) return text;
        return Array.from(text, c => ({ "ü": 129, "ä": 132, "Ö": 153, "Ü": 154 })[c] ?? c.charCodeAt(0));
    }

    Width(codes) {
        return codes.reduce((width, code) => width + (code === 32 ? 10 : this.font.get(code).w) + 2, -2);
    }

    DrawText(ctx, text, center, y, left) {
        const codes = this.Codes(text);
        // IDs 192–196 are publisher artwork, not Unicode letters.
        if (typeof text === "string" && (/[^ -~äüÖÜ]/u.test(text) ||
            codes.some(code => code !== 32 && !this.font.has(code)) || this.Width(codes) > 494)) {
            ctx.save();
            ctx.font = "bold 18px sans-serif";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillStyle = "white";
            ctx.fillText(text, center, y, 494);
            ctx.restore();
            return;
        }
        let x = left ?? center - Math.floor(this.Width(codes) / 2);
        for (const code of codes) {
            if (code === 32) x += 12;
            else {
                const glyph = this.font.get(code);
                if (this.atlas.naturalWidth) ctx.drawImage(this.atlas, glyph.x, glyph.y, glyph.w, glyph.h, x, y + glyph.oy, glyph.w, glyph.h);
                x += glyph.w + 2;
            }
        }
    }

    Draw(page) {
        const ctx = this.ctx;
        ctx.drawImage(this.cockpit, 0, 0);
        ctx.fillStyle = "black";
        ctx.fillRect(8, 8, 504, 384);
        ctx.save();
        ctx.translate(8, 8);
        ctx.fillStyle = "white";
        this.stars.Draw(ctx, 0, this.travel);
        ctx.restore();
        const mask = this.FadeMask();
        if (this.drawnPage !== page || this.drawnMask !== mask || this.drawnLanguage !== gameLanguage.locale) {
            this.DrawOverlay(page, mask);
            this.drawnPage = page;
            this.drawnMask = mask;
            this.drawnLanguage = gameLanguage.locale;
        }
        ctx.drawImage(this.overlay, 0, 0);
    }

    DrawOverlay(page, mask) {
        const ctx = this.ink;
        ctx.clearRect(0, 0, this.overlay.width, this.overlay.height);
        const draw = (frame, x, y) => ctx.drawImage(this.atlas, frame.x, frame.y, frame.w, frame.h, x, y, frame.w, frame.h);
        if (this.pages[page] === this.pages[4]) {
            const logo = EFFECT_SHAPES.titleLogo[0];
            draw(logo, 252 + logo.ox, 185 + logo.oy);
        }
        const lines = this.pages[page][1].map(([y, source]) => [y, typeof source === "function" ? source() : source]);
        for (const [y, text] of lines) {
            const stone = this.pages[page] === this.pages[0] || this.pages[page] === this.pages[1];
            const left = stone ? 260 - Math.floor(this.Width([194, 32, 192, 32, 195]) / 2) + this.Width([194, 32]) + 2 : undefined;
            this.DrawText(ctx, text, 260, y, left);
        }
        for (const { frame, price, y } of this.pages[page][2] ?? []) {
            draw(frame, 100 + frame.ox, y - 15 + frame.oy);
            const codes = this.Codes(price);
            const left = 412 - this.Width(codes);
            const dot = this.font.get(46);
            for (let x = 136; x + dot.w < left; x += dot.w + 2) draw(dot, x, y + dot.oy);
            let x = left;
            for (const code of codes) {
                const glyph = this.font.get(code);
                draw(glyph, x, y + glyph.oy);
                x += glyph.w + 2;
            }
        }
        const label = lines.map(line => line[1]).filter(line => typeof line === "string").join(" · ");
        this.canvas.setAttribute("aria-label", label || "Spacola");
        if (mask < 10) {
            ctx.save();
            ctx.globalCompositeOperation = "destination-out";
            ctx.fillStyle = this.masks[mask];
            ctx.fillRect(8, 8, 504, 384);
            ctx.restore();
        }
    }

    FadeMask() {
        if (this.age < this.fadeIn) return this.age;
        const afterHold = this.age - this.fadeIn - this.pages[this.page][0];
        return afterHold >= 0 && this.fadeOut ? 10 - afterHold : 10;
    }

    NextPage() {
        this.page++;
        if (this.page === this.pages.length) this.page = this.repeatFrom;
        const credit = this.credits.indexOf(this.pages[this.page]);
        this.fadeIn = credit === 0 || credit >= 3 ? 11 : 0;
        this.fadeOut = credit >= 2 && credit < this.credits.length - 1 ? 11 : 0;
        this.age = 0;
        if (credit === 1) this.switchStone();
    }

    Start() {
        this.Stop();
        this.image.hidden = false;
        this.canvas.hidden = true;
        this.page = -1;
        this.age = 0;
        this.travel = 0;
        this.drawnPage = -1;
        this.clock.Reset();
        const advance = now => {
            const steps = this.clock.Advance(now);
            if (this.atlas.naturalWidth && this.cockpit.naturalWidth && steps) {
                for (let i = 0; i < steps; i++) {
                    this.stars.Step();
                    this.travel += 2;
                    this.age++;
                    const duration = this.page < 0 ? GAME_HZ : this.fadeIn + this.pages[this.page][0] + this.fadeOut;
                    if (this.age >= duration) this.NextPage();
                }
                if (this.page >= 0) {
                    this.Draw(this.page);
                    this.canvas.hidden = false;
                    this.image.hidden = true;
                }
            }
            this.request = requestAnimationFrame(advance);
        };
        this.request = requestAnimationFrame(advance);
    }

    Stop() { cancelAnimationFrame(this.request); }
}
