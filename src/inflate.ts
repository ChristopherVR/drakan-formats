import { Unzlib, unzlibSync } from 'fflate';

/** Deflate cannot expand further than this, so a short enough stream needs no size check. */
const MAX_RATIO = 1032;
/** Input per step of a checked inflate: each step makes at most about 4 MiB before the limit is looked at. */
const STEP = 4096;

/** Thrown by `inflate` when a stream holds more than `maxBytes`. */
export class InflateLimitError extends Error {}

function inflateChecked(data: Uint8Array, maxBytes: number): Uint8Array {
    const chunks: Uint8Array[] = [];
    let size = 0;
    const stream = new Unzlib((chunk) => {
        size += chunk.length;
        if (size > maxBytes) throw new InflateLimitError(`stream inflates to more than ${maxBytes} bytes`);
        chunks.push(chunk);
    });
    for (let o = 0; o < data.length; o += STEP) stream.push(data.subarray(o, o + STEP), o + STEP >= data.length);
    const out = new Uint8Array(size);
    let p = 0;
    for (const c of chunks) {
        out.set(c, p);
        p += c.length;
    }
    return out;
}

function adler32(d: Uint8Array): number {
    let a = 1;
    let b = 0;
    for (let i = 0; i < d.length; i++) {
        a = (a + d[i]!) % 65521;
        b = (b + a) % 65521;
    }
    return ((b << 16) | a) >>> 0;
}

/**
 * Inflate a zlib stream; null if it is not a valid stream. fflate does not verify the Adler-32 trailer (and returns
 * an empty result for some garbage), so the trailer is checked here; a stream must end exactly at its trailer.
 * With `maxBytes` (files from strangers) a stream that holds more throws `InflateLimitError` before it fills memory.
 */
export function inflate(data: Uint8Array, maxBytes = Infinity): Uint8Array | null {
    try {
        const checked = data.length * MAX_RATIO > maxBytes;
        const out = checked ? inflateChecked(data, maxBytes) : unzlibSync(data);
        const n = data.length;
        if (n < 6) return null;
        const want = ((data[n - 4]! << 24) | (data[n - 3]! << 16) | (data[n - 2]! << 8) | data[n - 1]!) >>> 0;
        return adler32(out) === want ? out : null;
    } catch (e) {
        if (e instanceof InflateLimitError) throw e;
        return null;
    }
}
