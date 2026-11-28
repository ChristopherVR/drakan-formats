/**
 * Generator logic that the PS2 engine runs differently from the PC, fixed on the PC level before it is converted.
 *
 * 1. Blow Up starts a PC generator, it ends a PS2 one. A PC Object Generator (engine 63) waiting for a message (Run Mode 1,
 *    On Trigger 0) starts on any message, Blow Up included; the PS2 generator takes Blow Up as "finish" (handler `0x2ce120`
 *    calls the end of its run, journal 2026-11-16/ootf-arokh-scenes.md) and releases nothing. Wartok Canyons starts the
 *    four Gas Lightning Generators around the poison crystal shrine with a Timer that sends Blow Up 7 s after the Boss
 *    Blade Dragon dies, so the shrine never had its lightning and its sound. A Timer whose links are all generators and
 *    whose Trigger Message is Blow Up sends On instead (`timerBlowUpToOn`). A Timer that also blows up other objects
 *    (Grimstone Mines: a barrier with its explosion generators) is left alone and reported.
 *
 * 2. A PS2 Dragon Power-up shows itself. The "... Quickening Power up" crystals start hidden on the PC and a Visibility
 *    Toggler shows them when their guardians die (Wartok Canyons: the Boss Blade Dragon; also Grotto, Alwarren, Volcano).
 *    The PS2 power-up sets its own visible bit on its first update whatever the level says (RAM watch, 27 November), and a
 *    dragon that flies into it takes its breath, so the crystal could be seen and taken before the fight. The Drakan 2
 *    disc has no hidden power-up that something shows later (its hidden ones are linked to a dragon and taken at once).
 *    The nearest native way to make an object appear on a message is an Object Generator: `addPickupGenerators` puts a
 *    generator where the crystal floats, which releases one power-up on the message that showed the PC crystal, and the
 *    released power-up takes the crystal's links (the PS2-only field "Parts Inherit Links From Parent?", set after
 *    conversion: `PICKUP_GENERATOR_PS2_PARAMS`). It is a copy of the crystal's class under a new name; the placed crystal
 *    keeps its id and class (a save names both) but its class loses its model, breath and sound, and the crystal moves
 *    under the ground. A save restores a saved object's own position and links, so this is also what makes the crystal of
 *    a save of an earlier pack invisible and harmless (Wartok Canyons `Slot33`, 27 November). For the same reason the
 *    generator is started by a Timer the PC trigger starts (a Timer that has not run is not in a save and comes from the
 *    pack), or by the trigger itself when it is a Timer or starts none.
 */

import { FIELD_CLASS, decodeFieldValue, encodeScalar, fieldBase, fieldIsArray, type ClassFieldDef } from './fields.ts';
import type { LvlObject } from './lvl.ts';
import { MESSAGE_BLOW_UP, MESSAGE_OFF, MESSAGE_ON } from './logic.ts';
import { parseClassBody, type OdbClass } from './odb.ts';
import { splitClassRecord } from './odbwrite.ts';
import { GENERATOR_RFL, buildPlainClassRecord } from './ootfclass.ts';
import { DRAGON_POWERUP_RFL } from './ootfbreath.ts';
import { fieldIndexByName, pcFieldNumber, setNamedParam } from './ootfpuzzle.ts';
import type { PcLevel } from './pc.ts';

const TIMER_RFL = 62;
const TOGGLER_RFL = 121;
const DRAGON_RFL = 28;

const rflOf = (pc: PcLevel, o: LvlObject): number => pc.classes.get(o.dbIndex)?.get(o.classId)?.rflClass ?? -1;

export interface TimerFix {
    timer: number;
    generators: number[];
}

/**
 * PC Timers that send Blow Up to generators only now send On. Returns the timers changed and, in `mixed`, the timers that
 * also blow up something else (left as they are).
 */
export function timerBlowUpToOn(pc: PcLevel): { fixed: TimerFix[]; mixed: TimerFix[] } {
    const byId = new Map(pc.list.objects.map((o) => [o.id, o]));
    const fixed: TimerFix[] = [];
    const mixed: TimerFix[] = [];
    for (const o of pc.list.objects) {
        if (rflOf(pc, o) !== TIMER_RFL || !o.links.length) continue;
        if (pcFieldNumber(pc, o, 'Trigger Message') !== MESSAGE_BLOW_UP) continue;
        const generators = o.links.filter((l) => {
            const t = byId.get(l);
            return t !== undefined && rflOf(pc, t) === GENERATOR_RFL;
        });
        if (!generators.length) continue;
        if (generators.length !== o.links.length) {
            mixed.push({ timer: o.id, generators });
            continue;
        }
        const cls = pc.classes.get(o.dbIndex)!.get(o.classId)!;
        if (setNamedParam(pc.list, o, cls.fields, 'Trigger Message', MESSAGE_ON))
            fixed.push({ timer: o.id, generators });
    }
    return { fixed, mixed };
}

/** Name suffixes of the generator class and of the released copy of the power-up (class names have 31 characters). */
const GENERATOR_SUFFIX = ' Gen';
const SHOWN_SUFFIX = ' On';

/** How far under the lower of its ground and its own height the placed crystal goes (out of a dragon's reach). */
export const PICKUP_BURY_DEPTH = 20000;

/** PS2 parameters of the converted pickup generator object (the PC generator has no such field). */
export const PICKUP_GENERATOR_PS2_PARAMS: readonly (readonly [string, number])[] = [
    ['Parts Inherit Links From Parent?', 1],
];

/** Power-up fields the inert placed crystal clears: no breath, no pickup sound, no effects. */
const INERT_POWERUP_FIELDS = ['Weapon', 'Alt. Weapon', 'Activation Sound', 'Appearance Effect', 'Special Effect'];

export interface PickupGenerator {
    /** PC object id of the hidden power-up (now inert and under the ground). */
    powerUp: number;
    /** PC object id of the new generator. */
    generator: number;
    /** The Visibility Toggler that showed the power-up on the PC. */
    toggler: number;
    /** Objects that now link the generator (a Timer the PC trigger starts, or the trigger). */
    triggers: number[];
    db: number;
    /** The generator class. */
    classId: number;
    cls: OdbClass;
    /** The released power-up class (a copy of the placed crystal's class). */
    shownId: number;
    shown: OdbClass;
    /** The placed crystal's PC class: its PS2 record is made inert after conversion (`inertPowerUpRecord`). */
    inert: OdbClass;
}

/** A model-less PC generator class of the level to copy the field list from, or undefined. */
function generatorTemplate(pc: PcLevel): OdbClass | undefined {
    for (const [, table] of [...pc.classes].sort(([a], [b]) => a - b))
        for (const c of table.values())
            if (
                c.rflClass === GENERATOR_RFL &&
                !c.model &&
                c.fields?.length &&
                fieldIndexByName(c.fields, 'Spawn Object') >= 0 &&
                fieldIndexByName(c.fields, 'Run Mode') >= 0
            )
                return c;
    return undefined;
}

/** Class data of the pickup generator: the template's defaults with one spawn (`ref`), released at once and kept still. */
function pickupGeneratorData(tpl: OdbClass, ref: number): number[] | null {
    const fields = tpl.fields ?? [];
    const data = [...(tpl.data ?? [])];
    const spawn = fieldIndexByName(fields, 'Spawn Object');
    const sf = fields[spawn];
    if (!sf || fieldBase(sf.type) !== FIELD_CLASS || !fieldIsArray(sf.type)) return null;
    data[spawn] = ((1 << 16) | data.length) >>> 0;
    data.push(ref >>> 0);
    const set = (name: string, value: number) => {
        const i = fieldIndexByName(fields, name);
        if (i >= 0 && !fieldIsArray(fields[i]!.type)) data[i] = encodeScalar(fields[i]!.type, value);
    };
    set('Object Selection', 0);
    set('Multiples', 1);
    set('Release Period (s)', 0.1);
    set('Period Deviation (s)', 0);
    set('Initial Velocity (lu/s)', 0);
    set('Velocity Y Rotation (deg)', 0);
    set('Random H Velocity', 0);
    set('Random V Velocity', 0);
    set('Limit # Objects To (0 = no limit)', 1);
    set('Minimum Cone Angle (deg)', 0);
    set('Maximum Cone Angle (deg)', 0);
    set('LifeTime (0=Forever)', 0);
    set('Run Mode', 1); // waits for a message
    set('On Trigger', 0); // any message starts it
    set('Moved by Another Object?', 0);
    set('Run Type', 0);
    const sounds = fieldIndexByName(fields, 'Sounds (chosen randomly)');
    if (sounds >= 0 && fieldIsArray(fields[sounds]!.type)) data[sounds] = 0;
    return data;
}

/** Messages that stop a PS2 generator instead of starting it. */
const NOT_A_START = new Set([MESSAGE_OFF, MESSAGE_BLOW_UP]);

/**
 * What starts the generator for the PC `trigger` of the toggler: the trigger when it is a Timer, else the Timer it starts
 * soonest with a message that starts a generator (it is in no save until it has run), else the trigger.
 */
function generatorStarter(pc: PcLevel, trigger: LvlObject, byId: ReadonlyMap<number, LvlObject>): LvlObject {
    if (rflOf(pc, trigger) === TIMER_RFL) return trigger;
    let best: { o: LvlObject; t: number } | null = null;
    for (const l of trigger.links) {
        const o = byId.get(l);
        if (!o || rflOf(pc, o) !== TIMER_RFL) continue;
        const msg = pcFieldNumber(pc, o, 'Trigger Message');
        if (msg === undefined || NOT_A_START.has(msg)) continue;
        const t = pcFieldNumber(pc, o, 'Time Until Trigger') ?? Infinity;
        if (!best || t < best.t) best = { o, t };
    }
    return best?.o ?? trigger;
}

/** Classes this module added to a class table (not counted when the next free ids are worked out). */
const added = new WeakSet<OdbClass>();

/**
 * Hidden Dragon Power-ups that a Visibility Toggler shows (and no dragon links) are released by a generator on the
 * toggler's message (see the file comment). The generator class and the released copy of the power-up class go into the
 * power-up's own class table (so the spawn reference is an id of its own database): ids above the table's largest, two
 * per power-up class in the order of the table's power-ups, so the same power-up class gets the same ids in every level.
 * The placed power-up moves `PICKUP_BURY_DEPTH` under its ground (`groundAt`, NaN where there is none); its class is
 * made inert in the PS2 pack (`inertPowerUpRecord`), after the class plan, so the classes its breath references convert
 * exactly as before.
 */
export function addPickupGenerators(
    pc: PcLevel,
    groundAt: (x: number, z: number, y: number) => number,
): PickupGenerator[] {
    const out: PickupGenerator[] = [];
    const tpl = generatorTemplate(pc);
    if (!tpl) return out;
    const objects = pc.list.objects;
    const byId = new Map(objects.map((o) => [o.id, o]));
    const used = new Set(objects.map((o) => o.id));
    const maxId = objects.reduce((m, o) => Math.max(m, o.id), 0);
    let gap = maxId - 1;
    // Like the blow-up props (ootfblowup.ts): the highest free id below the largest, so the objects the converter adds
    // later keep their ids.
    const nextObject = (): number => {
        while (gap > 0 && used.has(gap)) gap--;
        const id = gap > 0 ? gap : Math.max(...used, 0) + 1;
        used.add(id);
        return id;
    };
    for (const o of [...objects]) {
        if (rflOf(pc, o) !== DRAGON_POWERUP_RFL || o.flags & 1) continue;
        const linkers = objects.filter((x) => x.links.includes(o.id));
        if (linkers.some((x) => rflOf(pc, x) === DRAGON_RFL)) continue;
        const toggler = linkers.find((x) => rflOf(pc, x) === TOGGLER_RFL);
        if (!toggler) continue;
        const triggers = objects.filter((x) => x !== toggler && x.links.includes(toggler.id));
        if (!triggers.length) continue;
        const table = pc.classes.get(o.dbIndex);
        const pu = table?.get(o.classId);
        if (!table || !pu?.model) continue;
        const powerUps = [...table.values()]
            .filter((c) => c.rflClass === DRAGON_POWERUP_RFL && !added.has(c))
            .map((c) => c.id)
            .sort((a, b) => a - b);
        const base = [...table.values()].filter((c) => !added.has(c)).reduce((m, c) => Math.max(m, c.id), 0);
        const rank = powerUps.indexOf(o.classId);
        const classId = base + 1 + 2 * rank;
        const shownId = classId + 1;
        if (table.has(classId) || table.has(shownId)) continue;
        const shown: OdbClass = {
            ...pu,
            id: shownId,
            name: `${pu.name
                .trim()
                .slice(0, 31 - SHOWN_SUFFIX.length)
                .trim()}${SHOWN_SUFFIX}`,
            data: [...(pu.data ?? [])],
        };
        const data = pickupGeneratorData(tpl, shownId);
        if (!data) continue;
        const cls: OdbClass = {
            ...tpl,
            id: classId,
            name: `${pu.name
                .trim()
                .slice(0, 31 - GENERATOR_SUFFIX.length)
                .trim()}${GENERATOR_SUFFIX}`,
            model: null,
            data,
        };
        for (const c of [cls, shown]) {
            added.add(c);
            table.set(c.id, c);
        }
        const gen: LvlObject = {
            ...o,
            id: nextObject(),
            classId,
            flags: (o.flags | 1) & ~0x100,
            scale: null,
            links: [...o.links],
            params: [],
            data: [],
        };
        objects.push(gen);
        byId.set(gen.id, gen);
        const starters = [...new Set(triggers.map((t) => generatorStarter(pc, t, byId)))];
        for (const s of starters) s.links = [...s.links, gen.id];
        const g = groundAt(o.pos[0], o.pos[2], o.pos[1]);
        const bottom = Number.isFinite(g) ? Math.min(g, o.pos[1]) : o.pos[1];
        o.pos = [o.pos[0], bottom - PICKUP_BURY_DEPTH, o.pos[2]];
        out.push({
            powerUp: o.id,
            generator: gen.id,
            toggler: toggler.id,
            triggers: starters.map((t) => t.id),
            db: o.dbIndex,
            classId,
            cls,
            shownId,
            shown,
            inert: pu,
        });
    }
    return out;
}
/**
 * The PS2 record of the placed crystal's class made inert: no model block (the PS2 power-up then draws nothing) and no
 * breath, pickup sound or effects, so the buried crystal, or the crystal a save of an earlier pack restores where it
 * floated, can neither be seen nor taken. Same name, engine class and field count (the save layout). Null when the
 * record does not parse.
 */
export function inertPowerUpRecord(
    record: Uint8Array,
    fields: readonly ClassFieldDef[],
): { record: Uint8Array; data: number[] } | null {
    const { name, body } = splitClassRecord(record);
    const b = parseClassBody(body);
    if (!b || body.length < 2) return null;
    const data = [...b.data];
    for (const field of INERT_POWERUP_FIELDS) {
        const i = fieldIndexByName(fields, field);
        if (i >= 0 && i < data.length) data[i] = 0;
    }
    const group = new DataView(body.buffer, body.byteOffset, body.byteLength).getUint16(0, true);
    return {
        record: buildPlainClassRecord({ name, group, rfl: b.rflClass, icon: b.icon, fieldCount: b.fieldCount, data }),
        data,
    };
}

/** PC engine id of the Quickening Effect and of a lightning bolt. */
export const QUICKENING_RFL = 80;
const BOLT_RFL = 58;

export interface QuickeningGenerator {
    /** PC object id of the Quickening Effect (its Particle Spawner stand-in stays as it was). */
    effect: number;
    /** PC object id of the new generator that releases lightning round Arokh. */
    generator: number;
    db: number;
    /** The generator's class: a lightning generator of the effect's own database. */
    classId: number;
    cls: OdbClass;
}

/**
 * The PC Quickening Effect (engine 80) draws sparks, flare rings and lightning round Arokh while a power-up scene holds
 * him (ootfquickening.ts). The PS2 has no engine 80 and the Particle Spawner that stands in draws nothing in game, so
 * each effect gets one more object: a generator of lightning bolts (engine 58) of the effect's own database, the one of
 * the crystal's element (Wartok's poison: the "Gas Lightning Generator" the level already places round its shrine, whose
 * bolts draw on the PS2). It waits for a message (Run Mode 1, On Trigger 0); the scene moves it onto Arokh and starts and stops it. A new
 * generator class of the effect's own "Quickening Lightning" was tried first: its record converted but its object never
 * spawned (journal 2026-11-28/arokh-powerup-scene.md). The object takes the highest free id below the level's largest,
 * like the pickup generator.
 */
export function addQuickeningGenerators(pc: PcLevel): QuickeningGenerator[] {
    const out: QuickeningGenerator[] = [];
    const objects = pc.list.objects;
    const used = new Set(objects.map((o) => o.id));
    let gap = objects.reduce((m, o) => Math.max(m, o.id), 0) - 1;
    const nextObject = (): number => {
        while (gap > 0 && used.has(gap)) gap--;
        const id = gap > 0 ? gap : Math.max(...used, 0) + 1;
        used.add(id);
        return id;
    };
    for (const o of [...objects]) {
        if (rflOf(pc, o) !== QUICKENING_RFL) continue;
        const table = pc.classes.get(o.dbIndex);
        if (!table) continue;
        const cls = boltGenerator(table, quickeningElement(pc));
        if (!cls) continue;
        const obj: LvlObject = {
            ...o,
            id: nextObject(),
            classId: cls.id,
            flags: (o.flags | 1) & ~0x100,
            scale: null,
            links: [],
            params: [],
            data: [],
        };
        objects.push(obj);
        out.push({ effect: o.id, generator: obj.id, db: o.dbIndex, classId: cls.id, cls });
    }
    return out;
}

/** The element of the level's Quickening crystal (its power-up class name), as the lightning generators name it. */
function quickeningElement(pc: PcLevel): string | undefined {
    for (const o of pc.list.objects) {
        const name = rflOf(pc, o) === DRAGON_POWERUP_RFL ? pc.classes.get(o.dbIndex)?.get(o.classId)?.name : undefined;
        if (!name || !/quickening/i.test(name)) continue;
        if (/poison|gas/i.test(name)) return 'gas';
        if (/ice|frost/i.test(name)) return 'ice';
        if (/magma|lava|fire/i.test(name)) return 'lava';
        if (/lightning/i.test(name)) return 'light';
    }
    return undefined;
}

/**
 * A model-less generator of the table whose every spawn is a lightning bolt of the same table: the one named after the
 * crystal's element ("Gas Lightning Generator" for Wartok's poison, "Ice ...", "Light ...", "Lava ..."), else the lowest id.
 */
function boltGenerator(table: ReadonlyMap<number, OdbClass>, element?: string): OdbClass | undefined {
    const all = [...table.values()].sort((a, b) => a.id - b.id).filter((c) => releasesBolts(table, c));
    return all.find((c) => element && c.name.trim().toLowerCase() === `${element} lightning generator`) ?? all[0];
}

function releasesBolts(table: ReadonlyMap<number, OdbClass>, c: OdbClass): boolean {
    if (c.rflClass !== GENERATOR_RFL || c.model || added.has(c)) return false;
    const i = fieldIndexByName(c.fields, 'Spawn Object');
    const f = c.fields?.[i];
    if (!f || fieldBase(f.type) !== FIELD_CLASS || !fieldIsArray(f.type)) return false;
    const refs = decodeFieldValue(f.type, c.data?.[i] ?? 0, c.data ?? []) as number[];
    return refs.length > 0 && refs.every((r) => table.get(r)?.rflClass === BOLT_RFL);
}
