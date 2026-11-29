// Report errors the µLib way: errlog() in host apps (AiDPix, microCSS), silent otherwise.

export function reportError(...args) {
	if (typeof globalThis.errlog === "function") globalThis.errlog(...args);
}
