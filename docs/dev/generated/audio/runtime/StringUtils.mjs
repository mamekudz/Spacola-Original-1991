// String helpers used by Sounds (from µLib StringUtils.mjs).

String.prototype.suffix = function () {
	const s = String(this.valueOf());
	const i = s.lastIndexOf(".");
	return (i > -1 ? s.substring(i + 1) : s).toLowerCase();
};

String.prototype.withoutSuffix = function () {
	const s = String(this.valueOf());
	const i = s.lastIndexOf(".");
	return i > -1 ? s.substring(0, i) : s;
};
