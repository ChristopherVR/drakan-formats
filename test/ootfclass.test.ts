// Synthetic fixtures only; no game bytes.
import { describe, expect, it } from 'vitest';
import {
    encodeFieldList,
    joinClassRecord,
    parseClassBody,
    splitClassRecord,
    stringToWords,
    type OdbClass,
} from '../src/index.ts';
import {
    ENGINE_CLASSES,
    FADER_RFL,
    MODEL_FADER_STANDIN,
    buildClassEntries,
    aliasSquash,
    buildPlainClassRecord,
    cloneClassRecord,
    levelPropertiesParams,
    mergeDefaults,
    patchRecordModel,
    PARTICLE_TRAIL_RFL,
    PS2_SUBSTITUTES,
    particleTrailTextures,
    planClassMapping,
    substituteFor,
    type Ps2OdbIn,
} from '../src/ootfclass.ts';
import { deathClipIds } from '../src/ootfpipeline.ts';
import { zlibSync } from 'fflate';

const T_INT = 1;
const T_FLOAT = 2;
const T_ENUM = 7;
const T_STR = 0x0a;
const f32 = (n: number): number => {
    const d = new DataView(new ArrayBuffer(4));
    d.setFloat32(0, n);
    return d.getUint32(0);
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

const timerFields: [number, string][] = [
    [T_FLOAT, 'Time Until Trigger'],
    [T_ENUM, 'Trigger Message'],
    [T_ENUM, 'Run after enabling?'],
    [T_STR, 'Debug Text'],
];
const ps2Timer = cls(10, 'Timer', 62, timerFields, [f32(1), 1, 0, (3 << 16) | 4, ...stringToWords('abc')]);

function odb(): Ps2OdbIn & { classes: Map<number, OdbClass> } {
    const classes = new Map<number, OdbClass>([
        [10, ps2Timer],
        [900, cls(900, 'Other', 99, [], [])],
    ]);
    const raw = new Map<number, Uint8Array>([
        [10, buildPlainClassRecord({ name: 'Timer', group: 5, rfl: 62, icon: 1, fieldCount: 4, data: ps2Timer.data! })],
    ]);
    const lists = zlibSync(encodeFieldList([{ type: T_INT, name: 'a' }]));
    return {
        dbIndex: 4,
        file: 'FX.ODB',
        classes,
        raw: (id) => raw.get(id),
        group: () => 5,
        fieldLists: { id: 0, sub: 0, stored: lists },
    };
}

describe('ootfclass', () => {
    it('knows the engine ids it classifies', () => {
        expect(ENGINE_CLASSES.get(61)?.kind).toBe('logic');
        expect(ENGINE_CLASSES.get(54)?.name).toBe('Level Properties');
    });

    it('preserves the Rift Crystal trial bolt direction, damage, and lifetime', () => {
        const boltFields: [number, string][] = [
            [T_INT, 'Damage'],
            [T_INT, 'Animation Frames'],
            [T_FLOAT, 'Seconds Per Frame'],
        ];
        const pc = cls(
            1,
            'Lightning Trap 01',
            58,
            [...boltFields, [T_FLOAT, 'Branch Probability (%)']],
            [40, 3, f32(0.1), 0],
        );
        const template = cls(
            2,
            'D2 Alt Lightning',
            58,
            [
                ...boltFields,
                [T_ENUM, 'Seeks targets'],
                [T_INT, 'Max Nb of Branches'],
                [T_ENUM, 'Chaotic? (picks random target & direction)'],
            ],
            [5, 15, f32(0.03), 1, 4, 1],
        );
        expect(mergeDefaults(pc, template).data).toEqual([40, 3, f32(0.1), 1, 0, 0]);
        expect(mergeDefaults({ ...pc, name: 'Other Lightning' }, template).data).toEqual([40, 3, f32(0.1), 1, 4, 1]);
    });

    it('keeps converted energy doors active until switched off', () => {
        const door = { ...cls(1, 'BarrierForceField', 74, [], []), model: { id: 8, db: 0 } };
        const shield = {
            ...cls(2, 'Projectile Shield', 74, [[T_FLOAT, 'Life Time (0.0 = infinite)']], [f32(5)]),
            model: { id: 7, db: 0 },
        };
        const body = new Uint8Array(98);
        const view = new DataView(body.buffer);
        view.setUint16(0, 5, true);
        view.setUint16(2, 7, true);
        view.setUint16(80, 74, true);
        view.setUint32(86, 1, true);
        view.setUint32(90, 1, true);
        view.setUint32(94, f32(5), true);
        const template: Ps2OdbIn = {
            dbIndex: 3,
            file: 'RESOURES.ODB',
            classes: new Map([[shield.id, shield]]),
            raw: () => joinClassRecord(shield.name, body),
        };
        const plan = planClassMapping([{ db: 1, id: door.id, cls: door }], [template], {
            modelFor: () => ({ id: 100, db: 0 }),
        });
        expect(plan.resolve(1, door.id)?.cls.data).toEqual([0]);
        expect(shield.data).toEqual([f32(5)]);
    });

    it('keeps converted Death Mages vulnerable and preserves their fade setting', () => {
        const alpha: [number, string] = [T_FLOAT, 'Maximum Alpha (0-1)'];
        const pc = { ...cls(1, 'Death Mage', 82, [alpha], [f32(0.2)]), model: { id: 100, db: 0 } };
        const mage = {
            ...cls(2, 'Death Mage', 82, [[T_INT, 'Invulnerable?'], alpha], [1, f32(1)]),
            model: { id: 7, db: 0 },
        };
        const body = new Uint8Array(102);
        const view = new DataView(body.buffer);
        view.setUint16(0, 5, true);
        view.setUint16(2, mage.model.id, true);
        view.setUint16(80, 82, true);
        view.setUint32(86, 2, true);
        view.setUint32(90, 2, true);
        view.setUint32(94, 1, true);
        view.setUint32(98, f32(1), true);
        const template: Ps2OdbIn = {
            dbIndex: 3,
            file: 'NPCS.ODB',
            classes: new Map([[mage.id, mage]]),
            raw: () => joinClassRecord(mage.name, body),
        };
        const plan = planClassMapping([{ db: 1, id: pc.id, cls: pc }], [template], {
            keepOwnModel: () => true,
            modelFor: () => ({ id: 500, db: 0 }),
        });
        expect(plan.resolve(1, pc.id)?.cls.data).toEqual([0, f32(0.2)]);
        expect(mage.data).toEqual([1, f32(1)]);
    });

    it('merges PC defaults by name and type, ignoring unknown fields', () => {
        const pc = cls(
            1,
            'my timer',
            62,
            [
                [T_FLOAT, 'Time Until Trigger'],
                [T_ENUM, 'Trigger Message'],
                [T_INT, 'Only in PC'],
            ],
            [f32(7.5), 4, 9],
        );
        const m = mergeDefaults(pc, ps2Timer);
        expect(m.data[0]).toBe(f32(7.5));
        expect(m.data[1]).toBe(4);
        expect(m.copied).toEqual(['Time Until Trigger', 'Trigger Message']);
        expect(m.skipped).toEqual(['Only in PC']);
        expect(m.coverage).toBeCloseTo(2 / 3);
    });

    it('preserves crank activation separately from switch motion', () => {
        const pc = cls(
            1,
            'Meat',
            13,
            [
                [T_ENUM, 'Switch Type'],
                [T_ENUM, 'Switch Type'],
            ],
            [2, 0],
        );
        const ps2 = cls(
            2,
            'Lever',
            13,
            [
                [T_ENUM, 'Switch Type'],
                [T_ENUM, 'Activate Switch Message'],
                [T_ENUM, 'Switch Type'],
            ],
            [0, 1, 1],
        );
        expect(mergeDefaults(pc, ps2).data).toEqual([2, 1, 0]);
    });

    it('appends string payloads instead of overwriting the old one', () => {
        const pc = cls(1, 'x', 62, [[T_STR, 'Debug Text']], [(3 << 16) | 1, ...stringToWords('longer text')]);
        const m = mergeDefaults(pc, ps2Timer);
        expect(m.data.length).toBe(ps2Timer.data!.length + stringToWords('longer text').length);
        expect(m.data[3]! & 0xffff).toBe(ps2Timer.data!.length);
    });

    it.each([14, 79, 45])('removes only an inherited TAG skill requirement from converted item class %i', (rfl) => {
        const pc = cls(1, 'Original weapon', rfl, [[T_FLOAT, 'Rate of Fire (1.0 = normal)']], [f32(1.75)]);
        const tpl = cls(
            2,
            'TAG weapon',
            rfl,
            [
                [T_INT, 'Skill Level'],
                [T_FLOAT, 'Rate of Fire (1.0 = normal)'],
                [T_INT, 'Quantity'],
            ],
            [2, f32(1), 7],
        );
        expect(mergeDefaults(pc, tpl).data).toEqual([0, f32(1.75), 7]);
        expect(tpl.data).toEqual([2, f32(1), 7]); // the native weapon and unrelated defaults are unchanged
    });

    it('preserves an explicit source skill requirement and rejects unknown target skill layouts', () => {
        const pc = cls(1, 'Original Bow', 79, [], []);
        const explicit = cls(1, 'Custom Bow', 79, [[T_INT, 'Skill Level']], [3]);
        const native = cls(2, 'TAG Bow', 79, [[T_INT, 'Skill Level']], [2]);
        expect(mergeDefaults(explicit, native).data).toEqual([3]);
        const unknownSource = { ...pc };
        delete unknownSource.fields;
        expect(mergeDefaults(unknownSource, native).data).toEqual([2]);
        for (const type of [T_FLOAT, T_ENUM, 0x1001, 0x4001]) {
            const unknown = cls(2, 'Unknown Bow', 79, [[type, 'Skill Level']], [2]);
            expect(mergeDefaults(pc, unknown).data[0]).toBe(2);
        }
        const duplicate = cls(
            2,
            'Ambiguous Bow',
            79,
            [
                [T_INT, 'Skill Level'],
                [T_INT, 'Skill Level'],
            ],
            [2, 4],
        );
        expect(mergeDefaults(pc, duplicate).data).toEqual([2, 4]);
        expect(
            mergeDefaults(cls(1, 'Other', 62, [], []), cls(2, 'Other', 62, [[T_INT, 'Skill Level']], [2])).data,
        ).toEqual([2]);
        expect(mergeDefaults(pc, cls(2, 'Wrong engine', 14, [[T_INT, 'Skill Level']], [2])).data).toEqual([2]);
    });

    it('fills a template death field the PC creature leaves empty with its death clip, not its idle', () => {
        const T_ANIM = 9;
        const T_ANIMS = 0x1009;
        const anims: [number, string][] = [
            [T_ANIMS, 'Death'],
            [T_ANIMS, 'Forward Death'],
            [T_ANIMS, 'Sleep Death'],
            [T_ANIMS, 'Idle Death'],
            [T_ANIM, 'Base Idle'],
            [T_ANIMS, 'Spontaneous Idle Anims'],
        ];
        // PC slave: Death = [21], every other death field empty, Base Idle 20, idles [20, 22].
        const pc = cls(1, 'Slave', 49, anims, [(1 << 16) | 6, 0, 0, 0, 20, (2 << 16) | 7, 21, 20, 22]);
        // Template: its own rig's clips 900..905 in every field.
        const tpl = cls(2, 'Orc', 49, anims, [
            (1 << 16) | 6,
            (1 << 16) | 7,
            (1 << 16) | 8,
            (1 << 16) | 9,
            904,
            (1 << 16) | 10,
            900,
            901,
            902,
            903,
            905,
        ]);
        const map = new Map([
            [20, 120],
            [21, 121],
            [22, 122],
        ]);
        const m = mergeDefaults(pc, tpl, undefined, map);
        const list = (i: number): number[] => {
            const v = m.data[i]!;
            return m.data.slice(v & 0xffff, (v & 0xffff) + (v >>> 16));
        };
        expect(list(0)).toEqual([121]);
        expect(list(1)).toEqual([121]); // Forward Death
        expect(list(2)).toEqual([121]); // Sleep Death
        expect(list(3)).toEqual([121]); // Idle Death: a creature placed dead lies in it
        expect(m.data[4]).toBe(120);
        expect(list(5)).toEqual([120, 122]);
        // Without a converted death clip the death fields keep the idle stand-in (a clip of the converted rig).
        const noDeath = mergeDefaults(pc, tpl, undefined, new Map([[20, 120]]));
        expect(noDeath.data.slice(noDeath.data[3]! & 0xffff, (noDeath.data[3]! & 0xffff) + 1)).toEqual([120]);
    });

    it('fills every death field of the Rift World head with its death clip, so its idle keeps looping', () => {
        const T_ANIM = 9;
        const T_ANIMS = 0x1009;
        // PC Dr. Evil (92) names its clips "Idle Animation" and "Death Animation".
        const pc = cls(
            1,
            'Dr. Evil',
            92,
            [
                [T_ANIM, 'Idle Animation'],
                [T_ANIM, 'Death Animation'],
            ],
            [20, 21],
        );
        // Template: the Primitive Giant's death fields and idle, naming its own rig's clips.
        const tpl = cls(
            2,
            'Primitive Giant',
            59,
            [
                [T_ANIMS, 'Death'],
                [T_ANIMS, 'Forward Death'],
                [T_ANIMS, 'Sleep Death'],
                [T_ANIMS, 'Idle Death'],
                [T_ANIM, 'Base Idle'],
            ],
            [(1 << 16) | 5, (1 << 16) | 6, (1 << 16) | 7, (1 << 16) | 8, 904, 900, 901, 902, 903],
        );
        const m = mergeDefaults(
            pc,
            tpl,
            undefined,
            new Map([
                [20, 120],
                [21, 121],
            ]),
        );
        const list = (i: number): number[] => {
            const v = m.data[i]!;
            return m.data.slice(v & 0xffff, (v & 0xffff) + (v >>> 16));
        };
        for (const field of [0, 1, 2, 3]) expect(list(field)).toEqual([121]);
        expect(m.data[4]).toBe(120);
        // The pipeline makes the death fields' clips play once and hold; the idle is not among them.
        expect(deathClipIds({ fields: tpl.fields, data: m.data })).not.toContain(120);
    });

    it('gives a converted flier its own idle on the ground and its hover, not its first attack clip', () => {
        const T_ANIM = 9;
        // PC Succubus (100): Hover 808, Idle 809, Wing slash 798 (the lowest id); no Base Idle, no Idle On Ground.
        const pc = cls(
            1,
            'Succubus',
            100,
            [
                [T_ANIM, 'Hover'],
                [T_ANIM, 'Idle'],
                [T_ANIM, 'Ground Attack'],
            ],
            [808, 809, 798],
        );
        // PS2 flying creature template (30): its own rig's clips in Hover, Idle On Ground and Take Off.
        const tpl = cls(
            2,
            'Gryphon',
            30,
            [
                [T_ANIM, 'Hover'],
                [T_ANIM, 'Idle On Ground'],
                [T_ANIM, 'Take Off'],
            ],
            [3812, 3823, 3819],
        );
        const map = new Map([
            [798, 7013],
            [808, 7027],
            [809, 7021],
        ]);
        // Idle On Ground takes the PC Idle; Take Off (no PC field) takes the Hover, not the wing slash.
        expect(mergeDefaults(pc, tpl, undefined, map).data).toEqual([7027, 7021, 7027]);
        // The Queen (101) has neither Idle nor Take Off: both get her Hover.
        const queen = cls(
            1,
            'Queen',
            101,
            [
                [T_ANIM, 'Hover'],
                [T_ANIM, 'Launch Weapon'],
            ],
            [1789, 816],
        );
        const qmap = new Map([
            [816, 7187],
            [1789, 7205],
        ]);
        expect(mergeDefaults(queen, tpl, undefined, qmap).data).toEqual([7205, 7205, 7205]);
    });

    it('uses a complete rigid native Bow template only for a source model known to be rigid', () => {
        const source = {
            ...cls(1, 'Original rigid Bow', 79, [[T_FLOAT, 'Rate of Fire']], [f32(1.75)]),
            model: { id: 80, db: 0 },
        };
        const animated = {
            ...cls(
                901,
                'Animated Bow',
                79,
                [
                    [T_FLOAT, 'Rate of Fire'],
                    [T_INT, 'Load Animation'],
                ],
                [f32(1.75), 50],
            ),
            model: { id: 7, db: 0 },
        };
        const rigid = {
            ...cls(
                902,
                'Rigid Crossbow',
                79,
                [
                    [T_FLOAT, 'Rate of Fire'],
                    [T_INT, 'Load Animation'],
                ],
                [f32(1), 0],
            ),
            model: { id: 8, db: 0 },
        };
        const records = new Map(
            [animated, rigid].map((c) => {
                const body = new Uint8Array(102),
                    d = new DataView(body.buffer);
                d.setUint16(2, c.model.id, true);
                d.setUint32(6, c.id === animated.id ? 33 : 1, true);
                d.setUint32(80, 0x1004f, true);
                d.setUint32(86, 2, true);
                d.setUint32(90, 2, true);
                c.data!.forEach((v, i) => d.setUint32(94 + i * 4, v, true));
                return [c.id, joinClassRecord(c.name, body)] as const;
            }),
        );
        const native = {
            ...odb(),
            classes: new Map([animated, rigid].map((c) => [c.id, c])),
            raw: (id: number) => records.get(id),
        };
        const options = { modelFor: () => ({ id: 20000, db: 0 }) };
        const run = (modelSkinned?: () => boolean) =>
            planClassMapping([{ db: 1, id: 1, cls: source }], [native], { ...options, modelSkinned });
        const converted = run(() => false).synthesized[0]!;
        expect(converted.template.classId).toBe(rigid.id);
        expect(converted.rigidBowTemplate).toBe(true);
        expect(converted.cls.data).toEqual([f32(1.75), 0]); // source rate, complete rigid template's animation policy
        const body = splitClassRecord(converted.record).body;
        expect(new DataView(body.buffer, body.byteOffset).getUint32(6, true)).toBe(1);
        expect(run(() => true).synthesized[0]!.template.classId).toBe(animated.id);
        expect(run().synthesized[0]!.template.classId).toBe(animated.id); // unknown source layout is not guessed
        expect(run().synthesized[0]!.rigidBowTemplate).toBeUndefined();
        expect(run(() => true).synthesized[0]!.rigidBowTemplate).toBeUndefined();
        native.classes.delete(rigid.id);
        expect(run(() => false).synthesized).toHaveLength(0);
        expect(run(() => false).unsupported.get('1:1')?.reason).toBe('no-raw-record');
        expect(run(() => false).unsupported.get('1:1')?.detail).toContain('compatible rigid PS2 Bow');
    });

    it('keeps the already equivalent native model when a same-name skill clone has no imported model', () => {
        const o = odb();
        const native = {
            ...cls(
                911,
                'Shared Bow',
                79,
                [
                    [T_INT, 'Quantity'],
                    [T_INT, 'Skill Level'],
                ],
                [1, 2],
            ),
            model: { id: 7, db: 0 },
        };
        o.classes.set(911, native);
        const body = new Uint8Array(102);
        const dv = new DataView(body.buffer);
        dv.setUint16(2, 7, true);
        dv.setUint16(80, 79, true);
        dv.setUint32(86, 2, true);
        dv.setUint32(90, 2, true);
        dv.setUint32(94, 1, true);
        dv.setUint32(98, 2, true);
        o.raw = (id) => (id === 911 ? joinClassRecord('Shared Bow', body) : undefined);
        const pc = { ...cls(1, 'Shared Bow', 79, [[T_INT, 'Quantity']], [1]), model: { id: 8, db: 1 } };
        let requests = 0;
        const plan = planClassMapping([{ db: 1, id: 1, cls: pc }], [o], {
            modelFor: () => {
                ++requests;
                return null;
            },
        });
        expect(requests).toBe(0);
        expect(plan.unsupported.size).toBe(0);
        expect(plan.synthesized).toHaveLength(1);
        expect(plan.synthesized[0]!.cls.model).toEqual(native.model);
        expect(parseClassBody(splitClassRecord(plan.synthesized[0]!.record).body)?.data).toEqual([1, 0]);
    });

    it('clones every detector from a template with the box model, never from a model-less trigger', () => {
        const detFields: [number, string][] = [
            [T_ENUM, 'Task'],
            [T_ENUM, 'Detect Which?'],
            [T_ENUM, 'Trigger Message'],
        ];
        // A model-less "trigger" (PS2MUSIC.ODB) whose defaults match the PC classes best, and one boxed detector (FX.ODB).
        const music: Ps2OdbIn & { classes: Map<number, OdbClass> } = { ...odb(), dbIndex: 3, file: 'PS2MUSIC.ODB' };
        const bare = cls(19, 'trigger', 61, detFields, [6, 2, 1]);
        music.classes = new Map([[19, bare]]);
        music.raw = (id) =>
            id === 19
                ? buildPlainClassRecord({
                      name: 'trigger',
                      group: 5,
                      rfl: 61,
                      icon: 1,
                      fieldCount: 3,
                      data: bare.data!,
                  })
                : undefined;
        const fx = odb();
        const boxed = { ...cls(8409, 'detector', 61, detFields, [7, 0, 0]), model: { id: 3727, db: 2 } };
        fx.classes.set(8409, boxed);
        const body = new Uint8Array(94 + 12);
        const dv = new DataView(body.buffer);
        dv.setUint16(2, 3727, true);
        dv.setUint16(4, 2, true);
        dv.setUint16(80, 61, true);
        dv.setUint32(86, 3, true);
        dv.setUint32(90, 3, true);
        [7, 0, 0].forEach((v, i) => dv.setUint32(94 + i * 4, v, true));
        const fxRaw = fx.raw!;
        fx.raw = (id) => (id === 8409 ? joinClassRecord('detector', body) : fxRaw(id));
        const pc = [
            { db: 1, id: 1, cls: { ...cls(1, 'Creature', 61, detFields, [6, 2, 1]), model: { id: 3727, db: 1 } } },
            {
                db: 1,
                id: 2,
                cls: { ...cls(2, 'Creature Detector', 61, detFields, [6, 1, 1]), model: { id: 3727, db: 1 } },
            },
        ];
        const plan = planClassMapping(pc, [music, fx]);
        expect(plan.unsupported.size).toBe(0);
        expect(plan.synthesized.map((s) => s.file)).toEqual(['FX.ODB', 'FX.ODB']);
        expect(plan.synthesized.map((s) => s.cls.model)).toEqual([boxed.model, boxed.model]);
    });

    it('clones a same-name restricted weapon rather than reusing or editing the native record', async () => {
        const o = odb();
        const native = cls(
            911,
            'Shared Bow',
            79,
            [
                [T_INT, 'Quantity'],
                [T_INT, 'Skill Level'],
            ],
            [1, 2],
        );
        o.classes.set(911, native);
        const pc = cls(1, 'Shared Bow', 79, [[T_INT, 'Quantity']], [1]);
        const plan = planClassMapping([{ db: 1, id: 1, cls: pc }], [o]);
        expect(plan.mapped.size).toBe(0);
        expect(plan.synthesized).toHaveLength(1);
        expect(plan.synthesized[0]!.cls.data).toEqual([1, 0]);
        expect(native.data).toEqual([1, 2]);
        const entries = await buildClassEntries(plan, [o]);
        const record = entries.find((e) => e.type === 0x102)!;
        expect(parseClassBody(splitClassRecord(record.data).body)?.data).toEqual([1, 0]);
        native.data![1] = 0;
        expect(planClassMapping([{ db: 1, id: 1, cls: pc }], [o]).mapped.get('1:1')?.classId).toBe(911);
    });

    it('copies the original arrow light to a model-less class that can spawn at PAL quality tier 1', () => {
        const o = odb();
        const fields: [number, string][] = [
            [0x0f, 'Color'],
            [T_FLOAT, 'Radius (lu)'],
            [T_ENUM, 'Quality Level Required'],
        ];
        const native = {
            ...cls(911, 'Dynamic Light', 133, fields, [0xdecade, f32(5), 2]),
            model: { id: 7, db: 0 },
        };
        o.classes.set(native.id, native);
        const body = new Uint8Array(94 + fields.length * 4);
        const view = new DataView(body.buffer);
        view.setUint16(2, native.model.id, true);
        view.setUint16(80, 133, true);
        view.setUint32(86, fields.length, true);
        view.setUint32(90, fields.length, true);
        native.data!.forEach((value, i) => view.setUint32(94 + i * 4, value, true));
        const raw = o.raw!;
        o.raw = (id) => (id === native.id ? joinClassRecord(native.name, body) : raw(id));
        const original = cls(1, 'G Energy Bow Light', 133, fields, [0x84e862, f32(3), 2]);
        const pinnedIds = new Map([[o.file, new Map([[`${original.name}|133`, [970]]])]]);
        const plan = planClassMapping([{ db: 1, id: 1, cls: original }], [o], { pinnedIds });
        expect(plan.synthesized).toHaveLength(1);
        const light = plan.synthesized[0]!;
        const record = parseClassBody(splitClassRecord(light.record).body);
        expect(light.classId).toBe(970);
        expect(record?.model).toBeNull();
        expect(record?.data).toEqual([0x84e862, f32(3), 1]);
        expect(native.data).toEqual([0xdecade, f32(5), 2]);
        const door = planClassMapping([{ db: 1, id: 1, cls: { ...original, name: 'Door Light' } }], [o]);
        expect(door.synthesized[0]?.cls.data?.[2]).toBe(2);
    });

    it('gives OotF armour no Drakan 2 level requirement, also for a same-name native armour', () => {
        const o = odb();
        const armourFields: [number, string][] = [
            [T_INT, 'Skill Level'],
            [T_FLOAT, 'Damage Prevention (0-1)'],
            [T_INT, 'Total Durability Points'],
        ];
        const native = cls(912, 'Dragon Armor', 45, armourFields, [8, f32(0.75), 0xffffffff]);
        o.classes.set(912, native);
        const pcFields: [number, string][] = [
            [T_FLOAT, 'Damage Prevention (0-1)'],
            [T_INT, 'Total Durability Points'],
        ];
        const pc = cls(1, 'Dragon Armor', 45, pcFields, [f32(0.75), 100]);
        const plan = planClassMapping([{ db: 1, id: 1, cls: pc }], [o]);
        expect(plan.mapped.size).toBe(0);
        expect(plan.synthesized).toHaveLength(1);
        expect(plan.synthesized[0]!.cls.data).toEqual([0, f32(0.75), 100]);
        expect(native.data).toEqual([8, f32(0.75), 0xffffffff]); // Drakan 2's own Dragon Armor keeps level 8
        // a differently named PC armour cloned from a restricted native one (Chain Mail from "Chain Armor", level 3)
        const chain = cls(2, 'Chain Mail', 45, pcFields, [f32(0.2), 100]);
        expect(mergeDefaults(chain, cls(3, 'Chain Armor', 45, armourFields, [3, f32(0.2), 300])).data).toEqual([
            0,
            f32(0.2),
            100,
        ]);
    });

    it('maps animation-typed defaults (scalar and array) through the converted clip ids', () => {
        const T_ANIM = 9;
        const T_ANIMS = 0x1009;
        const pc = cls(
            1,
            'x',
            62,
            [
                [T_ANIM, 'Idle'],
                [T_ANIMS, 'Attacks'],
                [T_ANIM, 'Gone'],
            ],
            [577, (2 << 16) | 3, 99, 10, 11],
        );
        const tpl = cls(
            2,
            'x',
            62,
            [
                [T_ANIM, 'Idle'],
                [T_ANIMS, 'Attacks'],
                [T_ANIM, 'Gone'],
            ],
            [1, (1 << 16) | 3, 7, 5],
        );
        const m = mergeDefaults(
            pc,
            tpl,
            undefined,
            new Map([
                [577, 100],
                [10, 101],
                [11, 102],
            ]),
        );
        expect(m.data[0]).toBe(100);
        expect(m.data[1]! >>> 16).toBe(2);
        const at = m.data[1]! & 0xffff;
        expect(m.data.slice(at, at + 2)).toEqual([101, 102]);
        expect(m.data[2]).toBe(100); // no converted clip: the template's clip would not fit the converted rig, a converted one stands in
        expect(m.skipped).toEqual(['Gone']);
        expect(mergeDefaults(pc, tpl).data[0]).toBe(1); // without a map animations stay the template's
    });

    it('clamps template joint ids past the converted rig to the root', () => {
        const pc = cls(1, 'x', 62, [[2, 'Other']], [0]);
        const tpl = cls(
            2,
            'x',
            62,
            [
                [0x1008, 'Body Attachment Channels'],
                [8, 'Head Channel'],
            ],
            [(3 << 16) | 2, 50, 8, 42, 7],
        );
        const m = mergeDefaults(pc, tpl, undefined, undefined, true, 32);
        expect(m.data[1]).toBe(0); // joint 50 does not exist on a 32 joint rig
        expect(m.data.slice(2, 5)).toEqual([8, 0, 7]);
    });

    it("drops the template creature's own attachments from a converted rig", () => {
        const T_CLS = 0x2003; // class reference (as `Left Weapon Object`)
        const T_CLS_W = 0x4003; // class reference (as `Weapon Object`)
        const T_CLSS = 0x1003; // class reference list
        const T_CHAN = 8;
        const T_CHANS = 0x1008;
        const tplFields: [number, string][] = [
            [T_CLS_W, 'Weapon Object'],
            [T_CHAN, 'Weapon Channel'],
            [T_CLS, 'Left Weapon Object'],
            [T_CHAN, 'Left Weapon Channel'],
            [T_CLSS, 'Body Attachment Objects'],
            [T_CHANS, 'Body Attachment Channels'],
            [T_CLS, 'Got Hit Blood Gen.'],
            [T_CLS, 'Head attachment object'],
        ];
        // template: a claw on joint 18, two armour parts on joints 3 and 4, a blood generator, a head attachment
        const tplData = [0x20111, 32, 0x229c3, 18, (2 << 16) | 8, (2 << 16) | 10, 0x20999, 0x20555, 0x20a, 0x20b, 3, 4];
        const tpl = cls(2, 'Trog', 49, tplFields, tplData);
        // the PC slave names its pick (and nothing for the left hand, the body or the head)
        const pc = cls(
            1,
            'male slave',
            49,
            [
                [T_CLS_W, 'Weapon Object'],
                [T_CHAN, 'Weapon Channel'],
            ],
            [0x10077, 21],
        );
        const map = (ref: number): number => ref + 0x10000;
        const own = mergeDefaults(pc, tpl, map, undefined, true, 42);
        expect(own.data[0]).toBe(0x20077); // the PC weapon, mapped
        expect(own.data[1]).toBe(21);
        expect(own.data[2]).toBe(0); // no claw
        expect(own.data[3]).toBe(0xffffffff); // and no joint for it
        expect(own.data[4]).toBe(0); // no armour parts
        expect(own.data[5]).toBe(0);
        expect(own.data[6]).toBe(0x20999); // not an attachment: kept
        expect(own.data[7]).toBe(0); // the template's head attachment
        // a template that attaches nothing keeps its record as it was (channel included)
        const bare = cls(3, 'Orc', 49, tplFields, [0, 32, 0, 0, 0, 0, 0, 0]);
        expect(mergeDefaults(cls(4, 'x', 49, [], []), bare, map, undefined, true, 42).data).toEqual([
            0, 32, 0, 0, 0, 0, 0, 0,
        ]);
        // a disc rig (the creature swapped to the Drakan 2 model) keeps the template's attachments
        const disc = mergeDefaults(pc, tpl, map);
        expect(disc.data[2]).toBe(0x229c3);
        expect(disc.data[3]).toBe(18);
        expect(disc.data[7]).toBe(0x20555);
    });

    it('copies channel (joint id) fields only for converted models', () => {
        const T_CHAN = 8;
        const T_CHANS = 0x1008;
        const fields: [number, string][] = [
            [T_CHAN, 'Head Channel'],
            [T_CHANS, 'Dmg Inflicting Chans'],
        ];
        const pc = cls(1, 'x', 41, fields, [6, (2 << 16) | 2, 8, 22]);
        const tpl = cls(2, 'x', 41, fields, [3, (1 << 16) | 2, 26]);
        const own = mergeDefaults(pc, tpl, undefined, undefined, true);
        expect(own.data[0]).toBe(6);
        const at = own.data[1]! & 0xffff;
        expect(own.data.slice(at, at + 2)).toEqual([8, 22]);
        expect(mergeDefaults(pc, tpl).data[0]).toBe(3); // a PS2 rig keeps the template's joints
    });

    it('clones a record keeping the head and replacing name and data', () => {
        const raw = buildPlainClassRecord({
            name: 'Timer',
            group: 5,
            rfl: 62,
            icon: 1,
            fieldCount: 4,
            data: [1, 2, 3, 4],
        });
        expect(cloneClassRecord(raw, 'Timer', [1, 2, 3, 4])).toEqual(raw);
        const c = cloneClassRecord(raw, 'A longer name', [9, 8, 7, 6, 5]);
        const { name, body } = splitClassRecord(c);
        const p = parseClassBody(body)!;
        expect(name).toBe('A longer name');
        expect(p.rflClass).toBe(62);
        expect(p.fieldCount).toBe(4);
        expect(p.data).toEqual([9, 8, 7, 6, 5]);
    });

    it('maps same-name classes, synthesizes logic classes and rejects scenery', async () => {
        const pc = [
            { db: 1, id: 1, cls: cls(1, 'timer', 62, timerFields, [f32(2), 1, 0, 0]) },
            { db: 1, id: 2, cls: cls(2, 'Slow Timer', 62, timerFields, [f32(30), 1, 0, 0]) },
            { db: 1, id: 3, cls: cls(3, 'Slow Timer 2', 62, timerFields, [f32(30), 1, 0, 0]) },
            { db: 1, id: 4, cls: cls(4, 'Crate', 17, [], []) },
            { db: 1, id: 5, cls: cls(5, 'Goblin', 88, [], []) },
        ];
        const ps2 = [odb()];
        const plan = planClassMapping(pc, ps2);
        expect(plan.mapped.get('1:1')?.classId).toBe(10);
        expect(plan.synthesized).toHaveLength(1);
        const s = plan.synthesized[0]!;
        expect(s.pcKeys).toEqual(['1:2', '1:3']); // identical results share one record
        // synthesized ids sit above the ODB maximum (900) so file, index and id order agree (ootf-odb-class-count.md)
        expect(s.classId).toBeGreaterThan(900);
        expect(plan.resolve(1, 3)?.classId).toBe(s.classId);
        expect(plan.unsupported.get('1:4')?.reason).toBe('no-engine-class');
        expect(plan.unsupported.get('1:5')?.reason).toBe('no-engine-class');

        const entries = await buildClassEntries(plan, ps2);
        expect(entries.map((e) => [e.type, e.isNew])).toEqual([
            [0x102, true],
            [0x103, false],
        ]);
        expect(entries[0]!.id).toBe(s.classId);
    });

    it('substitutes the PC Water Droplet (144) for the PS2 Water Drip (146) although the PS2 has another class 144', () => {
        const dripFields: [number, string][] = [
            [T_ENUM, 'Type'],
            [T_FLOAT, 'Period (s)'],
            [T_FLOAT, 'Deviation (+/- s)'],
            [T_INT, 'Max Particles Per Period'],
        ];
        const drip = cls(20, 'Water Drip', 146, dripFields, [0, f32(2), f32(1), 1]);
        const shield = cls(21, 'Wood Shield', 144, [[T_INT, 'Quantity']], [1]);
        const o = odb();
        o.classes.set(20, drip);
        o.classes.set(21, shield);
        const pc = [{ db: 1, id: 1, cls: cls(1, 'Water Droplet', 144, dripFields.slice(0, 3), [0, f32(3), f32(0.5)]) }];
        const plan = planClassMapping(pc, [o], { substituteEngineId: PS2_SUBSTITUTES });
        expect(plan.unsupported.size).toBe(0);
        expect(plan.synthesized[0]?.template.name).toBe('Water Drip');
        expect(plan.synthesized[0]?.cls.data?.[1]).toBe(f32(3));
    });

    it('turns the Combination Lock (123) and Class Messenger (137) into Message Relays and forces the creature wake flag of Dr. Evil (92)', () => {
        const relayFields: [number, string][] = [
            [T_ENUM, 'Incoming Message'],
            [T_ENUM, 'Outgoing Message'],
        ];
        const o = odb();
        (o.classes as Map<number, OdbClass>).set(30, cls(30, 'Message Relay', 224, relayFields, [1, 0]));
        const lockFields: [number, string][] = [
            [T_ENUM, "Toggle 'A' Message"],
            [T_ENUM, 'Fire Message'],
        ];
        const messengerFields: [number, string][] = [
            [T_INT, 'Receiver Class'],
            [T_ENUM, 'Message to send'],
        ];
        const pc = [
            { db: 1, id: 1, cls: cls(1, 'combination lock', 123, lockFields, [1, 2]) },
            { db: 1, id: 2, cls: cls(2, 'Class Messenger', 137, messengerFields, [3235, 6]) },
        ];
        const plan = planClassMapping(pc, [o], { substituteEngineId: PS2_SUBSTITUTES });
        expect(plan.unsupported.size).toBe(0);
        const lock = plan.synthesized.find((s) => s.name === 'combination lock')!;
        expect(lock.cls.data).toEqual([1, 1]); // forwards ON
        const messenger = plan.synthesized.find((s) => s.name === 'Class Messenger')!;
        expect(messenger.cls.data).toEqual([1, 6]); // relays the PC "Message to send"
        expect(PS2_SUBSTITUTES.get(92)).toBe(59);
    });

    it('turns the Bell Hammer (Quest Item 117) into a Key with its lock code although the PS2 has a class 117', () => {
        const keyFields: [number, string][] = [
            [T_INT, 'Quantity'],
            [T_INT, 'Lock Code'],
        ];
        const o = odb();
        const key = cls(40, 'Hermit Key.', 33, keyFields, [1, 0]);
        const egg = cls(
            41,
            'Blade Dragon Egg',
            117,
            [...keyFields, [T_FLOAT, 'Activation Radius (lu)']],
            [1, 0, f32(2)],
        );
        o.classes.set(40, key);
        o.classes.set(41, egg);
        const raw = o.raw;
        const recs = new Map([
            [40, buildPlainClassRecord({ name: key.name, group: 5, rfl: 33, icon: 1, fieldCount: 2, data: key.data! })],
            [
                41,
                buildPlainClassRecord({ name: egg.name, group: 5, rfl: 117, icon: 1, fieldCount: 3, data: egg.data! }),
            ],
        ]);
        o.raw = (id) => recs.get(id) ?? raw?.(id);
        const hammerFields: [number, string][] = [
            [T_INT, 'Quantity'],
            [T_FLOAT, 'Activation Radius (lu)'],
            [T_INT, 'Lock Code'],
        ];
        const pc = [
            { db: 5, id: 3172, cls: cls(3172, 'Bell Hammer of Alwarren', 117, hammerFields, [1, f32(0.76), 20]) },
        ];
        const plan = planClassMapping(pc, [o], { substituteEngineId: PS2_SUBSTITUTES });
        expect(plan.unsupported.size).toBe(0);
        const s = plan.synthesized[0]!;
        expect(s.template.name).toBe('Hermit Key.');
        expect(s.cls.rflClass).toBe(33);
        expect(s.cls.data).toEqual([1, 20]);
    });

    it('clones the PC Alt Poison Breath from the disc bouncing projectile (70) with the PC values', () => {
        const spikeFields: [number, string][] = [
            [T_ENUM, 'Auto Fire'],
            [T_FLOAT, 'Reloading Time (sec)'],
            [T_FLOAT, 'Life Time (sec)'],
            [T_ENUM, 'Destroy Upon First Impact?'],
            [T_INT, 'Max Bounces'],
        ];
        const o = odb();
        const spike = cls(50, '!! Spike !!', 70, spikeFields, [1, f32(0.75), f32(12), 0, 2]);
        o.classes.set(50, spike);
        const raw = o.raw;
        const rec = buildPlainClassRecord({
            name: spike.name,
            group: 5,
            rfl: 70,
            icon: 1,
            fieldCount: 5,
            data: spike.data!,
        });
        o.raw = (id) => (id === 50 ? rec : raw?.(id));
        const altFields: [number, string][] = [
            [T_ENUM, 'Auto Fire'],
            [T_FLOAT, 'Reloading Time (sec)'],
            [T_FLOAT, 'Life Time (sec)'],
            [T_INT, 'Max Bounces'],
        ];
        const pc = [{ db: 1, id: 3291, cls: cls(3291, 'Alt Poison Breath', 70, altFields, [0, f32(0.5), f32(10), 5]) }];
        // (the pipeline converts the PC poison ball as its model; here the template's model block is borrowed)
        const plan = planClassMapping(pc, [o], {
            substituteEngineId: PS2_SUBSTITUTES,
            borrowModelKinds: new Set(['weapon']),
        });
        expect(plan.unsupported.size).toBe(0);
        const s = plan.synthesized[0]!;
        expect(s.template.name).toBe('!! Spike !!');
        expect(s.cls.rflClass).toBe(70);
        expect(s.cls.data).toEqual([0, f32(0.5), f32(10), 0, 5]);
    });

    it('turns a PC model fader into a Ground Object with its model; a model-less fader stays a screen fader', () => {
        const faderFields: [number, string][] = [
            [T_FLOAT, 'Fade In Time (s)'],
            [T_FLOAT, 'Faded Time (-1.0s = trigger)'],
            [T_FLOAT, 'Fade Out Time (s)'],
            [T_ENUM, 'Start Mode'],
            [T_INT, 'Color'],
        ];
        const groundFields: [number, string][] = [
            [T_INT, 'Initial Health'],
            [T_ENUM, 'Send Damage Along Links?'],
            [T_INT, 'Explosion Generator'],
        ];
        const o = odb();
        const screen = cls(50, 'Level Fade In', FADER_RFL, faderFields, [0, 0, 0, 0, 0]);
        // a breakable prop is the closest Ground Object template: the stand-in must not inherit its health or explosion
        const prop = { ...cls(51, 'Crystal Stump', 17, groundFields, [10, 1, 15697]), model: { id: 6297, db: 0 } };
        o.classes.set(50, screen);
        o.classes.set(51, prop);
        const body = new Uint8Array(94 + 12);
        const d = new DataView(body.buffer);
        d.setUint16(2, prop.model.id, true);
        d.setUint32(6, 1, true);
        d.setUint32(80, 0x10011, true);
        d.setUint32(86, 3, true);
        d.setUint32(90, 3, true);
        prop.data!.forEach((v, i) => d.setUint32(94 + i * 4, v, true));
        const recs = new Map([
            [
                50,
                buildPlainClassRecord({
                    name: screen.name,
                    group: 5,
                    rfl: FADER_RFL,
                    icon: 1,
                    fieldCount: 5,
                    data: screen.data!,
                }),
            ],
            [51, joinClassRecord(prop.name, body)],
        ]);
        const raw = o.raw;
        o.raw = (id) => recs.get(id) ?? raw?.(id);
        // the Intro's "Presents" (model 68, fades in over 1 s on a message) and its black "scene fade" (no model)
        const presents = {
            ...cls(140, 'Presents', FADER_RFL, faderFields, [f32(1), f32(-1), 0, 1, 0xffffff]),
            model: { id: 68, db: 0 },
        };
        const sceneFade = cls(147, 'scene fade', FADER_RFL, faderFields, [f32(2), f32(-1), f32(0.1), 1, 0]);
        const pc = [
            { db: 14, id: 140, cls: presents },
            { db: 14, id: 147, cls: sceneFade },
        ];
        const plan = planClassMapping(pc, [o], {
            substituteEngineId: PS2_SUBSTITUTES,
            modelFor: (c) => (c === presents ? { id: 7000, db: 0 } : null),
        });
        expect(plan.unsupported.size).toBe(0);
        const byName = new Map(plan.synthesized.map((s) => [s.name, s]));
        const model = byName.get('Presents')!;
        expect(model.template.name).toBe('Crystal Stump');
        expect(model.cls.rflClass).toBe(MODEL_FADER_STANDIN);
        expect(model.cls.model).toEqual({ id: 7000, db: 0 });
        expect(model.cls.data).toEqual([0, 0, 0]); // inert: no health, no damage links, no explosion
        const fade = byName.get('scene fade')!;
        expect(fade.template.name).toBe('Level Fade In');
        expect(fade.cls.rflClass).toBe(FADER_RFL);
        expect(fade.cls.data?.slice(0, 5)).toEqual(sceneFade.data);
        // without the substitution table (no model conversion) nothing is redirected
        expect(substituteFor(presents, undefined)).toBeUndefined();
        expect(substituteFor(sceneFade, PS2_SUBSTITUTES)).toBeUndefined();
        expect(substituteFor(presents, PS2_SUBSTITUTES)).toBe(17);
    });

    it('maps an aliased PC creature name to the differently named PS2 class', () => {
        expect(aliasSquash('Troll Leather')).toBe('leatherwartockcenter');
        expect(aliasSquash('Timer')).toBe('timer');
        const tock = cls(11, 'LeatherWartock : Center', 62, timerFields, [f32(1), 1, 0, 0]);
        const ps2 = odb();
        (ps2.classes as Map<number, OdbClass>).set(11, tock);
        const pc = cls(1, 'Troll Leather', 62, timerFields, [f32(2), 1, 0, 0]);
        expect(planClassMapping([{ db: 1, id: 1, cls: pc }], [ps2]).mapped.get('1:1')?.classId).toBe(11);
        const own = planClassMapping([{ db: 1, id: 1, cls: pc }], [ps2], { keepOwnModel: (c) => c === pc });
        expect(own.mapped.has('1:1')).toBe(false);
    });

    it('keepOwnModel skips the same-name mapping so the class is cloned instead', () => {
        const pc = cls(1, 'Timer', 62, timerFields, [f32(2), 1, 0, 0]);
        const mapped = planClassMapping([{ db: 1, id: 1, cls: pc }], [odb()]);
        expect(mapped.mapped.has('1:1')).toBe(true);
        const own = planClassMapping([{ db: 1, id: 1, cls: pc }], [odb()], { keepOwnModel: (c) => c === pc });
        expect(own.mapped.has('1:1')).toBe(false);
        expect(own.synthesized).toHaveLength(1);
    });

    it('keeps the original damage volume when an emitter requires its own model', () => {
        const body = new Uint8Array(94);
        const dv = new DataView(body.buffer);
        dv.setUint16(2, 7, true);
        dv.setUint16(80, 43, true);
        const ps2 = odb();
        ps2.classes = new Map([[30, { ...cls(30, 'Fire', 43, [], []), model: { id: 7, db: 0 } }]]);
        ps2.raw = () => joinClassRecord('Fire', body);
        const pc = { ...cls(1, 'Flame', 43, [], []), model: { id: 99, db: 0 } };
        const plan = planClassMapping([{ db: 1, id: 1, cls: pc }], [ps2], {
            modelOdbFile: ps2.file,
            modelFor: () => ({ id: 500, db: 0 }),
            keepOwnModel: (c) => c === pc,
        });
        expect(plan.synthesized[0]?.cls.model).toEqual({ id: 500, db: 0 });
    });

    it('clones a model-less mechanism from a model-less template and a model class across ODBs with its own bounds', () => {
        // a class record with a model block: u16 group, u16 model, u16 db, ..., bounds at 16..80, u16 rfl at 80, icon at 84, counts at 86
        const modelRec = (name: string, rfl: number, model: number): Uint8Array => {
            const body = new Uint8Array(94);
            const dv = new DataView(body.buffer);
            dv.setUint16(0, 5, true);
            dv.setUint16(2, model, true);
            dv.setUint16(80, rfl, true);
            return joinClassRecord(name, body);
        };
        const tplModel: OdbClass = { ...cls(30, 'Door', 19, [], []), model: { id: 7, db: 0 } };
        const tplNone = cls(31, 'Breakaway', 44, [], []);
        const other = odb();
        other.file = 'LEVEL1ON.ODB';
        other.classes = new Map([
            [30, tplModel],
            [31, tplNone],
        ]);
        const raw = new Map<number, Uint8Array>([
            [30, modelRec('Door', 19, 7)],
            [31, buildPlainClassRecord({ name: 'Breakaway', group: 5, rfl: 44, icon: 1, fieldCount: 0, data: [] })],
        ]);
        other.raw = (id) => raw.get(id);
        const host = odb();
        host.file = 'RESOURES.ODB';
        host.dbIndex = 3;
        host.classes = new Map();
        const bounds = new Uint8Array(64).fill(0xab);
        const pc = [
            { db: 1, id: 1, cls: { ...cls(1, 'Gate', 19, [], []), model: { id: 99, db: 0 } } },
            { db: 1, id: 2, cls: cls(2, 'Break floor', 44, [], []) },
        ];
        const plan = planClassMapping(pc, [host, other], {
            modelOdbFile: 'RESOURES.ODB',
            modelOdbFiles: new Set(['LEVEL1ON.ODB']),
            modelFor: (_c, file) => (file === 'LEVEL1ON.ODB' ? { id: 500, db: 4 } : null),
            modelBounds: () => bounds,
        });
        expect(plan.unsupported.size).toBe(0);
        const gate = plan.synthesized.find((x) => x.name === 'Gate')!;
        expect(gate.file).toBe('LEVEL1ON.ODB');
        const body = splitClassRecord(gate.record).body;
        const dv = new DataView(body.buffer, body.byteOffset);
        expect([dv.getUint16(2, true), dv.getUint16(4, true)]).toEqual([500, 4]);
        expect([...body.subarray(16, 80)]).toEqual([...bounds]);
        expect(plan.synthesized.find((x) => x.name === 'Break floor')?.template.name).toBe('Breakaway');
        const patched = patchRecordModel(modelRec('x', 19, 7), { id: 8, db: 0 }, bounds);
        expect([...splitClassRecord(patched).body.subarray(16, 80)]).toEqual([...bounds]);
    });

    it('clones a model-less generator from a model-less generator template, even when a modelled one matches better', () => {
        const genFields: [number, string][] = [
            [T_FLOAT, 'Release Period (s)'],
            [T_ENUM, 'On Trigger'],
        ];
        // "Bridge Generator" carries a plank model and has exactly the PC defaults; the model-less one differs in both.
        const bridgeBody = new Uint8Array(94 + 8);
        const bv = new DataView(bridgeBody.buffer);
        bv.setUint16(2, 4676, true);
        bv.setUint16(80, 63, true);
        bv.setUint32(86, 2, true);
        bv.setUint32(90, 2, true);
        bv.setUint32(94, f32(1), true);
        bv.setUint32(98, 2, true);
        const bridge: OdbClass = {
            ...cls(10085, 'Bridge Generator', 63, genFields, [f32(1), 2]),
            model: { id: 4676, db: 0 },
        };
        const plain = cls(2000, 'Spark Gen', 63, genFields, [f32(3), 0]);
        const fx = odb();
        fx.classes.set(10085, bridge);
        fx.classes.set(2000, plain);
        const fxRaw = fx.raw!;
        fx.raw = (id) =>
            id === 10085
                ? joinClassRecord('Bridge Generator', bridgeBody)
                : id === 2000
                  ? buildPlainClassRecord({
                        name: 'Spark Gen',
                        group: 5,
                        rfl: 63,
                        icon: 1,
                        fieldCount: 2,
                        data: plain.data!,
                    })
                  : fxRaw(id);
        const launcher = cls(1, 'Arrow launcher', 63, genFields, [f32(1), 2]);
        const plan = planClassMapping([{ db: 1, id: 1, cls: launcher }], [fx]);
        expect(plan.unsupported.size).toBe(0);
        expect(plan.synthesized).toHaveLength(1);
        expect(plan.synthesized[0]!.template.name).toBe('Spark Gen');
        expect(plan.synthesized[0]!.cls.model ?? null).toBeNull();
        expect(parseClassBody(splitClassRecord(plan.synthesized[0]!.record).body)?.data).toEqual([f32(1), 2]);
    });

    it('does not retarget kinds that need a model', () => {
        const pc = [{ db: 1, id: 1, cls: cls(1, 'Lever', 13, [], []) }];
        const ps2 = odb();
        ps2.classes = new Map([[20, cls(20, 'Door Lever', 13, [], [])]]);
        const plan = planClassMapping(pc, [ps2]);
        expect(plan.unsupported.get('1:1')?.reason).toBe('needs-model');
    });

    it('turns PC level property defaults into overrides of the PS2 class', () => {
        const pcFields: [number, string][] = [
            [T_FLOAT, 'Gravity (wu/s^2)'],
            [T_INT, 'Kill Altitude (wu)'],
            [T_INT, 'Initial Music ID'],
        ];
        const ps2Fields: [number, string][] = [
            [T_FLOAT, 'Gravity (wu/s^2)'],
            [T_INT, 'Kill Altitude (wu)'],
            [5, 'Initial Music File'],
        ];
        const pc = cls(1, 'Level Properties', 54, pcFields, [f32(4096), 98000, 7]);
        const ps2 = cls(2, 'Level Properties', 54, ps2Fields, [f32(6000), 0, 0]);
        const { specs, left } = levelPropertiesParams(pc, ps2);
        expect(specs.map((s) => [s.name, s.value])).toEqual([
            ['Gravity (wu/s^2)', 4096],
            ['Kill Altitude (wu)', 98000],
        ]);
        expect(left).toEqual(['Initial Music ID']);
    });
});

describe('particle trail textures', () => {
    const fields = [
        { name: 'Max Particles per sec', type: 1 },
        { name: 'Channels', type: 0x1008 },
        { name: 'Textures', type: 0x100e },
        { name: 'Color', type: 0x0f },
    ];
    const trail = (data: number[]) => ({
        rfl: PARTICLE_TRAIL_RFL,
        cls: { id: 1, name: 'Glow', group: 0, runtimeClass: null, fields, data },
    });

    it('names the carrier textures in an empty list, appended to the data area', () => {
        const data = particleTrailTextures(trail([400, 0, 0, 0x3355f7]), [8123, 8128]);
        expect(data).toEqual([400, 0, (2 << 16) | 4, 0x3355f7, 8123, 8128]);
    });

    it('keeps a list that already names textures, other engines and empty refs', () => {
        expect(particleTrailTextures(trail([400, 0, (1 << 16) | 4, 0, 5654]), [8123])).toBeNull();
        expect(particleTrailTextures({ ...trail([400, 0, 0, 0]), rfl: 71 }, [8123])).toBeNull();
        expect(particleTrailTextures(trail([400, 0, 0, 0]), [])).toBeNull();
    });
});
