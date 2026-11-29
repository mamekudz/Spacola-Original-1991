"use strict";

// PRG $A7BE, $B016..$B650. Each entry represents one plotted pixel.
class Starfield {
    constructor(_random = Math.random) {
        const extraFrames = [[5, 6, 7], [2, 3, 4, 5], [1, 2, 3, 4, 5], [5, 6], [3, 4, 5, 6]];
        this.layers = [9, 8, 7].map((_length, layer) => {
            const points = Array.from({ length: 25 }, () => [
                2 + Math.floor(_random() * 501), 2 + Math.floor(_random() * 381)
            ]);
            const frames = Array.from({ length: _length }, (_, frame) => {
                const pixels = points.map(point => [...point]);
                for (let i = 1; i <= 4; i++) {
                    const extent = Math.min(frame, 8 - frame);
                    pixels[i] = [...points[0]];
                    if (i <= extent) pixels[i][(i - 1) % 2] += i <= 2 ? 1 : -1;
                }
                extraFrames.forEach((frames, i) => {
                    if (frames.includes(frame)) pixels[5 + i] = points[0];
                });
                return pixels;
            });
            return { frames, index: _length - 1, delay: [5, 8, 12][layer], period: [4, 5, 7][layer], divisor: 2 ** (layer + 1) };
        });
    }

    Step() {
        for (const layer of this.layers) {
            if (--layer.delay < 0) {
                layer.delay = layer.period - 1;
                layer.index = (layer.index + layer.frames.length - 1) % layer.frames.length;
            }
        }
    }

    Draw(_ctx, _x, _y, endingFrame = 0) {
        for (const layer of this.layers) {
            const dx = Math.floor(_x / layer.divisor);
            const dy = Math.floor(_y / layer.divisor);
            for (const [x, y] of layer.frames[layer.index]) {
                let px = ((x - dx) % 504 + 504) % 504;
                let py = ((y - dy) % 384 + 384) % 384;
                if (endingFrame) {
                    // $AA94, $AC60..$ADCC: scale and rotate around the flight centre.
                    const scale = (128 - endingFrame) / 128;
                    const angle = endingFrame * 8 * Math.PI / 128 / (layer.divisor / 2);
                    const x0 = (px - 252) * scale;
                    const y0 = (py - 192) * scale;
                    px = Math.round(252 + x0 * Math.cos(angle) - y0 * Math.sin(angle));
                    py = Math.round(192 + x0 * Math.sin(angle) + y0 * Math.cos(angle));
                }
                _ctx.fillRect(px, py, 1, 1);
            }
        }
    }
}
