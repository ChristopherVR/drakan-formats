import { describe, expect, it } from 'vitest';
import { parseClassBody, type OdbClass } from '../src/odb.ts';
import { splitClassRecord } from '../src/odbwrite.ts';
import { buildPlainClassRecord, type ClassPlan, type Ps2OdbIn } from '../src/ootfclass.ts';
import { relocateClassDefaultReferences } from '../src/ootfclassrefs.ts';
import { GENERATOR_RFL, SECONDARY_FIELD, SECONDARY_STAND_INS, secondaryStandIn } from '../src/ootfsecondary.ts';

function generator(id: number, name: string): OdbClass {
    return { id, name, group: 1, rflClass: GENERATOR_RFL, runtimeClass: 0x1003f, model: null, fields: [], data: [] };
}

const resources: Ps2OdbIn = {
    file: 'RESOURES.ODB',
    dbIndex: 3,
    classes: new Map([
        [15570, generator(15570, '!! Fire Secondary Gen !!')],
        [16497, generator(16497, '!! Fire Ring Gen !!')],
        [16501, generator(16501, "!! Rynn's Ice Ring Gen !!")],
        [15568, generator(15568, '!! Frost Secondary Gen !!')],
        [15567, generator(15567, '!! Lightning Secondary Gen !!')],
    ]),
};
const sword = { rfl: 14, file: 'RESOURES.ODB' };

describe('OotF melee weapon special attack', () => {
    it("gives a PC ring effect Drakan 2's fire ring generator", () => {
        expect(secondaryStandIn(sword, SECONDARY_FIELD, { rflClass: 90 }, [resources])).toEqual({
            ref: 16497,
            generator: '!! Fire Ring Gen !!',
        });
    });

    it('gives a frost or ice ring effect the ice ring, never the fire ring', () => {
        const frost = { rflClass: 90, name: 'FrostAxe 2ndary' };
        expect(secondaryStandIn(sword, SECONDARY_FIELD, frost, [resources])).toEqual({
            ref: 16501,
            generator: "!! Rynn's Ice Ring Gen !!",
        });
        const noIceRing: Ps2OdbIn = {
            ...resources,
            classes: new Map([...resources.classes].filter(([id]) => id !== 16501)),
        };
        expect(secondaryStandIn(sword, SECONDARY_FIELD, frost, [noIceRing])?.generator).toBe(
            '!! Frost Secondary Gen !!',
        );
        const fireOnly: Ps2OdbIn = {
            ...resources,
            classes: new Map([[16497, generator(16497, '!! Fire Ring Gen !!')]]),
        };
        expect(secondaryStandIn(sword, SECONDARY_FIELD, frost, [fireOnly])).toBeNull();
        expect(
            secondaryStandIn(sword, SECONDARY_FIELD, { rflClass: 90, name: 'FireAxe 2ndary' }, [resources])?.generator,
        ).toBe('!! Fire Ring Gen !!');
    });

    it('keeps a PC special that already is a generator, or an unlisted engine', () => {
        expect(secondaryStandIn(sword, SECONDARY_FIELD, { rflClass: GENERATOR_RFL }, [resources])).toBeNull();
        expect(secondaryStandIn(sword, SECONDARY_FIELD, { rflClass: 48 }, [resources])).toBeNull();
        expect(secondaryStandIn(sword, SECONDARY_FIELD, undefined, [resources])).toBeNull();
    });

    it('only touches the special attack of melee weapons, within their own ODB', () => {
        expect(
            secondaryStandIn({ rfl: 79, file: 'RESOURES.ODB' }, SECONDARY_FIELD, { rflClass: 90 }, [resources]),
        ).toBeNull();
        expect(secondaryStandIn(sword, 'Special Effect', { rflClass: 90 }, [resources])).toBeNull();
        expect(
            secondaryStandIn({ rfl: 14, file: 'LEVEL1ON.ODB' }, SECONDARY_FIELD, { rflClass: 90 }, [resources]),
        ).toBeNull();
        expect(secondaryStandIn(sword, SECONDARY_FIELD, { rflClass: 90 }, [])).toBeNull();
    });

    it('lists only engines that are not generators', () => {
        expect(SECONDARY_STAND_INS.has(GENERATOR_RFL)).toBe(false);
    });

    it.each([
        { effect: 'Fire Crystal FX', engine: 90, source: 0x20c07, target: 0x20c07, expected: 16497 },
        { effect: 'Ice Shield FX', engine: 119, source: 0x20f05, target: null, expected: 15568 },
        { effect: 'Lightning Crystal FX (For Knight)', engine: 96, source: 0x212c7, target: null, expected: 15567 },
        { effect: 'No special attack', engine: 119, source: 0, target: null, expected: 0 },
    ])(
        'writes the weapon generator for $effect while relocating class defaults',
        ({ effect, engine, source, target, expected }) => {
            const pc: OdbClass = {
                id: 7,
                name: 'PC weapon',
                group: 1,
                rflClass: 14,
                runtimeClass: 0x1000e,
                model: null,
                fields: [
                    { name: SECONDARY_FIELD, type: 3 },
                    { name: 'Special Effect', type: 0x4003 },
                ],
                data: [source, 0x20c08],
            };
            const s: ClassPlan['synthesized'][number] = {
                pcKeys: ['pc:7'],
                name: pc.name,
                file: 'RESOURES.ODB',
                dbIndex: 3,
                classId: 17843,
                group: 1,
                rfl: 14,
                template: { dbIndex: 3, classId: 8260, name: 'Ice Blade' },
                cls: {
                    ...pc,
                    id: 17843,
                    fields: [
                        { name: SECONDARY_FIELD, type: 0x2003 },
                        { name: 'Special Effect', type: 0x4003 },
                    ],
                    data: [0, 0],
                },
                record: buildPlainClassRecord({
                    name: pc.name,
                    group: 1,
                    rfl: 14,
                    icon: 0,
                    fieldCount: 2,
                    data: [0, 0],
                }),
                copied: [],
                skipped: [],
                coverage: 1,
            };
            const plan: ClassPlan = {
                synthesized: [s],
                mapped: new Map(),
                unsupported: new Map(),
                resolve: () => null,
            };
            const warnings = relocateClassDefaultReferences(
                plan,
                () => pc,
                (_key, ref) => (ref === source ? target : ref),
                undefined,
                undefined,
                undefined,
                (target, fieldName) => {
                    const hit = secondaryStandIn(target, fieldName, { rflClass: engine, name: effect }, [resources]);
                    return hit ? { ref: hit.ref, note: hit.generator } : null;
                },
            );
            expect(s.cls.data).toEqual([expected, 0x20c08]);
            expect(parseClassBody(splitClassRecord(s.record).body)?.data).toEqual([expected, 0x20c08]);
            expect(warnings).toEqual(
                expected ? [`class ${pc.name}: ${SECONDARY_FIELD}: ${resources.classes.get(expected)?.name}`] : [],
            );
        },
    );
});
