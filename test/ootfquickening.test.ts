import { describe, expect, it } from 'vitest';
import type { PcAction, PcSequence } from '../src/ootfseq.ts';
import { quickeningAtDragon } from '../src/ootfquickening.ts';

const key = (t: number, x: number, y: number, z: number): PcAction => {
    const payload = new Uint8Array(36);
    const dv = new DataView(payload.buffer);
    dv.setFloat32(12, 1, true);
    [x, y, z].forEach((v, i) => dv.setFloat32(16 + 4 * i, v, true));
    return { type: 0, time: t, payload };
};
const message = (t: number, code: number): PcAction => {
    const payload = new Uint8Array(8);
    new DataView(payload.buffer).setUint32(0, code, true);
    return { type: 7, time: t, payload };
};
const run = (t: number, v: number): PcAction => ({ type: 5, time: t, payload: Uint8Array.from([v, 0, 0, 0]) });
const words = (x: PcAction): number[] => {
    const dv = new DataView(x.payload.buffer, x.payload.byteOffset, x.payload.byteLength);
    return x.type === 0 ? [16, 20, 24].map((o) => dv.getFloat32(o, true)) : [dv.getUint32(0, true)];
};

// Wartok's "quickening": the effect 2541 gets On at 0.004 s, Arokh 1163 one key at 0, the scene ends at 41.532 s
const scene = (effectActions: PcAction[]): PcSequence => ({
    id: 434,
    group: 0,
    name: 'quickening',
    flags: 0x3e,
    modifyRunState: 0,
    unk2: 8,
    actors: [
        { name: 'Quickening', id: 2, actorType: 1, assignedAs: 0, objectId: 2541, actions: effectActions },
        {
            name: 'Arokh',
            id: 6,
            actorType: 1,
            assignedAs: 0,
            objectId: 1163,
            actions: [run(0, 0), key(0, 289710, 35246, 281738), run(41.532, 1)],
        },
    ],
});

describe('quickeningAtDragon', () => {
    const gens = new Map([[2541, 3234]]);
    it('adds the generator onto Arokh at the effect message, started then and stopped at the end of the scene', () => {
        const src = scene([message(0.004, 4097)]);
        const out = quickeningAtDragon(src, gens, new Set([1163]));
        expect(out.actors.slice(0, 2)).toEqual(src.actors);
        const bolts = out.actors[2]!;
        expect([bolts.objectId, bolts.id, bolts.actorType]).toEqual([3234, 7, 1]);
        expect(bolts.actions.map((x) => [x.type, Number(x.time.toFixed(3))])).toEqual([
            [0, 0.004],
            [7, 0.004],
            [7, 41.532],
        ]);
        expect(words(bolts.actions[0]!)).toEqual([289710, 35246, 281738]);
        expect(words(bolts.actions[1]!)).toEqual([4097]);
        expect(words(bolts.actions[2]!)).toEqual([4098]);
    });

    it('takes his last key before the message, and leaves other scenes alone', () => {
        const s = scene([message(6.8, 4093)]);
        s.actors[1]!.actions.push(key(2.5, 1, 2, 3), key(10, 7, 8, 9));
        const out = quickeningAtDragon(s, gens, new Set([1163]));
        expect(words(out.actors[2]!.actions[0]!)).toEqual([1, 2, 3]);
        const none = scene([message(0.004, 4097)]);
        expect(quickeningAtDragon(none, gens, new Set([999]))).toBe(none);
        expect(quickeningAtDragon(none, new Map(), new Set([1163]))).toBe(none);
        const silent = scene([]);
        expect(quickeningAtDragon(silent, gens, new Set([1163]))).toBe(silent);
    });
});
