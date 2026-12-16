import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const LEGAL_LOCALES = ["en-US", "de-DE", "es-ES", "fr-FR", "ja-JP", "ko-KR", "ru-RU", "zh-CN"];
export const LEGAL_PAGE_FILES = [
    ...LEGAL_LOCALES.flatMap(_locale => ["LICENSE", "RIGHTS"].map(_kind => `legal/${_kind}.${_locale}.html`)),
    "legal/LICENSE.original.html", "legal/THIRD_PARTY_NOTICES.html"
];
const LABELS = {
    "en-US": ["English", "Back to game", "Language"],
    "de-DE": ["Deutsch", "Zurück zum Spiel", "Sprache"],
    "es-ES": ["Español", "Volver al juego", "Idioma"],
    "fr-FR": ["Français", "Retour au jeu", "Langue"],
    "ja-JP": ["日本語", "ゲームに戻る", "言語"],
    "ko-KR": ["한국어", "게임으로 돌아가기", "언어"],
    "ru-RU": ["Русский", "Вернуться к игре", "Язык"],
    "zh-CN": ["简体中文", "返回游戏", "语言"]
};
const STYLE = `
:root{color-scheme:dark;font:16px/1.65 system-ui,sans-serif;background:#161718;color:#e5e8eb}
*{box-sizing:border-box}body{margin:0}main{max-width:78ch;margin:auto;padding:28px 24px 48px}
header{border-bottom:1px solid #3b4146;padding-bottom:18px;margin-bottom:26px}
a{color:#b8d7f0;text-underline-offset:3px}a:hover{color:#fff}a:focus-visible{outline:2px solid #fff;outline-offset:4px}
nav{display:flex;flex-wrap:wrap;gap:6px 16px;margin-top:14px;font-size:.875rem}
nav a{padding:3px 0}nav [aria-current=page]{color:#fff;font-weight:650;text-decoration:none}
h1{font-size:clamp(1.45rem,4vw,2rem);line-height:1.3;margin:0 0 20px;overflow-wrap:anywhere}
h2{font-size:1.2rem;line-height:1.4;margin-top:2rem}p,ul{margin:1rem 0}li{margin:.5rem 0}
blockquote{margin:18px 0;padding:2px 16px;border-left:3px solid #687c8b;color:#c5cdd3}
pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit}code{overflow-wrap:anywhere}
footer{margin-top:32px;padding-top:18px;border-top:1px solid #3b4146}
@media(max-width:480px){main{padding:20px 16px 32px}nav{gap:6px 12px}}
@media print{:root{color-scheme:light;background:white;color:black}header,footer{display:none}main{max-width:none;padding:0}a{color:inherit}}
`;
function _Escape(_text) {
    return _text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}
function _MapLink(_url) {
    if (_url === "../LICENSE") return "LICENSE.original.html";
    if (_url === "../THIRD_PARTY_NOTICES.md") return "THIRD_PARTY_NOTICES.html";
    if (/^(LICENSE|RIGHTS)\.[a-z]{2}-[A-Z]{2}\.md$/.test(_url)) return _url.replace(/\.md$/, ".html");
    if (_url.startsWith("https://")) return _url;
    throw new Error("Unexpected legal document link: " + _url);
}
function _Inline(_text) {
    // The legal sources use links, inline code and emphasis; raw HTML is escaped.
    const pattern = /\[([^\]]+)\]\(([^)]+)\)|`([^`]+)`|\*\*([^*]+)\*\*/g;
    let result = "", offset = 0;
    for (const match of _text.matchAll(pattern)) {
        result += _Escape(_text.slice(offset, match.index));
        if (match[1]) result += `<a href="${_Escape(_MapLink(match[2]))}">${_Escape(match[1])}</a>`;
        else if (match[3]) result += `<code>${_Escape(match[3])}</code>`;
        else result += `<strong>${_Escape(match[4])}</strong>`;
        offset = match.index + match[0].length;
    }
    return result + _Escape(_text.slice(offset));
}
function _Markdown(_source) {
    return _source.trim().split(/\n\s*\n/).map(_block => {
        // A semantic language navigation replaces the Markdown language row.
        if (/^\[Deutsch\]\((?:LICENSE|RIGHTS)\.de-DE\.md\)/.test(_block)) return "";
        const heading = /^(#{1,6}) (.*)$/.exec(_block);
        if (heading) return `<h${heading[1].length}>${_Inline(heading[2])}</h${heading[1].length}>`;
        if (_block.startsWith("> ")) return `<blockquote><p>${_Inline(_block.replace(/^> ?/gm, "").replaceAll("\n", " "))}</p></blockquote>`;
        if (_block.startsWith("- ")) return "<ul>" + _block.split(/\n(?=- )/).map(_item => `<li>${_Inline(_item.slice(2).replaceAll("\n", " "))}</li>`).join("") + "</ul>";
        return `<p>${_Inline(_block.replaceAll("\n", " "))}</p>`;
    }).join("\n");
}
function _Page(_title, _locale, _kind, _body) {
    const [, back, language] = LABELS[_locale];
    const backLink = `<a href="../?lang=${_locale}">← ${back}</a>`;
    const navigation = _kind ? `<nav aria-label="${language}">${LEGAL_LOCALES.map(_code => `<a href="${_kind}.${_code}.html" lang="${_code}"${_code === _locale ? ' aria-current="page"' : ""}>${LABELS[_code][0]}</a>`).join("\n")}</nav>` : "";
    return `<!doctype html>\n<html lang="${_locale}">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${_Escape(_title)}</title>\n<style>${STYLE}</style>\n</head>\n<body><main><header>${backLink}${navigation}</header>\n<article>${_body}</article>\n<footer>${backLink}</footer></main></body>\n</html>\n`;
}
export function BuildLegalPages(_root, _siteRoot) {
    const root = path.resolve(_root), site = path.resolve(_siteRoot);
    const read = _file => readFileSync(path.join(root, _file), "utf8").replaceAll("\r", "");
    const manifest = JSON.parse(read("legal/source-manifest.json"));
    for (const [file, key] of [["LICENSE", "license_sha256"], ["RIGHTS.md", "rights_sha256"]]) {
        if (createHash("sha256").update(read(file)).digest("hex") !== manifest[key]) throw new Error("Review legal translations after source changes: " + file);
    }
    mkdirSync(path.join(site, "legal"), { recursive: true });
    for (const locale of LEGAL_LOCALES) {
        for (const kind of ["LICENSE", "RIGHTS"]) {
            const source = read(`legal/${kind}.${locale}.md`);
            const title = source.split("\n")[0].replace(/^# /, "");
            writeFileSync(path.join(site, `legal/${kind}.${locale}.html`), _Page(title, locale, kind, _Markdown(source)));
        }
    }
    const original = read("LICENSE");
    writeFileSync(path.join(site, "legal/LICENSE.original.html"), _Page(original.split("\n")[0], "en-US", "LICENSE", `<h1>Original English license</h1><pre>${_Escape(original)}</pre>`));
    const thirdParty = read("THIRD_PARTY_NOTICES.md");
    writeFileSync(path.join(site, "legal/THIRD_PARTY_NOTICES.html"), _Page(thirdParty.split("\n")[0].replace(/^# /, ""), "en-US", null, _Markdown(thirdParty)));
    return [...LEGAL_PAGE_FILES];
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
    const site = path.resolve(process.argv[2] || path.join(root, "docs"));
    console.log(`Generated ${BuildLegalPages(root, site).length} legal pages in ${site}`);
}
