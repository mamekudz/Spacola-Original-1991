import { ByteView, ByteLimit, PackageError, PACKAGE_MIME_TYPE, IsEncryptedPackage, InspectPackage, DecryptBytes } from "./index.mjs?release=1.10.0-c6bf10f2-d4a9-4e67-ab0d-0a68a4e27595";
export { PACKAGE_MIME_TYPE, IsEncryptedPackage, InspectPackage, DecryptBytes, ImportKey } from "./index.mjs?release=1.10.0-c6bf10f2-d4a9-4e67-ab0d-0a68a4e27595";

/** Accept a URL, Response, Blob/File or bytes. Plaintext is opt-in. No persistence. */
export async function LoadBytes(_source, { policy = "encrypted", key, resolveKey, expected,
    maxBytes, signal, fetchOptions = {} } = {}) {
    if (!["encrypted", "allow-plaintext"].includes(policy)) throw new PackageError("INVALID_POLICY");
    const limit = ByteLimit(maxBytes);
    const packageLimit = limit + 60 + 4096 + 16;
    let source = _source;
    if (typeof source === "string" || source instanceof URL) {
        source = await fetch(source, { ...fetchOptions, signal: signal ?? fetchOptions.signal });
    }
    let declaredEncrypted = false;
    let bytes;
    if (source instanceof Response) {
        if (!source.ok) throw new PackageError("HTTP_ERROR");
        declaredEncrypted = source.headers.get("content-type")?.split(";")[0].trim().toLowerCase() === PACKAGE_MIME_TYPE;
        const size = source.headers.get("content-length");
        // Fetch exposes decoded bytes, but Content-Length describes the encoded
        // representation. Only identity responses permit an early size comparison.
        const encoding = source.headers.get("content-encoding");
        const identity = !encoding || encoding.split(",").every(value => value.trim().toLowerCase() === "identity");
        if (size !== null && (!/^\d+$/.test(size) || (identity && Number(size) > packageLimit))) {
            await source.body?.cancel(); throw new PackageError("SIZE_LIMIT");
        }
        const reader = source.body?.getReader();
        const chunks = []; let length = 0;
        const abort = () => { void reader?.cancel().catch(() => {}); };
        signal?.addEventListener("abort", abort, { once: true });
        try {
            while (reader) {
                signal?.throwIfAborted();
                const { done, value } = await reader.read();
                signal?.throwIfAborted();
                if (done) break;
                length += value.length;
                if (length > packageLimit) { await reader.cancel(); throw new PackageError("SIZE_LIMIT"); }
                chunks.push(value);
            }
        } catch (error) {
            await reader?.cancel().catch(() => {});
            throw error;
        } finally { signal?.removeEventListener("abort", abort); reader?.releaseLock(); }
        bytes = new Uint8Array(length);
        let offset = 0;
        for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    } else if (source instanceof Blob) {
        if (source.size > packageLimit) throw new PackageError("SIZE_LIMIT");
        declaredEncrypted = source.type.split(";")[0].trim().toLowerCase() === PACKAGE_MIME_TYPE;
        bytes = new Uint8Array(await source.arrayBuffer());
    } else {
        const input = ByteView(source);
        if (input.length > packageLimit) throw new PackageError("SIZE_LIMIT");
        bytes = input.slice();
    }
    signal?.throwIfAborted();
    if (!IsEncryptedPackage(bytes)) {
        if (policy !== "allow-plaintext" || declaredEncrypted) throw new PackageError("ENCRYPTED_PACKAGE_REQUIRED");
        if (bytes.length > limit) throw new PackageError("SIZE_LIMIT");
        return { bytes, encrypted: false, authenticated: false, metadata: null };
    }
    const info = InspectPackage(bytes, { maxBytes });
    // Resolver input is unauthenticated. The application must allowlist IDs;
    // never turn this header into a destination URL or an authorization decision.
    const resolved = key ?? (resolveKey && await resolveKey(info.metadata.keyId, info, { signal }));
    signal?.throwIfAborted();
    if (!resolved) throw new PackageError("KEY_REQUIRED");
    const result = await DecryptBytes(bytes, { key: resolved, expected, maxBytes });
    if (signal?.aborted) { result.bytes.fill(0); signal.throwIfAborted(); }
    return result;
}
