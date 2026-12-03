import type { OdbClass } from './odb.ts';
import type { Ps2OdbIn, Synthesized } from './ootfclass.ts';
import type { SaveWeaponCharges } from './saverevisions.ts';

/** Engine id of a melee weapon on both platforms (its special attack is the `Secondary Attack Object`). */
export const MELEE_WEAPON_RFL = 14;

/** The melee weapon field that names what the special attack (Circle, right click) spawns. */
export const SECONDARY_FIELD = 'Secondary Attack Object';
const SECONDARY_CHARGES_FIELD = '# of Secondary Charges';

/** Engine id of an Object Generator: the only kind of class a Drakan 2 weapon's special attack names. */
export const GENERATOR_RFL = 63;

/**
 * PC special-attack effects that are not generators, by the Drakan 2 weapon generator that stands in. On the PS2 every
 * weapon's `Secondary Attack Object` is a generator ("!! Fire Secondary Gen !!", "!! Fire Ring Gen !!" ...) that spawns
 * the effect and hands it its wielder (`Parts Inherit Links From Parent`). The PC Flame Sword and Runeblade name the
 * ring effect itself ("Fire Crystal FX", engine 90); spawned directly by the PS2 weapon, the ring runs out and burns
 * the ground but hurts nobody (journal 2026-11-27/ootf-flame-sword-special.md). "!! Fire Ring Gen !!" is the special
 * of Drakan 2's Flamestrike: it spawns "!! Rynn's Fire Ring !!", the same engine with the same damage, speed and life.
 * Frost and ice rings use the native ice ring. Ice shields and lightning charges use the corresponding Ice Blade and
 * Lightning Blade generators. The first matching row supplies the first generator available in the weapon's ODB.
 */
export interface SecondaryStandIn {
    readonly element: RegExp | null;
    readonly generators: readonly string[];
}
export const SECONDARY_STAND_INS: ReadonlyMap<number, readonly SecondaryStandIn[]> = new Map([
    [
        90,
        [
            { element: /frost|ice/i, generators: ["!! Rynn's Ice Ring Gen !!", '!! Frost Secondary Gen !!'] },
            { element: null, generators: ['!! Fire Ring Gen !!'] },
        ],
    ],
    [96, [{ element: null, generators: ['!! Lightning Secondary Gen !!'] }]],
    [119, [{ element: null, generators: ['!! Frost Secondary Gen !!'] }]],
]);

/**
 * The PS2 reference a converted melee weapon's special attack takes when the PC one names an effect that is not a
 * generator: the native generator named by `SECONDARY_STAND_INS` for the effect's engine id. Only within the weapon's own
 * ODB, so the native reference keeps its meaning (class references are relative to the owning ODB's dependency list).
 * Null leaves ordinary class relocation in charge when the field, effect engine, or generator has no entry here.
 */
export function secondaryStandIn(
    target: Pick<Synthesized, 'rfl' | 'file'>,
    fieldName: string,
    pcEffect: (Pick<OdbClass, 'rflClass'> & Partial<Pick<OdbClass, 'name'>>) | undefined,
    ps2Odbs: readonly Ps2OdbIn[],
): { ref: number; generator: string } | null {
    if (target.rfl !== MELEE_WEAPON_RFL || fieldName !== SECONDARY_FIELD) return null;
    const engine = pcEffect?.rflClass ?? -1;
    if (engine === GENERATOR_RFL) return null;
    const rows = SECONDARY_STAND_INS.get(engine);
    if (!rows) return null;
    const odb = ps2Odbs.find((o) => o.file.toUpperCase() === target.file.toUpperCase());
    if (!odb) return null;
    const name = pcEffect?.name ?? '';
    for (const row of rows) {
        if (row.element && !row.element.test(name)) continue;
        for (const generator of row.generators) {
            const native = [...odb.classes.entries()].find(
                ([, c]) => c.name === generator && c.rflClass === GENERATOR_RFL,
            );
            if (native) return { ref: native[0] >>> 0, generator };
        }
        return null; // the first matching row decides: a frost effect never falls through to the fire ring
    }
    return null;
}

/** Saved melee weapons in Resources use the converted schema's field index for their instance overrides. */
export function saveWeaponChargeDefaults(
    classes: readonly Pick<Synthesized, 'rfl' | 'file' | 'classId' | 'cls'>[],
): SaveWeaponCharges[] {
    const weapons: SaveWeaponCharges[] = [];
    for (const { rfl, file, classId, cls } of classes) {
        if (rfl !== MELEE_WEAPON_RFL || file !== 'RESOURES.ODB' || !cls.fields || !cls.data) continue;
        const secondary = cls.fields.findIndex((field) => field.name === SECONDARY_FIELD);
        const field = cls.fields.findIndex((field) => field.name === SECONDARY_CHARGES_FIELD);
        const charges = cls.data[field];
        if (cls.data[secondary] && charges !== undefined && charges <= 0x7fffffff) {
            // A carried melee item can serialize in 590 bytes when it has no object overrides.
            weapons.push({ classId, field, charges, minRecordSize: 590 });
        }
    }
    return weapons.sort((a, b) => a.classId - b.classId);
}
