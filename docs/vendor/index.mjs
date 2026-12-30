// Content-independent authenticated packages. No Node or converter dependencies.
export const PACKAGE_MIME_TYPE = "application/vnd.mu-js2xxl.encrypted";
export const PACKAGE_VERSION = 1;
export const DEFAULT_MAX_BYTES = 64 * 1024 * 1024;
const MAGIC = new TextEncoder().encode("MUXXLPKG");
const FIXED_SIZE = 60;
const MAX_METADATA = 4096;
const INFO = new TextEncoder().encode("mu-js2xxl/package/v1/aes-256-gcm");
const FIELDS = ["keyId", "packageId", "release", "contentType"];

export class PackageError extends Error {
    constructor(_code) {
        super(_code);
        this.name = "PackageError";
        this.code = _code;
    }
}

function Fail(_code) { throw new PackageError(_code); }

export function ByteView(_value) {
    if (_value instanceof ArrayBuffer) return new Uint8Array(_value);
    if (ArrayBuffer.isView(_value) && _value.buffer instanceof ArrayBuffer) {
        return new Uint8Array(_value.buffer, _value.byteOffset, _value.byteLength);
    }
    return Fail("INVALID_BYTES");
}

export function ByteLimit(_value = DEFAULT_MAX_BYTES) {
    if (!Number.isSafeInteger(_value) || _value < 0 || _value > 0xffffffff) Fail("INVALID_LIMIT");
    return _value;
}

function Crypto() {
    if (!globalThis.crypto?.subtle) Fail("WEB_CRYPTO_UNAVAILABLE");
    return globalThis.crypto;
}

function Metadata(_value) {
    if (!_value || typeof _value !== "object" || Array.isArray(_value) ||
        Object.keys(_value).some(key => !FIELDS.includes(key))) Fail("INVALID_METADATA");
    const result = {};
    for (const field of FIELDS) {
        const value = _value[field];
        if (typeof value !== "string" || !value.length || value.length > 256 || /[\u0000-\u001f\u007f]/.test(value)) Fail("INVALID_METADATA");
        result[field] = value;
    }
    return Object.freeze(result);
}

/** Generate a secret 32-byte master key. The caller owns storage and delivery. */
export function GenerateKey() { return Crypto().getRandomValues(new Uint8Array(32)); }

/** Import a master key without permitting subsequent export by this CryptoKey. */
export async function ImportKey(_bytes) {
    const bytes = ByteView(_bytes).slice();
    if (bytes.length !== 32) Fail("INVALID_KEY");
    try { return await Crypto().subtle.importKey("raw", bytes, "HKDF", false, ["deriveKey"]); }
    finally { bytes.fill(0); }
}

async function ContentKey(_key, _salt, _usage) {
    const key = _key?.type === "secret" && _key.algorithm?.name === "HKDF" ? _key : await ImportKey(_key);
    try {
        return await Crypto().subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: _salt, info: INFO },
            key, { name: "AES-GCM", length: 256 }, false, [_usage]);
    } catch { return Fail("INVALID_KEY"); }
}

/** Recognition only. Neither this result nor InspectPackage authenticates content. */
export function IsEncryptedPackage(_bytes) {
    const bytes = ByteView(_bytes);
    return bytes.length >= MAGIC.length && MAGIC.every((value, index) => bytes[index] === value);
}

function Parse(_bytes, _options = {}) {
    const bytes = ByteView(_bytes);
    const maxBytes = ByteLimit(_options.maxBytes);
    if (bytes.length > maxBytes + FIXED_SIZE + MAX_METADATA + 16) Fail("SIZE_LIMIT");
    if (!IsEncryptedPackage(bytes)) Fail("ENCRYPTED_PACKAGE_REQUIRED");
    if (bytes.length < FIXED_SIZE + 16) Fail("INVALID_PACKAGE");
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (bytes[8] !== PACKAGE_VERSION) Fail("UNSUPPORTED_VERSION");
    // Algorithm 1: HKDF-SHA-256 master key derivation + AES-256-GCM, 128-bit tag.
    if (bytes[9] !== 1) Fail("UNSUPPORTED_ALGORITHM");
    const metadataLength = view.getUint16(10);
    const length = view.getUint32(12);
    const headerLength = FIXED_SIZE + metadataLength;
    if (length > maxBytes) Fail("SIZE_LIMIT");
    if (!metadataLength || metadataLength > MAX_METADATA || bytes.length !== headerLength + length + 16) Fail("INVALID_PACKAGE");
    let metadata;
    try { metadata = Metadata(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(FIXED_SIZE, headerLength)))); }
    catch { return Fail("INVALID_METADATA"); }
    return { bytes, metadata, length, headerLength };
}

export function InspectPackage(_bytes, _options) {
    const parsed = Parse(_bytes, _options);
    return Object.freeze({ authenticated: false, version: PACKAGE_VERSION, algorithm: "HKDF-SHA256+A256GCM",
        metadata: parsed.metadata, byteLength: parsed.length });
}

/** Fresh 256-bit salt derives a per-package key; nonce is generated internally. */
export async function EncryptBytes(_bytes, { key, metadata, maxBytes } = {}) {
    const input = ByteView(_bytes);
    if (input.length > ByteLimit(maxBytes)) Fail("SIZE_LIMIT");
    const plain = input.slice();
    const encoded = new TextEncoder().encode(JSON.stringify(Metadata(metadata)));
    if (encoded.length > MAX_METADATA) Fail("INVALID_METADATA");
    const header = new Uint8Array(FIXED_SIZE + encoded.length);
    header.set(MAGIC);
    header[8] = PACKAGE_VERSION;
    header[9] = 1;
    const view = new DataView(header.buffer);
    view.setUint16(10, encoded.length);
    view.setUint32(12, plain.length);
    Crypto().getRandomValues(header.subarray(16, 48));
    Crypto().getRandomValues(header.subarray(48, 60));
    header.set(encoded, FIXED_SIZE);
    try {
        const contentKey = await ContentKey(key, header.subarray(16, 48), "encrypt");
        const encrypted = new Uint8Array(await Crypto().subtle.encrypt({ name: "AES-GCM", iv: header.subarray(48, 60),
            additionalData: header, tagLength: 128 }, contentKey, plain));
        const result = new Uint8Array(header.length + encrypted.length);
        result.set(header); result.set(encrypted, header.length);
        return result;
    } finally { plain.fill(0); }
}

/** expected is trusted caller context; header metadata alone cannot prevent substitution. */
export async function DecryptBytes(_bytes, { key, expected = {}, maxBytes } = {}) {
    // Snapshot before awaiting a resolver/crypto operation to avoid mutable input races.
    const source = ByteView(_bytes);
    Parse(source, { maxBytes });
    const { bytes, metadata, headerLength } = Parse(source.slice(), { maxBytes });
    const contentKey = await ContentKey(key, bytes.subarray(16, 48), "decrypt");
    let plain;
    try {
        plain = new Uint8Array(await Crypto().subtle.decrypt({ name: "AES-GCM", iv: bytes.subarray(48, 60),
            additionalData: bytes.subarray(0, headerLength), tagLength: 128 }, contentKey, bytes.subarray(headerLength)));
    } catch { return Fail("AUTHENTICATION_FAILED"); }
    if (!expected || typeof expected !== "object" || Array.isArray(expected) ||
        Object.keys(expected).some(field => !FIELDS.includes(field) || expected[field] !== metadata[field])) {
        plain.fill(0); Fail("CONTEXT_MISMATCH");
    }
    return { bytes: plain, encrypted: true, authenticated: true, metadata };
}
