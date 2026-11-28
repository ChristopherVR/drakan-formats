import { describe, expect, it } from 'vitest';
import type { OdbClass } from '../src/odb.ts';
import type { LvlObject } from '../src/lvl.ts';
import type { PcLevel } from '../src/pc.ts';
import { decodeFieldValue } from '../src/fields.ts';
import { buildPlainClassRecord, mergeDefaults } from '../src/ootfclass.ts';
import {
    PICKUP_BURY_DEPTH,
    addPickupGenerators,
    addQuickeningGenerators,
    inertPowerUpRecord,
    timerBlowUpToOn,
} from '../src/ootfgenerators.ts';
import { parseClassBody } from '../src/odb.ts';
import { joinClassRecord, splitClassRecord } from '../src/odbwrite.ts';
import { pcFieldNumber } from '../src/ootfpuzzle.ts';

const f32 = (n: number): number => {
    const d = new DataView(new ArrayBuffer(4));
    d.setFloat32(0, n);
    return d.getUint32(0);
};
const fromF32 = (bits: number): number => {
    const d = new DataView(new ArrayBuffer(4));
    d.setUint32(0, bits);
    return d.getFloat32(0);
};

function cls(id: number, name: string, rfl: number, fields: [number, string][], data: number[]): OdbClass {
    return {
        id,
        name,
        group: 5,
        runtimeClass: 0x10000 + rfl,
        model: null,
        rflClass: rfl,
        icon: 1,
        fields: fields.map(([type, n]) => ({ type, name: n })),
        data,
    };
}

function obj(id: number, classId: number, links: number[], flags = 1, dbIndex = 2): LvlObject {
    return {
        id,
        classId,
        dbIndex,
        prefix0: 0,
        prefix1: 0,
        pos: [1000, 5000, 2000],
        flags,
        initialEvents: 1,
        radius: null,
        links,
        rot: [0, 0, 0],
        scale: null,
        preSentinel: 0,
        sentinel: 0xffffffff,
        data: [],
        params: [],
    };
}

const timer = cls(
    1,
    'Timer',
    62,
    [
        [2, 'Time Until Trigger'],
        [7, 'Trigger Message'],
    ],
    [f32(1), 1],
);
const generatorFields: [number, string][] = [
    [0x1003, 'Spawn Object'],
    [1, 'Multiples'],
    [2, 'Release Period (s)'],
    [2, 'Initial Velocity (lu/s)'],
    [1, 'Limit # Objects To (0 = no limit)'],
    [2, 'LifeTime (0=Forever)'],
    [7, 'Run Mode'],
    [7, 'On Trigger'],
];
const generator = cls(2, 'Gas Lightning Generator', 63, generatorFields, [
    (2 << 16) | 8,
    1,
    f32(1),
    f32(1),
    0,
    f32(0),
    1,
    0,
    7,
    8,
]);
const prop = cls(3, 'Prop', 17, [], []);
const powerUp = {
    ...cls(
        4,
        'Poison Gas Quickening Power up',
        57,
        [
            [0x0a, 'DisplayName'],
            [5, 'Activation Sound'],
            [0x4003, 'Weapon'],
        ],
        [0, 210, 3037],
    ),
    model: { id: 4052, db: 0 },
};
const toggler = cls(5, 'Visibility Toggler', 121, [[7, 'Show Message']], [1]);
const counter = cls(6, 'Count Down to Zero', 7, [[7, 'Message To Send']], [1]);
const dragon = cls(7, 'Dragon', 28, [], []);

function level(objects: LvlObject[]): PcLevel {
    return {
        path: 'lvl',
        list: { objects, warnings: [] },
        classes: new Map([
            [
                2,
                new Map([
                    [1, timer],
                    [2, generator],
                    [3, prop],
                    [5, toggler],
                    [6, counter],
                    [7, dragon],
                ]),
            ],
            [4, new Map([[4, powerUp]])],
        ]),
    } as unknown as PcLevel;
}

describe('ootfgenerators', () => {
    it('makes a Timer that blows up only generators send On, and leaves a mixed one alone', () => {
        const gas = obj(10, 1, [20, 21]);
        gas.params = [{ fieldIndex: 1, type: 7, nameRaw: new Uint8Array(), name: 'Trigger Message' }];
        gas.data = [5];
        const mixed = obj(11, 1, [20, 30]);
        mixed.params = [{ fieldIndex: 1, type: 7, nameRaw: new Uint8Array(), name: 'Trigger Message' }];
        mixed.data = [5];
        const on = obj(12, 1, [21]);
        const pc = level([gas, mixed, on, obj(20, 2, []), obj(21, 2, []), obj(30, 3, [])]);
        const r = timerBlowUpToOn(pc);
        expect(r.fixed).toEqual([{ timer: 10, generators: [20, 21] }]);
        expect(r.mixed).toEqual([{ timer: 11, generators: [20] }]);
        expect(pcFieldNumber(pc, gas, 'Trigger Message')).toBe(1);
        expect(pcFieldNumber(pc, mixed, 'Trigger Message')).toBe(5);
        expect(pcFieldNumber(pc, on, 'Trigger Message')).toBe(1);
    });

    it('releases a hidden power-up that a toggler shows from a generator and buries the placed one', () => {
        const crystal = obj(40, 4, [50], 0, 4);
        const show = obj(30, 5, [40]);
        const soon = obj(60, 1, []); // Timer 0.5 s, On
        soon.params = [{ fieldIndex: 0, type: 2, nameRaw: new Uint8Array(), name: 'Time Until Trigger' }];
        soon.data = [f32(0.5)];
        const blowUp = obj(61, 1, []); // Timer 0.1 s, Blow Up: never starts a generator
        blowUp.params = [
            { fieldIndex: 0, type: 2, nameRaw: new Uint8Array(), name: 'Time Until Trigger' },
            { fieldIndex: 1, type: 7, nameRaw: new Uint8Array(), name: 'Trigger Message' },
        ];
        blowUp.data = [f32(0.1), 5];
        const count = obj(31, 6, [30, 61, 60]);
        const pc = level([obj(20, 2, []), show, count, crystal, obj(50, 1, []), soon, blowUp]);
        const made = addPickupGenerators(pc, () => 3000);
        expect(made).toHaveLength(1);
        const g = made[0]!;
        expect([g.powerUp, g.toggler, g.triggers, g.db]).toEqual([40, 30, [60], 4]);
        expect(g.generator).toBe(59); // the highest free id below the largest (61)
        expect([g.classId, g.shownId]).toEqual([5, 6]); // above the power-up table's largest id
        expect(g.cls.name).toBe('Poison Gas Quickening Power Gen');
        expect(g.shown.name).toBe('Poison Gas Quickening Power On');
        expect(g.shown.model).toEqual({ id: 4052, db: 0 });
        expect(g.shown.data).toEqual([0, 210, 3037]);
        const gen = pc.list.objects.find((o) => o.id === g.generator)!;
        expect(gen.pos).toEqual([1000, 5000, 2000]);
        expect(gen.links).toEqual([50]);
        expect(gen.flags & 1).toBe(1);
        expect(soon.links).toEqual([59]);
        expect(count.links).toEqual([30, 61, 60]);
        expect(crystal.pos).toEqual([1000, 3000 - PICKUP_BURY_DEPTH, 2000]);
        expect(crystal.classId).toBe(4);
        expect(g.inert).toBe(powerUp);
        expect(powerUp.model).toEqual({ id: 4052, db: 0 }); // made inert in the PS2 record, after the class plan
        const data = g.cls.data!;
        expect(decodeFieldValue(0x1003, data[0]!, data)).toEqual([6]); // the released class, in its own database
        expect(data[3]).toBe(f32(0)); // released where the crystal floats
        expect(data[4]).toBe(1); // one at a time
        expect([data[6], data[7]]).toEqual([1, 0]); // waits for a message, any message starts it
        expect(pc.classes.get(4)!.get(6)).toBe(g.shown);
    });
    it('leaves a power-up that a dragon links or that starts visible', () => {
        const linked = obj(40, 4, [], 0, 4);
        const pc = level([
            obj(20, 2, []),
            obj(30, 5, [40, 41]),
            obj(31, 6, [30]),
            obj(32, 7, [40]),
            linked,
            obj(41, 4, [], 1, 4),
        ]);
        expect(addPickupGenerators(pc, () => NaN)).toEqual([]);
    });
});

describe('inertPowerUpRecord', () => {
    it('drops the model block and clears the breath and the pickup sound', () => {
        const fields = [
            { type: 0x0a, name: 'DisplayName' },
            { type: 5, name: 'Activation Sound' },
            { type: 2, name: 'Rotation Speed (rps)' },
            { type: 0x4003, name: 'Weapon' },
            { type: 0x4003, name: 'Alt. Weapon' },
        ];
        const plain = buildPlainClassRecord({
            name: 'Poison',
            group: 7,
            rfl: 57,
            icon: 3,
            fieldCount: 5,
            data: [0, 703, f32(0.2), 18299, 18300],
        });
        // The same record with a model block (model 7759 of database 0 and 64 bytes of bounds).
        const { body } = splitClassRecord(plain);
        const withModel = new Uint8Array(body.length + 64);
        withModel.set(body.subarray(0, 16), 0);
        withModel.set(body.subarray(16), 80);
        new DataView(withModel.buffer).setUint16(2, 7759, true);
        const made = inertPowerUpRecord(joinClassRecord('Poison', withModel), fields)!;
        expect(made.data).toEqual([0, 0, f32(0.2), 0, 0]);
        const parts = splitClassRecord(made.record);
        expect(parts.name).toBe('Poison');
        const b = parseClassBody(parts.body)!;
        expect([b.model, b.rflClass, b.icon, b.fieldCount]).toEqual([null, 57, 3, 5]);
        expect(new DataView(parts.body.buffer, parts.body.byteOffset).getUint16(0, true)).toBe(7);
    });
});

describe('mergeDefaults for lightning bolts', () => {
    it('carries a PC whole number into a PS2 float field and lengthens frames shorter than the disc bolts', () => {
        const pc = cls(
            1,
            'Gas Lightning01',
            58,
            [
                [1, 'Max Length (lu)'],
                [2, 'Seconds Per Frame'],
                [2, 'Width (wu)'],
            ],
            [5, f32(0.001), f32(150)],
        );
        const tpl = cls(
            2,
            'Lightning',
            58,
            [
                [2, 'Max Length (lu)'],
                [2, 'Seconds Per Frame'],
                [2, 'Width (wu)'],
            ],
            [f32(0.5), f32(0.03), f32(100)],
        );
        const m = mergeDefaults(pc, tpl);
        expect(fromF32(m.data[0]!)).toBe(5);
        expect(fromF32(m.data[1]!)).toBeCloseTo(0.03);
        expect(fromF32(m.data[2]!)).toBe(150);
        expect(m.skipped).toEqual([]);
    });

    it('keeps a PC frame time that is long enough and other engines frame times', () => {
        const pc = cls(1, 'Soul Lightning 1', 58, [[2, 'Seconds Per Frame']], [f32(0.05)]);
        const tpl = cls(2, 'Lightning', 58, [[2, 'Seconds Per Frame']], [f32(0.03)]);
        expect(fromF32(mergeDefaults(pc, tpl).data[0]!)).toBeCloseTo(0.05);
        const other = cls(3, 'Flipbook', 134, [[2, 'Seconds Per Frame']], [f32(0.001)]);
        expect(fromF32(mergeDefaults(other, { ...tpl, rflClass: 134 }).data[0]!)).toBeCloseTo(0.001);
    });
});

describe('addQuickeningGenerators', () => {
    const bolt = (id: number, name: string) => cls(id, name, 58, [], []);
    const boltGen = (id: number, name: string, spawn: number) =>
        cls(id, name, 63, generatorFields, [(1 << 16) | 8, 1, f32(1), f32(1), 0, f32(0), 1, 0, spawn]);
    const effect = cls(30, 'Quickening Effect', 80, [[0x2003, 'Lightning Object']], [12]);
    const quickLevel = (crystal: string): PcLevel => {
        const objects = [obj(400, 4, [], 0, 4), obj(500, 30, [3212], 1, 6)];
        objects[1]!.pos = [283648, 15187, 276224];
        return {
            path: 'lvl',
            list: { objects, warnings: [] },
            classes: new Map([
                [4, new Map([[4, { ...powerUp, name: crystal }]])],
                [
                    6,
                    new Map<number, OdbClass>([
                        [10, bolt(10, 'Ice Lightning01')],
                        [11, bolt(11, 'Gas Lightning01')],
                        [12, bolt(12, 'Quickening Lightning')],
                        [20, boltGen(20, 'Ice Lightning Generator', 10)],
                        [21, boltGen(21, 'Gas Lightning Generator', 11)],
                        [22, boltGen(22, 'Smoke Generator', 4)],
                        [30, effect],
                    ]),
                ],
            ]),
        } as unknown as PcLevel;
    };

    it("adds a generator of the crystal's lightning where the effect stands, linked to nothing", () => {
        const pc = quickLevel('Poison Gas Quickening Power up');
        const made = addQuickeningGenerators(pc);
        expect(made.map((q) => [q.effect, q.generator, q.db, q.classId])).toEqual([[500, 499, 6, 21]]);
        const o = pc.list.objects.find((x) => x.id === 499)!;
        expect([o.classId, o.dbIndex, o.pos, o.links, o.flags & 1]).toEqual([21, 6, [283648, 15187, 276224], [], 1]);
    });

    it('takes the lowest bolt generator when no element matches, and none without one', () => {
        expect(addQuickeningGenerators(quickLevel('Fireball Power Up'))[0]!.classId).toBe(20);
        const bare = quickLevel('Ice Quickening Powerup');
        for (const id of [20, 21]) bare.classes.get(6)!.delete(id);
        expect(addQuickeningGenerators(bare)).toEqual([]);
    });
});
