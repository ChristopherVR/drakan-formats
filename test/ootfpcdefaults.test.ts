// Synthetic classes only: no game assets. A PC class mapped onto a same-named PS2 class keeps the PS2 class defaults
// unless the object carries the PC default explicitly (Alwarren's "count down to zero": PC Off decrements, PS2 Off increments).
import { describe, expect, it } from 'vitest';
import { convertPcLevel, encodeString, objectParamSpecs, type ClassTarget } from '../src/index.ts';
import { keepsPcDefaults, pcDefaultsSkipped } from '../src/ootfclass.ts';
import type { LvlHeader, LvlObject } from '../src/lvl.ts';
import type { OdbClass } from '../src/odb.ts';
import type { PcLevel } from '../src/pc.ts';

const T_INT = 1;
const T_FLOAT = 2;
const T_ENUM = 7;
const T_STR = 0x0a;
const f32 = (n: number): number => {
    const d = new DataView(new ArrayBuffer(4));
    d.setFloat32(0, n, true);
    return d.getUint32(0, true);
};

const counter = (name: string, data: number[]): OdbClass => ({
    id: 951,
    name,
    rflClass: 7,
    runtimeClass: 0x10007,
    group: 1,
    fields: [
        { type: T_INT, name: 'Initial Counter Value' },
        { type: T_ENUM, name: 'Increment (+1) Message' },
        { type: T_ENUM, name: 'Decrement (-1) Message' },
        { type: T_FLOAT, name: 'Delay' },
        { type: T_STR, name: 'Note' },
    ],
    data,
});

const object = (id: number, params: LvlObject['params'] = [], data: number[] = []): LvlObject => ({
    id,
    classId: 3369,
    dbIndex: 2,
    prefix0: 0,
    prefix1: 0,
    flags: 1,
    pos: [0, 0, 0],
    rot: [0, 0, 0],
    scale: null,
    links: [],
    params,
    data,
    initialEvents: 0,
    radius: null,
    preSentinel: 0,
    sentinel: 0xffffffff,
});

function level(pcClass: OdbClass, objects: LvlObject[]): PcLevel {
    const header: LvlHeader = {
        name: encodeString('Synthetic Alwarren'),
        maxWidth: 1,
        maxHeight: 1,
        dependencies: [{ dbIndex: 2, zero: 0, path: encodeString('Alwarren') }],
        trailer: new Uint8Array(),
    };
    return {
        path: 'Islands World/Alwarren/Alwarren.lvl',
        header,
        terrain: [],
        list: { objects, warnings: [] },
        classes: new Map([[2, new Map([[3369, pcClass]])]]),
        odbPaths: new Map([[2, 'Islands World/Alwarren/Alwarren.odb']]),
        warnings: [],
    } as unknown as PcLevel;
}

describe('PC class defaults of name-mapped classes', () => {
    // PC: counts Off (0) down and On (1) up; PS2 class of the same name: Off up, On down. The string and the equal
    // field stay with the PS2 class.
    const pc = counter('count down to zero', [6, 1, 0, f32(0.5), 0]);
    const ps2 = counter('Count down to Zero', [6, 0, 1, f32(1), 0]);
    const target: ClassTarget = { dbIndex: 8, classId: 951, cls: ps2 };
    const header = level(pc, []).header;
    const convert = (objects: LvlObject[], keep: boolean) =>
        convertPcLevel(level(pc, objects), {
            template: { header, classes: new Map([[8, new Map([[951, ps2]])]]) },
            textureFallback: 0,
            resolveClass: () => target,
            keepPcDefaults: keep ? (c, t) => keepsPcDefaults(c.rflClass) && t === target : undefined,
        });
    const params = (r: ReturnType<typeof convert>, id: number) =>
        Object.fromEntries(objectParamSpecs(r.objects.objects.find((o) => o.id === id)!).map((s) => [s.name, s.value]));

    it('writes the PC defaults that differ from the PS2 class into objects without parameters', () => {
        const r = convert([object(672)], true);
        expect(params(r, 672)).toEqual({ 'Increment (+1) Message': 1, 'Decrement (-1) Message': 0, Delay: 0.5 });
        expect(r.report.pcDefaultsKept?.get('count down to zero.Decrement (-1) Message 0 (PS2 1)')).toBe(1);
        expect(r.report.warnings.some((w) => w.startsWith('PC class defaults kept on 3 object field(s)'))).toBe(true);
    });

    it("keeps the object's own values over the PC defaults", () => {
        // Alwarren 1765: Increment 4 and Decrement 8 (I'm Dead) are set on the object itself.
        const own = object(
            1765,
            [
                { fieldIndex: 1, type: T_ENUM, name: 'Increment (+1) Message', nameRaw: new Uint8Array() },
                { fieldIndex: 2, type: T_ENUM, name: 'Decrement (-1) Message', nameRaw: new Uint8Array() },
            ],
            [4, 8],
        );
        const r = convert([own], true);
        expect(params(r, 1765)).toEqual({ 'Increment (+1) Message': 4, 'Decrement (-1) Message': 8, Delay: 0.5 });
    });

    it('leaves objects alone without the hook, and limits it to logic classes other than Stomp Players and markers, sounds, Rigid Bodies and Ground Objects', () => {
        expect(params(convert([object(672)], false), 672)).toEqual({});
        expect([7, 62, 61, 121, 136, 6, 16, 17].map(keepsPcDefaults)).toEqual([
            true,
            true,
            true,
            true,
            true,
            true,
            true,
            true,
        ]);
        expect([51, 104, 111, 33, 34, 19, undefined].map(keepsPcDefaults)).toEqual([
            false,
            false,
            false,
            false,
            false,
            false,
            false,
        ]);
    });
});

describe('PC class defaults of name-mapped Rigid Bodies', () => {
    const boulder = (name: string, data: number[]): OdbClass => ({
        id: 1079,
        name,
        rflClass: 16,
        runtimeClass: 0x10010,
        group: 1,
        fields: [
            { type: T_FLOAT, name: 'Friction' },
            { type: T_INT, name: 'Health (-1 = immortal)' },
            { type: T_INT, name: 'Damage (per lu/s)' },
            { type: T_ENUM, name: 'Damage Player' },
        ],
        data,
    });
    const pc = boulder('Boulder', [f32(0.2), 50, 5, 1]);
    const ps2 = boulder('Boulder', [f32(2), 0xffffffff, 1, 0]);
    const target: ClassTarget = { dbIndex: 3, classId: 1079, cls: ps2 };
    const lv = level(pc, [object(2762)]);
    lv.classes.get(2)!.set(3369, pc);

    it('carries damage and friction but leaves the disc class immortal', () => {
        const r = convertPcLevel(lv, {
            template: { header: lv.header, classes: new Map([[3, new Map([[1079, ps2]])]]) },
            textureFallback: 0,
            resolveClass: () => target,
            keepPcDefaults: (c, t) => keepsPcDefaults(c.rflClass) && t === target,
            keepPcDefaultsSkip: (c) => pcDefaultsSkipped(c.rflClass),
        });
        const got = Object.fromEntries(
            objectParamSpecs(r.objects.objects.find((o) => o.id === 2762)!).map((s) => [s.name, s.value]),
        );
        expect(got['Damage (per lu/s)']).toBe(5);
        expect(got['Damage Player']).toBe(1);
        expect(got['Friction']).toBeCloseTo(0.2);
        expect('Health (-1 = immortal)' in got).toBe(false);
    });
});

describe('PC class defaults of name-mapped sounds', () => {
    // Grimstone Mines: the PC "Sound Trigger" plays its line once when its detector triggers it, at the camera; the disc's
    // "Sound Trigger" plays continuously at the object, so the line repeated from the level start.
    const sound = (data: number[], extra = false): OdbClass => ({
        id: 1016,
        name: 'Sound Trigger',
        rflClass: 6,
        runtimeClass: 0x10006,
        group: 1,
        fields: [
            { type: 0x1005, name: 'Sounds' },
            { type: T_ENUM, name: 'Play Mode' },
            ...(extra ? [{ type: T_ENUM, name: 'Plays overlay music (Triggered only) ?' }] : []),
            { type: T_FLOAT, name: 'Average Period (sec)' },
            { type: T_FLOAT, name: 'Period random deviation' },
            { type: T_ENUM, name: 'Location' },
        ],
        data,
    });
    const pc = sound([0, 3, f32(6), f32(1.5), 2]);
    const ps2 = sound([0, 1, 0, f32(6), f32(1.5), 0], true);
    const target: ClassTarget = { dbIndex: 4, classId: 1016, cls: ps2 };
    const lv = level(pc, [object(2676)]);

    it('keeps the PC play mode and location', () => {
        const r = convertPcLevel(lv, {
            template: { header: lv.header, classes: new Map([[4, new Map([[1016, ps2]])]]) },
            textureFallback: 0,
            resolveClass: () => target,
            keepPcDefaults: (c, t) => keepsPcDefaults(c.rflClass) && t === target,
        });
        const got = Object.fromEntries(
            objectParamSpecs(r.objects.objects.find((o) => o.id === 2676)!).map((s) => [s.name, s.value]),
        );
        expect(got).toEqual({ 'Play Mode': 3, Location: 2 });
    });
});
