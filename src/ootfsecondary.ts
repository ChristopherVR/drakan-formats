import type { OdbClass } from './odb.ts';
import type { Ps2OdbIn, Synthesized } from './ootfclass.ts';

/** Engine id of a melee weapon on both platforms (its special attack is the `Secondary Attack Object`). */
export const MELEE_WEAPON_RFL = 14;

/** The melee weapon field that names what the special attack (Circle, right click) spawns. */
export const SECONDARY_FIELD = 'Secondary Attack Object';

/** Engine id of an Object Generator: the only kind of class a Drakan 2 weapon's special attack names. */
export const GENERATOR_RFL = 63;

/**
 * PC special-attack effects that are not generators, by the Drakan 2 weapon generator that stands in. On the PS2 every
 * weapon's `Secondary Attack Object` is a generator ("!! Fire Secondary Gen !!", "!! Fire Ring Gen !!" ...) that spawns
 * the effect and hands it its wielder (`Parts Inherit Links From Parent`). The PC Flame Sword and Runeblade name the
 * ring effect itself ("Fire Crystal FX", engine 90); spawned directly by the PS2 weapon, the ring runs out and burns
 * the ground but hurts nobody (journal 2026-11-27/ootf-flame-sword-special.md). "!! Fire Ring Gen !!" is the special
 * of Drakan 2's Flamestrike: it spawns "!! Rynn's Fire Ring !!", the same engine with the same damage, speed and life.
 */
export const SECONDARY_STAND_INS: ReadonlyMap<number, string> = new Map([[90, '!! Fire Ring Gen !!']]);

/**
 * The PS2 reference a converted melee weapon's special attack takes when the PC one names an effect that is not a
 * generator: the native generator named by `SECONDARY_STAND_INS` for the effect's engine id. Only within the weapon's own
 * ODB, so the native reference keeps its meaning (class references are relative to the owning ODB's dependency list).
 * Null when the field is not the special attack, the PC effect is a generator or not listed, or the generator is
 * missing (the converted reference is kept).
 */
export function secondaryStandIn(
    target: Pick<Synthesized, 'rfl' | 'file'>,
    fieldName: string,
    pcEffect: Pick<OdbClass, 'rflClass'> | undefined,
    ps2Odbs: readonly Ps2OdbIn[],
): { ref: number; generator: string } | null {
    if (target.rfl !== MELEE_WEAPON_RFL || fieldName !== SECONDARY_FIELD) return null;
    const engine = pcEffect?.rflClass ?? -1;
    if (engine === GENERATOR_RFL) return null;
    const generator = SECONDARY_STAND_INS.get(engine);
    if (!generator) return null;
    const odb = ps2Odbs.find((o) => o.file.toUpperCase() === target.file.toUpperCase());
    const native =
        odb && [...odb.classes.entries()].find(([, c]) => c.name === generator && c.rflClass === GENERATOR_RFL);
    return native ? { ref: native[0] >>> 0, generator } : null;
}
