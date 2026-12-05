// Order of the Flame (PC) STOMP sequences -> PS2 `.SSD` records. Evidence and the verified / guessed split:
// docs/journal/2026-10-31/ootf-sequences.md. PC layout follows OpenDrakan (Zalasus, GPL-3.0, commit 6c0d499,
// `doc/riot_database_format.txt` "Sequence (0x0310 - 0x0312)", `src/odCore/db/Sequence.cpp`); PS2 side: story/ssd.ts,
// story/ssdactions.ts.
//
// PC sequence record (0x0311):   string name, u32 flags, u32 modifyRunState, u32 unk2, u32 actorCount, actors
// PC actor:                      string name, u32 id, u32 type (1 = level object), u32 assignedAs, [u32 objectId], u32 n, actions
// PC action = u16 type, f32 time, payload:
//   0 transform 36 (quat xyzw, pos xyz, u32 relativeActor, u32 options)   1 animation 24 (channel, ref, begin, transition, speed, flags)
//   3 sound 12 (ref, f32 duration, u16 volume, u16 flags)                 4 attach 8     5 run/stop AI 4     6 show/hide 4
//   7 message 8 (code, 0)                                                 8 music 16 (musicId, dlsId, fadeIn, fadeOut)
// PS2 record: u16-prefixed name, the SAME four header words (flags, modifyRunState, highest actor id + 1, actor count), then
// actors `name, slot (= PC actor id), ref (= level object id), mode, n` and the PS2 action grammar (ssdactions.ts). The
// conversion keeps PC actor ids as slots, so `attach` targets and transform `relativeActor` need no remapping.

import { latin1, view } from './bytes.ts';
import { decodeFieldValue } from './fields.ts';
import type { PcLevel } from './pc.ts';
import type { SrscReader } from './srsc.ts';
import type { Skeleton } from './ootfanim.ts';
import { actionField, insertAction, joinActions, newActionBytes, parseActions } from './story/ssdactions.ts';
import { writeSequence, type SsdActor, type SsdSequence } from './story/ssd.ts';

import { SSD_SEQUENCE } from './resources.ts';
export const SSD_FOLDER_TYPE = 0x312;

/** PC action payload sizes (without the 6-byte type + time prefix). */
const PC_PAYLOAD: Readonly<Record<number, number>> = { 0: 36, 1: 24, 3: 12, 4: 8, 5: 4, 6: 4, 7: 8, 8: 16 };

export interface PcAction {
    type: number;
    time: number;
    /** Payload bytes, copied. */
    payload: Uint8Array;
}

export interface PcSeqActor {
    name: string;
    id: number;
    /** 0 null actor, 1 level object, 2 assigned by AI. */
    actorType: number;
    assignedAs: number;
    /** Level object id (actorType 1), else 0. */
    objectId: number;
    actions: PcAction[];
}

export interface PcSequence {
    id: number;
    /** SRSC sub of the record (id of the 0x0312 group). */
    group: number;
    name: string;
    flags: number;
    modifyRunState: number;
    unk2: number;
    actors: PcSeqActor[];
}

export class PcSequenceError extends Error {}

/** Sounds referenced by selected cinematic records, including speech absent from any placed sound object's fields. */
export async function sequenceSoundRefs(reader: SrscReader, only?: ReadonlySet<number>): Promise<number[]> {
    const refs = new Set<number>();
    for (const entry of reader.entries) {
        if (entry.type !== SSD_SEQUENCE || (only && !only.has(entry.id))) continue;
        const sequence = parsePcSequence(entry.id, entry.sub, (await reader.read(entry)).data);
        for (const actor of sequence.actors)
            for (const action of actor.actions) {
                if (action.type === 3) refs.add(view(action.payload).getUint32(0, true));
            }
    }
    return [...refs];
}

/** Parse one PC 0x0311 body; throws PcSequenceError on an unknown action type or leftover bytes. */
export function parsePcSequence(id: number, group: number, b: Uint8Array): PcSequence {
    const dv = view(b);
    let p = 0;
    const need = (n: number): void => {
        if (p + n > b.length) throw new PcSequenceError(`sequence ${id}: read past end at ${p}`);
    };
    const u16 = (): number => (need(2), ((p += 2), dv.getUint16(p - 2, true)));
    const u32 = (): number => (need(4), ((p += 4), dv.getUint32(p - 4, true)));
    const str = (): string => {
        const n = u16();
        need(n);
        const raw = b.subarray(p, p + n);
        p += n;
        const z = raw.indexOf(0);
        return latin1(raw, 0, z < 0 ? raw.length : z);
    };
    const name = str();
    const flags = u32();
    const modifyRunState = u32();
    const unk2 = u32();
    const n = u32();
    if (n > 4096) throw new PcSequenceError(`sequence ${id}: implausible actor count ${n}`);
    const actors: PcSeqActor[] = [];
    for (let i = 0; i < n; i++) {
        const aname = str();
        const aid = u32();
        const actorType = u32();
        const assignedAs = u32();
        const objectId = actorType === 1 ? u32() : (u32(), 0);
        const count = u32();
        if (count > 65536) throw new PcSequenceError(`sequence ${id}: implausible action count ${count}`);
        const actions: PcAction[] = [];
        for (let k = 0; k < count; k++) {
            const type = u16();
            need(4);
            const time = dv.getFloat32(p, true);
            p += 4;
            const size = PC_PAYLOAD[type];
            if (size === undefined) throw new PcSequenceError(`sequence ${id}: unknown action type ${type}`);
            need(size);
            actions.push({ type, time, payload: b.slice(p, p + size) });
            p += size;
        }
        actors.push({ name: aname, id: aid, actorType, assignedAs, objectId, actions });
    }
    if (p !== b.length) throw new PcSequenceError(`sequence ${id}: ${b.length - p} bytes left over`);
    return { id, group, name, flags, modifyRunState, unk2, actors };
}

// ---------------------------------------------------------------------------------------------------------------
// Lookup tables supplied by the caller (other converters produce them).

/** `get(pcRef)` -> PS2 value, undefined when the resource has no PS2 counterpart. A `Map` fits. */
export type RefLookup = { get(pcRef: number): number | undefined };

export interface SequenceMaps {
    /** PC level object id -> PS2 object id (after convertPcLevel's renumbering; objects that were dropped are absent). */
    objectIdMap: RefLookup;
    /** PC animation ref -> PS2 ref, resolved relative to each actor model's database (not the SSD sound database). */
    animMap?: RefLookup;
    /** Clip map verified for this actor's target rig. When supplied, no global animation map is used as fallback. */
    animMapForActor?: (actor: PcSeqActor, targetObjectId: number) => RefLookup | undefined;
    /**
     * PC skeleton channel -> PS2 skeleton channel of this actor's target rig (`skeletonChannelMap`), for actors whose PS2 model is
     * another rig than the PC one (the player: the PS2 Rynn has 32 channels in another order than the PC Rynn's 20). The channel of
     * an animation action (word 0) and the attach point of an attach action (word 1) index that list. Undefined keeps them.
     */
    channelMapForActor?: (actor: PcSeqActor, targetObjectId: number) => RefLookup | undefined;
    /** Set per actor by convertActor from `channelMapForActor`. */
    channelMap?: RefLookup;
    /**
     * Actors whose speech should move their jaw: their sound actions with the PC speech bit 0x10 get the PS2 lip-sync bit
     * 0x20 (disc speech uses 0x38; FUN_001a4c50 sends message 0x31 to the actor, which binds the sample's 0x0305 track to
     * its `Jaw Channel`). Only for actors whose PS2 class has a jaw channel (the player).
     */
    lipSyncForActor?: (actor: PcSeqActor, targetObjectId: number) => boolean;
    /** Set per actor by convertActor from `lipSyncForActor`. */
    lipSync?: boolean;
    /**
     * Actors whose converted model has a synthetic jaw (ootfskinupgrade.ts) but whose class cannot bind lip-sync tracks (scene
     * props, engine class 17): each of their speech actions (PC speech bit 0x10) also starts a jaw clip on the jaw channel,
     * made from that line's samples (`clip(soundRef)` returns its id in the actor's ADB, undefined when there is none).
     */
    jawForActor?: (actor: PcSeqActor, targetObjectId: number) => SceneJaw | undefined;
    /** Set per actor by convertActor from `jawForActor`. */
    jaw?: SceneJaw;
    /**
     * Native idle clip (id in the actor's own ADB) to play, with a blend, just before the actor's release (a type-5 action that
     * hands the actor back to the game). Without it the engine drops the last scene clip at the release and the body snaps
     * into its gameplay idle; with it the pose under the fade is already the idle stance. Used for the player.
     */
    endIdleForActor?: (actor: PcSeqActor, targetObjectId: number) => number | undefined;
    /** Set per actor by convertActor from `endIdleForActor`. */
    endIdle?: number;
    /**
     * Scale (x, y, z) of this actor's level object. A PC transform key moves and turns an actor and leaves its scale alone, but
     * the PS2 key carries a scale of its own that replaces the object's: a key written with 1, 1, 1 shrank Ruined Village's two
     * Wartoks placed at 1.5 back to their model size for the whole of scene 1.1, and the keys the PC set 820 over the grass for
     * a body 1.5 times as tall left the smaller body floating 250 units up. Undefined writes 1, 1, 1.
     */
    scaleForActor?: (actor: PcSeqActor, targetObjectId: number) => readonly number[] | null | undefined;
    /** Set per actor by convertActor from `scaleForActor`. */
    scale?: readonly number[];
    /**
     * Scene creatures shown on another rig than the PC one (the scene Wartoks on the disc Wartok): the ground and the lowest
     * foot of each clip, to stand the feet on the ground (`settleCreatureFeet`). Undefined leaves the keys as the PC set them.
     */
    feetForActor?: (actor: PcSeqActor, targetObjectId: number) => CreatureGround | undefined;
    /** Set per actor by convertActor from `feetForActor`. */
    feet?: CreatureGround;
    /** PC sound ref `(db << 16) | id` -> final PS2 ref word (`(db << 16) | id` in the target SSD's `.DB` frame). */
    soundMap?: RefLookup;
    /** PC music id (first u32 of the music action; 0 = stop) -> PS2 music ref word (`(db << 16) | id`). */
    musicMap?: RefLookup;
}

/** A speaking scene actor's jaw: its skeleton channel and the clip of a PC speech sound ref. */
export interface SceneJaw {
    channel: number;
    clip(pcSoundRef: number): number | undefined;
}

/** Blend into a jaw clip (seconds), and the animation flags the disc's and the PC's channel clips use. */
const JAW_BLEND = 0.08;
const CHANNEL_CLIP_FLAGS = 0x3f;

export interface SequenceConvertOptions {
    maps: SequenceMaps;
    /** db index under which owner classes see this PC `.ssd` (keys of `idMap` are `(pcDbIndex << 16) | pcId`). Default 0. */
    pcDbIndex?: number;
    /** Only convert these PC sequence ids (e.g. the ones a Stomp Player's `Sequence List` names). Default all. */
    only?: Iterable<number>;
    /** Ids already used by any entry of the target PS2 SSD, and by earlier conversions into it (updated in place). */
    usedIds: Set<number>;
    /** SRSC `sub` of the new 0x0311 entries (the 0x0312 group they are listed in). Default: a new group is created. */
    folderId?: number;
    /** Name of the group created when `folderId` is omitted. */
    folderName?: string;
    /** PS2 db word written into `idMap` values (0 = the SSD's own stem, which is what a Stomp Player of that stem resolves). */
    ps2Db?: number;
    /** PS2 ids of the player/mount/camera; also identify aliased actor names such as the opening scene's "Wrynn". */
    playerObjectId?: number;
    dragonObjectId?: number;
    cameraObjectId?: number;
    /**
     * Field of view (degrees) of the camera-setup action (type 9) inserted at time 0 of camera actors. PC sequences have no
     * field of view of their own: they play at the level's `Default Field of View (deg)` (`pcLevelFov`). Default 80.
     */
    cameraFov?: number;
    /** Ground height and the player's lowest joint in a scene clip, to rest her lying poses on the ground. */
    playerGround?: PlayerGround;
    /** Keep PC run/stop-AI values (default true: 0 at the start, 1 at the end like the disc's scenes; false writes 0 everywhere,
     * which leaves the camera and the player held after the scene). */
    keepAiResume?: boolean;
    /** Messages 1..4095 are numeric payloads (fader times...), not engine ids. Default keep. */
    smallMessages?: 'keep' | 'drop';
    /** Override the PS2 actor mode (default 0 for objects, 1 for Rynn / dragon). */
    actorMode?: (a: PcSeqActor) => number | undefined;
    /**
     * A player no PC actor plays (the synthetic player of a cinematic-only level such as the Intro, which has none on the
     * PC): every converted sequence gets it as one more actor that only stops its AI at t = 0, as the disc Intro's scene
     * holds its Rynn. The native HUD stays hidden while the player is held by a scene; without this the health and mana
     * orbs draw over the whole Intro.
     */
    holdPlayerObjectId?: number;
    /**
     * A scene that the PC engine plays to the level's end (the Ruined Village Book's "backstory"): it holds the camera and
     * the player at t = 0 and never gives them back, because the PC level ends there. The PS2 engine carries the held player
     * into the next level (the hand-back to Ruined Village came up with no HUD, no control and Rynn unlit), so every actor still
     * held at the end gets a release (run/stop 1) at the time of the scene's last action. See `releaseHeldActors`.
     */
    releaseHeldAtEnd?: boolean;
    /**
     * Messages sent to level objects at the time of the scene's last action, each by one more actor that does nothing else.
     * The engine's skip (Esc / Start on a scene whose flags have 0x40) does not stop a scene: it moves the scene's clock to
     * its last action and runs every action it passed, so a message at the end is sent whether the scene is watched or
     * skipped. The Ruined Village Book ends its level this way (its exit used to wait for a Timer of the scene's length, so a
     * skip released Rynn into the empty picture level for the rest of the 250 s). See `addEndMessages`.
     */
    endMessages?: readonly EndMessage[];
    /**
     * PC level object ids of screen faders (engine 136 without a model). The PC fader ignores the value of the message that
     * starts it (any message runs it, OpenDrakan `Fader_Cl`), and the scenes send it numbers such as 25 or 253; the PS2
     * fader starts only on On (4097), as every disc scene starts its faders. Small numbers (below 4096, the engine's message
     * ids) sent to these actors become On; engine messages such as Off or Blow Up are kept.
     */
    screenFaders?: ReadonlySet<number>;
    /**
     * PC level object ids of generators (engine 63). The PS2 generator (handler `0x2ce120`) with On Trigger 0, the PC value
     * of every scene generator, starts on any message it receives, but a message action with the number 0 never reaches it
     * (the PC scenes start the Ruined Village bonding lightning, Rimril's phase effects and Volcanic's cage magic with 0), and
     * Blow Up removes a PS2 generator without releasing anything (the PC releases its objects: the stone Arokh's pieces).
     * Both become On; the other numbers the PC scenes send (15, 25, 2469, On) already start it and are kept.
     */
    generators?: ReadonlySet<number>;
    /** Rewrites each parsed PC scene before it is converted (the Intro's culling show / hide timelines, `ootfcull.ts`). */
    rewrite?: (seq: PcSequence) => PcSequence;
}

export interface PlayerGround {
    /** Ground under (x, z) for a body at height y. */
    groundAt(x: number, z: number, y: number): number;
    /** Height of the lowest joint over the origin in the pose of the clip `ref` (`(db << 16) | id`) at `t` seconds. */
    lowestJoint(ref: number, t: number): number | undefined;
    /** Height of the highest joint over the origin in the same pose (optional; used to tell a fall that ends on the ground). */
    highestJoint?(ref: number, t: number): number | undefined;
}

export interface CreatureGround {
    /** Ground under (x, z) for a body at height y. */
    groundAt(x: number, z: number, y: number): number;
    /** Lowest point of the feet over the origin (game units at scale 1, negative under it) over one pass of the PC clip `ref`. */
    lowestFoot(ref: number): number | undefined;
}

export interface Ps2SsdEntry {
    type: number;
    id: number;
    sub: number;
    data: Uint8Array;
}

export interface SequenceReport {
    sequencesIn: number;
    sequencesOut: number;
    actorsIn: number;
    actorsOut: number;
    actionsIn: number;
    actionsOut: number;
    /** Actors dropped because their level object has no PS2 counterpart: `name -> count`. */
    droppedActors: Map<string, number>;
    /** Actions dropped by kind (`sound`, `animation`, `music`, `message`). */
    droppedActions: Map<string, number>;
    /** Messages passed through that the PS2 data does not contain (value -> count). */
    unverifiedMessages: Map<number, number>;
    /** Jaw clips started with speech (`SequenceMaps.jawForActor`). */
    jawClips?: number;
    /** Creature transform keys moved or added to stand the feet on the ground (`settleCreatureFeet`). */
    creatureFeet?: number;
    warnings: string[];
}

export interface SequenceConversion {
    /** New SSD records: the group (0x0312, when created) first, then the sequences (0x0311). */
    entries: Ps2SsdEntry[];
    /** `(pcDbIndex << 16) | pcId` -> PS2 sequence ref word (`(ps2Db << 16) | newId`). */
    idMap: Map<number, number>;
    report: SequenceReport;
}

/** First unused id, preferring holes below the container's current maximum (new ids above it did not spawn in tests). */
export function allocateId(used: Set<number>, lo = 1): number {
    const max = used.size ? Math.max(...used) : 0;
    for (let i = lo; i <= max; i++) if (!used.has(i)) return reserve(used, i);
    if (max + 1 > 0xffff) throw new PcSequenceError('no free SRSC id left');
    return reserve(used, Math.max(max + 1, lo));
}
const reserve = (used: Set<number>, id: number): number => (used.add(id), id);

/**
 * SSD that receives the converted sequences a class of the database `stem` names: its own when the disc has one, else the
 * SSD of the Stomp Player database `playerStem` (a player there runs them for the class, relayDetectorSequences), else null.
 */
export function sequenceSsdStem(
    stem: string,
    ssdStems: ReadonlySet<string> | ReadonlyMap<string, unknown>,
    playerStem: string | null,
): string | null {
    return ssdStems.has(stem) ? stem : playerStem !== null && ssdStems.has(playerStem) ? playerStem : null;
}

/** Ids of every entry of a PS2 SSD (record ids are unique across entry types: sequences and groups share the space). */
export function usedIdsOf(ssd: SrscReader): Set<number> {
    return new Set(ssd.entries.map((e) => e.id));
}

/** `Default Field of View (deg)` of every PC Level Properties class (all 23 levels of the English install, the Intro too). */
export const PC_DEFAULT_FOV = 80;

/**
 * The field of view a PC level's cut scenes play at: `Default Field of View (deg)` of its Level Properties class (engine 54,
 * first in dependency order), else PC_DEFAULT_FOV. The PC camera has no per-sequence field of view, so the PS2 camera-setup
 * action must carry this value; a narrower one (the disc's 40) crops every shot (the Intro owl lost its head).
 */
export function pcLevelFov(pc: Pick<PcLevel, 'classes'>): number {
    for (const table of [...pc.classes].sort((a, b) => a[0] - b[0]).map((x) => x[1]))
        for (const c of table.values()) {
            if (c.rflClass !== 54) continue;
            const i = c.fields?.findIndex((f) => /^default field of view/i.test(f.name.trim())) ?? -1;
            const v = i >= 0 && c.data ? Number(decodeFieldValue(c.fields![i]!.type, c.data[i] ?? 0, c.data)) : NaN;
            return Number.isFinite(v) && v > 1 && v < 180 ? v : PC_DEFAULT_FOV;
        }
    return PC_DEFAULT_FOV;
}

const CAMERA_RE = /^camera$/i;
const RYNN_RE = /^rynn$/i;
const DRAGON_RE = /^(arokh|aroch)$/i;

function pcBytes(type: number, time: number, payloadSize: number): Uint8Array {
    const out = new Uint8Array(6 + payloadSize);
    const dv = view(out);
    dv.setUint16(0, type, true);
    dv.setFloat32(2, time, true);
    return out;
}

function bump<K>(m: Map<K, number>, k: K): void {
    m.set(k, (m.get(k) ?? 0) + 1);
}

/** Folder (0x0312) record body: `u16 length + name`, terminated and padded so that length + 2 is a multiple of 4. */
export function folderBody(name: string): Uint8Array {
    const raw = [...name].map((c) => c.charCodeAt(0) & 0x7f);
    raw.push(0);
    while ((raw.length + 2) % 4) raw.push(0);
    return Uint8Array.from([raw.length & 255, raw.length >> 8, ...raw]);
}

interface ActorOutcome {
    actor: SsdActor | null;
}

/**
 * Convert the sequences of one PC `.ssd` (SrscReader with `platform === 'pc'`) to PS2 0x0311 records. Pure: nothing is
 * written anywhere; `opts.usedIds` is updated with the allocated ids so several levels / files can share one target SSD.
 */
export async function convertPcSequences(pc: SrscReader, opts: SequenceConvertOptions): Promise<SequenceConversion> {
    const report: SequenceReport = {
        sequencesIn: 0,
        sequencesOut: 0,
        actorsIn: 0,
        actorsOut: 0,
        actionsIn: 0,
        actionsOut: 0,
        droppedActors: new Map(),
        droppedActions: new Map(),
        unverifiedMessages: new Map(),
        warnings: [],
    };
    const entries: Ps2SsdEntry[] = [];
    const idMap = new Map<number, number>();
    const only = opts.only ? new Set(opts.only) : null;
    const pcDb = opts.pcDbIndex ?? 0;
    const ps2Db = opts.ps2Db ?? 0;
    let folder = opts.folderId;
    const seqs = pc.entries.filter((e) => e.type === SSD_SEQUENCE && (!only || only.has(e.id)));
    if (folder === undefined && seqs.length) {
        folder = allocateId(opts.usedIds);
        entries.push({
            type: SSD_FOLDER_TYPE,
            id: folder,
            sub: 0,
            data: folderBody(opts.folderName ?? 'Order of the Flame'),
        });
    }
    for (const e of seqs) {
        report.sequencesIn++;
        let seq: PcSequence;
        try {
            seq = parsePcSequence(e.id, e.sub, (await pc.read(e)).data);
        } catch (err) {
            report.warnings.push(`sequence ${e.id} skipped: ${(err as Error).message}`);
            continue;
        }
        if (opts.rewrite) seq = opts.rewrite(seq);
        const out = convertSequence(seq, opts, report);
        const newId = allocateId(opts.usedIds);
        entries.push({ type: SSD_SEQUENCE, id: newId, sub: folder!, data: out });
        idMap.set(((pcDb << 16) | e.id) >>> 0, ((ps2Db << 16) | newId) >>> 0);
        report.sequencesOut++;
    }
    for (const [kind, count] of report.droppedActions) {
        if (['sound', 'animation', 'music'].includes(kind))
            report.warnings.push(`${kind}: ${count} cinematic action(s) had no compatible resource mapping`);
    }
    return { entries, idMap, report };
}

/** Convert one parsed sequence to PS2 0x0311 bytes (counters go to `report`). */
export function convertSequence(seq: PcSequence, opts: SequenceConvertOptions, report: SequenceReport): Uint8Array {
    const actors: SsdActor[] = [];
    for (const a of seq.actors) {
        report.actorsIn++;
        report.actionsIn += a.actions.length;
        const o = convertActor(a, opts, report);
        if (o.actor) {
            actors.push(o.actor);
            report.actorsOut++;
            report.actionsOut += o.actor.actionCount;
        } else bump(report.droppedActors, a.name);
    }
    const hold = opts.holdPlayerObjectId;
    const held = hold === undefined ? undefined : actors.find((a) => a.ref === hold);
    if (held && !(parseActions(held) ?? []).some((x) => x.type === 5)) {
        // The held player also plays a PC actor here (the Intro's Rynn, see OotfPs2Context.playerMod): it still has to be
        // held for the whole scene, or the HUD shows and the player takes control in the middle of it.
        const run = pcBytes(5, 0, 4);
        const actions = new Uint8Array(run.length + held.actions.length);
        actions.set(run, 0);
        actions.set(held.actions, run.length);
        held.actions = actions;
        held.actionCount += 1;
        report.actionsOut++;
    }
    if (hold !== undefined && !held) {
        const run = pcBytes(5, 0, 4); // run/stop AI 0: held for the whole scene (the level ends before it would be released)
        const j = joinActions([run]);
        actors.push({
            name: 'Rynn',
            slot: actors.reduce((m, a) => Math.max(m, a.slot + 1), 1),
            ref: hold,
            mode: 1,
            nameLen: 0,
            actionCount: j.actionCount,
            actions: j.actions,
            keys: [],
        });
        report.actorsOut++;
        report.actionsOut += j.actionCount;
    }
    if (held) report.actionsOut += detachHeldPlayer(actors, held.slot);
    if (seq.id === 177 && seq.name === '10.1a') report.actionsOut += detachSceneRuneblade(actors);
    if (opts.releaseHeldAtEnd) report.actionsOut += releaseHeldActors(actors);
    if (opts.endMessages?.length) {
        const added = addEndMessages(actors, opts.endMessages);
        report.actorsOut += added;
        report.actionsOut += added;
    }
    const slots = actors.reduce((m, a) => Math.max(m, a.slot + 1), 1);
    const s: SsdSequence = {
        id: 0,
        folder: 0,
        name: seq.name,
        nameLen: 0,
        length: seq.flags,
        unknown1: seq.modifyRunState,
        slots,
        actors,
    };
    return writeSequence(s);
}

function detachSceneRuneblade(actors: SsdActor[]): number {
    const blade = actors.find((actor) => actor.ref === 512 && /^runeblade$/i.test(actor.name));
    const rynn = actors.find((actor) => actor.mode === 1 && RYNN_RE.test(actor.name));
    if (!blade || !rynn) return 0;
    const attach = (parseActions(rynn) ?? []).find(
        (action) => action.type === 4 && actionField(action, 'a') === blade.slot,
    );
    const hide = (parseActions(blade) ?? []).find((action) => action.type === 6 && actionField(action, 'value') === 0);
    if (!attach || !hide || hide.time <= attach.time) return 0;
    // The attachment updates the prop's transform every frame. Release it before its hide and storage keys.
    const detachAt = Math.max(attach.time, hide.time - 0.2);
    const detach = newActionBytes(4, detachAt, { a: 0, b: actionField(attach, 'b') });
    const updated = insertAction(rynn, detach);
    rynn.actions = updated.actions;
    rynn.actionCount = updated.actionCount;
    return 1;
}

/**
 * Ends the scene with the held player detached from every actor that still carries her (an attach action with actor slot 0 on
 * the same point, `DETACH_LEAD` seconds before the scene's last action but not before the carrier's last transform key).
 * The Intro's last scene ("Intro 3") puts Rynn on Arokh's saddle
 * (PC point 19) and the level ends with her there. The PS2 engine keeps the "attached" bit of the player's handle (`+4`, bit
 * 0x80, set by the model attach `0x103af0` and cleared only by the detach `0x103df0`) through the level change, and the hair
 * simulation of an attached object only runs from its parent's attachment pass (`0x1042c8`): the skinning pass (`0x116990`)
 * skips `0x11d368` while that bit is set. With no parent in the next level, the ponytail's simulated vertices were drawn from
 * the raw rest positions for the rest of the level: a long bar standing out behind her head in Ruined Village scene 1.1, its
 * crouch and lunge. Only held players: a scene that releases the player keeps her mounted (the Islands and Volcano scenes
 * hand her over on Arokh). Returns the number of actions added.
 */
/** Seconds before the scene's last action that the held player is detached (see `detachHeldPlayer`). */
const DETACH_LEAD = 2;

function detachHeldPlayer(actors: SsdActor[], playerSlot: number): number {
    const events: { parent: SsdActor; time: number; order: number; slot: number; point: number }[] = [];
    let end = 0;
    let order = 0;
    for (const a of actors) {
        for (const x of parseActions(a) ?? []) {
            end = Math.max(end, x.time);
            if (x.type === 4)
                events.push({
                    parent: a,
                    time: x.time,
                    order: order++,
                    slot: actionField(x, 'a'),
                    point: actionField(x, 'b'),
                });
        }
    }
    events.sort((p, q) => p.time - q.time || p.order - q.order);
    const last = new Map<string, (typeof events)[number]>();
    for (const e of events) last.set(`${e.parent.slot}:${e.point}`, e);
    let added = 0;
    for (const e of last.values()) {
        if (e.slot !== playerSlot) continue;
        // Not on the scene's last tick: Intro 3's last action is the GUI trigger that ends the level, and a detach on that same
        // tick lost the race at a 30 Hz world rate (the next level started with the bit set, run hair3_intro_30). The carrier's
        // last transform key bounds it from below, so she is not left behind while it still moves.
        const keys = (parseActions(e.parent) ?? []).filter((x) => x.type === 0).map((x) => x.time);
        const at = Math.max(e.time, Math.min(end, Math.max(end - DETACH_LEAD, ...keys)));
        const j = insertAction(e.parent, newActionBytes(4, at, { a: 0, b: e.point }));
        e.parent.actions = j.actions;
        e.parent.actionCount = j.actionCount;
        added++;
    }
    return added;
}

/**
 * Gives back every actor whose last run/stop action holds it (value 0): one run/stop 1 at the time of the scene's last action,
 * as the disc's scenes end ("0 at the start, 1 at the end"). Returns the number of actions added.
 */
export function releaseHeldActors(actors: SsdActor[]): number {
    let end = 0;
    for (const a of actors) for (const x of parseActions(a) ?? []) end = Math.max(end, x.time);
    let added = 0;
    for (const a of actors) {
        const runs = (parseActions(a) ?? []).filter((x) => x.type === 5);
        const last = runs[runs.length - 1];
        if (!last || actionField(last, 'value') !== 0) continue;
        const j = insertAction(a, newActionBytes(5, end, { value: 1 }));
        a.actions = j.actions;
        a.actionCount = j.actionCount;
        added++;
    }
    return added;
}

/** A message a scene sends to a level object when it ends (watched or skipped). */
export interface EndMessage {
    /** Converted level object id of the target. */
    ref: number;
    /** Engine message number: `0x1000 + n` for the object message enum value n (4097 On; 4101 is a Timer's Trigger Message 5). */
    message: number;
    /** Actor name in the sequence (for the editor's lists). */
    name: string;
    /**
     * Scene time to send it at, when the PC scene names one (the Intro's "Intro 3" ends the level with its GUI trigger at
     * 16.39 s). Never earlier than the scene's last action, so it stays the last thing a skip runs.
     */
    time?: number;
}

/**
 * Appends one actor per message: slot after the last, `ref` the target object, one message action (type 7) at the time of
 * the scene's last action. Actions run in time order, so it comes after everything else the scene does at that time
 * (`releaseHeldActors` puts its releases there too). Returns the number of actors added.
 */
export function addEndMessages(actors: SsdActor[], messages: readonly EndMessage[]): number {
    let end = 0;
    for (const a of actors) for (const x of parseActions(a) ?? []) end = Math.max(end, x.time);
    let added = 0;
    for (const m of messages) {
        const j = joinActions([newActionBytes(7, Math.max(end, m.time ?? 0), { message: m.message, param: 0 })]);
        actors.push({
            name: m.name,
            slot: actors.reduce((s, a) => Math.max(s, a.slot + 1), 1),
            ref: m.ref,
            mode: 0,
            nameLen: 0,
            actionCount: j.actionCount,
            actions: j.actions,
            keys: [],
        });
        added++;
    }
    return added;
}

/** World positions of the transform keys of the actors bound to `ref` (the player). */
export function actorKeyPositions(actors: readonly SsdActor[], ref: number): [number, number, number][] {
    const out: [number, number, number][] = [];
    for (const a of actors) {
        if (a.ref !== ref) continue;
        for (const x of parseActions(a) ?? [])
            if (x.type === 0) out.push([actionField(x, 'x'), actionField(x, 'y'), actionField(x, 'z')]);
    }
    return out;
}

/**
 * Holds doors shut for the length of a scene: one actor per door that sends `off` at t = 0 and `on` at the time of the
 * scene's last action (sent also when the scene is skipped, see `addEndMessages`). Used with the door messages that switch
 * the PS2 auto-open off and on (`ootfdoors.ts`, `sceneAutoOpenDoors`). Returns the number of actors added.
 */
export function addSceneDoorHolds(actors: SsdActor[], doors: readonly number[], off: number, on: number): number {
    let end = 0;
    for (const a of actors) for (const x of parseActions(a) ?? []) end = Math.max(end, x.time);
    let added = 0;
    for (const ref of doors) {
        const j = joinActions([
            newActionBytes(7, 0, { message: off, param: 0 }),
            newActionBytes(7, end, { message: on, param: 0 }),
        ]);
        actors.push({
            name: 'Door Hold',
            slot: actors.reduce((s, a) => Math.max(s, a.slot + 1), 1),
            ref,
            mode: 0,
            nameLen: 0,
            actionCount: j.actionCount,
            actions: j.actions,
            keys: [],
        });
        added++;
    }
    return added;
}

function resolveObject(
    a: PcSeqActor,
    opts: SequenceConvertOptions,
): { ref: number; special: 'rynn' | 'dragon' | 'camera' | null } | null {
    let special: 'rynn' | 'dragon' | 'camera' | null = RYNN_RE.test(a.name)
        ? 'rynn'
        : DRAGON_RE.test(a.name)
          ? 'dragon'
          : CAMERA_RE.test(a.name)
            ? 'camera'
            : null;
    const mapped = a.actorType === 1 ? opts.maps.objectIdMap.get(a.objectId) : undefined;
    if (mapped !== undefined) {
        if (mapped === opts.playerObjectId) special = 'rynn';
        else if (mapped === opts.dragonObjectId) special = 'dragon';
        else if (mapped === opts.cameraObjectId) special = 'camera';
    }
    if (mapped !== undefined) return { ref: mapped, special };
    const fallback =
        special === 'rynn'
            ? opts.playerObjectId
            : special === 'dragon'
              ? opts.dragonObjectId
              : special === 'camera'
                ? opts.cameraObjectId
                : undefined;
    return fallback === undefined ? null : { ref: fallback, special };
}

/** Pose joints within this much of the origin mean a lying body (standing is about 500 below it). */
const LYING_LOWEST = -200;
/** Half the thickness of a lying body below its lowest joint. */
const LYING_RADIUS = 75;
/** A lying key is lowered only when it holds the body at least this far over the ground. */
const FLOATING_GAP = 150;

/** A pose whose joints span less than this (world units) lies flat. */
const LYING_SPAN = 500;

/**
 * True when the clip before the lying clip `lying` (with no authored key after its start) ends lying flat with its body far
 * below the origin: the clip's own root motion took her down (a fall). The PS2 engine carries a scene clip's root motion
 * into the actor's position, so at the end of such a clip she already lies on the ground, where the clip left her. A key
 * at the lying clip's start would put her back at the last key's spot instead: in Ruined Village scene 1.1 the fall (clip
 * 0x2a0, 54.9 to 56.3 s) carried Rynn about 660 units from her last key down onto the grass, and the key added at 56.3 s
 * moved her lying body back there in one frame.
 */
function carriedDown(clips: readonly PcAction[], lying: PcAction, lastKey: number, g: PlayerGround): boolean {
    if (!g.highestJoint) return false;
    const fall = clips.filter((c) => c.time < lying.time).pop();
    if (!fall || fall.time < lastKey) return false;
    const dv = view(fall.payload);
    const ref = dv.getUint32(4, true);
    const t = dv.getFloat32(8, true) + (lying.time - fall.time) * dv.getFloat32(16, true);
    const low = g.lowestJoint(ref, t);
    const high = g.highestJoint(ref, t);
    if (low === undefined || high === undefined || !Number.isFinite(low) || !Number.isFinite(high)) return false;
    return low <= LYING_LOWEST && high - low < LYING_SPAN;
}

/** A key whose feet are this close to the ground (units) is left. */
const FEET_TOLERANCE = 2;
/**
 * Feet at most this far over the ground (units at scale 1) are put down; higher is left (a fall, a jump). Scene 1.2a parks two
 * Wartoks 849 over the grass (feet about 255 up) while they run in place in view.
 */
export const FEET_FLOAT_MAX = 320;
/** Feet at most this far under the ground (units at scale 1) are lifted onto it; deeper is left as the PC set it. */
export const FEET_SINK_MAX = 250;
/** Option bit of a transform key: the actor moves to it from the previous key (without it, it holds and then jumps). */
const KEY_MOVES = 0x10;

/**
 * Stand a scene creature's feet on the ground. The PC keys put a creature's origin at a fixed height over the ground (530
 * for a Wartok at scale 1, 822 and 796 for Ruined Village's two at 1.5), while the clip under it decides where the feet are:
 * the retargeted disc Wartok's lowest foot is about 544 under the origin in `ready` and `taunt`, 570 to 588 in `idle`,
 * `talking` and `WPsignal`, 595 in `alpharun`. So a key sinks the feet in one clip and not in the next; the keys from 51.4 s
 * of scene 1.1 (530, written for a scale 1 body) hold the 1.5 bodies 360 under the grass while they run off, and scene 1.2a
 * parks two scale 1 Wartoks at 849, running in place with their feet 255 over the grass. Every key under a whole-body clip
 * (channel 0) gets the height that puts that clip's lowest foot (`lowestFoot`, times the actor's scale) on the ground
 * (`groundAt`: the terrain or a mesh under the actor), and where a clip starts while the actor holds still a key with that
 * height is added. Keys whose feet are more than `FEET_FLOAT_MAX` over or `FEET_SINK_MAX` under the ground, keys where the
 * ground is not known (NaN) and keys placed relative to another actor are left. Returns the number of keys moved or added.
 */
export function settleCreatureFeet(sorted: { x: PcAction; i: number }[], g: CreatureGround, scale = 1): number {
    const s = Number.isFinite(scale) && scale > 0 ? scale : 1;
    const clips = sorted.filter((e) => e.x.type === 1 && view(e.x.payload).getUint32(0, true) === 0).map((e) => e.x);
    const clipAt = (t: number): PcAction | undefined => clips.filter((c) => c.time <= t).pop();
    const footOf = (c: PcAction | undefined): number | undefined => {
        const low = c && g.lowestFoot(view(c.payload).getUint32(4, true));
        return low !== undefined && Number.isFinite(low) ? low : undefined;
    };
    const stand = (payload: Uint8Array, low: number): Uint8Array | null => {
        const dv = view(payload);
        if (dv.getUint32(28, true) !== 0) return null;
        const y = dv.getFloat32(20, true);
        const ground = g.groundAt(dv.getFloat32(16, true), dv.getFloat32(24, true), y);
        const want = ground - low * s;
        const d = want - y;
        if (!Number.isFinite(want) || Math.abs(d) <= FEET_TOLERANCE) return null;
        if (d < -FEET_FLOAT_MAX * s || d > FEET_SINK_MAX * s) return null;
        const out = payload.slice();
        view(out).setFloat32(20, want, true);
        return out;
    };
    const moves = sorted.filter((e) => e.x.type === 0);
    const original = new Map(moves.map((m) => [m, m.x.payload]));
    let n = 0;
    const added: { x: PcAction; i: number }[] = [];
    for (const c of clips) {
        const before = moves.filter((m) => m.x.time <= c.time).pop();
        const next = moves.find((m) => m.x.time > c.time);
        // only where the actor holds still at the clip's start (moving keys are handled below, each under its own clip)
        if (!before || before.x.time === c.time || (next && view(next.x.payload).getUint32(32, true) & KEY_MOVES))
            continue;
        if (added.some((a) => a.x.time === c.time)) continue;
        const low = footOf(c);
        const payload = low === undefined ? null : stand(original.get(before)!, low);
        if (!payload) continue;
        view(payload).setUint32(32, view(payload).getUint32(32, true) & ~KEY_MOVES, true);
        added.push({ x: { type: 0, time: c.time, payload }, i: -1 });
    }
    for (const m of moves) {
        const low = footOf(clipAt(m.x.time));
        const payload = low === undefined ? null : stand(m.x.payload, low);
        if (payload) {
            m.x = { ...m.x, payload };
            n++;
        }
    }
    sorted.push(...added);
    sorted.sort((p, q) => p.x.time - q.x.time || p.i - q.i);
    return n + added.length;
}

/**
 * The scene keys place the player's origin where the PC clip expects it: 500 over the ground when she stands. A lying
 * pose has its joints within about 100 of the origin, so the same height holds her body 450 and more in the air: Ruined
 * Village scene 1.1 keeps her origin 546 (then 635) over the ground while she lies knocked out. Every key under a lying
 * clip, and a key added where such a clip starts, rests the lowest joint on the ground. No key is added after
 * a fall that already took her down (`carriedDown`).
 */
export function settlePlayerLying(sorted: { x: PcAction; i: number }[], g: PlayerGround | undefined): void {
    if (!g) return;
    const clips = sorted.filter((e) => e.x.type === 1 && view(e.x.payload).getUint32(0, true) === 0).map((e) => e.x);
    const clipAt = (t: number): PcAction | undefined => clips.filter((c) => c.time <= t).pop();
    const lyingLow = (c: PcAction | undefined, t: number): number | undefined => {
        if (!c) return undefined;
        const dv = view(c.payload);
        const low = g.lowestJoint(
            dv.getUint32(4, true),
            dv.getFloat32(8, true) + (t - c.time) * dv.getFloat32(16, true),
        );
        return low !== undefined && Number.isFinite(low) && low > LYING_LOWEST ? low : undefined;
    };
    const rest = (payload: Uint8Array, low: number): Uint8Array | null => {
        const dv = view(payload);
        const y =
            g.groundAt(dv.getFloat32(16, true), dv.getFloat32(24, true), dv.getFloat32(20, true)) - low + LYING_RADIUS;
        // Only lowers a body that hangs well above the ground; sitting and kneeling keys the PC placed are kept.
        if (!Number.isFinite(y) || y > dv.getFloat32(20, true) - FLOATING_GAP) return null;
        const out = payload.slice();
        view(out).setFloat32(20, y, true);
        return out;
    };
    const moves = sorted.filter((e) => e.x.type === 0);
    const added: { x: PcAction; i: number }[] = [];
    for (const c of clips) {
        const low = lyingLow(c, c.time);
        const before = moves.filter((m) => m.x.time <= c.time).pop();
        if (low === undefined || !before || before.x.time === c.time) continue;
        const payload = rest(before.x.payload, low);
        if (!payload || carriedDown(clips, c, before.x.time, g)) continue;
        added.push({ x: { type: 0, time: c.time, payload }, i: -1 });
    }
    for (const m of moves) {
        const low = lyingLow(clipAt(m.x.time), m.x.time);
        const payload = low === undefined ? null : rest(m.x.payload, low);
        if (payload) m.x = { ...m.x, payload };
    }
    sorted.push(...added);
    sorted.sort((p, q) => p.x.time - q.x.time || p.i - q.i);
}

function convertActor(a: PcSeqActor, opts: SequenceConvertOptions, report: SequenceReport): ActorOutcome {
    const target = resolveObject(a, opts);
    if (!target) return { actor: null };
    const maps = { ...opts.maps };
    if (opts.maps.animMapForActor) maps.animMap = opts.maps.animMapForActor(a, target.ref);
    maps.channelMap = opts.maps.channelMapForActor?.(a, target.ref);
    maps.lipSync = opts.maps.lipSyncForActor?.(a, target.ref) ?? false;
    maps.jaw = maps.lipSync ? undefined : opts.maps.jawForActor?.(a, target.ref);
    maps.endIdle = opts.maps.endIdleForActor?.(a, target.ref);
    const scale = opts.maps.scaleForActor?.(a, target.ref);
    maps.scale = scale && scale.length === 3 && scale.every((v) => Number.isFinite(v) && v > 0) ? scale : undefined;
    const actionOptions = { ...opts, maps };
    const chunks: Uint8Array[] = [];
    const sorted = a.actions.map((x, i) => ({ x, i })).sort((p, q) => p.x.time - q.x.time || p.i - q.i);
    const isCamera = target.special === 'camera';
    if (isCamera) {
        // PS2-only camera setup (type 9: f32 1.0, u32 field of view); PC sequences carry no field of view.
        const c = pcBytes(9, 0, 8);
        view(c).setFloat32(6, 1, true);
        view(c).setUint32(10, Math.round(opts.cameraFov ?? PC_DEFAULT_FOV), true);
        const first = sorted[0];
        // the PS2 camera actors start with the run/stop action (5) and then the setup, both at t = 0
        if (first && first.x.type === 5 && first.x.time === 0) {
            chunks.push(convertAction(first.x, actionOptions, report)!);
            sorted.shift();
        }
        chunks.push(c);
    }
    if (target.special === 'rynn') settlePlayerLying(sorted, opts.playerGround);
    maps.feet = opts.maps.feetForActor?.(a, target.ref);
    if (maps.feet) {
        const n = settleCreatureFeet(sorted, maps.feet, maps.scale?.[1] ?? 1);
        if (n) report.creatureFeet = (report.creatureFeet ?? 0) + n;
    }
    // The release is the last run/stop action that gives the actor back to the game (payload non-zero).
    let release = -1;
    if (maps.endIdle !== undefined) sorted.forEach(({ x }, i) => (isRelease(x) ? (release = i) : undefined));
    const fader = a.actorType === 1 && !!opts.screenFaders?.has(a.objectId);
    const generator = a.actorType === 1 && !!opts.generators?.has(a.objectId);
    const startsGenerator = (x: PcAction): boolean => {
        const code = view(x.payload).getUint32(0, true);
        return code === 0 || code === SEQUENCE_MESSAGES.blowUp;
    };
    let lastTime = 0;
    sorted.forEach(({ x }, i) => {
        if (i === release) {
            const at = Math.max(lastTime, x.time - END_IDLE_LEAD);
            const idle = pcBytes(1, at, 24);
            const dv = view(idle);
            dv.setUint32(6, 0, true); // channel 0: the whole body
            dv.setUint32(10, maps.endIdle! >>> 0, true);
            dv.setUint32(14, 0, true);
            dv.setFloat32(18, END_IDLE_BLEND, true);
            dv.setFloat32(22, 1, true);
            dv.setUint32(26, 0x15, true);
            chunks.push(idle);
            report.actionsOut++;
        }
        const b = convertAction(
            (fader && x.type === 7 && view(x.payload).getUint32(0, true) < 4096) ||
                (generator && x.type === 7 && startsGenerator(x))
                ? { ...x, payload: faderStart(x.payload) }
                : x,
            actionOptions,
            report,
        );
        if (b) chunks.push(b);
        if (b && x.type === 3 && maps.jaw && view(x.payload).getUint16(10, true) & 0x10) {
            const clip = maps.jaw.clip(view(x.payload).getUint32(0, true));
            if (clip !== undefined) {
                const jaw = pcBytes(1, x.time, 24);
                const dv = view(jaw);
                dv.setUint32(6, maps.jaw.channel >>> 0, true);
                dv.setUint32(10, clip >>> 0, true);
                dv.setUint32(14, 0, true);
                dv.setFloat32(18, JAW_BLEND, true);
                dv.setFloat32(22, 1, true);
                dv.setUint32(26, CHANNEL_CLIP_FLAGS, true);
                chunks.push(jaw);
                report.actionsOut++;
                report.jawClips = (report.jawClips ?? 0) + 1;
            }
        }
        lastTime = Math.max(lastTime, x.time);
    });
    const j = joinActions(chunks);
    const mode = opts.actorMode?.(a) ?? (target.special === 'rynn' || target.special === 'dragon' ? 1 : 0);
    const actor: SsdActor = {
        name: a.name,
        slot: a.id,
        ref: target.ref,
        mode,
        nameLen: 0,
        actionCount: j.actionCount,
        actions: j.actions,
        keys: [],
    };
    return { actor };
}

/** A message action payload that starts a PS2 fader or generator (On) in place of a PC number. */
function faderStart(payload: Uint8Array): Uint8Array {
    const out = payload.slice();
    view(out).setUint32(0, SEQUENCE_MESSAGES.on, true);
    return out;
}

/** Seconds before the release at which the idle clip starts, and its blend time (the blend word of an animation action). */
const END_IDLE_LEAD = 0.5;
const END_IDLE_BLEND = 0.4;
const isRelease = (x: PcAction): boolean => x.type === 5 && x.time > 0 && view(x.payload).getUint32(0, true) !== 0;

const lookup = (m: RefLookup | undefined, k: number): number | undefined => m?.get(k >>> 0);

/**
 * The PC clip ref (`(db << 16) | id`) of the actor's last whole-body animation (channel 0) at or before the time it is
 * given back to the game (its last release, or its last action without one); undefined when it plays none. Picks the end
 * idle that suits the pose the scene leaves: Rynn still riding Arokh at the end of Wartok's "quickening" was given the
 * standing idle and stood on his back after the scene.
 */
export function lastBodyClip(a: Pick<PcSeqActor, 'actions'>): number | undefined {
    let end = -Infinity;
    for (const x of a.actions) if (isRelease(x)) end = Math.max(end, x.time);
    if (end === -Infinity) end = Infinity;
    let best: { time: number; ref: number } | undefined;
    for (const x of a.actions) {
        if (x.type !== 1 || x.time > end || view(x.payload).getUint32(0, true) !== 0) continue;
        if (!best || x.time >= best.time) best = { time: x.time, ref: view(x.payload).getUint32(4, true) };
    }
    return best?.ref;
}

/** Rewrite the channel word at `at` through the actor's channel map (kept, with a warning, when the map has no entry). */
function remapChannel(out: Uint8Array, at: number, opts: SequenceConvertOptions, report: SequenceReport): void {
    const m = opts.maps.channelMap;
    if (!m) return;
    const dv = view(out);
    const pc = dv.getUint32(at, true);
    const ps2 = m.get(pc);
    if (ps2 !== undefined) dv.setUint32(at, ps2 >>> 0, true);
    else {
        const warning = `channel ${pc}: no channel on the same joint of the PS2 rig (kept)`;
        if (!report.warnings.includes(warning)) report.warnings.push(warning);
    }
}

/**
 * PC channel index -> PS2 channel index of the channel on the joint of the same name. A skeleton's channels are its animation
 * channels and attach points; sequences address them by index, and the two Rynns list them differently: PC channel 4 is
 * `Rweapon` (the sword attach of the Ruined Village opening) but PS2 channel 4 is `head` (PS2 `Rweapon` is channel 21, the
 * disc's sword attaches use 21), PC channel 2 (`neck`, the talk clips) is PS2 channel 3. Joints are compared case-insensitively.
 */
export function skeletonChannelMap(
    from: Pick<Skeleton, 'channels'>,
    fromJointNames: readonly string[],
    to: Pick<Skeleton, 'channels'>,
    toJointNames: readonly string[],
): Map<number, number> {
    const byName = new Map<string, number>();
    to.channels.forEach((c, i) => {
        const n = toJointNames[c.joint]?.toLowerCase();
        if (n !== undefined && !byName.has(n)) byName.set(n, i);
    });
    const out = new Map<number, number>();
    from.channels.forEach((c, i) => {
        const j = byName.get(fromJointNames[c.joint]?.toLowerCase() ?? '');
        if (j !== undefined) out.set(i, j);
    });
    return out;
}

/** One PC action -> PS2 bytes, or null when a referenced resource has no PS2 counterpart. */
export function convertAction(x: PcAction, opts: SequenceConvertOptions, report: SequenceReport): Uint8Array | null {
    const p = view(x.payload);
    const drop = (kind: string): null => (bump(report.droppedActions, kind), null);
    const unmapped = (kind: string, ref: number): null => {
        const warning = `${kind} 0x${ref.toString(16)}: no compatible resource mapping`;
        if (!report.warnings.includes(warning)) report.warnings.push(warning);
        return drop(kind);
    };
    switch (x.type) {
        case 0: {
            // quat(16) pos(12) relativeActor(4) options(4) -> same bytes, then the scale (PS2 has 12 more bytes): the actor's own
            // object scale, which the PC key keeps (`SequenceMaps.scaleForActor`), else 1, 1, 1
            const out = pcBytes(0, x.time, 48);
            out.set(x.payload, 6);
            const dv = view(out);
            const scale = opts.maps.scale ?? [1, 1, 1];
            [42, 46, 50].forEach((at, k) => dv.setFloat32(at, scale[k]!, true));
            return out;
        }
        case 1: {
            // channel, ref, begin, transition, speed, flags: the PS2 action is the same six words
            const ref = lookup(opts.maps.animMap, p.getUint32(4, true));
            if (ref === undefined) return unmapped('animation', p.getUint32(4, true));
            const out = pcBytes(1, x.time, 24);
            out.set(x.payload, 6);
            view(out).setUint32(10, ref >>> 0, true);
            remapChannel(out, 6, opts, report);
            return out;
        }
        case 3: {
            // PC: ref, f32 duration, u16 volume, u16 flags -> PS2: ref, u32 (volume | flags << 16); the duration is dropped
            const ref = lookup(opts.maps.soundMap, p.getUint32(0, true));
            if (ref === undefined) return unmapped('sound', p.getUint32(0, true));
            const out = pcBytes(3, x.time, 8);
            const dv = view(out);
            dv.setUint32(6, ref >>> 0, true);
            dv.setUint16(10, p.getUint16(8, true), true);
            const flags = p.getUint16(10, true);
            dv.setUint16(12, opts.maps.lipSync && flags & 0x10 ? flags | 0x20 : flags, true);
            return out;
        }
        case 4: {
            // attach (actor slot, attach point = channel of THIS actor's skeleton; slot 0 detaches)
            const out = pcBytes(4, x.time, 8);
            out.set(x.payload, 6);
            remapChannel(out, 10, opts, report);
            return out;
        }
        case 5: {
            const out = pcBytes(5, x.time, 4);
            view(out).setUint32(6, opts.keepAiResume === false ? 0 : p.getUint32(0, true), true);
            return out;
        }
        case 6: {
            const out = pcBytes(6, x.time, 4);
            out.set(x.payload, 6);
            return out;
        }
        case 7: {
            const code = p.getUint32(0, true);
            if (code !== 0 && code < 4096 && opts.smallMessages === 'drop') return drop('message');
            if (code !== 0 && !KNOWN_PS2_MESSAGES.has(code)) bump(report.unverifiedMessages, code);
            const out = pcBytes(7, x.time, 8);
            out.set(x.payload, 6);
            return out;
        }
        case 8: {
            // music: PC (musicId, dlsId, fadeIn, fadeOut) -> PS2 (ref, keep, fadeIn, fadeOut, level, ramp, play): the PS2
            // handler (0x1a4c50) sets the category fades and plays `ref` when `play` is set, `keep` lets the track outlive
            // the scene, then it sets the music category's level to `level` over `ramp` seconds (0, 0: as it is). It has no
            // stop: track 0 plays nothing and the cue went on (Ruined Village scene 1.3). A stop (id 0) passes the level
            // MUSIC_STOP_LEVEL with the PC fade out as ramp; the runtime turns that into the engine's category stop with
            // that fade (drakan_overrides.cpp, sceneMusicStopHook), and `keep` leaves the silence after the scene.
            const id = p.getUint32(0, true);
            const stop = id === 0;
            const ref = stop ? 0 : lookup(opts.maps.musicMap, id);
            if (ref === undefined) return unmapped('music', id);
            const out = pcBytes(8, x.time, 28);
            const dv = view(out);
            dv.setUint32(6, ref >>> 0, true);
            dv.setUint32(10, stop ? 1 : 0, true);
            dv.setFloat32(14, p.getFloat32(8, true), true);
            dv.setFloat32(18, p.getFloat32(12, true), true);
            if (stop) {
                dv.setFloat32(22, MUSIC_STOP_LEVEL, true);
                dv.setFloat32(26, Math.max(0, p.getFloat32(12, true)), true);
            }
            dv.setUint32(30, 1, true);
            return out;
        }
        default:
            return drop(`type${x.type}`);
    }
}

/** Music category level of a converted music stop (no disc scene uses a negative level); see `convertAction`, case 8. */
export const MUSIC_STOP_LEVEL = -4096;

/** Message numbers that occur in the PAL disc's 202 sequences (journal ootf-sequences.md); others are passed through. */
export const KNOWN_PS2_MESSAGES: ReadonlySet<number> = new Set([
    0, 1259, 4096, 4097, 4098, 4133, 4139, 4162, 4257, 4258, 4259, 4263, 4264, 4308,
]);

/** Sequence-engine message numbers (same on PC and PS2 for the values that occur in both). */
export const SEQUENCE_MESSAGES = {
    on: 4097,
    off: 4098,
    triggered: 4103,
    playSequence: 4257,
    blowUp: 4259,
    lock: 4353,
    unlock: 4354,
} as const;

// ---------------------------------------------------------------------------------------------------------------
// Shipping and object parameters.

/** Mod-pack path of one new SSD entry: `new/<FILE>/<type hex>_<id>_<sub>.bin` (docs/reference/modding.md). */
export function ssdEntryPath(file: string, e: Pick<Ps2SsdEntry, 'type' | 'id' | 'sub'>): string {
    return `new/${file}/${e.type.toString(16).padStart(4, '0')}_${e.id}_${e.sub}.bin`;
}

/** Pack files for a conversion: `file` is the target container (`LEVEL1ON.SSD`), the stem the Stomp Player class resolves. */
export function ssdPackFiles(file: string, entries: readonly Ps2SsdEntry[]): Record<string, Uint8Array> {
    const out: Record<string, Uint8Array> = {};
    for (const e of entries) out[ssdEntryPath(file, e)] = e.data;
    return out;
}

/**
 * Rewrite a `Sequence List` (type 0x100b) or single sequence (0x0b) parameter value from PC refs to PS2 refs. Unmapped
 * elements are dropped from arrays and become 0 for scalars; `dropped` counts them.
 */
export function remapSequenceRefs(
    value: number | readonly number[],
    idMap: ReadonlyMap<number, number>,
    dropped?: { count: number },
): number | number[] {
    const one = (v: number): number | undefined => {
        const r = idMap.get(v >>> 0);
        if (r === undefined && dropped) dropped.count++;
        return r;
    };
    if (typeof value === 'number') return one(value) ?? 0;
    return value.map(one).filter((v): v is number => v !== undefined);
}

/**
 * Level objects that only a cut scene we do not convert would start. The Ruined Village Book's two Faders are actors of its
 * 250 s "backstory" sequence (a black fade-in at the start, a hold-until-trigger fade to black at the end); no Stomp Player of
 * the level plays that sequence, so the PS2 never starts the first and the second held the whole screen black from the load on.
 * Returns the ids from `candidates` (the level's model-less Faders) that are actors of an unplayed sequence and of no played
 * one. `sequences` pairs each PC sequence with a key (`<container>|<sequence id>`) that `played` may contain.
 */
export function unplayedSceneActors(
    sequences: readonly { key: string; seq: PcSequence }[],
    played: ReadonlySet<string>,
    candidates: ReadonlySet<number>,
): Set<number> {
    const unplayed = new Set<number>();
    const playedActors = new Set<number>();
    for (const { key, seq } of sequences)
        for (const a of seq.actors) {
            if (a.actorType !== 1 || !candidates.has(a.objectId)) continue;
            (played.has(key) ? playedActors : unplayed).add(a.objectId);
        }
    for (const id of playedActors) unplayed.delete(id);
    return unplayed;
}
