import { strToU8 } from 'fflate';
import { pcTerrainCellRef } from './convert.ts';
import { type ModelTextureRef, ModelError, MOD_BOUNDS, MOD_CHARACTER } from './model.ts';
import {
    type Skeleton,
    type PcAnim,
    type Ps2Anim,
    parseSkeleton,
    parsePcAnim,
    parsePs2Anim,
    pcAnimSoundRef,
    ps2AnimFlags,
    writePs2Anim,
    withPs2AnimFlags,
    writePs2Skeleton,
} from './ootfanim.ts';
import { convertCreatureAssets } from './ootfcreature.ts';
import { offsetModelFaces, separateBackToBackFaces, type FaceOffset } from './ootfcoincident.ts';
import { remapSkeletonVertices, withDisplayList } from './ootfdisplaylist.ts';
import { sealPatches } from './ootfseal.ts';
import { buildDbText, parseDbText } from './ootfcontainer.ts';
import {
    type NeutralModel,
    buildPs2Mod,
    writePs2ModelRecords,
    synthesizeBounds,
    discSpriteCard,
    sphereHierarchyCount,
    rebuildObbHierarchy,
    remapObbPolygons,
    parsePcModel,
    pcToNeutral,
    type PcModel,
    type PcToPs2Options,
} from './ootfmodel.ts';
import {
    PC_TEX_NEXT_FRAME,
    type Ps2TextureOptions,
    type RgbaImage,
    buildPs2Txd,
    encodePs2Texture,
    isSkip,
    parsePcTextureInfo,
    readPcTexture,
    upgradeIndexedSquareTexture,
} from './ootftex.ts';
import { type PcFileSource, type PcLevel, resolvePcPath } from './pc.ts';
import { SrscReader } from './srsc.ts';
import { TXD_ENTRY_TYPE, decodeTxd } from './txd.ts';
import {
    type RefineMode,
    appendTextures,
    boxOf,
    combineDrawing,
    fitVertices,
    readVertexRecord,
    palmMesh,
    refineMesh,
    tintImage,
} from './ootfdiscmodel.ts';
import { lightBeamMesh, smoothSubdivide } from './ootfpropremake.ts';
import { palmCrownMesh } from './ootfpalm.ts';
import { type Ps2SubstituteTexture, substituteMismatch } from './ootfps2tex.ts';
import {
    type JawRig,
    type SkinUpgradeRow,
    skinUpgradeFor,
    upgradeSkin,
    vertexWeights,
    withJawTrack,
    withVertexWeights,
} from './ootfskinupgrade.ts';
import { type AuthoredModel, authoredPoses, fitAuthored } from './ootfauthored.ts';

/**
 * Packaging of converted Order of the Flame assets for a mod pack: one PS2 MOD + TXD + DB for a converted level (or for
 * a shared "OotF Common" container when one builder serves several levels). Everything the models need is copied into
 * the same TXD, so converted models reference textures with `db 0` and the `.DB` needs no dependencies.
 *
 * Flow (all async work first, lookups are synchronous so they fit `ConvertOptions.mapTexture`):
 *   const b = new OotfAssetBuilder(src);
 *   await b.prepareLevelTextures(pc);              // terrain textures of the level
 *   await b.registerOwner('Common/NPC/NPCs');      // the .db of every ODB whose classes name models
 *   await b.addModel('Common/NPC/NPCs', 1234);     // or: await b.addModelRef(owner, pcDb, pcId)
 *   convertPcLevel(pc, { ..., mapTexture: b.mapTexture });
 *   const files = b.build('files/ENGLISH/LEVELS/LEVEL9AP', 'LEVEL9AP');
 * Skinned (0x0208) models: LOD 0 only (the PC weights of a LOD are numbered inside that LOD; cap vertices are dropped), converted
 * to the PS2 vertex layout with the strip display list 0x0211, the skeleton is written as 0x0208 (no 0x0207) and the model's
 * animations are converted to PS2 clips under new ids of the host ADB (`animEntries`, `mapAnimRef`).
 * Trees (model name matching `displayList`) get a 0x0211 too: without it the tree class draws nothing.
 */

export interface AssetBuilderOptions {
    texture?: Ps2TextureOptions;
    model?: Pick<PcToPs2Options, 'keepQuads' | 'flatToSmooth' | 'flipNormals'>;
    /** Flag polygons of textures with transparency as double sided (default true). */
    doubleSidedAlpha?: boolean;
    /** Group name inside the MOD (default "OotF"). */
    group?: string;
    /** First model id / texture id handed out (defaults 2 and 1); use ids past a host container's maxima. */
    firstModelId?: number;
    firstTextureId?: number;
    /** First animation id handed out to converted creature clips (default 100; RESOURES.ADB uses 1..65). */
    firstAnimId?: number;
    /** Static models whose name matches get a regenerated 0x0211 (default trees). */
    displayList?: RegExp;
    /** Convert skinned models (default true); false skips them like before. */
    skinned?: boolean;
    /**
     * Characters refined at convert time (ootfskinupgrade.ts): the row for a PC skinned model name, or null to convert it as
     * it is. Default `skinUpgradeFor` (the table there); `() => null` turns the upgrade off.
     */
    skinUpgrade?: (pcModelName: string) => Pick<SkinUpgradeRow, 'smooth' | 'jaw'> | null;
    /**
     * Authored replacement meshes (ootfauthored.ts): the one for a PC skinned model name, or null. A replaced model is not
     * subdivided; its skin upgrade row still adds the jaw.
     */
    authored?: (pcModelName: string) => AuthoredModel | null;
    /** Drakan 2 disc textures copied in place of OotF ones, by lower-case `container#id` (ootfps2tex.ts). */
    ps2Textures?: ReadonlyMap<string, Ps2SubstituteTexture>;
}

export interface AssetReport {
    models: { converted: number; triangles: number; polygonsDropped: number; flatToSmooth: number };
    textures: { converted: number; bytes: number; byBpp: Record<string, number>; lossy: number };
    /** `container#id` -> why there is no PS2 counterpart. */
    skipped: Map<string, string>;
    /** OotF `container#id` -> the Drakan 2 texture used instead (`ps2Textures`), or why the OotF one was kept. */
    ps2Textures?: Map<string, { ps2: string; used: boolean; reason?: string }>;
    /** Skinned models converted, with the number of clips written and skipped. */
    creatures: { key: string; id: number; joints: number; groups: number; anims: number; animsSkipped: number }[];
    /** Skinned models refined at convert time (ootfskinupgrade.ts): triangles after the upgrade, jaw added. */
    upgraded: { key: string; name: string; triangles: number; jaw: boolean }[];
    /** Characters drawn with an authored mesh (ootfauthored.ts). */
    authored: { key: string; name: string; label: string; triangles: number; vertices: number; dropped: number }[];
    warnings: string[];
}

export interface BuiltAssets {
    /** Files by path: `<dir>/<STEM>.MOD`, `.TXD`, `.DB`. */
    files: Record<string, Uint8Array>;
    report: AssetReport;
}

const lower = (s: string): string => s.toLowerCase();

/**
 * Draw distance of a converted character model. PS2 NPCs use 35000 units. The Rift World heads rise from the portal in
 * the middle of the boss chamber, and Arokh sees them from 40000 units away across it. With 35000 they faded out and
 * disappeared about 30000 units from the portal. Dragons and gryphons on the disc use 110000.
 */
export function characterDrawDistance(modelName: string): number {
    return modelName.trim().toLowerCase() === 'drevil(h)' ? 110000 : 35000;
}
/** The Soul Crystal scene's ghost and animated glow textures use graded alpha. */
const PRESERVE_SKIN_ALPHA = new Set([
    'common/npc/npcs#5274',
    'common/npc/npcs#5275',
    'common/npc/npcs#5277',
    'common/npc/npcs#5278',
    'common/npc/npcs#5279',
    'common/npc/npcs#5280',
    'islands world/alwarren/alwarren#5684',
]);
const MOD_DISPLAY_LIST = 0x0211;
const MOD_NAME_RECORD = 0x0200;
const MOD_VERTICES_RECORD = 0x0203;
/** Upgraded characters stay under this many vertices (the disc's biggest skinned humans have about 2,200). */
const DL_MAX_SKIN_VERTICES = 4000;
/** Texture list db of an authored model's own textures (no PC container uses it). */
const AUTHORED_TEXTURE_DB = 0xfffe;

/** A Drakan 2 model read from the disc for `OotfAssetBuilder.useDiscModel`. */
export interface DiscModelSource {
    /** Every record of the model (0x0200, 0x0203, 0x0204, 0x0207, 0x0211), bodies as on the disc. */
    records: { type: number; data: Uint8Array }[];
    /** The model in neutral form (as read from the disc). */
    model: NeutralModel;
    /** Per 0x0200 texture list entry: the texture's record bodies (first frame, then its frames), or null when not found. */
    textures: ({ ref: string; frames: Uint8Array[]; hasAlpha: boolean } | null)[];
}
const DEFAULT_DISPLAY_LIST = /tree|birch/i;

/**
 * PC cage models (Cage01wPerson2, Cage02Empty, Cage02wPerson ...: hanging cages, some with a prisoner). The PC collides
 * them through a sphere or boxes listing the bar polygons; on the PS2 Rynn walks through a sphere and pushes 100 to 150
 * units past thin listed bars, into the cage. They get one solid box (no polygon list), the disc's own form for props.
 */
const SOLID_BOX_MODEL = /^cage\d/i;

/** One solid OBB over the polygons' vertices (display-list pad vertices left out); the disc's one-shape, no-polygon form. */
function solidBoxBounds(model: NeutralModel): Uint8Array {
    const used = [...new Set(model.polygons.flatMap((p) => p.indices))];
    return synthesizeBounds(
        Float32Array.from(used.flatMap((v) => [0, 1, 2].map((k) => model.positions[v * 3 + k]!))),
        0,
    );
}

/** How far the box of a pressure plate reaches over its highest polygon beyond the plate's sink distance (world units). */
export const PLATE_BOX_HEADROOM = 96;

/**
 * Bounds of a pressure plate (ootfpush.ts): one OBB that lists every polygon and reaches `headroom` model units over the
 * tile. The engine tests an actor against an object only when their boxes overlap (0x1242d8), then against the listed
 * polygons. A flat PC tile has a box of no height; a block pushed onto the plate rests on the floor's terrain layer and does
 * not follow the tile down, so the box must still reach the block's base when the plate is at the bottom: the sink distance
 * plus `PLATE_BOX_HEADROOM`. The disc's own plate stands 130 units inside its box. Rynn stands on the listed polygons.
 */
function plateBounds(model: NeutralModel, headroom: number): Uint8Array {
    const used = [...new Set(model.polygons.flatMap((p) => p.indices))];
    const pts = used.flatMap((v) => [0, 1, 2].map((k) => model.positions[v * 3 + k]!));
    let top = -Infinity;
    for (let i = 1; i < pts.length; i += 3) top = Math.max(top, pts[i]!);
    if (pts.length) pts.push(pts[0]!, top + headroom, pts[2]!);
    return synthesizeBounds(Float32Array.from(pts), model.polygons.length);
}

/**
 * Bounds that collide only with the polygons lying wholly at or below model height `maxY` (one box around them): the roots
 * at the foot of a felled tree (ootftree.ts), whose flares stand higher than the PS2 Rynn steps, so she can walk over the
 * low roots onto the fallen trunk as the PC level means. With no such polygon the model does not collide at all.
 */
/** How far a felled trunk's branch may rise over the trunk top and still collide (world units). */
export const TRUNK_MARGIN = 100;

export function lowCollisionBounds(model: NeutralModel, maxY: number): Uint8Array {
    const keep: number[] = [];
    const pts: number[] = [];
    model.polygons.forEach((p, i) => {
        if (!p.indices.every((v) => model.positions[v * 3 + 1]! <= maxY)) return;
        keep.push(i);
        for (const v of p.indices)
            pts.push(model.positions[v * 3]!, model.positions[v * 3 + 1]!, model.positions[v * 3 + 2]!);
    });
    const out = synthesizeBounds(Float32Array.from(pts.length ? pts : [0, 0, 0]), keep.length);
    const dv = new DataView(out.buffer, out.byteOffset, out.byteLength);
    const at = out.length - keep.length * 2;
    keep.forEach((pi, k) => dv.setUint16(at + k * 2, pi, true));
    return out;
}

/**
 * Bounds of a felled tree's model (ootftree.ts) that collide with its trunk and leave out what stands above the trunk's
 * walk surface once fallen: branches and leaf cards whose highest point rises more than `margin` (model units) over the
 * trunk top at their height. `up` is the model axis that points up after the fall (0 = x, 2 = z) and `sign` its direction.
 * The trunk is the polygons spanning at least a quarter of the model's height and slender across (the trunk staves); the
 * trunk top at a height is the highest of them there. Polygons wholly below the staves' foot (the butt end) are left out
 * too. Everything is still drawn; only the collision changes.
 */
export function trunkCollisionBounds(model: NeutralModel, up: 0 | 2, sign: 1 | -1, margin: number): Uint8Array {
    const P = model.positions;
    let top = -Infinity;
    for (let i = 1; i < P.length; i += 3) top = Math.max(top, P[i]!);
    const span = (p: NeutralModel['polygons'][number]): [number, number] => {
        const ys = p.indices.map((v) => P[v * 3 + 1]!);
        return [Math.min(...ys), Math.max(...ys)];
    };
    const upOf = (v: number): number => sign * P[v * 3 + up]!;
    // A stave runs a quarter of the height or more and is slender across (branches and leaf cards spread wide).
    const staves = model.polygons.filter((p) => {
        const [a, b] = span(p);
        const across = (k: number): number => {
            const vs = p.indices.map((v) => P[v * 3 + k]!);
            return Math.max(...vs) - Math.min(...vs);
        };
        return b - a >= top / 4 && Math.max(across(0), across(2)) <= 0.45 * (b - a);
    });
    const trunkTop = (y: number): number => {
        let t = -Infinity;
        for (const p of staves) {
            const [a, b] = span(p);
            if (y >= a && y <= b) for (const v of p.indices) t = Math.max(t, upOf(v));
        }
        return t;
    };
    const keep: number[] = [];
    const pts: number[] = [];
    // The butt end below where the staves begin (root flare and cut face) is left out as well: Rynn stepped from it onto
    // the staves and stuck on the seam (round 7, runs tr2 and sw2), and the staves alone reach the foot.
    const staveFoot = staves.reduce((m, p) => Math.min(m, span(p)[0]), Infinity);
    model.polygons.forEach((p, i) => {
        const [a, b] = span(p);
        if (Number.isFinite(staveFoot) && b <= staveFoot + 0.04 * top) return;
        const surface = Math.max(trunkTop(a), trunkTop((a + b) / 2), trunkTop(b));
        const high = Math.max(...p.indices.map(upOf));
        if (Number.isFinite(surface) && high > surface + margin) return;
        keep.push(i);
        for (const v of p.indices) pts.push(P[v * 3]!, P[v * 3 + 1]!, P[v * 3 + 2]!);
    });
    const out = synthesizeBounds(Float32Array.from(pts.length ? pts : [0, 0, 0]), keep.length);
    const dv = new DataView(out.buffer, out.byteOffset, out.byteLength);
    const at = out.length - keep.length * 2;
    keep.forEach((pi, k) => dv.setUint16(at + k * 2, pi, true));
    return out;
}

/**
 * The sphere bounds of a push block (ootfpush.ts) with their lowest sphere moved `depth` model units down, or null when the
 * bounds are no sphere hierarchy. The PS2 Rigid Body rests on terrain and does not follow a plate that sinks under it; its
 * own contact query (0x459a30) must still find the sunk tile, or the plate is free to rise again under the block.
 */
export function sinkLowestSphere(bounds: Uint8Array, depth: number): Uint8Array | null {
    const n = sphereHierarchyCount(bounds);
    if (!n) return null;
    const out = bounds.slice();
    const dv = new DataView(out.buffer, out.byteOffset, out.byteLength);
    const at = (i: number): number => 76 + n * 4 + i * 16;
    let low = 0;
    for (let i = 1; i < n; i++) if (dv.getFloat32(at(i) + 4, true) < dv.getFloat32(at(low) + 4, true)) low = i;
    dv.setFloat32(at(low) + 4, dv.getFloat32(at(low) + 4, true) - depth, true);
    return out;
}

/** Rebuild polygon-index-dependent bounds, retaining the source's conservative sphere/box and excluding pad vertices. */
function rigidDisplayList(model: NeutralModel): ReturnType<typeof withDisplayList> {
    const dl = withDisplayList(model);
    if (SOLID_BOX_MODEL.test(model.name)) {
        dl.model.bounds = solidBoxBounds(dl.model);
        return dl;
    }
    const original = model.bounds ?? synthesizeBounds(model.positions, model.polygons.length);
    // Sphere hierarchies refer only to shapes, so vertex/polygon remapping cannot invalidate them.
    // In particular, native rigid weapons reject an OBB replacement and delete the item on attack.
    if (sphereHierarchyCount(original) !== null) {
        dl.model.bounds = original;
        return dl;
    }
    // An OBB hierarchy keeps its shapes (a hollow model, e.g. a tunnel shell, must stay hollow) and its polygon lists, which
    // `model.bounds` already names in `model.polygons` (pcToNeutral): they follow the display list's polygon order. A PC list
    // names every polygon crossing its box (a bar can be in several) and uses boxes without polygons as solid blocks; giving
    // each polygon only to the box holding its centre (rebuildObbHierarchy) dropped 74,147 list entries from 303 campaign props
    // and collapsed 83 hierarchies of blocker boxes into one box.
    if (model.bounds) {
        const into: number[][] = model.polygons.map(() => []);
        dl.layout.polygonSource.forEach((src, i) => into[src]?.push(i));
        const mapped = remapObbPolygons(original, into);
        if (mapped) {
            dl.model.bounds = mapped;
            return dl;
        }
    }
    // Otherwise only the leaf polygon lists are rebuilt for the new polygons (each to the leaf holding its centre).
    const kept = rebuildObbHierarchy(original, dl.model.positions, dl.model.polygons);
    if (kept) {
        dl.model.bounds = kept;
        return dl;
    }
    const bounds = synthesizeBounds(model.positions, dl.model.polygons.length);
    if (original.length >= 72) bounds.set(original.subarray(0, 72));
    dl.model.bounds = bounds;
    return dl;
}

export class OotfAssetBuilder {
    readonly report: AssetReport = {
        models: { converted: 0, triangles: 0, polygonsDropped: 0, flatToSmooth: 0 },
        textures: { converted: 0, bytes: 0, byBpp: {}, lossy: 0 },
        skipped: new Map(),
        creatures: [],
        upgraded: [],
        authored: [],
        warnings: [],
    };
    private readonly containers = new Map<string, SrscReader | null>();
    private readonly dbs = new Map<string, Map<number, string> | null>();
    /** `container#id` (lower case) -> new PS2 texture id. */
    private readonly texIds = new Map<string, number>();
    /** Whether the mesh needs the texture's cutout edges or two-sided faces. */
    private readonly texAlpha = new Map<number, boolean>();
    /** Skinned models whose upgraded mesh did not fit the display list: converted as they are. */
    private readonly noUpgrade = new Set<string>();
    /** Jaw rigs of upgraded models, by `container#id` (`jawRigOf`). */
    private readonly jaws = new Map<string, JawRig>();
    /** Texture (base id) -> the models that use it; `'level'` marks the terrain's. Lets `pruneSkinned` drop what only dropped models used. */
    private readonly texUse = new Map<number, Set<string>>();
    /** Texture base id -> number of animation frames (ids base .. base + n - 1). */
    private readonly texFrames = new Map<number, number>();
    private readonly texBodies: { id: number; body: Uint8Array }[] = [];
    /** Drakan 2 texture ref (lower case) -> the id its copy got (`useSubstitute`). */
    private readonly ps2TexIds = new Map<string, number>();
    private readonly modelIds = new Map<string, number>();
    /** `container#id` (lower case) -> PC polygon indices left out of that model (`dropPolygonsOf`). */
    private readonly polygonDrops = new Map<string, ReadonlySet<number>>();
    /** Model key -> offset (model units) taken off every vertex (a flame's embers kept where its object moved from). */
    private readonly modelShifts = new Map<string, readonly [number, number, number]>();
    private readonly seamOffsets = new Map<string, ReadonlyMap<number, FaceOffset>>();
    /** Model key -> vertex positions (model units) of the Drakan 2 drawing that replaced it (`useDiscModel`, after the fit). */
    private readonly discDrawn = new Map<string, Float32Array>();
    /** Models that get the bounds of a pressure plate, with the box's headroom in model units (`requirePlateBox`). */
    private readonly plateBoxKeys = new Map<string, number>();
    /** Models whose lowest bounding sphere is moved down by that many model units (`requireSunkSphere`). */
    private readonly sunkSphereKeys = new Map<string, number>();
    /** Model key -> highest model y (lu) whose polygons still collide (`lowCollisionBounds`). */
    private readonly lowCollisionKeys = new Map<string, number>();
    /** Model key -> the up axis after a fall (`trunkCollisionBounds`). */
    private readonly trunkCollisionKeys = new Map<string, { up: 0 | 2; sign: 1 | -1 }>();
    private readonly models: {
        id: number;
        model: NeutralModel;
        records?: { type: number; data: Uint8Array }[];
        /** Skinned: the model's clips in `anims`. */
        clips?: number[];
        key: string;
        /** A Drakan 2 model copied from the disc (`useDiscModel`): its records and textures stay the disc's. */
        disc?: true;
    }[] = [];
    /** Converted creature clips for the host ADB. */
    private readonly anims: { id: number; info: Uint8Array; data: Uint8Array }[] = [];
    /** `container#id` -> (PC animation id -> new id). */
    private readonly animMaps = new Map<string, Map<number, number>>();
    private nextAnim: number;
    private nextTex: number;
    private nextModel: number;

    readonly src: PcFileSource;
    readonly options: AssetBuilderOptions;
    constructor(src: PcFileSource, options: AssetBuilderOptions = {}) {
        this.src = src;
        this.options = options;
        this.nextTex = options.firstTextureId ?? 1;
        this.nextModel = options.firstModelId ?? 2;
        this.nextAnim = options.firstAnimId ?? 100;
    }

    private async open(base: string, ext: string): Promise<SrscReader | null> {
        const path = `${base}.${ext}`;
        const key = lower(path);
        if (this.containers.has(key)) return this.containers.get(key)!;
        const bytes = await this.src.read(path);
        const r = bytes ? await SrscReader.fromBytes(bytes) : null;
        this.containers.set(key, r);
        return r;
    }

    /** Load `<owner>.db` (the dependency list that resolves `db` indices of references owned by that container). */
    async registerOwner(owner: string): Promise<void> {
        const key = lower(owner);
        if (this.dbs.has(key)) return;
        const bytes = await this.src.read(`${owner}.db`);
        this.dbs.set(key, bytes ? parseDbText(new TextDecoder('latin1').decode(bytes)) : null);
    }

    /** Container base path (no extension) that `db` names for references owned by `owner`; 0 = the owner itself. */
    resolveContainer(owner: string, db: number): string | null {
        if (db === 0) return owner;
        const deps = this.dbs.get(lower(owner));
        const rel = deps?.get(db);
        if (!rel) return null;
        const dir = owner.split('/').slice(0, -1).join('/');
        return resolvePcPath(dir, rel);
    }

    /** Resolve a clip ref from the class's database and return its sound in the clip's database frame. */
    async pcClipSound(owner: string, clip: number): Promise<{ owner: string; ref: number } | null> {
        const container = this.resolveContainer(owner, clip >>> 16);
        if (!container) return null;
        const adb = await this.open(container, 'adb');
        const entry = adb?.find(0x0501, clip & 0xffff);
        if (!adb || !entry) return null;
        const ref = pcAnimSoundRef(await adb.readRaw(entry));
        if (!ref) return null;
        await this.registerOwner(container);
        return { owner: container, ref };
    }

    // -------------------------------------------------------------------------------------------- textures

    private useTexture(id: number, user: string): void {
        const s = this.texUse.get(id) ?? this.texUse.set(id, new Set()).get(id)!;
        s.add(user);
    }

    /**
     * Add a picture that is not from the PC data (an authored model's own texture, by `key`) as an 8 bpp square texture,
     * like the textures of converted characters. Returns the new PS2 id, the same one for the same key.
     */
    addImageTexture(key: string, image: RgbaImage): number | null {
        const known = this.texIds.get(key);
        if (known !== undefined) return known;
        if (this.nextTex > 0xffff) return null;
        const t = encodePs2Texture(image, {
            fps: 10,
            ...this.options.texture,
            mode: 'indexed' as const,
            square: true,
            hardAlpha: true,
        });
        const nid = this.nextTex++;
        this.texBodies.push({ id: nid, body: t.body });
        this.texAlpha.set(nid, t.hasAlpha);
        this.texIds.set(key, nid);
        this.texFrames.set(nid, 1);
        this.report.textures.converted++;
        this.report.textures.bytes += t.body.length;
        this.report.textures.byBpp[t.bpp] = (this.report.textures.byBpp[t.bpp] ?? 0) + 1;
        if (t.lossy) this.report.textures.lossy++;
        return nid;
    }

    /** Convert PC texture `id` of `<container>.txd` (and the frames that follow it). Returns the new PS2 id or null. */
    async addTexture(container: string, id: number, indexed = false): Promise<number | null> {
        // Textures of skinned models are written 8 bpp (`indexed`): see the journal, 32 bpp textures do not draw on creature classes.
        // Graded alpha is cut at 50 % (`hardAlpha`): a blended texture does not write depth, so the layered feather polygons of the
        // Intro owl (inner wing / chest cards) painted over the chest in strip order. `OOTF_SKIN_SOFT_ALPHA=1` keeps the blend (test aid).
        // They are also written square: a non-square texture (Scavenger 256x128) makes the creature body vanish (shadow only); the disc's are all square.
        const sfx = indexed ? ':i' : '';
        const owner = lower(container);
        const sourceKey = `${owner}#${id}`;
        const key = sourceKey + sfx;
        const preserveAlpha = indexed && PRESERVE_SKIN_ALPHA.has(sourceKey);
        const known = this.texIds.get(key);
        if (known !== undefined) return known;
        if (this.texIds.has(key)) return null;
        const txd = await this.open(container, 'txd');
        if (!txd) {
            this.skip(key, `${container}.txd not found`);
            return null;
        }
        const sub = this.options.ps2Textures?.get(`${lower(container)}#${id}`);
        if (sub) {
            const used = await this.useSubstitute(txd, container, id, sfx, sub, indexed);
            if (used !== null) return used;
        }
        const first = await readPcTexture(txd, id);
        if (isSkip(first)) {
            this.skip(key, first.reason);
            return null;
        }
        // Animation frames follow with consecutive ids and the "next frame" flag.
        const frames = [first];
        for (let n = id + 1; frames.length < 64; n++) {
            const e = txd.find(0x40, n);
            if (!e) break;
            const f = await readPcTexture(txd, n);
            if (isSkip(f) || !(f.info.flags & PC_TEX_NEXT_FRAME)) break;
            frames.push(f);
        }
        if (this.nextTex + frames.length - 1 > 0xffff) {
            this.skip(key, 'texture id space exhausted');
            return null;
        }
        const base = this.nextTex;
        frames.forEach((f, i) => {
            const t = encodePs2Texture(f.image, {
                fps: f.info.fps || 10,
                ...this.options.texture,
                ...(indexed
                    ? {
                          mode: 'indexed' as const,
                          square: true,
                          hardAlpha: !preserveAlpha && process.env.OOTF_SKIN_SOFT_ALPHA !== '1',
                      }
                    : {}),
            });
            if (i > 0) t.body[37] = t.body[37]! | PC_TEX_NEXT_FRAME;
            const nid = base + i;
            this.texBodies.push({ id: nid, body: t.body });
            // Mesh cutout handling follows the alpha threshold even for these blended materials.
            const geometryAlpha = preserveAlpha
                ? f.image.rgba.some((byte, offset) => offset % 4 === 3 && byte < 128)
                : t.hasAlpha;
            this.texAlpha.set(nid, geometryAlpha);
            this.texIds.set(`${owner}#${f.id}${sfx}`, nid);
            this.report.textures.converted++;
            this.report.textures.bytes += t.body.length;
            this.report.textures.byBpp[t.bpp] = (this.report.textures.byBpp[t.bpp] ?? 0) + 1;
            if (t.lossy) this.report.textures.lossy++;
        });
        this.nextTex += frames.length;
        this.texFrames.set(base, frames.length);
        return base;
    }

    /**
     * Copy the Drakan 2 texture `sub` (and its frames) in place of OotF texture `id` of `container`: the record is the disc's,
     * byte for byte, so the game and the Drakan 2 HD pack see the disc texture. Null (OotF texture kept) when it does not fit.
     */
    private async useSubstitute(
        txd: SrscReader,
        container: string,
        id: number,
        sfx: string,
        sub: Ps2SubstituteTexture,
        indexed: boolean,
    ): Promise<number | null> {
        const log = (this.report.ps2Textures ??= new Map());
        const ootf = `${container}#${id}`;
        const e = txd.find(TXD_ENTRY_TYPE, id);
        let why: string | null = e ? null : 'no such OotF texture';
        if (e) {
            try {
                const info = parsePcTextureInfo(await txd.readRaw(e));
                why = substituteMismatch(sub, info.width, info.height, indexed);
            } catch (x) {
                why = x instanceof Error ? x.message : String(x);
            }
        }
        const shared = this.ps2TexIds.get(sub.row.ps2.toLowerCase());
        if (why === null && shared === undefined && this.nextTex + sub.frames.length - 1 > 0xffff)
            why = 'texture id space exhausted';
        if (why !== null) {
            log.set(ootf, { ps2: sub.row.ps2, used: false, reason: why });
            return null;
        }
        log.set(ootf, { ps2: sub.row.ps2, used: true });
        if (shared !== undefined) {
            // Several OotF textures map to one disc texture (pine trunk and log bark): one copy.
            this.texIds.set(`${lower(container)}#${id}${sfx}`, shared);
            return shared;
        }
        const base = this.nextTex;
        sub.frames.forEach((body, i) => {
            this.texBodies.push({ id: base + i, body });
            this.texAlpha.set(base + i, sub.hasAlpha);
            this.report.textures.converted++;
            this.report.textures.bytes += body.length;
            this.report.textures.byBpp[sub.bpp] = (this.report.textures.byBpp[sub.bpp] ?? 0) + 1;
        });
        this.texIds.set(`${lower(container)}#${id}${sfx}`, base);
        this.nextTex += sub.frames.length;
        this.texFrames.set(base, sub.frames.length);
        this.ps2TexIds.set(sub.row.ps2.toLowerCase(), base);
        return base;
    }

    /** Add every texture a level's terrain uses, so `mapTexture` can answer synchronously. */
    async prepareLevelTextures(pc: PcLevel): Promise<void> {
        const refs = new Set<number>();
        for (const layer of pc.terrain) {
            for (let c = 0; c < layer.cellTexLeft.length; c++) {
                const ref = pcTerrainCellRef(layer, c);
                if (ref < 0xfffffffe) refs.add(ref);
            }
        }
        for (const r of refs) {
            const c = this.levelContainer(r >>> 16, pc);
            const t = c ? await this.addTexture(c, r & 0xffff) : null;
            if (t !== null) this.useTexture(t, 'level');
        }
    }

    private levelContainer(db: number, pc: PcLevel): string | null {
        const lvlBase = pc.path.replace(/\.lvl$/i, '');
        if (db === 0) return lvlBase;
        const dep = pc.header.dependencies.find((d) => d.dbIndex === db);
        if (!dep) return null;
        return resolvePcPath(pc.path.split('/').slice(0, -1).join('/'), dep.path.text);
    }

    /** `ConvertOptions.mapTexture` compatible: terrain ref (`id | db << 16`, level dependency table) -> PS2 ref (db 0). */
    mapTexture = (pcRef: number, pc: PcLevel): number | null => {
        const c = this.levelContainer(pcRef >>> 16, pc);
        if (!c) return null;
        return this.texIds.get(`${lower(c)}#${pcRef & 0xffff}`) ?? null;
    };

    // ------------------------------------------------------------------------------------------------ models

    private skip(key: string, why: string): void {
        this.report.skipped.set(key, why);
    }

    /** Convert PC model `id` of `<container>.mod` with its textures. Returns the new PS2 model id or null. */
    async addModel(container: string, id: number, requireDisplayList = false): Promise<number | null> {
        const key = `${lower(container)}#${id}`;
        const known = this.modelIds.get(key);
        if (known !== undefined) {
            if (requireDisplayList) this.requireDisplayList(known);
            return known;
        }
        if (this.report.skipped.has(`model ${key}`)) return null;
        const fail = (why: string): null => {
            this.skip(`model ${key}`, why);
            return null;
        };
        const mod = await this.open(container, 'mod');
        if (!mod) return fail(`${container}.mod not found`);
        await this.registerOwner(container);
        let pc;
        try {
            pc = await parsePcModel(mod, id);
        } catch (e) {
            return fail(e instanceof ModelError ? e.message : String(e));
        }
        if (!pc) return fail('no such model');
        const shift = this.modelShifts.get(key);
        if (shift && !pc.character)
            // the bounds are rebuilt from the moved vertices
            pc = { ...pc, positions: pc.positions.map((v, i) => v - shift[i % 3]!), bounds: null };
        if (this.nextModel > 0xffff) return fail('model id space exhausted');
        if (pc.character && this.options.skinned === false) return fail('skinned model (conversion off)');
        let skin: { sk: Skeleton; positions: Float32Array; sphereVerts: Float32Array } | null = null;
        if (pc.character) {
            try {
                const sk = parseSkeleton(await mod.readRaw(mod.find(MOD_CHARACTER, id)!), 'pc');
                const L = sk.lods[0];
                if (!L || sk.joints.length === 0) return fail('skinned model without LOD or joints');
                // Weights, polygon indices and sphere vertices of a LOD count from that LOD's first vertex.
                const positions = pc.positions.slice(L.firstVertex * 3, (L.firstVertex + L.vertexCount) * 3);
                // PC bounding spheres name their centre by a vertex numbered from the LOD's first vertex, and those vertices sit
                // AFTER the LOD's own vertices (Scavenger: 165..174 of 180), so the sphere centres need the unsliced list.
                skin = { sk, positions, sphereVerts: pc.positions.slice(L.firstVertex * 3) };
                pc = { ...pc, positions, polygons: skinnedLodPolygons(pc.polygons, sk) };
            } catch (e) {
                return fail(`skeleton: ${e instanceof Error ? e.message : String(e)}`);
            }
        }
        const map = new Map<string, ModelTextureRef | null>();
        const opaqueTextures = new Map<number, number>();
        const used = new Set(pc.polygons.map((p) => p.texture));
        for (const [ti, t] of pc.textures.entries()) {
            if (pc.polygons.length && !used.has(ti)) continue;
            const tc = this.resolveContainer(container, t.db);
            const nid = tc ? await this.addTexture(tc, t.id, !!skin) : null;
            if (nid !== null) this.useTexture(nid, key);
            map.set(`${t.db}/${t.id}`, nid === null ? null : { id: nid, db: 0 });
            if (!skin && nid !== null && this.texAlpha.get(nid) === false) opaqueTextures.set(ti, nid);
        }
        let jaw: JawRig | null = null;
        let pcJoints = skin?.sk.joints.length ?? 0;
        // Alpha cards (hair fringes) stay flat: their list entries are the PC textures whose converted copy has alpha.
        const keep = new Set<number>();
        pc.textures.forEach((t, ti) => {
            const r = map.get(`${t.db}/${t.id}`);
            if (r && this.texAlpha.get(r.id)) keep.add(ti);
        });
        const authored = skin && !this.noUpgrade.has(key) ? (this.options.authored?.(pc.name) ?? null) : null;
        let upgrade = skin && !this.noUpgrade.has(key) ? (this.options.skinUpgrade ?? skinUpgradeFor)(pc.name) : null;
        if (skin && authored) {
            try {
                // the model's own clips, sampled: the transferred weights are fitted to follow the PC surface through them
                const clips = (await this.loadClips(container, skin.sk, key, true)).pcAnims;
                const fit = fitAuthored(
                    authored,
                    {
                        positions: skin.positions,
                        polygons: pc.polygons,
                        weights: vertexWeights(skin.sk, skin.positions.length / 3),
                    },
                    skin.sk,
                    keep,
                    pc.textures.length,
                    { poses: authoredPoses(skin.sk, [...clips.values()]) },
                );
                const nv = fit.positions.length / 3;
                if (nv > DL_MAX_SKIN_VERTICES) throw new Error(`${nv} vertices`);
                if (!fit.polygons.length) throw new Error('no triangle found a PC texture');
                // The model's own textures (original art) follow the PC texture list as entries of a reserved db.
                const own: ModelTextureRef[] = [];
                for (const [k, file] of fit.images.entries()) {
                    const image = authored.images?.[file];
                    if (!image) throw new Error(`texture ${file} was not loaded`);
                    const nid = this.addImageTexture(`authored:${file}`, image);
                    if (nid === null) throw new Error(`texture ${file} could not be added`);
                    this.useTexture(nid, key);
                    map.set(`${AUTHORED_TEXTURE_DB}/${k}`, { id: nid, db: 0 });
                    own.push({ db: AUTHORED_TEXTURE_DB, id: k });
                }
                pc = {
                    ...pc,
                    positions: fit.positions,
                    polygons: fit.polygons,
                    textures: [...pc.textures, ...own],
                };
                skin = { ...skin, sk: withVertexWeights(skin.sk, fit.weights), positions: fit.positions };
                upgrade = upgrade?.jaw ? { smooth: false, jaw: true } : null;
                this.report.authored.push({
                    key,
                    name: pc.name,
                    label: authored.label,
                    triangles: fit.polygons.length,
                    vertices: nv,
                    dropped: fit.dropped,
                });
            } catch (e) {
                this.report.warnings.push(
                    `model ${key}: authored mesh skipped (${e instanceof Error ? e.message : String(e)})`,
                );
            }
        }
        if (skin && upgrade) {
            try {
                const u = upgradeSkin(
                    { positions: skin.positions, polygons: pc.polygons, skeleton: skin.sk },
                    upgrade,
                    keep,
                );
                if (u.positions.length / 3 > DL_MAX_SKIN_VERTICES)
                    throw new Error(`${u.positions.length / 3} vertices`);
                pc = { ...pc, positions: u.positions, polygons: u.polygons };
                skin = { ...skin, sk: u.skeleton, positions: u.positions };
                jaw = u.jaw;
                pcJoints = u.pcJoints;
                this.report.upgraded.push({ key, name: pc.name, triangles: u.polygons.length, jaw: !!u.jaw });
            } catch (e) {
                this.report.warnings.push(
                    `model ${key}: upgrade skipped (${e instanceof Error ? e.message : String(e)})`,
                );
            }
        }
        const droppedFaces = skin ? undefined : this.polygonDrops.get(key);
        if (!skin) {
            const seam = this.seamOffsets.get(key);
            if (seam) {
                const offsets = new Map<number, FaceOffset>();
                for (const [i, offset] of seam)
                    if (!droppedFaces?.has(i) && opaqueTextures.has(pc.polygons[i]!.texture)) offsets.set(i, offset);
                pc = offsetModelFaces(pc, offsets);
            }
            pc = separateBackToBackFaces(pc, opaqueTextures, droppedFaces);
        }
        const { model, stats } = pcToNeutral(pc, {
            ...this.options.model,
            dropPolygons: droppedFaces,
            mapTexture: (r) => map.get(`${r.db}/${r.id}`) ?? null,
            doubleSided: (this.options.doubleSidedAlpha ?? true) ? (r) => this.texAlpha.get(r.id) === true : undefined,
            textureFrames: (r) => (r.db === 0 ? (this.texFrames.get(r.id) ?? 1) : 1),
        });
        if (model.polygons.length === 0 && pc.polygons.length > 0) return fail('no polygon left (textures missing)');
        if (model.positions.length / 3 > 0xffff) return fail('too many vertices');
        let out = model;
        let records: { type: number; data: Uint8Array }[] | undefined;
        if (skin) {
            const sk = skin.sk;
            const L = sk.lods[0]!;
            const nv = model.positions.length / 3;
            const per: { j: number; w: number }[][] = Array.from({ length: nv }, () => []);
            sk.joints.forEach((j, ji) => {
                for (const w of j.weights[0] ?? []) if (w.vertex < nv) per[w.vertex]!.push({ j: ji, w: w.weight });
            });
            const vertexJoints = per.map((l) => l.sort((a, b) => b.w - a.w).map((x) => x.j));
            let dl;
            try {
                dl = withDisplayList(model, { vertexJoints: (v) => vertexJoints[v] ?? [] });
            } catch (e) {
                if ((upgrade || authored) && !this.noUpgrade.has(key)) {
                    // The refined or authored mesh does not fit the display list: convert the PC mesh as it is.
                    this.noUpgrade.add(key);
                    this.report.upgraded = this.report.upgraded.filter((u) => u.key !== key);
                    this.report.authored = this.report.authored.filter((u) => u.key !== key);
                    this.report.warnings.push(`model ${key}: upgrade dropped (display list: ${String(e)})`);
                    return this.addModel(container, id, requireDisplayList);
                }
                return fail(`display list: ${e instanceof Error ? e.message : String(e)}`);
            }
            const anims = await this.convertClips(container, sk, key, jaw ?? undefined, pcJoints);
            const base: Skeleton = {
                ...sk,
                lodNames: [],
                lods: [{ ...L, firstVertex: 0, firstPoly: 0, vertexCount: nv }],
                joints: sk.joints.map((j) => ({ ...j, weights: [(j.weights[0] ?? []).filter((w) => w.vertex < nv)] })),
                channels: sk.channels.map((c) => ({ ...c, caps: [] })),
                spheresPerLod: [sk.spheresPerLod[0] ?? []],
                animIds: anims.ids,
            };
            const remapped = remapSkeletonVertices(base, dl.layout.source, dl.model.polygons.length);
            // Channel 0 (the whole body, joint 0) lists the polygon range of every LOD as a cap {0, 0, firstPoly, polyCount, 0} on the disc
            // (Scavenger 5055: 1693 + 223, troll 4418: 1229 + 606 + 302). All 154 disc skeletons have them; the converter used to drop them.
            const ps2sk: Skeleton = {
                ...remapped,
                channels: remapped.channels.map((c, i) =>
                    i === 0
                        ? {
                              ...c,
                              caps: remapped.lods.map((l) => ({
                                  values: [0, 0, l.firstPoly, l.polyCount, 0] as [
                                      number,
                                      number,
                                      number,
                                      number,
                                      number,
                                  ],
                                  weights: [],
                              })),
                          }
                        : c,
                ),
            };
            // PS2 character models carry shading 0x20002, a distance of 35000 and a second word of 1 (troll 4418, Scavenger 5055);
            // the PC conversion wrote shading 2 / no distance. Matching the disc did NOT make creature classes draw the body (see the journal).
            out = {
                ...dl.model,
                shading: dl.model.shading | 0x20000,
                distance: dl.model.distance ?? characterDrawDistance(pc.name),
                reserved: 1,
            };
            records = [
                ...writePs2ModelRecords(out).filter((r) => r.type !== MOD_BOUNDS),
                { type: MOD_CHARACTER, data: writePs2Skeleton(ps2sk, skin.sphereVerts, Infinity) },
                { type: MOD_DISPLAY_LIST, data: dl.record },
            ];
            this.report.creatures.push({
                key,
                id: 0,
                joints: sk.joints.length,
                groups: dl.layout.groups,
                anims: anims.ids.length,
                animsSkipped: anims.skipped,
            });
        } else if (
            // Geometry-only helper models (e.g. current volumes) have bounds but no triangles to submit.
            (requireDisplayList && model.polygons.length > 0) ||
            (this.options.displayList ?? DEFAULT_DISPLAY_LIST).test(pc.name)
        ) {
            try {
                // Preserve the established tree path; only newly required rigid representations need this upgrade.
                const dl =
                    requireDisplayList && !(this.options.displayList ?? DEFAULT_DISPLAY_LIST).test(pc.name)
                        ? rigidDisplayList(model)
                        : withDisplayList(model);
                out = dl.model;
                records = [...writePs2ModelRecords(out), { type: MOD_DISPLAY_LIST, data: dl.record }];
            } catch (e) {
                if (requireDisplayList)
                    return fail(`required display list: ${e instanceof Error ? e.message : String(e)}`);
                this.report.warnings.push(
                    `model ${key}: display list failed (${e instanceof Error ? e.message : String(e)})`,
                );
            }
        }
        if (!skin && this.plateBoxKeys.has(key)) {
            out = { ...out, bounds: plateBounds(out, this.plateBoxKeys.get(key)!) };
            if (records)
                records = [...writePs2ModelRecords(out), ...records.filter((r) => r.type === MOD_DISPLAY_LIST)];
        }
        if (!skin && this.trunkCollisionKeys.has(key)) {
            const t = this.trunkCollisionKeys.get(key)!;
            out = { ...out, bounds: trunkCollisionBounds(out, t.up, t.sign, TRUNK_MARGIN / 2048) };
            if (records)
                records = [...writePs2ModelRecords(out), ...records.filter((r) => r.type === MOD_DISPLAY_LIST)];
        }
        if (!skin && this.lowCollisionKeys.has(key)) {
            out = { ...out, bounds: lowCollisionBounds(out, this.lowCollisionKeys.get(key)!) };
            if (records)
                records = [...writePs2ModelRecords(out), ...records.filter((r) => r.type === MOD_DISPLAY_LIST)];
        }
        const sunk =
            !skin && out.bounds && this.sunkSphereKeys.has(key)
                ? sinkLowestSphere(out.bounds, this.sunkSphereKeys.get(key)!)
                : null;
        if (sunk) {
            out = { ...out, bounds: sunk };
            if (records)
                records = [...writePs2ModelRecords(out), ...records.filter((r) => r.type === MOD_DISPLAY_LIST)];
        }
        const nid = this.nextModel++;
        this.modelIds.set(key, nid);
        if (skin) this.report.creatures[this.report.creatures.length - 1]!.id = nid;
        if (jaw) this.jaws.set(key, jaw);
        this.models.push({
            id: nid,
            model: out,
            records,
            key,
            clips: skin ? [...(this.animMaps.get(key)?.values() ?? [])] : undefined,
        });
        if (!skin && records?.some((r) => r.type === MOD_DISPLAY_LIST)) this.squareDrawListTextures(key, out.textures);
        const m = this.report.models;
        m.converted++;
        m.triangles += stats.trianglesOut;
        m.polygonsDropped += stats.polygonsDropped;
        if (stats.flatToSmooth) m.flatToSmooth++;
        return nid;
    }

    /** Ensure an already imported model has the generic-prop draw representation, retaining its id and bounds. */
    requireDisplayList(id: number): boolean {
        const existing = this.models.find((m) => m.id === id);
        if (!existing) return false; // Native/template models belong to their original MOD and are never rewritten here.
        if (existing.records?.some((r) => r.type === MOD_CHARACTER))
            return existing.records.some((r) => r.type === MOD_DISPLAY_LIST); // Never rebuild a skeleton as a rigid model.
        if (existing.disc) return existing.records?.some((r) => r.type === MOD_DISPLAY_LIST) === true;
        if (existing.model.polygons.length > 0 && !existing.records?.some((r) => r.type === MOD_DISPLAY_LIST)) {
            const dl = rigidDisplayList(existing.model);
            existing.model = dl.model;
            existing.records = [...writePs2ModelRecords(dl.model), { type: MOD_DISPLAY_LIST, data: dl.record }];
        }
        this.squareDrawListTextures(existing.key, existing.model.textures);
        return true;
    }

    /**
     * A model drawn from its strip display list draws nothing when one of its textures is not square, like the skinned models
     * (`addTexture`): Ruined Village's cart (a 64 x 128 plank texture) stayed invisible while the barrel and crate standing on
     * it seemed to float (journal 2026-11-08/ootf-ruined-village-ambush-props.md). Such textures of this builder are rewritten
     * square in place (8 bpp, the weapons' upgrade), keeping their ids; square ones of any depth stay as they are.
     */
    private squareDrawListTextures(key: string, textures: readonly ModelTextureRef[]): void {
        const frames = new Set<number>();
        for (const ref of textures) {
            if (ref.db !== 0) continue;
            let base = ref.id,
                count = 1;
            for (const [candidate, length] of this.texFrames)
                if (ref.id >= candidate && ref.id < candidate + length) {
                    base = candidate;
                    count = length;
                    break;
                }
            for (let frame = base; frame < base + count; frame++) frames.add(frame);
        }
        for (const frame of frames) {
            const stored = this.texBodies.find((t) => t.id === frame);
            if (!stored) continue;
            const dv = new DataView(stored.body.buffer, stored.body.byteOffset, stored.body.byteLength);
            const oldBpp = dv.getUint32(12, true);
            if (dv.getUint32(0, true) === dv.getUint32(4, true)) continue;
            let next: ReturnType<typeof upgradeIndexedSquareTexture>;
            try {
                next = upgradeIndexedSquareTexture(stored.body);
            } catch (error) {
                const warning = `model ${key}: texture ${frame} could not be made square (${error instanceof Error ? error.message : String(error)})`;
                if (!this.report.warnings.includes(warning)) this.report.warnings.push(warning);
                continue;
            }
            if (!next) continue;
            this.report.textures.bytes += next.body.length - stored.body.length;
            if (oldBpp !== next.bpp) {
                const previous = (this.report.textures.byBpp[oldBpp] ?? 0) - 1;
                if (previous > 0) this.report.textures.byBpp[oldBpp] = previous;
                else delete this.report.textures.byBpp[oldBpp];
                this.report.textures.byBpp[next.bpp] = (this.report.textures.byBpp[next.bpp] ?? 0) + 1;
            }
            if (next.lossy) this.report.textures.lossy++;
            stored.body = next.body;
        }
    }

    /**
     * Lay out a converted sprite card the way the disc's smoke sprites are (`discSpriteCard`): the model of a sprite
     * animation (engine 1), which a projectile releases as its smoke or which an effect spawns. False when the model is not
     * one of this builder's flat cards.
     */
    discSpriteLayout(id: number): boolean {
        const m = this.models.find((x) => x.id === id);
        if (!m || m.disc || m.records?.some((r) => r.type === MOD_CHARACTER || r.type === MOD_DISPLAY_LIST))
            return false;
        const card = discSpriteCard(m.model);
        if (!card) return false;
        m.model = card;
        m.records = writePs2ModelRecords(card);
        return true;
    }

    /**
     * Give a converted model one box over its polygons that lists all of them (a Morph Plug frame). Each morph step copies the
     * next frame's collision shapes and polygon lists into the plug's own model instance, sized for the shapes it already has, so
     * every frame of a plug needs the same layout: the disc's morph frames have one shape each. The PC's frames differ (Volcanic's
     * "IceCover01" has nine boxes, "IceCover02" to "04" one), and the plug corrupted the guest heap on its first step (journal
     * 2026-11-06/ootf-volcanic-route.md). Polygon counts and order stay as converted; frames of one plug share their topology.
     */
    singleShapeBounds(id: number): boolean {
        const m = this.models.find((x) => x.id === id);
        if (!m || m.records?.some((r) => r.type === MOD_CHARACTER)) return false;
        // Display-list pad vertices are not referenced by any polygon; keep them out of the box.
        const used = new Set(m.model.polygons.flatMap((p) => p.indices));
        const positions = Float32Array.from(
            [...used].flatMap((v) => [0, 1, 2].map((k) => m.model.positions[v * 3 + k]!)),
        );
        const bounds = synthesizeBounds(positions, m.model.polygons.length);
        m.model = { ...m.model, bounds };
        if (m.records)
            m.records = m.records.map((r) => (r.type === MOD_BOUNDS ? { type: MOD_BOUNDS, data: bounds } : r));
        return true;
    }

    /** Guard rigid weapon draw upgrades with a nonempty authored sphere hierarchy; never approximate it with boxes. */
    requireRigidWeaponDisplayList(id: number): boolean {
        const existing = this.models.find((m) => m.id === id);
        if (!existing) return false;
        const bounds = existing.model.bounds ?? existing.records?.find((r) => r.type === MOD_BOUNDS)?.data;
        const count = bounds ? sphereHierarchyCount(bounds) : null;
        if (existing.records?.some((r) => r.type === MOD_CHARACTER) || count === null || count === 0) {
            const warning = `model ${existing.key}: native rigid weapon requires a nonempty authored sphere hierarchy; draw upgrade skipped`;
            if (!this.report.warnings.includes(warning)) this.report.warnings.push(warning);
            return false;
        }
        // Keep existing ids/cache keys: a shared texture's format demand upgrades its stored representation in place.
        const frames = new Set<number>();
        for (const ref of existing.model.textures) {
            if (ref.db !== 0) {
                const warning = `model ${existing.key}: rigid weapon texture is outside the owning asset builder; draw upgrade skipped`;
                if (!this.report.warnings.includes(warning)) this.report.warnings.push(warning);
                return false;
            }
            let base = ref.id,
                count = 1;
            for (const [candidate, length] of this.texFrames)
                if (ref.id >= candidate && ref.id < candidate + length) {
                    base = candidate;
                    count = length;
                    break;
                }
            for (let frame = base; frame < base + count; frame++) frames.add(frame);
        }
        const changes: {
            stored: { id: number; body: Uint8Array };
            next: ReturnType<typeof upgradeIndexedSquareTexture>;
        }[] = [];
        try {
            for (const frame of frames) {
                const stored = this.texBodies.find((t) => t.id === frame);
                if (!stored) throw new Error(`texture ${frame} is not owned by the asset builder`);
                changes.push({ stored, next: upgradeIndexedSquareTexture(stored.body) });
            }
        } catch (error) {
            const warning = `model ${existing.key}: rigid weapon texture upgrade failed (${error instanceof Error ? error.message : String(error)})`;
            if (!this.report.warnings.includes(warning)) this.report.warnings.push(warning);
            return false;
        }
        for (const { stored, next } of changes) {
            if (!next) continue;
            const oldBpp = new DataView(stored.body.buffer, stored.body.byteOffset, stored.body.byteLength).getUint32(
                12,
                true,
            );
            this.report.textures.bytes += next.body.length - stored.body.length;
            if (oldBpp !== next.bpp) {
                const previous = (this.report.textures.byBpp[oldBpp] ?? 0) - 1;
                if (previous > 0) this.report.textures.byBpp[oldBpp] = previous;
                else delete this.report.textures.byBpp[oldBpp];
                this.report.textures.byBpp[next.bpp] = (this.report.textures.byBpp[next.bpp] ?? 0) + 1;
            }
            if (next.lossy) this.report.textures.lossy++;
            stored.body = next.body;
        }
        return this.requireDisplayList(id);
    }

    /**
     * Skeleton and clips of a PC skinned model (container + id as `addModel` takes them), without converting the model:
     * the input of `retargetCreature`. Null when the model has no skeleton.
     */
    async creatureSource(
        owner: string,
        pcDb: number,
        pcId: number,
    ): Promise<{ skeleton: Skeleton; anims: Map<number, PcAnim> } | null> {
        await this.registerOwner(owner);
        const c = this.resolveContainer(owner, pcDb);
        const mod = c ? await this.open(c, 'mod') : null;
        const e = mod?.find(MOD_CHARACTER, pcId);
        if (!c || !mod || !e) return null;
        try {
            const skeleton = parseSkeleton(await mod.readRaw(e), 'pc');
            if (skeleton.joints.length === 0) return null;
            return { skeleton, anims: (await this.loadClips(c, skeleton, `${lower(c)}#${pcId}`)).pcAnims };
        } catch {
            return null;
        }
    }

    private async loadClips(
        container: string,
        sk: Skeleton,
        key: string,
        quiet = false,
    ): Promise<{ pcAnims: Map<number, PcAnim>; skipped: number }> {
        const adb = await this.open(container, 'adb');
        const pcAnims = new Map<number, PcAnim>();
        let skipped = 0;
        for (const aid of sk.animIds) {
            const gi = adb?.find(0x0501, aid);
            const gd = adb?.find(0x0502, aid);
            const gl = adb?.find(0x0503, aid);
            if (!adb || !gi || !gd || !gl) {
                skipped++;
                continue;
            }
            try {
                pcAnims.set(aid, parsePcAnim(await adb.readRaw(gi), await adb.readRaw(gd), await adb.readRaw(gl)));
            } catch (e) {
                skipped++;
                if (!quiet)
                    this.report.warnings.push(
                        `creature ${key}: clip ${aid}: ${e instanceof Error ? e.message : String(e)}`,
                    );
            }
        }
        return { pcAnims, skipped };
    }

    /** Convert the PC clips a skinned model lists (`<container>.adb`) and give them fresh ids; fills `animMaps`. */
    private async convertClips(
        container: string,
        sk: Skeleton,
        key: string,
        jaw?: JawRig,
        pcJoints = sk.joints.length,
    ): Promise<{ ids: number[]; skipped: number }> {
        // An upgraded skeleton with a jaw has one joint more than the PC clips: they convert on the PC joints and get a
        // resting jaw track.
        const pcSk: Skeleton =
            pcJoints < sk.joints.length
                ? {
                      ...sk,
                      joints: sk.joints.slice(0, pcJoints).map((j) => ({
                          ...j,
                          firstChild: j.firstChild >= pcJoints ? 0 : j.firstChild,
                          nextSibling: j.nextSibling >= pcJoints ? 0 : j.nextSibling,
                      })),
                      channels: sk.channels.filter((c) => c.joint < pcJoints),
                  }
                : sk;
        const loaded = await this.loadClips(container, pcSk, key);
        let skipped = loaded.skipped;
        const r = convertCreatureAssets({
            pcSkeleton: pcSk,
            pcAnims: loaded.pcAnims,
            ps2Skeleton: null,
            keepChannels: true,
        });
        skipped += r.skipped.length;
        const map = new Map<number, number>();
        for (const a of r.anims) {
            if (this.nextAnim > 0xffff) {
                skipped++;
                continue;
            }
            const nid = this.nextAnim++;
            map.set(a.id, nid);
            if (jaw) {
                const w = writePs2Anim(withJawTrack(parsePs2Anim(a.info, a.data), jaw));
                this.anims.push({ id: nid, info: w.info, data: w.data });
            } else this.anims.push({ id: nid, info: a.info, data: a.data });
        }
        this.animMaps.set(key, map);
        return { ids: [...map.values()].sort((x, y) => x - y), skipped };
    }

    /**
     * Drop the skinned models (and their clips) that `keep` rejects: the classes are planned after the models are converted,
     * and only the models of the classes that survive need to ship (a whole level's creatures are 1800+ clips, 7 MB of ADB).
     */
    pruneSkinned(keep: (modelId: number) => boolean): void {
        const drop = new Set<number>();
        for (let i = this.models.length - 1; i >= 0; i--) {
            const m = this.models[i]!;
            if (!m.clips || keep(m.id)) continue;
            m.clips.forEach((c) => drop.add(c));
            this.models.splice(i, 1);
            this.modelIds.delete(m.key);
            this.animMaps.delete(m.key);
            for (const [tex, users] of this.texUse) {
                if (!users.delete(m.key) || users.size > 0) continue;
                const n = this.texFrames.get(tex) ?? 1;
                this.texUse.delete(tex);
                this.texBodies.splice(
                    0,
                    this.texBodies.length,
                    ...this.texBodies.filter((t) => t.id < tex || t.id >= tex + n),
                );
                for (const [k, v] of this.texIds) if (v >= tex && v < tex + n) this.texIds.delete(k);
                this.report.textures.converted -= n;
            }
            const k = this.report.creatures.findIndex((c) => c.id === m.id);
            if (k >= 0) this.report.creatures.splice(k, 1);
        }
        for (let i = this.anims.length - 1; i >= 0; i--) if (drop.has(this.anims[i]!.id)) this.anims.splice(i, 1);
    }

    /**
     * Add a clip made after the models were converted (a scene's jaw clip, ootfskinupgrade.ts `jawClip`) to the clips that
     * ship with the converted creatures; its id is at least `floor` (past ids handed out elsewhere). Null when ids run out.
     */
    addClip(anim: Ps2Anim, floor = 0): number | null {
        this.nextAnim = Math.max(this.nextAnim, floor);
        if (this.nextAnim > 0xffff) return null;
        const id = this.nextAnim++;
        const w = writePs2Anim(anim);
        this.anims.push({ id, info: w.info, data: w.data });
        return id;
    }

    /** The jaw of an upgraded converted creature model (ootfskinupgrade.ts `jawClip`), or null. */
    jawRigOf(pcDb: number, pcId: number, owner: string): JawRig | null {
        const c = this.resolveContainer(owner, pcDb);
        return c ? (this.jaws.get(`${lower(c)}#${pcId}`) ?? null) : null;
    }

    /** PC animation id -> id in the host ADB for a converted creature model (see `mapModelRef`); null when none. */
    mapAnimRef(pcDb: number, pcId: number, owner: string): Map<number, number> | null {
        const c = this.resolveContainer(owner, pcDb);
        return c ? (this.animMaps.get(`${lower(c)}#${pcId}`) ?? null) : null;
    }

    /**
     * Make converted clips play once and hold their last frame (PS2 0x0501 flag 1). PC clips carry no such flag, so every
     * converted clip looped, and a death clip replayed from its standing first frame. Returns how many clips changed.
     */
    holdLastFrame(ids: ReadonlySet<number>): number {
        let n = 0;
        for (const a of this.anims) {
            if (!ids.has(a.id) || ps2AnimFlags(a.info) & 1) continue;
            a.info = withPs2AnimFlags(a.info, ps2AnimFlags(a.info) | 1);
            n++;
        }
        return n;
    }

    /** Converted clips as ADB entries (0x0501 info, 0x0502 keys) for the host ADB; empty when there are no creatures. */
    animEntries(): { type: number; id: number; sub: number; data: Uint8Array }[] {
        return this.anims.flatMap((a) => [
            { type: 0x0501, id: a.id, sub: 0, data: a.info },
            { type: 0x0502, id: a.id, sub: 0, data: a.data },
        ]);
    }

    /**
     * Move the lowest bounding sphere of a push block's model `depth` world units down (`sinkLowestSphere`). Call before the
     * model is added; false when the reference does not resolve or the model was already converted.
     */
    async requireSunkSphere(owner: string, pcDb: number, pcId: number, depth: number): Promise<boolean> {
        await this.registerOwner(owner);
        const c = this.resolveContainer(owner, pcDb);
        const key = c ? `${lower(c)}#${pcId}` : '';
        if (!c || this.modelIds.has(key)) return false;
        this.sunkSphereKeys.set(key, depth / 2048);
        return true;
    }

    /**
     * Give the model of a pressure plate bounds its plate can be pressed through (`plateBounds`); `sink` is the plate's sink
     * distance in world units. Call before the model is added; false when the reference does not resolve or the model was
     * already converted.
     */
    async requirePlateBox(owner: string, pcDb: number, pcId: number, sink: number): Promise<boolean> {
        await this.registerOwner(owner);
        const c = this.resolveContainer(owner, pcDb);
        const key = c ? `${lower(c)}#${pcId}` : '';
        if (!c || this.modelIds.has(key)) return false;
        this.plateBoxKeys.set(
            key,
            Math.max(this.plateBoxKeys.get(key) ?? 0, (Math.max(0, sink) + PLATE_BOX_HEADROOM) / 2048),
        );
        return true;
    }

    /**
     * Let a felled tree's model collide with its trunk only, not with the branches over the fallen trunk's walk surface
     * (`trunkCollisionBounds`). Call before the model is added; false when the reference does not resolve or the model was
     * already converted.
     */
    async requireTrunkCollision(owner: string, pcDb: number, pcId: number, up: 0 | 2, sign: 1 | -1): Promise<boolean> {
        await this.registerOwner(owner);
        const c = this.resolveContainer(owner, pcDb);
        const key = c ? `${lower(c)}#${pcId}` : '';
        if (!c || this.modelIds.has(key)) return false;
        this.trunkCollisionKeys.set(key, { up, sign });
        return true;
    }

    /**
     * Let only the polygons of a rigid model at or below model height `maxY` (world units) collide (`lowCollisionBounds`).
     * Call before the model is added; false when the reference does not resolve or the model was already converted.
     */
    async requireLowCollision(owner: string, pcDb: number, pcId: number, maxY: number): Promise<boolean> {
        await this.registerOwner(owner);
        const c = this.resolveContainer(owner, pcDb);
        const key = c ? `${lower(c)}#${pcId}` : '';
        if (!c || this.modelIds.has(key)) return false;
        this.lowCollisionKeys.set(key, Math.min(this.lowCollisionKeys.get(key) ?? Infinity, maxY / 2048));
        return true;
    }

    /**
     * Leave PC polygons `drop` of a rigid model out of its conversion (inward shell walls, `ootfshell.ts`). Call before the
     * model is added; false when the reference does not resolve or the model was already converted.
     */
    async dropPolygonsOf(owner: string, pcDb: number, pcId: number, drop: ReadonlySet<number>): Promise<boolean> {
        await this.registerOwner(owner);
        const c = this.resolveContainer(owner, pcDb);
        const key = c ? `${lower(c)}#${pcId}` : '';
        if (!c || this.modelIds.has(key)) return false;
        this.polygonDrops.set(key, drop);
        return true;
    }

    /** Move PC model `pcId` of the container `pcDb` resolves to from `owner` by `-by` (model units) when it is converted. */
    async shiftModel(
        owner: string,
        pcDb: number,
        pcId: number,
        by: readonly [number, number, number],
    ): Promise<boolean> {
        await this.registerOwner(owner);
        const c = this.resolveContainer(owner, pcDb);
        const key = c ? `${lower(c)}#${pcId}` : '';
        if (!c || this.modelIds.has(key)) return false;
        this.modelShifts.set(key, by);
        return true;
    }

    /** Register a repair for a seam discovered between two static placements before either asset is converted. */
    offsetSeamFaces(container: string, pcId: number, offsets: ReadonlyMap<number, FaceOffset>): void {
        this.seamOffsets.set(`${lower(container)}#${pcId}`, offsets);
    }

    /**
     * Vertex positions (model units) a PC model reference is drawn with when a Drakan 2 model replaced it (`useDiscModel`,
     * fitted onto the PC model's box when the row says so); null when the PC model itself is drawn.
     */
    discDrawnPositions(owner: string, pcDb: number, pcId: number): Float32Array | null {
        const c = this.resolveContainer(owner, pcDb);
        return c ? (this.discDrawn.get(`${lower(c)}#${pcId}`) ?? null) : null;
    }

    /** The PC model a reference in `owner`'s ODB names (null when missing or unreadable), without converting it. */
    async readPcModel(owner: string, pcDb: number, pcId: number): Promise<PcModel | null> {
        await this.registerOwner(owner);
        const c = this.resolveContainer(owner, pcDb);
        const mod = c ? await this.open(c, 'mod') : null;
        if (!mod) return null;
        try {
            return await parsePcModel(mod, pcId);
        } catch {
            return null;
        }
    }

    /**
     * Model reference in `owner`'s ODB (`db` indexes `owner.db`). Generic props require a strip display list even
     * for rigid models; a later required request upgrades an already converted model without changing its id.
     */
    async addModelRef(owner: string, pcDb: number, pcId: number, requireDisplayList = false): Promise<number | null> {
        await this.registerOwner(owner);
        const c = this.resolveContainer(owner, pcDb);
        if (!c) {
            this.skip(`model ${lower(owner)}#db${pcDb}/${pcId}`, 'db index not in the .db');
            return null;
        }
        return this.addModel(c, pcId, requireDisplayList);
    }

    /**
     * Name the host container's own model `nativeId` (a Drakan 2 model, ootfps2model.ts) for PC model `pcId` of the container
     * `pcDb` resolves to from `owner`, instead of converting it: `mapModelRef` then answers `nativeId` and nothing is added to
     * the output MOD. Returns false when the reference does not resolve or the PC model was already converted.
     */
    async useNativeModel(owner: string, pcDb: number, pcId: number, nativeId: number): Promise<boolean> {
        await this.registerOwner(owner);
        const c = this.resolveContainer(owner, pcDb);
        const key = c ? `${lower(c)}#${pcId}` : null;
        if (!key || (this.modelIds.has(key) && this.modelIds.get(key) !== nativeId)) return false;
        this.modelIds.set(key, nativeId);
        return true;
    }

    /**
     * Draw a Drakan 2 model from the disc (ootfps2model.ts, props) in place of PC model `pcId` of the container `pcDb` resolves to
     * from `owner`. The PC model is converted as usual and keeps its vertices, polygons and bounds, so the engine collides with
     * exactly the OotF shape; the disc model's vertices are appended and its strip display list (what a rigid prop is drawn from)
     * replaces the OotF one (ootfdiscmodel.ts). Its textures are copied byte for byte (so the Drakan 2 HD pack replaces them).
     * `fit` stretches the disc model onto the OotF model's box. Returns the model id, or null when the reference does not resolve,
     * the PC model was already converted for another class, or either model is unusable (the OotF model is then kept as is).
     */
    async useDiscModel(
        owner: string,
        pcDb: number,
        pcId: number,
        disc: DiscModelSource,
        opt: { fit?: boolean; keepTextures?: readonly number[]; tint?: 'green'; seal?: boolean | 'walls' } = {},
    ): Promise<number | null> {
        await this.registerOwner(owner);
        const c = this.resolveContainer(owner, pcDb);
        if (!c) return null;
        const key = `${lower(c)}#${pcId}`;
        const known = this.modelIds.get(key);
        if (known !== undefined) return this.models.find((m) => m.id === known)?.disc ? known : null;
        const rec = (type: number) => disc.records.find((r) => r.type === type)?.data;
        let dVerts = rec(MOD_VERTICES_RECORD);
        let dList = rec(MOD_DISPLAY_LIST);
        let dModel = disc.model;
        let dTextures = disc.textures;
        if (opt.keepTextures?.length) {
            // Only the parts of the disc model drawn with these textures (the crystal without its stand): its display list is
            // rebuilt from the kept polygons, as the converter builds lists for its own models.
            const keep = opt.keepTextures;
            try {
                const kept = {
                    ...disc.model,
                    textures: keep.map((i) => disc.model.textures[i]!),
                    polygons: disc.model.polygons
                        .filter((q) => keep.includes(q.texture))
                        .map((q) => ({ ...q, texture: keep.indexOf(q.texture) })),
                };
                const dl = withDisplayList(kept);
                dModel = dl.model;
                dVerts = writePs2ModelRecords(dl.model).find((r) => r.type === MOD_VERTICES_RECORD)!.data;
                dList = dl.record;
                dTextures = keep.map((i) => disc.textures[i] ?? null);
            } catch {
                return null;
            }
        }
        if (!rec(MOD_NAME_RECORD) || !dVerts || !dList || disc.records.some((r) => r.type === MOD_CHARACTER))
            return null;
        if (dTextures.some((t) => !t || !t.frames.length)) return null;
        if (opt.tint) {
            try {
                dTextures = dTextures.map((t) => ({
                    ref: `${t!.ref}:${opt.tint}`,
                    hasAlpha: t!.hasAlpha,
                    frames: t!.frames.map((f, i) => {
                        const body = encodePs2Texture(tintImage(decodeTxd(f), opt.tint!)).body;
                        if (i > 0) body[37] = body[37]! | PC_TEX_NEXT_FRAME;
                        return body;
                    }),
                }));
            } catch {
                return null;
            }
        }
        const nid = await this.addModel(c, pcId, true);
        if (nid === null) return null;
        const m = this.models.find((x) => x.id === nid);
        const pName = m?.records?.find((r) => r.type === MOD_NAME_RECORD)?.data;
        const pVerts = m?.records?.find((r) => r.type === MOD_VERTICES_RECORD)?.data;
        if (!m || !pName || !pVerts || m.records?.some((r) => r.type === MOD_CHARACTER)) return null;
        let drawing: { vertices: Uint8Array; displayList: Uint8Array };
        let before: number;
        try {
            let dv = readVertexRecord(dVerts);
            if (opt.fit) {
                const dUsed = new Set(dModel.polygons.flatMap((q) => q.indices));
                const pUsed = new Set(m.model.polygons.flatMap((q) => q.indices));
                fitVertices(dv, boxOf(dv.positions, dUsed), boxOf(m.model.positions, pUsed));
            }
            if (opt.seal) {
                // Close the remake where it leaves the OotF tile's box faces open (ootfseal.ts); the drawing is then
                // rebuilt from the remake's polygons and the patches, as the converter builds lists for its own models.
                const seal = sealPatches(
                    { ootf: m.model, disc: { positions: dv.positions, polygons: dModel.polygons } },
                    { wallBackstop: opt.seal === 'walls' },
                );
                if (seal.polygons.length) {
                    const n = dv.positions.length / 3;
                    const sealed = withDisplayList({
                        ...dModel,
                        positions: Float32Array.from([...dv.positions, ...seal.positions]),
                        normals: Int8Array.from([...dv.normals, ...seal.normals]),
                        normalW: Uint8Array.from([
                            ...dv.w,
                            ...seal.positions.filter((_, i) => i % 3 === 0).map(() => 0x7f),
                        ]),
                        polygons: [
                            ...dModel.polygons,
                            ...seal.polygons.map((q) => ({ ...q, indices: q.indices.map((v) => v + n) })),
                        ],
                    });
                    dModel = sealed.model;
                    dList = sealed.record;
                    dv = readVertexRecord(
                        writePs2ModelRecords(sealed.model).find((r) => r.type === MOD_VERTICES_RECORD)!.data,
                    );
                }
            }
            const used = new Set(dModel.polygons.flatMap((q) => q.indices));
            this.discDrawn.set(
                key,
                Float32Array.from(
                    [...used]
                        .filter((i) => i * 3 + 2 < dv.positions.length)
                        .flatMap((i) => [dv.positions[i * 3]!, dv.positions[i * 3 + 1]!, dv.positions[i * 3 + 2]!]),
                ),
            );
            before = appendTextures(pName, []).before;
            drawing = combineDrawing(pVerts, dv, dList, before);
        } catch (e) {
            this.report.warnings.push(
                `model ${key}: Drakan 2 model not drawn (${e instanceof Error ? e.message : String(e)})`,
            );
            return null;
        }
        const ids = this.copyDiscTextures(dTextures);
        if (!ids) return null;
        const name = appendTextures(pName, ids).record;
        m.records = m.records!.map((r) =>
            r.type === MOD_NAME_RECORD
                ? { type: r.type, data: name }
                : r.type === MOD_VERTICES_RECORD
                  ? { type: r.type, data: drawing.vertices }
                  : r.type === MOD_DISPLAY_LIST
                    ? { type: r.type, data: drawing.displayList }
                    : r,
        );
        if (!m.records.some((r) => r.type === MOD_DISPLAY_LIST))
            m.records.push({ type: MOD_DISPLAY_LIST, data: drawing.displayList });
        m.disc = true;
        for (const id of ids) this.useTexture(id, key);
        return nid;
    }

    /** Copy disc textures into the output TXD byte for byte (once per disc texture); their ids, or null when out of ids. */
    private copyDiscTextures(dTextures: DiscModelSource['textures']): number[] | null {
        const ids: number[] = [];
        for (const t of dTextures) {
            const shared = this.ps2TexIds.get(t!.ref.toLowerCase());
            if (shared !== undefined) {
                ids.push(shared);
                continue;
            }
            if (this.nextTex + t!.frames.length - 1 > 0xffff) return null;
            const base = this.nextTex;
            t!.frames.forEach((body, i) => {
                this.texBodies.push({ id: base + i, body });
                this.texAlpha.set(base + i, t!.hasAlpha);
                this.report.textures.converted++;
                this.report.textures.bytes += body.length;
            });
            this.nextTex += t!.frames.length;
            this.texFrames.set(base, t!.frames.length);
            this.ps2TexIds.set(t!.ref.toLowerCase(), base);
            ids.push(base);
        }
        return ids;
    }

    /**
     * Draw PC model `pcId` as a mesh `build` makes from it (ootfpropcompose.ts: OotF parts kept, Drakan 2 parts and textures
     * added) while the engine still collides with the converted model: its vertex, polygon and bounds records stay, the built
     * vertices are appended and the built strip display list replaces the converted one. A built polygon's texture below the
     * OotF texture count is the OotF one, above it the `textures[texture - count]` disc texture (copied byte for byte). Null
     * when the model cannot be converted or built (the plain conversion then stands).
     */
    async composeDrawing(
        owner: string,
        pcDb: number,
        pcId: number,
        textures: DiscModelSource['textures'],
        build: (
            m: NeutralModel,
            alpha: (texture: number) => boolean,
        ) => { positions: Float32Array; normals: Int8Array; polygons: NeutralModel['polygons'] },
    ): Promise<number | null> {
        await this.registerOwner(owner);
        const c = this.resolveContainer(owner, pcDb);
        if (!c) return null;
        const key = `${lower(c)}#${pcId}`;
        const known = this.modelIds.get(key);
        if (known !== undefined) return this.models.find((m) => m.id === known)?.disc ? known : null;
        if (textures.some((t) => !t || !t.frames.length)) return null;
        const nid = await this.addModel(c, pcId, true);
        if (nid === null) return null;
        const m = this.models.find((x) => x.id === nid);
        const pName = m?.records?.find((r) => r.type === MOD_NAME_RECORD)?.data;
        const pVerts = m?.records?.find((r) => r.type === MOD_VERTICES_RECORD)?.data;
        if (!m || !pName || !pVerts || m.records?.some((r) => r.type === MOD_CHARACTER)) return null;
        let drawing: { vertices: Uint8Array; displayList: Uint8Array };
        try {
            const alpha = (t: number) => {
                const id = m.model.textures[t]?.id;
                return id !== undefined && this.texAlpha.get(id) === true;
            };
            const built = build(m.model, alpha);
            const dl = withDisplayList({ ...m.model, ...built, normalW: undefined, bounds: null });
            const verts = writePs2ModelRecords(dl.model).find((r) => r.type === MOD_VERTICES_RECORD)!.data;
            drawing = combineDrawing(pVerts, readVertexRecord(verts), dl.record, 0);
        } catch (e) {
            this.report.warnings.push(
                `model ${key}: composed drawing failed (${e instanceof Error ? e.message : String(e)})`,
            );
            return null;
        }
        const ids = textures.length ? this.copyDiscTextures(textures) : [];
        if (!ids) return null;
        m.records = m.records!.map((r) =>
            r.type === MOD_NAME_RECORD
                ? { type: r.type, data: appendTextures(pName, ids).record }
                : r.type === MOD_VERTICES_RECORD
                  ? { type: r.type, data: drawing.vertices }
                  : r.type === MOD_DISPLAY_LIST
                    ? { type: r.type, data: drawing.displayList }
                    : r,
        );
        if (!m.records.some((r) => r.type === MOD_DISPLAY_LIST))
            m.records.push({ type: MOD_DISPLAY_LIST, data: drawing.displayList });
        m.disc = true;
        for (const id of ids) this.useTexture(id, key);
        return nid;
    }

    /**
     * Draw PC model `pcId` refined (ootfdiscmodel.ts `refineMesh`: smoothed normals, optionally curved subdivision) while the
     * engine still collides with the converted model: its vertex, polygon and bounds records stay, the refined vertices are
     * appended and the refined strip display list replaces the converted one. Same textures. Null when the model cannot be
     * converted or refined (the plain conversion then stands).
     */
    async refineDrawing(owner: string, pcDb: number, pcId: number, mode: RefineMode): Promise<number | null> {
        await this.registerOwner(owner);
        const c = this.resolveContainer(owner, pcDb);
        if (!c) return null;
        const key = `${lower(c)}#${pcId}`;
        const known = this.modelIds.get(key);
        if (known !== undefined) return this.models.find((m) => m.id === known)?.disc ? known : null;
        const nid = await this.addModel(c, pcId, true);
        if (nid === null) return null;
        const m = this.models.find((x) => x.id === nid);
        const pVerts = m?.records?.find((r) => r.type === MOD_VERTICES_RECORD)?.data;
        if (!m || !pVerts || m.records?.some((r) => r.type === MOD_CHARACTER)) return null;
        let drawing: { vertices: Uint8Array; displayList: Uint8Array };
        try {
            const alpha = (t: number) => {
                const id = m.model.textures[t]?.id;
                return id !== undefined && this.texAlpha.get(id) === true;
            };
            const drawn =
                mode === 'palm'
                    ? palmMesh(m.model, alpha)
                    : mode === 'smooth' || mode === 'module'
                      ? smoothSubdivide(m.model, { fixBorders: mode === 'module' })
                      : mode === 'beam'
                        ? lightBeamMesh(m.model)
                        : mode === 'crown'
                          ? palmCrownMesh(m.model, alpha)
                          : refineMesh(m.model, mode);
            const dl = withDisplayList(drawn);
            const verts = writePs2ModelRecords(dl.model).find((r) => r.type === MOD_VERTICES_RECORD)!.data;
            drawing = combineDrawing(pVerts, readVertexRecord(verts), dl.record, 0);
        } catch (e) {
            this.report.warnings.push(
                `model ${key}: refined drawing failed (${e instanceof Error ? e.message : String(e)})`,
            );
            return null;
        }
        m.records = m.records!.map((r) =>
            r.type === MOD_VERTICES_RECORD
                ? { type: r.type, data: drawing.vertices }
                : r.type === MOD_DISPLAY_LIST
                  ? { type: r.type, data: drawing.displayList }
                  : r,
        );
        if (!m.records.some((r) => r.type === MOD_DISPLAY_LIST))
            m.records.push({ type: MOD_DISPLAY_LIST, data: drawing.displayList });
        m.disc = true;
        return nid;
    }

    /**
     * PS2 model reference (`id`, db 0 = the level's own MOD) for a PC model reference, after `addModel` /
     * `addModelRef`; null when it was not converted (skinned, missing, failed). `owner` is the container base path
     * whose `.db` resolves `pcDb` (call `registerOwner` first).
     */
    mapModelRef(pcDb: number, pcId: number, owner: string): number | null {
        const c = this.resolveContainer(owner, pcDb);
        return c ? (this.modelIds.get(`${lower(c)}#${pcId}`) ?? null) : null;
    }

    /** The PC material class named by the source texture's header. */
    async textureMaterialRef(container: string, id: number): Promise<{ container: string; id: number } | null> {
        const txd = await this.open(container, 'txd');
        const entry = txd?.find(TXD_ENTRY_TYPE, id);
        if (!txd || !entry) return null;
        let materialRef: number;
        try {
            ({ materialRef } = parsePcTextureInfo(await txd.readRaw(entry)));
        } catch {
            return null;
        }
        await this.registerOwner(container);
        const owner = this.resolveContainer(container, materialRef >>> 16);
        return owner ? { container: owner, id: materialRef & 0xffff } : null;
    }

    /** Set the material of a converted rigid model texture and every frame of its animation. */
    setTextureMaterial(container: string, pcId: number, material: number): boolean {
        const id = this.texIds.get(`${lower(container)}#${pcId}`);
        if (id === undefined) return false;
        const end = id + (this.texFrames.get(id) ?? 1);
        for (const t of this.texBodies)
            if (t.id >= id && t.id < end)
                new DataView(t.body.buffer, t.body.byteOffset, t.body.byteLength).setUint32(40, material, true);
        return true;
    }

    // ------------------------------------------------------------------------------------------------ output

    /** The 64 byte bounds block at the head of a converted skinned model's 0x0208 (class records cache a copy of it); undefined otherwise. */
    skeletonBounds(newId: number): Uint8Array | undefined {
        const r = this.models.find((m) => m.id === newId)?.records?.find((x) => x.type === MOD_CHARACTER);
        return r ? r.data.slice(0, 64) : undefined;
    }

    /**
     * The 64 byte bounds block a class record caches at body 16..80 for its model (sphere, box; equals 0x0207 bytes 8..72 on all 813
     * RESOURES classes with a model): the skeleton's for a skinned model, else the model's 0x0207. A clone must carry its own model's.
     */
    modelBounds(newId: number): Uint8Array | undefined {
        const m = this.models.find((x) => x.id === newId);
        if (!m) return undefined;
        const sk = this.skeletonBounds(newId);
        if (sk) return sk;
        const r = (m.records ?? writePs2ModelRecords(m.model)).find((x) => x.type === MOD_BOUNDS);
        return r && r.data.length >= 72 ? r.data.slice(8, 72) : undefined;
    }

    /**
     * The converted records as container entries, for appending to an existing PS2 MOD / TXD (a host container whose own
     * `db 0` the class model refs resolve to): `models` = the 0x0200 / 0x0203 / 0x0204 / 0x0207 records with `sub` = `groupId`,
     * `textures` = the 0x0040 records.
     */
    entries(groupId: number): {
        models: { type: number; id: number; sub: number; data: Uint8Array }[];
        textures: { type: number; id: number; sub: number; data: Uint8Array }[];
        lastModelId: number;
    } {
        const models = this.models.flatMap(({ id, model, records }) =>
            (records ?? writePs2ModelRecords(model)).map((r) => ({ type: r.type, id, sub: groupId, data: r.data })),
        );
        const textures = this.texBodies.map((t) => ({ type: TXD_ENTRY_TYPE, id: t.id, sub: 0, data: t.body }));
        return { models, textures, lastModelId: this.models.reduce((m, x) => Math.max(m, x.id), 0) };
    }

    /** Write `<dir>/<STEM>.MOD`, `.TXD` and `.DB` (the stem is upper case, 8.3 style). */
    build(dir: string, stem: string): BuiltAssets {
        const S = stem.toUpperCase();
        const files: Record<string, Uint8Array> = {};
        files[`${dir}/${S}.MOD`] = buildPs2Mod(this.models, { group: this.options.group });
        files[`${dir}/${S}.TXD`] = buildPs2Txd(this.texBodies);
        files[`${dir}/${S}.DB`] = strToU8(buildDbText([]));
        return { files, report: this.report };
    }
}

/**
 * The polygons of a PC skinned model's first LOD. A PC LOD's `polyCount` leaves out the stump caps of its choppable channels
 * (cap `{stumpFirst, stumpCount, firstPoly, polyCount, joint}`), yet the caps sit inside the LOD's polygon run, so the first
 * `polyCount` polygons cut off its last parts: the converted Leather Wartok lost its right hand and part of a thigh, the
 * Chain and Plate Wartoks a shin. The LOD runs to the next LOD's first polygon (or the last channel cap); its stump caps,
 * which close the cut once a limb is chopped off, are left out.
 */
export function skinnedLodPolygons<P>(polygons: readonly P[], sk: Pick<Skeleton, 'lods' | 'channels'>): P[] {
    const L = sk.lods[0]!;
    const caps = sk.channels.map((c) => c.caps[0]?.values).filter((v): v is NonNullable<typeof v> => !!v);
    let end =
        sk.lods[1]?.firstPoly ??
        Math.max(L.firstPoly + L.polyCount, ...caps.map((v) => Math.max(v[0] + v[1], v[2] + v[3])));
    end = Math.min(Math.max(end, L.firstPoly + L.polyCount), polygons.length);
    const stump = new Set<number>();
    for (const v of caps) for (let i = v[0]; i < v[0] + v[1]; i++) if (v[1] > 0) stump.add(i);
    const out: P[] = [];
    for (let i = L.firstPoly; i < end; i++) if (!stump.has(i)) out.push(polygons[i]!);
    return out;
}
