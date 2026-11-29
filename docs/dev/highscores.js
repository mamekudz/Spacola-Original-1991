"use strict";

class Highscores extends EventTarget {
    constructor() {
        super();
        this.rows = [{ points: 5000, name: "Meinolf" }, { points: 4999, name: "Thomas" }];
        this.onlineEdition = ["https://microgulp.dev", "https://mamekudz.github.io"].includes(location.origin);
        this.form = document.querySelector("#highscore-form");
        this.status = this.form.querySelector("output");
        this.form.addEventListener("submit", event => {
            event.preventDefault();
            this.Submit();
        });
    }

    async Request(entry) {
        const request = { cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer",
            signal: AbortSignal.timeout(8000) };
        if (entry) Object.assign(request, { method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify(entry) });
        const response = await fetch("https://microgulp.dev/spacola-1991/highscores", request);
        if (!response.ok) throw new Error("Highscores HTTP " + response.status);
        const data = await response.json();
        if (!Array.isArray(data.scores) || data.scores.length > 10 || data.scores.some(row =>
            typeof row.name !== "string" || !Number.isInteger(row.points))) throw new Error("Invalid highscore list");
        return data;
    }

    Update(rows) {
        this.rows = rows;
        this.dispatchEvent(new Event("change"));
    }

    async Refresh() {
        if (!this.onlineEdition) return;
        const revision = this.revision = (this.revision || 0) + 1;
        try {
            const data = await this.Request();
            if (revision === this.revision) this.Update(data.scores);
        } catch { /* Keep the last available list during an outage. */ }
    }

    Offer(points) {
        if (!this.onlineEdition || points <= 0 || (this.rows.length === 10 && points <= this.rows[9].points)) return;
        this.entry = { id: crypto.randomUUID(), points };
        this.form.reset();
        this.form.hidden = false;
        this.form.querySelector("button").disabled = false;
        this.status.textContent = "";
    }

    async Submit() {
        const entry = this.entry;
        const button = this.form.querySelector("button");
        const name = this.form.elements.player.value.trim();
        if (!entry || button.disabled || !name) return;
        button.disabled = true;
        ++this.revision;
        try {
            const data = await this.Request({ ...entry, name });
            ++this.revision;
            this.Update(data.scores);
            if (entry !== this.entry) return;
            this.entry = null;
            this.status.textContent = GameText(data.ranked ? "Highscore saved." : "Outside the top ten.");
        } catch {
            if (entry !== this.entry) return;
            this.status.textContent = GameText("Could not save. Try again.");
            button.disabled = false;
        }
    }
}
