"use strict";

// Shared by browser games. Catalogs, i18x renderer and storage key belong to the caller.
class BrowserGameLanguage extends EventTarget {
    constructor(_catalogs, _render, _storageKey, _fallback = "en-US") {
        super();
        this.catalogs = _catalogs;
        this.render = _render;
        this.storageKey = _storageKey;
        this.fallback = _fallback;
        this.locales = Object.keys(_catalogs);
        let saved;
        try { saved = localStorage.getItem(_storageKey); } catch { /* Storage can be disabled. */ }
        this.locale = this.locales.includes(saved) ? saved : this.Resolve(
            navigator.languages?.length ? navigator.languages : [navigator.language]);
    }

    Resolve(_preferences) {
        for (const preference of _preferences) {
            if (!preference) continue;
            const tag = preference.toLowerCase().replaceAll("_", "-");
            const base = tag.split("-")[0];
            const match = this.locales.find(id => id.toLowerCase() === tag)
                || this.locales.find(id => id.toLowerCase().split("-")[0] === base);
            if (match) return match;
        }
        return this.fallback;
    }

    Select(_locale) {
        if (!this.locales.includes(_locale)) return;
        try { localStorage.setItem(this.storageKey, _locale); } catch { /* Keep the session preference. */ }
        if (this.locale === _locale) return;
        this.locale = _locale;
        this.dispatchEvent(new Event("change"));
    }

    Text(_source, _values) {
        const phrase = this.catalogs[this.locale][_source] || this.catalogs[this.fallback][_source] || _source;
        return this.render(phrase, _values, { lid: this.locale, formats: {} });
    }
}
