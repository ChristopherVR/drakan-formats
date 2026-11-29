import { FIELD_CLASS, fieldBase, fieldIsArray } from './fields.ts';
import type { OdbClass } from './odb.ts';
import type { Ps2OdbIn, Synthesized } from './ootfclass.ts';

/** Engine id of the Dragon Power-up on both platforms (gives Arokh a breath through its Weapon / Alt. Weapon fields). */
export const DRAGON_POWERUP_RFL = 57;

/** The two breath fields of a Dragon Power-up (same names on the PC and on the PS2). */
export const BREATH_FIELDS: readonly string[] = ['Weapon', 'Alt. Weapon'];

/**
 * PC breath projectiles that can need a PS2 replacement, by the Drakan 2 power-up whose breath of the same field stands
 * in. A converted power-up whose breath
 * reference stayed empty gave Arokh no breath at all: the Ruined Village "Fireball Power Up" is the one the PC Dragon gets
 * his fire from, and with both its fields empty the breath key did nothing in every later level (journal
 * 2026-11-16/ootf-fire-crystal.md). Magma has no Drakan 2 power-up; fire is the nearest (a burning shot and stream).
 */
export const BREATH_STAND_INS: ReadonlyMap<number, string> = new Map([
    [48, '#1 Fireball Power Up'],
    [21, '#1 Fireball Power Up'],
    [108, '#1 Fireball Power Up'],
    [42, '#3 Ice Power Up'],
]);

/**
 * Arena power-ups (the multiplayer "Multi ... PwrUp" and "QOD ..." classes, or any class of a multiplayer ODB) keep their
 * empty breath: the converted air arenas breathe through the host (`drakan_pvp.cpp`), and a native breath on top of it
 * was never played.
 */
export function isArenaPowerUp(pc: Pick<OdbClass, 'name'>, owner: string | undefined): boolean {
    return /^\s*(multi|qod)\b/i.test(pc.name) || /(^|[\/])multiplayer([\/]|$)/i.test(owner ?? '');
}

/**
 * The PS2 reference a converted power-up's breath field takes when its PC reference has no PS2 class: the same field of
 * the Drakan 2 power-up named by `BREATH_STAND_INS` for the PC projectile's engine id. Only within the power-up's own ODB,
 * so the native reference keeps its meaning (class references are relative to the owning ODB's dependency list). Null when
 * the field is not a breath field, the PC projectile is not listed or the native power-up is missing.
 */
export function breathStandIn(
    target: Pick<Synthesized, 'rfl' | 'file'>,
    fieldName: string,
    pcProjectile: Pick<OdbClass, 'rflClass'> | undefined,
    ps2Odbs: readonly Ps2OdbIn[],
): { ref: number; powerUp: string } | null {
    if (target.rfl !== DRAGON_POWERUP_RFL || !BREATH_FIELDS.includes(fieldName)) return null;
    const powerUp = BREATH_STAND_INS.get(pcProjectile?.rflClass ?? -1);
    if (!powerUp) return null;
    const odb = ps2Odbs.find((o) => o.file.toUpperCase() === target.file.toUpperCase());
    const native =
        odb && [...odb.classes.values()].find((c) => c.name === powerUp && c.rflClass === DRAGON_POWERUP_RFL);
    const i =
        native?.fields?.findIndex(
            (f) => f.name === fieldName && fieldBase(f.type) === FIELD_CLASS && !fieldIsArray(f.type),
        ) ?? -1;
    const ref = i >= 0 ? (native!.data?.[i] ?? 0) : 0;
    return ref ? { ref: ref >>> 0, powerUp } : null;
}

/**
 * The disc's breath icon (`HUD Bitmap Index` of a Dragon Power-up: 0 fire, 1 sonic, 2 ice, 3 lightning, 4 darkness, a green
 * orb) for a converted power-up whose breath has no disc power-up. The PC power-up has no such field, so every converted one
 * kept the template's 0 and the HUD showed the flame for any breath. Only the Order of the Flame poison gas breath has no
 * Drakan 2 class; the green orb is the nearest icon.
 */
export const CONVERTED_BREATH_HUD_INDEX = 4;

/** The PS2-only field of the Dragon Power-up that picks the breath icon in the HUD (bottom right orb). */
export const HUD_INDEX_FIELD = 'HUD Bitmap Index';

/**
 * The HUD icon index a converted Dragon Power-up should carry, from its (PS2) breath references: the icon of the disc
 * power-up in the same ODB whose Weapon or Alt. Weapon is the same class (a name-mapped or stand-in breath), else
 * `CONVERTED_BREATH_HUD_INDEX` for a breath converted from the PC. Null for a power-up without a breath (an inert crystal)
 * or when the fields are missing.
 */
export function powerUpHudIndex(
    fields: readonly { name: string }[],
    data: readonly number[],
    natives: readonly { fields?: readonly { name: string }[]; data?: readonly number[] }[],
    name = '',
): number | null {
    const at = (fs: readonly { name: string }[] | undefined, name: string): number =>
        fs?.findIndex((f) => f.name === name) ?? -1;
    const hud = at(fields, HUD_INDEX_FIELD);
    if (hud < 0) return null;
    const breaths = BREATH_FIELDS.map((n) => at(fields, n))
        .filter((i) => i >= 0)
        .map((i) => (data[i] ?? 0) >>> 0)
        .filter((r) => r !== 0);
    if (!breaths.length) return null;
    if (/^ice (?:quickening )?power\s*up\b/i.test(name.trim())) return 2;
    for (const ref of breaths)
        for (const n of natives) {
            const h = at(n.fields, HUD_INDEX_FIELD);
            if (h < 0 || !n.data) continue;
            if (BREATH_FIELDS.some((f) => (n.data![at(n.fields, f)] ?? 0) >>> 0 === ref)) return n.data[h] ?? 0;
        }
    return CONVERTED_BREATH_HUD_INDEX;
}
