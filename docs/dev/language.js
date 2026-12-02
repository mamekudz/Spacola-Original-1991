"use strict";

const gameLanguage = new BrowserGameLanguage(GAME_DICTIONARIES, RenderGameText, "spacola.language");
const linkedLanguage = new URLSearchParams(location.search).get("lang");
if (linkedLanguage) gameLanguage.Select(linkedLanguage);
function GameText(_source, _values) {
    return gameLanguage.Text(_source, _values);
}

(function BindLanguageControls() {
    const picker = document.querySelector("#language");
    const names = { "de-DE": "Deutsch", "en-US": "English", "es-ES": "Español", "fr-FR": "Français",
        "ja-JP": "日本語", "ko-KR": "한국어", "ru-RU": "Русский", "zh-CN": "简体中文" };
    for (const locale of gameLanguage.locales) {
        const option = new Option(names[locale] || new Intl.DisplayNames([locale], { type: "language" }).of(locale), locale);
        option.lang = locale;
        picker.add(option);
    }
    const texts = Array.from(document.querySelectorAll("nav button:not(#pause), #touch-controls button, #highscore-form label, #highscore-form button, #instructions, #mouse-hint, #accounts dt, #accounts button, #mouse-status, label[for=language]"),
        element => [element, element.textContent]);
    const attributes = ["aria-label", "alt"].flatMap(attribute =>
        Array.from(document.querySelectorAll("[" + attribute + "]"), element =>
            [element, attribute, element.getAttribute(attribute)]));
    function Refresh() {
        document.documentElement.lang = picker.value = gameLanguage.locale;
        const atlas = document.querySelector("#atlas-book");
        atlas.href = "books/Spacola-" + gameLanguage.locale + ".pdf";
        atlas.textContent = GameText("Star Atlas (PDF)");
        document.querySelector("#guide-heading").textContent = GameText("Quick guide");
        document.querySelector("#guide-keys").textContent = [GameText("Start flight (F1)"), GameText("Pause (F4)"), GameText("Sound (F5)")].join(" · ");
        for (const [element, source] of texts) element.textContent = GameText(source);
        document.querySelector("#guide-flight").textContent = document.querySelector("#instructions").textContent;
        document.querySelector("#guide-button").textContent = GameText("Quick guide") + " (F9)";
        for (const [element, attribute, source] of attributes) element.setAttribute(attribute, GameText(source));
    }
    picker.addEventListener("change", () => gameLanguage.Select(picker.value));
    gameLanguage.addEventListener("change", Refresh);
    Refresh();
})();
