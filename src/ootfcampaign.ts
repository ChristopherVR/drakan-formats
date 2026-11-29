// Order of the Flame campaign layer: how the 23 PC levels link, in which order they play, what they are called in the PS2
// level list, and the rewrite of every level exit so the PS2 engine finds the converted levels.
// Evidence and call order: docs/journal/2026-10-31/ootf-campaign.md. Data from the user's install (counts only here):
//
//   * PC "Level Transition" objects (engine class 55, 19 objects) carry NO destination in the level: the destination is the
//     class default of field "Transition To..." (a path text such as `islands world\islands\islands.lvl`), one exit class
//     per destination ("Level Transition 4 to 5"). An object may override it (Ruined Village Book, Volcano, Ruined Village).
//   * PS2 exits (runtime class 0x10037) read the same field as an XDB string id of the class's own database (class default
//     5 = "Levels\Level 2 - Shadowmire\Level 2 - Shadowmire.lvl" in LEVEL1ON.XDB) and an object overrides it with a plain
//     dword = the id (LEVEL3NE, LEVEL4LD ... 12 such objects on the disc). The game opens `\Levels\<name>\<name>.lvl`
//     (LEVELLST.TXT title) and then looks in the new level for the exit whose own destination text is the old level's name
//     (world-model.md section 10). No such exit: the player falls.
//   * Level order = the string id in the level header (`<0x9000>Ruined Village` ... `<0x900b>Rift World`); the intro level has
//     none and plays first. Interface.odb names the flow: "Intro Level Filename" -> "First Level Filename".

import { cp1252Byte } from './xdb.ts';
import { encodeXdbString } from './xdbwrite.ts';
import {
    decodeFieldValue,
    fieldBase,
    fieldIsArray,
    fieldIsIndirect,
    FIELD_STRING,
    type ClassFieldDef,
} from './fields.ts';
import { mangleComponent } from './levellist.ts';
import {
    FLAG_SCALED,
    FLAG_VISIBLE,
    addObject,
    type LvlObject,
    type LvlObjectList,
    type LvlParam,
    type Vec3,
} from './lvl.ts';
import type { PcLevel } from './pc.ts';
import { layerHeightAt, terrainGroundBelow, type TerrainLayer } from './terrain.ts';
import { pcDependencyKey, pcLevelName, resolvePcPath } from './pc.ts';
import {
    OOTF_BOOK_LEVEL_ID,
    OOTF_FIRST_LEVEL_ID,
    OOTF_INTRO_PATH,
    asciiLevelTitle,
    ootfLevelKey,
} from './ootfsource.ts';

// ---------------------------------------------------------------- types

export interface CampaignOptions {
    /** Prefix of every level title in the PS2 level list (default `OotF`). */
    prefix?: string;
    /** PC path of the first level (default: the level named like `Intro` when there is one, else the lowest string id). */
    startPath?: string;
    /** PC path the intro hands over to (Interface.odb "First Level Filename"; default: the level named `Ruined Village`). */
    firstPath?: string;
    /** Offset added to the Rynn start for synthesized exits (world units; default none). */
    arrivalOffset?: readonly number[];
    /** Id of the first campaign string in the exit class's XDB (default 0x7000; raised above the XDB's largest id by the caller). */
    stringBase?: number;
}

export type ExitReason =
    | 'pc' // an exit object of the PC level
    | 'intro-next' // the intro level has no exit; Interface.odb sends it to the first level
    | 'arrival'; // the destination level has no exit back; one is added at its Rynn start so the arrival marker exists

export interface CampaignExit {
    reason: ExitReason;
    /** PC object id (0 for synthesized exits). */
    pcObjectId: number;
    pcClassName: string;
    pos: Vec3;
    rot: Vec3;
    scale: Vec3 | null;
    /** PC destination text as stored (`islands world\islands\islands.lvl`); '' when synthesized. */
    pcText: string;
    /** Destination level path (PC path as listed), or null when it names a level that is not part of this campaign. */
    destPath: string | null;
    destTitle: string | null;
    /** The exit is only meant for the player to come back by (`reason` arrival): no PC counterpart. */
    synthetic: boolean;
    /**
     * Cut-scene levels (the intro, the Ruined Village Book) have nobody to walk into the exit: a Timer fires it after this many
     * seconds (the length of the level's scenes). Unset for levels the player plays.
     */
    autoSeconds?: number;
    /**
     * PC "Maintain Player Position" of the exit (1: the player arrives at the same offset from the destination's marker as
     * she had from the exit object when the level changed; 0: on the marker). The exit is fired from a detector box that
     * can lie far from the exit object (Volcanic: 75000 units), so the PS2 class default (1) must not replace a PC 0.
     */
    maintainPosition?: number;
}

/** Longest level title the converter writes (the pipeline cuts other titles there too); the runtime takes 80. */
export const CAMPAIGN_TITLE_MAX = 60;

/**
 * Length of the three Intro sequences ("Intro 1", "Intro 2", "Intro 3": 14.51 + 10.24 + 16.39 s, the time of each one's last
 * message to the next scene or the Gui Trigger) plus a short margin. The rendered Intro shows the end of Intro 3 at 41.2 s of engine
 * time; the PC level ends there, with the Gui Trigger. A longer timer (it was 44 s) left the wide owl shot standing for 2.8 s
 * after the last scene, which reads as a freeze before the next level loads. "Intro 3" itself sends the exit this Timer's
 * message at its GUI trigger time (ootfpipeline.ts `guiEndScenes`), so a skipped Intro ends at once; the Timer is the fallback.
 */
export const INTRO_SECONDS = 41.4;
/** The Book's backstory scene plays unless OOTF_BOOK_SCENE=0 (then the level is a 28 s empty stop). */
const bookScene = (): boolean =>
    (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.['OOTF_BOOK_SCENE'] !==
    '0';
/** Length of the Book's narration sequence ("The Book", 25.7 s) plus a short margin (backstory off: OOTF_BOOK_SCENE=0). */
export const BOOK_SECONDS = 28;
/**
 * The Book with its backstory scene (the default): the scene takes the exit itself at its last action, 250.5 s of scene
 * time (ootfseq.ts `endMessages`). The level Timer is only a fallback for a scene that never runs, so it waits well past
 * that: a scene that starts late after a load (seen in play) used to lose to a Timer of 250.7 s, which took the exit
 * before the scene released Rynn, and she came back to Ruined Village held (journal 2026-11-13/ootf-book-skip-and-reload).
 */
export const BOOK_SCENE_SECONDS = 280;

export interface CampaignLevel {
    /** PC path as listed (`Mountain World/Ruined Village/Ruined Village.lvl`). */
    path: string;
    /** 0-based position in the campaign order. */
    index: number;
    world: string;
    /** PC header name without the `<0xNNNN>` prefix. */
    pcName: string;
    /** Dragon.rrc string id of the name (`<0x9000>`), or null. */
    nameStringId: number | null;
    /** Readable name used in the title. */
    displayName: string;
    /** LEVELLST title and folder: `OotF 03 - Grimstone Mines`. */
    title: string;
    /** 8.3 folder / file stem of the title (`OOTF03ES`). */
    mangled: string;
    /** Pack path of the LVL: `files/ENGLISH/LEVELS/<M>/<M>.LVL`. */
    packPath: string;
    /** The level the player enters through the exit at the end of the previous one. */
    role: 'start' | 'level' | 'side' | 'final';
    exits: CampaignExit[];
    /** Rynn start of the PC level (for synthesized exits), or null when it has none. */
    rynn: Vec3 | null;
    /** Levels whose dependency lists name this level's folder-less shared databases (World Common). */
    sharedDeps: string[];
}

export interface CampaignEdge {
    from: string;
    to: string;
    reason: ExitReason;
    objectId: number;
}

export interface CampaignPlan {
    levels: CampaignLevel[];
    edges: CampaignEdge[];
    /** Levels not reachable from the start through exits (should be empty). */
    unreachable: string[];
    /** Distinct destination titles in id order: the strings the exits need. */
    destinationTitles: string[];
    /** `destinationTitle -> string id` (assigned from `stringBase` in the order of `destinationTitles`). */
    stringIds: Map<string, number>;
    stringBase: number;
    shared: SharedDependency[];
    warnings: string[];
    byPath: Map<string, CampaignLevel>;
}

// ---------------------------------------------------------------- helpers

/** Compare level references: case-insensitive, one separator, `.lvl` kept. */
export function normalizeLevelRef(s: string): string {
    return s
        .trim()
        .replace(/\\/g, '/')
        .replace(/^\/+/, '')
        .replace(/^levels\//i, '')
        .toLowerCase();
}

/** The destination text the PS2 engine compares and loads: `Levels\<title>\<title>.lvl` (no leading backslash, like the disc). */
export const campaignDestinationText = (title: string): string => `Levels\\${title}\\${title}.lvl`;

const TRANSITION_FIELD = /^transition to\.\.\.$/i;

export function transitionFieldIndex(fields: readonly Pick<ClassFieldDef, 'name' | 'type'>[] | undefined): number {
    if (!fields) return -1;
    const i = fields.findIndex((f) => TRANSITION_FIELD.test(f.name.trim()));
    return i >= 0 && fieldBase(fields[i]!.type) === FIELD_STRING && !fieldIsArray(fields[i]!.type) ? i : -1;
}

interface PcExit {
    obj: LvlObject;
    className: string;
    text: string;
    /** "Maintain Player Position" (object parameter, else class default), or undefined when the class has no such field. */
    maintainPosition?: number;
}

const MAINTAIN_FIELD = /^maintain player position$/i;

/** Exits of a PC level: objects whose class has a "Transition To..." string field; an object override wins over the class default. */
export function pcExits(pc: PcLevel): PcExit[] {
    const out: PcExit[] = [];
    for (const o of pc.list.objects) {
        const cls = pc.classes.get(o.dbIndex)?.get(o.classId);
        const fi = transitionFieldIndex(cls?.fields);
        if (!cls || fi < 0) continue;
        let text = '';
        const dword = cls.data?.[fi];
        if (dword !== undefined) text = String(decodeFieldValue(cls.fields![fi]!.type, dword, cls.data!));
        const pi = o.params.findIndex((p) => TRANSITION_FIELD.test(p.name.trim()));
        if (pi >= 0) text = String(decodeFieldValue(o.params[pi]!.type, o.data[pi]!, o.data));
        const mi = cls.fields!.findIndex((f) => MAINTAIN_FIELD.test(f.name.trim()));
        let maintain: number | undefined;
        if (mi >= 0) {
            const mp = o.params.findIndex((p) => p.fieldIndex === mi);
            maintain = mp >= 0 ? o.data[mp]! : cls.data?.[mi];
        }
        // A class with the field but no destination (a scripted "Exit" object) is not a level exit.
        if (text.trim())
            out.push({
                obj: o,
                className: cls.name,
                text,
                ...(maintain === undefined ? {} : { maintainPosition: maintain }),
            });
    }
    return out;
}

/** Engine class of the player; the fallback when a localized install names its Rynn class differently. */
const RFL_PLAYER = 9;

function rynnStart(pc: PcLevel): Vec3 | null {
    const named = pc.list.objects.some(
        (o) => pc.classes.get(o.dbIndex)?.get(o.classId)?.name.trim().toLowerCase() === 'rynn',
    );
    for (const o of pc.list.objects) {
        const cls = pc.classes.get(o.dbIndex)?.get(o.classId);
        if (cls?.name.trim().toLowerCase() === 'rynn' || (cls && !named && cls.rflClass === RFL_PLAYER)) {
            // The converted level starts Rynn 400 units over the ground under the PC start (convert.ts); the arrival marker has to
            // match, or the respawned player hangs at the raw PC height (inside the rock or high in the sky) and the camera with her.
            const p: Vec3 = [...o.pos];
            const g = terrainGroundBelow(pc.terrain, p[0], p[2], p[1]);
            if (Number.isFinite(g)) p[1] = g + 400;
            return p;
        }
    }
    return null;
}

/** The PC intro's closing trigger: a detector object of the class "Stomp" (position grounded on the terrain), or null. */
function introEnd(pc: PcLevel | undefined): Vec3 | null {
    if (!pc) return null;
    for (const o of pc.list.objects) {
        const cls = pc.classes.get(o.dbIndex)?.get(o.classId);
        if (cls && /^stomp$/i.test(cls.name.trim())) {
            const p: Vec3 = [...o.pos];
            const g = terrainGroundBelow(pc.terrain, p[0], p[2], p[1] + 2000);
            if (Number.isFinite(g)) p[1] = g;
            return p;
        }
    }
    return null;
}

function nameStringId(h: PcLevel['header']): number | null {
    const m = /^<0x([0-9a-fA-F]+)>/.exec(h.name.text);
    return m ? parseInt(m[1]!, 16) : null;
}

function readable(name: string): string {
    // Localized names (`Grimstone-Höhlen`) become runtime-safe ASCII (`Grimstone-Hoehlen`); English names are unchanged.
    const t = asciiLevelTitle(name);
    return t === t.toLowerCase() ? t.replace(/\b[a-z]/g, (c) => c.toUpperCase()) : t;
}

// ---------------------------------------------------------------- shared dependencies

/**
 * A database the PC level lists (`..\Mountain World Common\Mountain World Common`). `kind`: `engine` = `Common\*` (System, FX,
 * Resources, NPCs ... : mapped onto the PS2 databases of the same role, never converted as a unit), `world` = used by two or
 * more levels of the campaign (convert once: the pipeline keeps one asset container and one id map for the whole pack, so
 * convert all levels in ONE `convertOotfLevels` call), `level` = the level's own.
 */
export interface SharedDependency {
    /** Resolved path without extension, lower case (`mountain world/mountain world common/mountain world common`). */
    key: string;
    kind: 'engine' | 'world' | 'level';
    /** Display name (last path component). */
    name: string;
    users: string[];
}

export function planSharedDependencies(levels: readonly PcLevel[]): SharedDependency[] {
    const byKey = new Map<string, SharedDependency>();
    for (const pc of levels) {
        const baseDir = pc.path.split('/').slice(0, -1).join('/');
        const seen = new Set<string>();
        for (const dep of pc.header.dependencies) {
            const key = resolvePcPath(baseDir, dep.path.text).toLowerCase();
            if (seen.has(key)) continue;
            seen.add(key);
            let s = byKey.get(key);
            if (!s) {
                s = { key, kind: 'level', name: pcDependencyKey(dep.path.text), users: [] };
                s.name = dep.path.text.split(/[\\/]/).filter(Boolean).pop() ?? s.name;
                byKey.set(key, s);
            }
            s.users.push(pc.path);
        }
    }
    for (const s of byKey.values()) {
        s.kind = s.key.startsWith('common/') ? 'engine' : s.users.length > 1 ? 'world' : 'level';
    }
    return [...byKey.values()].sort((a, b) => a.key.localeCompare(b.key));
}

// ---------------------------------------------------------------- the plan

/**
 * Plan the campaign of a set of PC levels (usually all 13 non-multiplayer levels): order, titles, exit graph, the exits
 * that must be added, the strings the exits need. Pure: nothing is written.
 */
export function planCampaign(levels: readonly PcLevel[], opt: CampaignOptions = {}): CampaignPlan {
    const warnings: string[] = [];
    const prefix = opt.prefix ?? 'OotF';
    const stringBase = opt.stringBase ?? 0x7000;
    const sorted = [...levels].sort((a, b) => {
        const ia = nameStringId(a.header) ?? -1;
        const ib = nameStringId(b.header) ?? -1;
        return ia - ib || a.path.localeCompare(b.path);
    });
    // Start: explicit, else a level called Intro (the retail intro is keyed by path: it has no name id), else the first.
    const startPath =
        opt.startPath ??
        sorted.find((l) => ootfLevelKey(l) === OOTF_INTRO_PATH)?.path ??
        sorted.find((l) => /intro/i.test(l.path) && !/book/i.test(l.path))?.path ??
        sorted[0]?.path;
    if (startPath) {
        const i = sorted.findIndex((l) => normalizeLevelRef(l.path) === normalizeLevelRef(startPath));
        if (i > 0) sorted.unshift(...sorted.splice(i, 1));
    }

    const pad = Math.max(2, String(sorted.length - 1).length);
    const out: CampaignLevel[] = [];
    const byPath = new Map<string, CampaignLevel>();
    const seenMangled = new Map<string, string>();
    sorted.forEach((pc, index) => {
        const pcName = pcLevelName(pc.header);
        const lead = `${prefix} ${String(index).padStart(pad, '0')} - `;
        // The title is the level's folder, its LEVELLST name and every exit's destination text, and the pipeline keeps at most
        // CAMPAIGN_TITLE_MAX characters of a level title: cut long (localized) names here so all of them agree.
        const displayName = (readable(pcName.replace(/\s+level$/i, '') || pcName) || `Level ${index}`)
            .slice(0, Math.max(1, CAMPAIGN_TITLE_MAX - lead.length))
            .trim();
        const title = `${lead}${displayName}`;
        const mangled = mangleComponent(title);
        const clash = seenMangled.get(mangled);
        if (clash) warnings.push(`"${title}" and "${clash}" both mangle to ${mangled}`);
        seenMangled.set(mangled, title);
        const lv: CampaignLevel = {
            path: pc.path,
            index,
            world: pc.path.split('/')[0] ?? '',
            pcName,
            nameStringId: nameStringId(pc.header),
            displayName,
            title,
            mangled,
            packPath: `files/ENGLISH/LEVELS/${mangled}/${mangled}.LVL`,
            role: index === 0 ? 'start' : 'level',
            exits: [],
            rynn: rynnStart(pc),
            sharedDeps: [],
        };
        out.push(lv);
        byPath.set(normalizeLevelRef(pc.path), lv);
    });
    const find = (ref: string): CampaignLevel | null => byPath.get(normalizeLevelRef(ref)) ?? null;

    // Real exits.
    const pcByPath = new Map(sorted.map((p) => [normalizeLevelRef(p.path), p]));
    for (const lv of out) {
        const pc = pcByPath.get(normalizeLevelRef(lv.path))!;
        for (const e of pcExits(pc)) {
            const dest = find(e.text);
            if (!dest)
                warnings.push(
                    `${lv.title}: exit ${e.obj.id} "${e.className}" leads to "${e.text}", which is not in the campaign`,
                );
            lv.exits.push({
                ...(lv.nameStringId === OOTF_BOOK_LEVEL_ID || /book/i.test(lv.pcName)
                    ? { autoSeconds: bookScene() ? BOOK_SCENE_SECONDS : BOOK_SECONDS }
                    : {}),
                reason: 'pc',
                pcObjectId: e.obj.id,
                pcClassName: e.className,
                pos: [...e.obj.pos],
                rot: [...e.obj.rot],
                scale: e.obj.scale ? [...e.obj.scale] : null,
                pcText: e.text,
                destPath: dest?.path ?? null,
                destTitle: dest?.title ?? null,
                synthetic: false,
                ...(e.maintainPosition === undefined ? {} : { maintainPosition: e.maintainPosition }),
            });
        }
    }

    // The intro has no exit of its own: Interface.odb hands over to the first level.
    const start = out[0];
    const first = opt.firstPath
        ? find(opt.firstPath)
        : (out.find((l) => l.nameStringId === OOTF_FIRST_LEVEL_ID) ??
          out.find((l) => /^ruined village$/i.test(l.pcName)) ??
          out[1] ??
          null);
    if (start && first && start !== first && !start.exits.some((e) => e.destPath)) {
        // Where the PC intro ends: the "Stomp" detector the player walks into (it plays the closing sequence). Without one the
        // hand-over sits at the Rynn start.
        const at = introEnd(pcByPath.get(normalizeLevelRef(start.path))) ?? start.rynn ?? [0, 0, 0];
        const hand = synth(start, first, 'intro-next', at, opt.arrivalOffset);
        hand.autoSeconds = INTRO_SECONDS;
        start.exits.push(hand);
    }

    // Arrival markers: every real edge A -> B needs an exit in B whose destination is A.
    for (const a of out) {
        for (const e of [...a.exits]) {
            if (!e.destPath || e.reason === 'arrival') continue;
            const b = byPath.get(normalizeLevelRef(e.destPath))!;
            if (
                b === a ||
                b.exits.some((x) => x.destPath && normalizeLevelRef(x.destPath) === normalizeLevelRef(a.path))
            )
                continue;
            const at = b.rynn ?? [0, 0, 0];
            b.exits.push(synth(b, a, 'arrival', at, opt.arrivalOffset));
        }
    }
    // An exit whose destination has no PC way back lands on that synthesized marker, the destination's Rynn start: there is no
    // exit there to keep the player's offset from, so "Maintain Player Position" is dropped. Kept, the offset from the exit
    // object put Rynn 76,000 units over the Rift Crystal start (the Islands exit lies at height 0, its detector box over the
    // bell tower); after the long fall she had no control and the world was no longer drawn
    // (docs/journal/2026-11-06/ootf-rift-mount-arrival.md).
    for (const a of out) {
        for (const e of a.exits) {
            if (e.reason !== 'pc' || !e.destPath || e.maintainPosition === undefined) continue;
            const b = byPath.get(normalizeLevelRef(e.destPath))!;
            const back = b.exits.filter(
                (x) => x.destPath && normalizeLevelRef(x.destPath) === normalizeLevelRef(a.path),
            );
            if (back.length && back.every((x) => x.reason === 'arrival')) e.maintainPosition = 0;
        }
    }

    // Edges, reachability, roles.
    const edges: CampaignEdge[] = [];
    for (const a of out) {
        for (const e of a.exits)
            if (e.destPath && !e.synthetic)
                edges.push({ from: a.path, to: e.destPath, reason: e.reason, objectId: e.pcObjectId });
        for (const e of a.exits)
            if (e.reason === 'intro-next') edges.push({ from: a.path, to: e.destPath!, reason: e.reason, objectId: 0 });
    }
    const reach = new Set<string>();
    const queue = out.length ? [out[0]!] : [];
    while (queue.length) {
        const l = queue.pop()!;
        if (reach.has(l.path)) continue;
        reach.add(l.path);
        for (const e of l.exits)
            if (e.destPath && e.reason !== 'arrival') queue.push(byPath.get(normalizeLevelRef(e.destPath))!);
    }
    const unreachable = out.filter((l) => !reach.has(l.path)).map((l) => l.path);
    for (const l of out) {
        if (l.index === 0) continue;
        const outgoing = l.exits.filter((e) => e.destPath && e.reason !== 'arrival');
        if (!outgoing.length) l.role = 'final';
    }
    for (const l of out) {
        // A level only entered from one level and leading straight back to it (the book, Alwarren): a side level.
        const incoming = edges.filter((e) => normalizeLevelRef(e.to) === normalizeLevelRef(l.path));
        const outgoing = l.exits.filter((e) => e.destPath && e.reason !== 'arrival');
        if (
            l.role === 'level' &&
            incoming.length === 1 &&
            outgoing.length === 1 &&
            normalizeLevelRef(outgoing[0]!.destPath!) === normalizeLevelRef(incoming[0]!.from)
        ) {
            l.role = 'side';
        }
    }

    const destinationTitles = [
        ...new Set(out.flatMap((l) => l.exits.map((e) => e.destTitle).filter((t): t is string => !!t))),
    ].sort();
    const stringIds = new Map(destinationTitles.map((t, i) => [t, stringBase + i]));
    const shared = planSharedDependencies(sorted);
    for (const s of shared) {
        if (s.kind !== 'world') continue;
        for (const u of s.users) byPath.get(normalizeLevelRef(u))?.sharedDeps.push(s.name);
    }
    for (const p of unreachable) warnings.push(`${p}: not reachable from the start through exits`);
    return { levels: out, edges, unreachable, destinationTitles, stringIds, stringBase, shared, warnings, byPath };
}

function synth(
    at: CampaignLevel,
    to: CampaignLevel,
    reason: ExitReason,
    pos: readonly number[],
    offset?: readonly number[],
): CampaignExit {
    const o = offset ?? [0, 0, 0];
    return {
        reason,
        pcObjectId: 0,
        pcClassName: 'Level Transition (added)',
        pos: [pos[0]! + (o[0] ?? 0), pos[1]! + (o[1] ?? 0), pos[2]! + (o[2] ?? 0)],
        rot: [0, 0, 0],
        scale: null,
        pcText: '',
        destPath: to.path,
        destTitle: to.title,
        synthetic: true,
    };
}

// ---------------------------------------------------------------- registrations

export interface CampaignRegistration {
    /** Mod manifest `levels = [...]`, in play order. */
    levels: string[];
    /** `LEVELLST.TXT` lines the runtime adds (informational; it rebuilds the list itself). */
    levelListLines: string[];
    /** `[title, mangled, packPath]` per level. */
    files: { title: string; mangled: string; packPath: string; path: string }[];
}

export function campaignRegistration(plan: CampaignPlan): CampaignRegistration {
    return {
        levels: plan.levels.map((l) => l.title),
        levelListLines: plan.levels.map((l) => `\\Levels\\${l.title}\\${l.title}.lvl`),
        files: plan.levels.map((l) => ({ title: l.title, mangled: l.mangled, packPath: l.packPath, path: l.path })),
    };
}

/** Title the converter should use for a PC level path (also the header name to write), or undefined. */
export const campaignTitle = (plan: CampaignPlan, pcPath: string): string | undefined =>
    plan.byPath.get(normalizeLevelRef(pcPath))?.title;

// ---------------------------------------------------------------- strings (the XDB side)

export interface CampaignEntryChange {
    file: string;
    type: number;
    id: number;
    sub: number;
    data: Uint8Array;
    isNew: boolean;
}

/** Characters of a title the game's font cannot show (it is Windows-1252 text); empty when fine. */
export function titleProblem(title: string): string {
    for (const ch of title) if (cp1252Byte(ch) < 0) return `'${ch}' is not Windows-1252`;
    return '';
}

/**
 * New XDB strings, one per destination: `new/<xdbFile>/0400_<id>_1.bin`. `xdbFile` is the XDB of the database that holds the
 * exit class the converted exits use (`LEVEL1ON.XDB` for classes of LEVEL1ON.ODB, i.e. the template's own level-common ODB).
 */
export function campaignExitStrings(plan: CampaignPlan, xdbFile: string, sub = 1): CampaignEntryChange[] {
    return plan.destinationTitles.map((title) => {
        const id = plan.stringIds.get(title)!;
        const bad = titleProblem(title);
        if (bad) throw new Error(`title "${title}": ${bad}`);
        return {
            file: xdbFile.toUpperCase(),
            type: 0x400,
            id,
            sub,
            data: encodeXdbString({ id, sub, text: [campaignDestinationText(title)] }),
            isNew: true,
        };
    });
}

// ---------------------------------------------------------------- rewriting the converted object list

export interface ExitField {
    fieldIndex: number;
    type: number;
    name: string;
}

export interface ApplyExitsContext {
    /** For an object of the converted list: its exit field when its class is an exit class, else null. */
    exitFieldOf(o: LvlObject): ExitField | null;
    /** Exit class used for added exits (`ps2ClassTables` entry whose engine class is 55; a "Level Transition from 1 to 2" class). */
    exitClass: {
        dbIndex: number;
        classId: number;
        field: ExitField;
        /** Its "Maintain Player Position" field and class default: PC values that differ are written on the exit. */
        maintain?: ExitField & { default: number };
    };
    /**
     * "Trigger Detector" class of the template (engine class 0x1003d). On PS2 nothing fires an exit by the player standing on it:
     * every exit of the disc is the link target of a detector box (docs/journal/2026-11-01/level-exit-walk-in.md), while a PC exit
     * is touched itself. When given, every real exit (`reason` pc) gets a detector box centred on it that links to the exit.
     */
    detectorClass?: { dbIndex: number; classId: number };
    /** Size of that box in cells of 2048 units (default 2 x 2 x 2), centre lifted by `detectorLift` units (default 700). */
    detectorSize?: Vec3;
    detectorLift?: number;
    /**
     * "Detect Which?" field of the detector class. With it every exit gets a second detector with the value 1 (Rynn on a mount): the
     * class default does not fire while Rynn rides Arokh (the Islands hub is flown), value 1 does not fire on foot.
     */
    mountDetector?: { fieldIndex: number; type: number; name: string };
    /** Parameter overrides for the added exit detectors (e.g. Detect Which?); other fields keep the class default. */
    detectorParams?: readonly { fieldIndex: number; type: number; name: string; value: number }[];
    /** "Timer" class of the template (engine class 0x1003e): exits with `autoSeconds` get one that fires them (Trigger Message 5, as on the disc). */
    timerClass?: { dbIndex: number; classId: number; fields: readonly Pick<ClassFieldDef, 'name' | 'type'>[] };
    /** Terrain of the PC level: lets exits that hang far from the walkable surface get boxes down to the real floor (see `exitBoxes`). */
    terrain?: readonly TerrainLayer[];
    /**
     * Fields (with class defaults) of a converted object's class when it is a trigger detector (engine class 61), else null.
     * With it an exit that the PC level fires from its own detector box gets its walk-in detectors on that box instead of on
     * the exit object (see `levelExitTriggers`).
     */
    detectorFieldsOf?(
        o: LvlObject,
    ): { fields: readonly Pick<ClassFieldDef, 'name' | 'type'>[]; defaults: (i: number) => number } | null;
}

/**
 * Message an exit detector sends: ON (1), what every exit detector on the disc sends (Surdana's 9 Trigger Detectors,
 * Shadowmire, Inquisitor's Lair ...) and what the PC level's own exit detectors send (their class default). The exit's
 * touch handler (`0x361440`) queues the level change on ON only; message 5 arrives as another event that only sets a
 * state bit, so a detector sending 5 never opens the save prompt (docs/journal/2026-11-06/ootf-progression.md).
 */
export const EXIT_DETECTOR_MESSAGE = 1;

/** Exit detectors must send ON explicitly, regardless of which template database supplied the class (defaults differ). */
export function exitDetectorParams(
    fields: readonly Pick<ClassFieldDef, 'name' | 'type'>[],
    which = 0,
): { fieldIndex: number; type: number; name: string; value: number }[] {
    const values = new Map([
        ['task', 6],
        ['trigger message', EXIT_DETECTOR_MESSAGE],
        ['detect which?', which],
    ]);
    return fields.flatMap((field, fieldIndex) => {
        const value = values.get(field.name.trim().toLowerCase());
        return value === undefined ? [] : [{ fieldIndex, type: field.type, name: field.name, value }];
    });
}

/**
 * Every PC exit is fired by a detector box of its own level (Wartok's "Creature Detector" at the mine mouth, the Islands detector
 * over the rift 77000 above the exit object, Volcanic's mount-only detector that the Runeblade's timer enables), not by touching
 * the exit object. The converted PC detector keeps working for Rynn on foot (it sends ON, its class default), but its "Both" does
 * not take the exit for Rynn on Arokh on PS2 (only "Rynn On Mount" does, see ootf-campaign-walkthrough.md). So each such
 * detector (`converted` id, linking to `exit`) gets copies on the same box (position, rotation, scale, every parameter, so
 * Initial State and Detect Only Once stay) that send ON to the exit only: one for Rynn on foot and one for Rynn on a mount, or
 * just the one its PC "Detect Which?" names. Whatever enables or disables the PC detector links to the copies too. Returns the
 * number of copies (0: the exit has no PC detector; the caller then boxes the exit object itself).
 */
export function levelExitTriggers(
    list: LvlObjectList,
    converted: ReadonlySet<number>,
    exit: LvlObject,
    fieldsOf: NonNullable<ApplyExitsContext['detectorFieldsOf']>,
): number {
    let n = 0;
    const pcDetectors = list.objects.filter(
        (o) => converted.has(o.id) && o.id !== exit.id && o.links.includes(exit.id) && fieldsOf(o),
    );
    for (const d of pcDetectors) {
        const info = fieldsOf(d)!;
        const fi = (name: string) => info.fields.findIndex((f) => f.name.trim().toLowerCase() === name);
        const iWhich = fi('detect which?');
        const iMsg = fi('trigger message');
        if (iMsg < 0) continue;
        const value = (i: number) => {
            const pi = d.params.findIndex((p) => p.fieldIndex === i);
            return pi >= 0 ? d.data[pi]! : info.defaults(i);
        };
        const which = iWhich >= 0 ? value(iWhich) : 2;
        const field = (i: number): ExitField => ({
            fieldIndex: i,
            type: info.fields[i]!.type,
            name: info.fields[i]!.name,
        });
        for (const w of which === 0 || which === 1 ? [which] : [0, 1]) {
            const { object: copy } = addObject(list, {
                classId: d.classId,
                dbIndex: d.dbIndex,
                pos: d.pos,
                rot: d.rot,
                templateId: d.id,
            });
            setPlainParam(copy, field(iMsg), EXIT_DETECTOR_MESSAGE);
            if (iWhich >= 0) setPlainParam(copy, field(iWhich), w);
            copy.links = [exit.id];
            for (const s of list.objects) if (s !== copy && s.links.includes(d.id)) s.links.push(copy.id);
            n++;
        }
    }
    return n;
}

/** One detector box for an exit: centre height and height in cells of 2048 units (the x / z size stays the configured one). */
export interface ExitBox {
    cy: number;
    sizeY: number;
}

/** An exit this far (or less) above the floor under it is reached by a box that spans floor to exit. */
export const EXIT_SPAN_MAX = 16000;
const EXIT_NEAR = 1500;

/**
 * Detector boxes for an exit at height `y` over (x, z). The PC exit is touched where it hangs, but many sit above (a doorway
 * layer 10000 over the floor in the Succubus Lair, 42000 in Volcanic) or below the surface a walker can stand on (Islands: the
 * exit at height 0 lies 77000 under the island), so the default box centred 700 over the exit is never entered. Cases:
 *   * exit within `EXIT_NEAR` of the floor, or no terrain under it: one default box at `y + lift` (unchanged behaviour);
 *   * exit up to `EXIT_SPAN_MAX` above the floor: a box spanning floor to `y` plus a default box at `floor + lift`;
 *   * exit higher: a default box at every walkable surface (floor / in-between layers) in the 60000 below it, plus a box that
 *     spans from the lowest of them up to `y`;
 *   * exit under the surface: boxes over the nearest surface (default one plus a tall one for a flier).
 */
export function exitBoxes(
    terrain: readonly TerrainLayer[] | undefined,
    x: number,
    z: number,
    y: number,
    lift: number,
    sizeY: number,
): ExitBox[] {
    const plain = (cy: number): ExitBox => ({ cy, sizeY });
    if (!terrain?.length) return [plain(y + lift)];
    const floor = terrainGroundBelow(terrain, x, z, y);
    if (Number.isNaN(floor)) return [plain(y + lift)];
    const gap = y - floor;
    const span = (lo: number, hi: number): ExitBox => ({ cy: (lo + hi) / 2, sizeY: (hi - lo) / 2048 });
    if (gap >= -EXIT_NEAR && gap <= EXIT_NEAR) return [plain(y + lift)];
    if (gap < 0) return [plain(floor + lift), span(floor, floor + 6144)];
    if (gap <= EXIT_SPAN_MAX) return [span(floor, y + 1024), plain(floor + lift)];
    const surfaces: number[] = [];
    for (const L of terrain) {
        if (L.type === 1) continue;
        const h = layerHeightAt(L, x, z);
        if (!Number.isNaN(h) && h <= y + 600 && h >= y - 60000) surfaces.push(h);
    }
    const lowest = Math.min(floor, ...surfaces);
    const out: ExitBox[] = [span(lowest, y + 1024)];
    for (const h of [...new Set(surfaces.map((v) => Math.round(v)))].sort((a, b) => a - b)) out.push(plain(h + lift));
    return out;
}

export interface ApplyExitsResult {
    /** Existing converted exits whose destination was set. */
    rewritten: number;
    /** Exits added (synthesized, or PC exits whose class was dropped by the converter). */
    added: number;
    /** PC exits whose destination is not in the campaign (left as converted). */
    external: number;
    /** Trigger detectors added in front of exits. */
    detectors: number;
    /** Timers added for cut-scene levels. */
    timers: number;
    /** Object ids of the exits those Timers fire (the Intro hand-over, the Book's exit). */
    timedExits: number[];
    warnings: string[];
}

/**
 * Point a PS2 object's destination field at XDB string `id`: the field becomes a plain dword (length 0, offset = id), exactly
 * the form of the 12 overrides on the disc. Other parameters, including strings and arrays, are kept.
 */
export function setExitDestinationId(o: LvlObject, field: ExitField, id: number): void {
    setPlainParam(o, field, id);
}

/** Set (or add) parameter `field` of `o` to the plain dword `value`; other parameters, strings and arrays included, are kept. */
export function setPlainParam(o: LvlObject, field: ExitField, value: number): void {
    const old = o.params
        .map((p, i) => ({ p, dword: o.data[i]!, i }))
        .filter((x) => x.p.fieldIndex !== field.fieldIndex);
    const items: { p: LvlParam; dword: number; words: number[] | null }[] = old.map((x) => {
        const indirect = fieldIsIndirect(x.p.type);
        const len = x.dword >>> 16;
        const off = x.dword & 0xffff;
        return { p: x.p, dword: x.dword, words: indirect && len > 0 ? o.data.slice(off, off + len) : null };
    });
    const nameRaw = new Uint8Array(field.name.length + 1 + ((field.name.length + 1) % 2));
    for (let i = 0; i < field.name.length; i++) nameRaw[i] = field.name.charCodeAt(i) & 0xff;
    items.push({
        p: { fieldIndex: field.fieldIndex, type: field.type, name: field.name, nameRaw },
        dword: value >>> 0,
        words: null,
    });
    items.sort((a, b) => a.p.fieldIndex - b.p.fieldIndex);
    const n = items.length;
    const data: number[] = new Array<number>(n).fill(0);
    const extra: number[] = [];
    items.forEach((it, k) => {
        if (it.words) {
            data[k] = ((it.words.length << 16) | (n + extra.length)) >>> 0;
            extra.push(...it.words);
        } else data[k] = it.dword;
    });
    o.params = items.map((it) => it.p);
    o.data = [...data, ...extra];
}

/** Give a freshly added object (no parameters yet) these plain one-dword parameters. */
export function setScalarParams(
    o: LvlObject,
    set: readonly { fieldIndex: number; type: number; name: string; value: number }[],
): void {
    const sorted = [...set].sort((a, b) => a.fieldIndex - b.fieldIndex);
    o.params = sorted.map((p) => {
        const nameRaw = new Uint8Array(p.name.length + 1 + ((p.name.length + 1) % 2));
        for (let i = 0; i < p.name.length; i++) nameRaw[i] = p.name.charCodeAt(i) & 0xff;
        return { fieldIndex: p.fieldIndex, type: p.type, name: p.name, nameRaw };
    });
    o.data = sorted.map((p) => p.value >>> 0);
}

/**
 * Rewrite the exits of one converted level. `list` is the PS2 object list `convertPcLevel` produced (ids = PC ids; the
 * first occurrence of a duplicate keeps its id). Real exits get the destination string id of their destination level; exits
 * whose PC class was dropped, and the synthesized exits (intro hand-over, arrival markers), are added with the exit class.
 */
export function applyCampaignExits(
    list: LvlObjectList,
    level: CampaignLevel,
    plan: CampaignPlan,
    ctx: ApplyExitsContext,
): ApplyExitsResult {
    const res: ApplyExitsResult = {
        rewritten: 0,
        added: 0,
        external: 0,
        detectors: 0,
        timers: 0,
        timedExits: [],
        warnings: [],
    };
    const converted = new Set(list.objects.map((o) => o.id)); // objects added below take ids above every PC id and must not be mistaken for one
    for (const e of level.exits) {
        if (!e.destTitle) {
            res.external++;
            continue;
        }
        const id = plan.stringIds.get(e.destTitle)!;
        const existing =
            !e.synthetic && converted.has(e.pcObjectId) ? list.objects.find((o) => o.id === e.pcObjectId) : undefined;
        const field = existing ? ctx.exitFieldOf(existing) : null;
        let exitObj: LvlObject | undefined;
        if (existing && field) {
            setExitDestinationId(existing, field, id);
            res.rewritten++;
            exitObj = existing;
        } else {
            const tpl = list.objects.find(
                (o) => o.classId === ctx.exitClass.classId && o.dbIndex === ctx.exitClass.dbIndex,
            );
            const { object } = addObject(list, {
                classId: ctx.exitClass.classId,
                dbIndex: ctx.exitClass.dbIndex,
                pos: e.pos,
                rot: e.rot,
                ...(tpl ? { templateId: tpl.id } : {}),
            });
            if (e.scale) {
                object.flags |= FLAG_SCALED;
                object.scale = [...e.scale];
            }
            // A fresh body must not inherit the template exit's destination override.
            setExitDestinationId(object, ctx.exitClass.field, id);
            if (existing) {
                // The converted object is of a synthesized class that is no exit on PS2 (a second exit at the same spot would leave an
                // inert twin with no destination). Keep its id (detectors / plates link to it), position and scale; make it the exit.
                existing.classId = object.classId;
                existing.dbIndex = object.dbIndex;
                existing.params = object.params;
                existing.data = object.data;
                list.objects.splice(list.objects.indexOf(object), 1);
                res.rewritten++;
                res.warnings.push(
                    `${level.title}: object ${existing.id} is not an exit class on PS2; replaced it with the exit class`,
                );
                exitObj = existing;
            } else {
                res.added++;
                exitObj = object;
            }
        }
        const mf = ctx.exitClass.maintain;
        if (exitObj && mf && e.maintainPosition !== undefined && e.maintainPosition !== mf.default)
            setPlainParam(exitObj, mf, e.maintainPosition);
        const levelTriggers =
            exitObj && e.reason === 'pc' && ctx.detectorFieldsOf
                ? levelExitTriggers(list, converted, exitObj, ctx.detectorFieldsOf)
                : 0;
        res.detectors += levelTriggers;
        if (ctx.detectorClass && exitObj && !levelTriggers && (e.reason === 'pc' || e.reason === 'intro-next')) {
            // Centred on the exit's own height: the terrain function picks other layers under many exits (the real floor is the exit
            // height, 6000 to 10000 above the layer it finds); a box stretched down to that layer was not touched by a walker standing in it.
            const size: Vec3 = [...(ctx.detectorSize ?? [2, 2, 2])] as Vec3;
            const boxes = exitBoxes(
                ctx.terrain,
                exitObj.pos[0],
                exitObj.pos[2],
                exitObj.pos[1],
                ctx.detectorLift ?? 700,
                size[1],
            );
            for (const box of boxes) {
                const pos: Vec3 = [exitObj.pos[0], box.cy, exitObj.pos[2]];
                const sc: Vec3 = [size[0], box.sizeY, size[2]];
                const { object: det } = addObject(list, {
                    classId: ctx.detectorClass.classId,
                    dbIndex: ctx.detectorClass.dbIndex,
                    pos,
                    rot: [0, 0, 0],
                });
                // `addObject` copies the body of the first object of the class in the list: in levels that have converted PC detectors
                // that carried their parameters over (Trigger Message 0, Detect Only Once, Task ...) and the exit never got its message.
                det.flags = FLAG_VISIBLE | FLAG_SCALED;
                det.initialEvents = 1;
                det.radius = null;
                det.scale = sc;
                setScalarParams(det, ctx.detectorParams ?? []);
                det.links = [exitObj.id];
                res.detectors++;
                if (ctx.mountDetector) {
                    const { object: md } = addObject(list, {
                        classId: ctx.detectorClass.classId,
                        dbIndex: ctx.detectorClass.dbIndex,
                        pos,
                        rot: [0, 0, 0],
                    });
                    md.flags = FLAG_VISIBLE | FLAG_SCALED;
                    md.initialEvents = 1;
                    md.radius = null;
                    md.scale = [...sc];
                    const mountParams = new Map((ctx.detectorParams ?? []).map((p) => [p.fieldIndex, p]));
                    mountParams.set(ctx.mountDetector.fieldIndex, { ...ctx.mountDetector, value: 1 });
                    setScalarParams(md, [...mountParams.values()]);
                    md.links = [exitObj.id];
                    res.detectors++;
                }
            }
        }
        if (ctx.timerClass && exitObj && e.autoSeconds) {
            const fi = (name: string): number =>
                ctx.timerClass!.fields.findIndex((f) => f.name.trim().toLowerCase() === name);
            const iTime = fi('time until trigger');
            const iMsg = fi('trigger message');
            const iMode = fi('start mode'); // 0 = start at once (the class default 1 waits for a message: the Intro timer never ran)
            if (iTime < 0 || iMsg < 0)
                res.warnings.push(`${level.title}: the Timer class lacks Time Until Trigger / Trigger Message`);
            else {
                const { object: tm } = addObject(list, {
                    classId: ctx.timerClass.classId,
                    dbIndex: ctx.timerClass.dbIndex,
                    pos: [exitObj.pos[0], exitObj.pos[1], exitObj.pos[2]],
                    rot: [0, 0, 0],
                });
                const f32 = new DataView(new ArrayBuffer(4));
                f32.setFloat32(0, e.autoSeconds);
                setScalarParams(tm, [
                    {
                        fieldIndex: iTime,
                        type: ctx.timerClass.fields[iTime]!.type,
                        name: ctx.timerClass.fields[iTime]!.name,
                        value: f32.getUint32(0),
                    },
                    {
                        fieldIndex: iMsg,
                        type: ctx.timerClass.fields[iMsg]!.type,
                        name: ctx.timerClass.fields[iMsg]!.name,
                        value: 5,
                    },
                    ...(iMode >= 0
                        ? [
                              {
                                  fieldIndex: iMode,
                                  type: ctx.timerClass.fields[iMode]!.type,
                                  name: ctx.timerClass.fields[iMode]!.name,
                                  value: 0,
                              },
                          ]
                        : []),
                ]);
                tm.links = [exitObj.id];
                res.timers++;
                res.timedExits.push(exitObj.id);
            }
        }
    }
    return res;
}
