// JSON/file loading for Sounds (subset of µLib WebUtils.mjs).

import { reportError } from "./reportError.mjs";

export default class WebUtils {
	static LoadJSON(_url, _rmvLF, _info, _callBack, _cache = true) {
		if (_callBack === undefined) {
			const json = WebUtils.LoadFile(_url, {}, null, _cache);
			try {
				return JSON.parse(_rmvLF ? json.replace(/\\n/g, "\n") : json);
			} catch (e) {
				reportError(_url, e.message);
				return {};
			}
		}

		WebUtils.LoadFile(_url, _info, function (_json, _success, _infoArg, _req) {
			if (_success) {
				try {
					const ret = JSON.parse(_rmvLF ? _json.replace(/\\n/g, "\n") : _json);
					_callBack(ret, _success, _infoArg, _req);
				} catch (e) {
					reportError(_url, e.message);
					_callBack({}, false, _infoArg, _req);
				}
			} else {
				_callBack({}, false, _infoArg, _req);
			}
		}, _cache);
		return {};
	}

	static LoadFile(_url, _info, _callBack = null, _cache = true) {
		const request = new XMLHttpRequest();
		request.open("GET", _url, _callBack != null);
		request.setRequestHeader("Content-Type", "application/json");
		if (!_cache) {
			request.setRequestHeader("pragma", "no-cache");
			request.setRequestHeader("Cache-Control", "no-cache, no-store, must-revalidate, max-age=0, proxy-revalidate, no-transform");
			request.setRequestHeader("Expires", "0");
		}
		request.onreadystatechange = function () {
			if (this.readyState === 4) {
				const ok = this.status === 200;
				const ret = ok ? this.responseText : "";
				if (_callBack != null) _callBack(ret, ok, _info, this);
			}
		};
		request.send(null);
		return "";
	}
}
