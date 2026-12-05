import { bridgeMesh } from './ootfbridgemodel.ts';
import { composeBody } from './ootfpropcompose.ts';
import { DRAGON_POWERUP_RFL, HUD_INDEX_FIELD, breathStandIn, isArenaPowerUp, powerUpHudIndex } from './ootfbreath.ts';
import { secondaryStandIn } from './ootfsecondary.ts';
import { buildBowAimMetadata } from './ootfbowaim.ts';
import { buildCrystalMetadata, crystalUseMotion } from './ootfcrystal.ts';
import { requireGenericPropDrawLists, requireRigidWeaponDrawLists } from './ootfpropdraw.ts';
import { DOOR_AUTO_OPEN_OFF, DOOR_AUTO_OPEN_ON, holdLinkedDoors, sceneAutoOpenDoors } from './ootfdoors.ts';
import { applyZoneCulls, findZoneCulls } from './ootfzonecull.ts';
import { splitClassRecord } from './odbwrite.ts';
import { carryStartingInventory } from './ootfstartinventory.ts';
import {
    GROUND_OBJECT_RFL,
    fallingTreeMoverClass,
    findFallingTrees,
    freeClassId,
    placeFallingTrees,
    treeFootProps,
    type FallingTree,
} from './ootftree.ts';
import { ootfDebugFlag } from './ootfdebug.ts';
import { strToU8 } from 'fflate';
import {
    convertPcLevel,
    dominantTexture,
    encodeString,
    ps2ClassTables,
    type ClassTarget,
    type ConversionReport,
    type Ps2LevelParts,
} from './convert.ts';
import {
    objectParamSpecs,
    paramValue,
    parseObjectList,
    parseLevelHeader,
    setObjectParams,
    LVL_TYPE_HEADER,
    LVL_TYPE_OBJECTS,
    type LvlDependency,
    type LvlObject,
    type ParamSpec,
    FLAG_VISIBLE,
} from './lvl.ts';
import { EMITTER_RFL, unswitchedEmitters } from './ootfpropremake.ts';
import {
    findOotfStartingWeapon,
    ootfPickupDisplay,
    ootfPickupItemRefs,
    preloadOotfArenaItems,
    readOotfArenaOrder,
    readOotfArenaPickups,
    readOotfNeutralDragon,
    type OotfArenaPickup,
    type OotfNeutralDragon,
} from './ootfmp.ts';
import {
    ODB_CLASS_TYPE,
    ODB_FIELDS_TYPE,
    buildOdbIndex,
    classFieldDefault,
    parseClassBody,
    parseOdbClasses,
    type OdbClass,
} from './odb.ts';
import { resourceKind, type ResourceContext, type ResourceKind } from './convert.ts';
import {
    FIELD_ANIMATION,
    FIELD_CLASS,
    FIELD_MODEL,
    FIELD_SOUND,
    FIELD_TEXTURE,
    decodeFieldValue,
    fieldBase,
    fieldIsIndirect,
} from './fields.ts';
import {
    convertPcSounds,
    soundIdAllocator,
    parsePcSounds,
    ps2SoundEntries,
    sdbKey,
    writePs2Sdb,
    type PcSound,
    type PcSoundBank,
} from './ootfsound.ts';
import { jawClip, skinUpgradeFor, speechOpenings } from './ootfskinupgrade.ts';
import { type AuthoredModel, authoredIndex } from './ootfauthored.ts';
import {
    DEFAULT_TEMPLATE_VOICE_CLEARS,
    templateVoiceClears,
    type TemplateVoiceClear,
    matchClassSounds,
    matchMinerDeathSound,
    matchSoundObjects,
    pcClassSoundRefs,
    writeClassSounds,
    type ClassSoundField,
} from './ootfclasssounds.ts';
import {
    IDLE_CLIP_NAMES,
    WARTOK_CLASS,
    PC_VOICE_CLASSES,
    PC_VOICE_SKIPPED_FIELDS,
    SOUND_SWAPS_PATH,
    classAnimations,
    classFieldSounds,
    clipSoundList,
    mergeSoundSwaps,
    writeSoundSwaps,
    type SoundSwap,
} from './ootfsoundswaps.ts';
import { SUBTITLE_FORMAT, SUBTITLE_VERSION, type SubtitleLine, type SubtitleTable } from './ootfsubtitles.ts';
import { applyCulling, planLevelCulling, sceneFileKey, type LevelCulling } from './ootfcull.ts';
import { carryCreatures, type CarrierRig } from './ootfcarry.ts';
import type { CreatureGround, EndMessage, PcSeqActor, PcSequence, PlayerGround } from './ootfseq.ts';
import { actorKeyPositions, addEndMessages, addSceneDoorHolds, lastBodyClip } from './ootfseq.ts';
import { quickeningAtDragon } from './ootfquickening.ts';
import { parseSequence, writeSequence, type SsdActor } from './story/ssd.ts';
import { planShellTrims } from './ootfshell.ts';
import { convertStompPlayers, pcStompPlayer } from './ootfstomp.ts';
import {
    convertPcSequences,
    parsePcSequence,
    type RefLookup,
    pcLevelFov,
    skeletonChannelMap,
    sequenceSoundRefs,
    sequenceSsdStem,
    unplayedSceneActors,
    ssdPackFiles,
    usedIdsOf,
} from './ootfseq.ts';
import { SrscReader } from './srsc.ts';
import { ClassIdPinner, type ClassIdPins } from './savelayout.ts';
import { reclassTarget, type SaveEffectSwap, type SaveReclass, type SaveRelink } from './saverevisions.ts';
import {
    PC_LIQUID_MATERIAL_CLASS,
    TERRAIN_TEXTURE_SLOT,
    TERRAIN_TXD_PATH,
    limitVisibleEntries,
    ps2CellFlags,
    TerrainTextureBuilder,
    buildTerrainPoolTxd,
    convertTerrainTextures,
    findSplatDbIndex,
    findTerrainDbIndex,
    type TerrainTextureOptions,
} from './ootfterrain.ts';
import {
    applyCampaignExits,
    campaignExitStrings,
    campaignTitle,
    normalizeLevelRef,
    planCampaign,
    transitionFieldIndex,
    exitDetectorParams,
    type CampaignPlan,
} from './ootfcampaign.ts';
import {
    applyLevelMusic,
    findMusicTriggers,
    musicTriggerClassNames,
    pcInitialMusicId,
    pcInterfaceMusic,
} from './ootfmusic.ts';
import { buildOotfMusicPack, type OotfMusicPack } from './ootfdmusic.ts';
import {
    addAutoPlayStomp,
    applyPuzzleLogic,
    consumeItemsOnPickup,
    pcFieldNumber,
    relayDetectorSequences,
    setNamedParam,
} from './ootfpuzzle.ts';
import { hideLightMarkers } from './ootfmarkers.ts';
import { isSeamPlacement, touchingModelOffsets, type SeamPlacement } from './ootfcoincident.ts';
import { pcTransitionSequences, relayExitSequences } from './ootfexitseq.ts';
import {
    PUSH_SPHERE_REACH,
    addPushFloor,
    findPushPuzzles,
    modelBoxOf,
    modelTriangles,
    plateSinkDistance,
    pushFloor,
    pushPuzzleSoundRefs,
    pushableBounds,
    standsOnModel,
    worldBox,
    type FloorTriangle,
} from './ootfpush.ts';
import { encodePs2Texture, type Ps2TextureOptions, type TextureMode } from './ootftex.ts';
import { TextPlan, isTextField, parseRrcStrings, rewriteClassTextDefaults, rewriteObjectTexts } from './ootftext.ts';
import {
    asciiLevelTitle,
    assertOotfSource,
    checkOotfSource,
    introTemplateWarning,
    detectOotfLanguage,
    type OotfLanguageGuess,
    OotfSourceError,
    isOotfAirArenaLevel,
    isOotfArenaLevel,
    ootfLevelKey,
    pickRrcPath,
    type OotfSourceProfile,
} from './ootfsource.ts';
import { writePs2Srsc, type Ps2Entry } from './ootfcontainer.ts';
import {
    ENGINE_CLASSES,
    FADER_RFL,
    GENERATOR_RFL,
    PS2_SUBSTITUTES,
    aliasSquash,
    buildClassEntries,
    cloneClassRecord,
    isArrowFlame,
    PARTICLE_TRAIL_RFL,
    particleTrailTextures,
    keepsPcDefaults,
    pcDefaultsSkipped,
    setSynthesizedDefaults,
    levelPropertiesParams,
    patchRecordModel,
    planClassMapping,
    type ClassPlan,
    type PcClassIn,
    type PlanOptions,
    type Ps2OdbIn,
    type Synthesized,
} from './ootfclass.ts';
import { OotfAssetBuilder, type AssetReport } from './ootfassets.ts';
import {
    type Ps2TextureSwapOptions,
    effectiveSubstitutions,
    effectiveTerrainSubstitutions,
    resolvePs2Substitutes,
} from './ootfps2tex.ts';
import {
    type Ps2ModelSwapOptions,
    classCompanionRef,
    discModelMismatch,
    effectiveModelSubstitutions,
    modelKey,
    planPs2Models,
    type Ps2ModelSubstitution,
} from './ootfps2model.ts';
import { readPs2Neutral, type PcModel } from './ootfmodel.ts';
import { heldItemRecords, type HeldItemRecords } from './ootfdisplaylist.ts';
import { TXD_ENTRY_TYPE } from './txd.ts';
import type { DiscModelSource } from './ootfassets.ts';
import { ownModelClasses, ROPE_RFL } from './ootfownmodel.ts';
import { REFERENCE_ENGINES, deliberateOmission, pcParamAlias } from './ootfcoverage.ts';
import { loadPcLevel, parsePcOdbClasses, pcLevelName, resolvePcPath, type PcFileSource, type PcLevel } from './pc.ts';
import {
    classDefaultReferences,
    classReferenceClosure,
    ownedClassKey,
    relocateClassDefaultReferences,
} from './ootfclassrefs.ts';
import {
    CELL_SIZE,
    LVL_TYPE_LAYERS,
    TEX_INVISIBLE,
    parsePs2Terrain,
    terrainGroundBelow,
    terrainHeightAt,
} from './terrain.ts';
import {
    footprintBase,
    footprintSamples,
    groundSnap,
    isGroundableProp,
    isGroundableTree,
    meshUnder,
    modelFoot,
    nativeModelLift,
    placeMesh,
    treeGroundingOn,
    turretOnBase,
    trunkFootprint,
    type PlacedMesh,
} from './ootftreeground.ts';
import { engineClassInfo } from './ootfclass.ts';
import { dropStompFader, holdLevelStartFaders } from './ootffade.ts';
import { odbStemForDependency } from './odb.ts';
import {
    animName,
    parsePs2Anim,
    parseSkeleton,
    ps2AnimFlags,
    writePs2Anim,
    type PcAnim,
    type Skeleton,
} from './ootfanim.ts';
import { buildRig, invertMat12, localToWorld, mat12ToQuat, mulMat12 } from './skeleton.ts';
import { bindBasis, convertPcAnimToPs2 } from './ootfcreature.ts';
import { addBlowUpPropActors, addBlowUpProps, type BlowUpProp } from './ootfblowup.ts';
import {
    PICKUP_GENERATOR_PS2_PARAMS,
    addPickupGenerators,
    addQuickeningGenerators,
    inertPowerUpRecord,
    timerBlowUpToOn,
    type PickupGenerator,
    type QuickeningGenerator,
} from './ootfgenerators.ts';
import {
    dragonChannelMap,
    dragonFlightClips,
    dragonPartners,
    dragonReadyClip,
    isDragonPair,
    nativeDragonClips,
    retargetDragonClip,
} from './ootfdragon.ts';
import { sampleClip } from './anim.ts';
import { MOD_CHARACTER, parseModel, parseModelName } from './model.ts';
import {
    FLAME_CARRIER_MODEL,
    FLAME_FIRE_FIELD,
    FLAME_RFL,
    FLAME_SMALL_TORCH,
    flameFoot,
    flameOffset,
    isSmallFlame,
    moveClassRef,
    movedClassData,
    uprightPolygons,
} from './ootfflames.ts';
import { SSD_SEQUENCE } from './resources.ts';
import {
    type HandHold,
    chooseRetargetTarget,
    creatureChannelTable,
    leafFramePairs,
    lowestFoot,
    matchJoints,
    retargetCreature,
    rigSize,
} from './ootfretarget.ts';
import {
    applyMapOverride,
    classFieldIndex,
    defaultLevelMap,
    isMapClass,
    mapClassValues,
    mapPixelOf,
    mapTextureImage,
    type LevelMapOverride,
    type LevelMapSpec,
} from './ootfmap.ts';

/**
 * One call from an Order of the Flame level to everything a PS2 mod pack needs: the converted LVL parts, the new
 * MOD / TXD / DB files for the models and textures, new ODB class records, patched `.DB` files, and a report. Stages are
 * independent: when one throws, the report says so and the level falls back to what the earlier stages produced
 * (terrain on the template's fallback texture, objects of existing PS2 classes only).
 *
 * Id maps kept consistent across the stages: textures (asset builder, `db` = the level dependency added for the shared
 * container), models (asset builder id, `db` = the dependency added to each target ODB's `.DB`), classes (plan).
 * Several levels converted together share one asset container, one class plan and the id maps.
 */

/** Directory-less name of the shared asset container ("Common\OotFCom\OotFCom" on the virtual disc). */
/** Levels whose own sequence the PC engine plays at the load (the Ruined Village Book's "backstory"). */
const AUTO_PLAY_LEVEL = /ruined village book\.lvl$/i;
/** Engine message a Timer sends for its Trigger Message 5 (0x1000 + 5): what the Book's level Timer gave its exit. */
const EXIT_TIMER_MESSAGE = 0x1005;
/**
 * The end messages of an auto-play level's scene: one to each of the level's Level Transitions (PC class 55), the message its
 * level Timer sends. The runtime takes such a message as the Book's exit (drakan_levelchange.cpp, exitHandlerEntry).
 */
function autoPlayEndMessages(pc: PcLevel, idMap: ReadonlyMap<number, number>): EndMessage[] {
    const out: EndMessage[] = [];
    for (const o of pc.list.objects) {
        if (pc.classes.get(o.dbIndex)?.get(o.classId)?.rflClass !== 55) continue;
        const ref = idMap.get(o.id);
        if (ref !== undefined) out.push({ ref, message: EXIT_TIMER_MESSAGE, name: 'Level Exit' });
    }
    return out;
}
/** PC "GUI Builder" (engine class 141): the Intro's last scene sends it a message, which on the PC ends the Intro. */
const GUI_BUILDER_RFL = 141;
/**
 * The converted scenes of `pc` that end the level on the PC by a message to its GUI Builder ("Intro 3" at 16.39 s), with the
 * time of that message. A cut-scene level whose exit a Timer fires (the Intro) has them send the exit its Timer's message
 * there instead, so a skipped scene ends the level at once (issue 25: skipping the owl shot left the landscape standing until
 * the 41.4 s Timer, about half a minute).
 */
async function guiEndScenes(
    pc: PcLevel,
    src: PcFileSource,
    seqIds: ReadonlyMap<string, number>,
): Promise<{ id: number; time: number }[]> {
    const gui = new Set(
        pc.list.objects
            .filter((o) => pc.classes.get(o.dbIndex)?.get(o.classId)?.rflClass === GUI_BUILDER_RFL)
            .map((o) => o.id),
    );
    if (!gui.size) return [];
    const out: { id: number; time: number }[] = [];
    const readers = new Map<string, SrscReader | null>();
    const prefix = `${pc.path}|`;
    for (const [key, id] of seqIds) {
        if (!key.startsWith(prefix)) continue;
        const rest = key.slice(prefix.length);
        const bar = rest.lastIndexOf('|');
        const ow = rest.slice(0, bar);
        const ref = Number(rest.slice(bar + 1));
        if (!readers.has(ow)) {
            const bytes = await src.read(`${ow}.ssd`);
            readers.set(ow, bytes ? await SrscReader.fromBytes(bytes) : null);
        }
        const reader = readers.get(ow);
        const e = reader?.entries.find((x) => x.type === SSD_SEQUENCE && x.id === (ref & 0xffff));
        if (!reader || !e) continue;
        let seq: PcSequence;
        try {
            seq = parsePcSequence(e.id, e.sub, (await reader.read(e)).data);
        } catch {
            continue; // reported by the sequence stage
        }
        const times = seq.actors
            .filter((a) => gui.has(a.objectId))
            .flatMap((a) => a.actions.filter((x) => x.type === 7).map((x) => x.time));
        if (times.length) out.push({ id, time: Math.max(...times) });
    }
    return out;
}
/**
 * Adds end messages to the converted sequence `id` in the pack's SSD files (the exit relay's last scene, ootfexitseq.ts).
 * False when the sequence is not there exactly once or does not parse.
 */
/**
 * Adds door holds (`addSceneDoorHolds`) to the converted scenes `ids` of `files`: `doorsOf` names the doors a scene must hold,
 * from its actors. Returns the number of holds added.
 */
function holdSceneDoors(
    files: Record<string, Uint8Array>,
    ids: readonly number[],
    doorsOf: (actors: readonly SsdActor[]) => number[],
): number {
    let added = 0;
    for (const id of new Set(ids)) {
        const keys = Object.keys(files).filter((k) => new RegExp(`\\.SSD/0311_${id}_\\d+\\.bin$`, 'i').test(k));
        if (keys.length !== 1) continue;
        const key = keys[0]!;
        const m = /0311_(\d+)_(\d+)\.bin$/i.exec(key)!;
        const seq = parseSequence(Number(m[1]), Number(m[2]), files[key]!);
        if (!seq) continue;
        const doors = doorsOf(seq.actors);
        if (!doors.length) continue;
        added += addSceneDoorHolds(seq.actors, doors, DOOR_AUTO_OPEN_OFF, DOOR_AUTO_OPEN_ON);
        seq.slots = seq.actors.reduce((n, a) => Math.max(n, a.slot + 1), 1);
        files[key] = writeSequence(seq);
    }
    return added;
}

/** Clip name for matching a PC clip with a disc clip: lower case, without a dotted suffix ("run.rea" -> "run"). */
export function clipKey(name: string): string {
    return name
        .trim()
        .toLowerCase()
        .replace(/\.[a-z0-9]+$/, '');
}

function rewriteSceneEnd(files: Record<string, Uint8Array>, id: number, messages: readonly EndMessage[]): boolean {
    const keys = Object.keys(files).filter((k) => new RegExp(`\\.SSD/0311_${id}_\\d+\\.bin$`, 'i').test(k));
    if (keys.length !== 1) return false;
    const key = keys[0]!;
    const m = /0311_(\d+)_(\d+)\.bin$/i.exec(key)!;
    const seq = parseSequence(Number(m[1]), Number(m[2]), files[key]!);
    if (!seq) return false;
    addEndMessages(seq.actors, messages);
    seq.slots = seq.actors.reduce((n, a) => Math.max(n, a.slot + 1), 1);
    files[key] = writeSequence(seq);
    return true;
}

/**
 * Where an exit scene brings the player on before her last walk onto the exit: the last transform key of the player actor
 * (the level's player object, PC class 9, or an actor named Rynn) that lies more than 500 units from her final key. The
 * church stair: the foot of the stair, where "Book 1B" shows her before she walks onto the exit. Null without such a key.
 */
function sceneFootPoint(pc: PcLevel, seq: PcSequence): [number, number, number] | null {
    const isPlayer = (a: PcSeqActor): boolean => {
        const o = a.actorType === 1 ? pc.list.objects.find((x) => x.id === a.objectId) : undefined;
        return (o && pc.classes.get(o.dbIndex)?.get(o.classId)?.rflClass === 9) || /^w?rynn$/i.test(a.name.trim());
    };
    for (const a of seq.actors) {
        if (!isPlayer(a)) continue;
        const keys = a.actions
            .filter((x) => x.type === 0 && x.payload.length >= 28)
            .map((x) => {
                const dv = new DataView(x.payload.buffer, x.payload.byteOffset, x.payload.byteLength);
                return [dv.getFloat32(16, true), dv.getFloat32(20, true), dv.getFloat32(24, true)] as [
                    number,
                    number,
                    number,
                ];
            });
        const last = keys[keys.length - 1];
        if (!last) continue;
        for (let i = keys.length - 2; i >= 0; i--) {
            const k = keys[i]!;
            if (Math.hypot(k[0] - last[0], k[1] - last[1], k[2] - last[2]) > 500) return k;
        }
    }
    return null;
}
/** Levels whose transition exit scenes are not relayed (see the exits stage). */
const EXIT_SCENE_SKIP = /volcano\.lvl$/i;
/**
 * The Book's backstory plays and ends the level (BOOK_SCENE_SECONDS); OOTF_BOOK_SCENE=0 leaves it out. The thin strip it once
 * showed was the runtime's loading-screen hold, not the level (journal 2026-11-09/ootf-book-scene.md).
 */
const bookSceneOn = (): boolean =>
    (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.['OOTF_BOOK_SCENE'] !==
    '0';
/**
 * Aspect a level of flat picture scenes is shown at: the PC game's only one. `OOTF_PICTURE_FILL=1` writes `4:3 fill`
 * instead (the runtime then cuts the top and bottom so the picture fills a wide window; off by default, see the journal
 * 2026-11-12/ootf-church-cinematic.md for the comparison).
 */
export const PICTURE_SCENE_ASPECT = '4:3';
export const OOTF_COMMON_STEM = 'OOTFCOM';
const COMMON_DIR = 'files/ENGLISH/COMMON/OOTFCOM';
const COMMON_DEP = 'Common\\OotFCom\\OotFCom';

/** Engine classes of particle effects: not cloned into template ODBs by default (see `modelFor` in the plan stage). */
const CROSS_FX_RFL: ReadonlySet<number> = new Set([43, 71, 97]);
const NATIVE_ICE_MODELS: ReadonlyMap<number, string> = new Map([
    [3671, 'iceshot'],
    [3809, 'ice shard'],
    [3823, 'ice fallout trail'],
]);

export interface OotfPs2Context {
    /** Template level (e.g. LEVEL1NA.LVL): header, dependency table, object list of singletons and every other entry. */
    template: SrscReader;
    /** PS2 ODBs by upper-case stem (`LEVEL1ON`). Only those named by the template's dependency table are used. */
    odbs: ReadonlyMap<string, SrscReader>;
    /** `.DB` text of each ODB stem with its disc directory (`ENGLISH/LEVELS/LEVEL1ON`); lets models be added to an ODB. */
    dbFiles?: ReadonlyMap<string, { dir: string; text: string }>;
    /** PS2 SSDs by upper-case stem (`LEVEL1ON`): the targets of converted sequences (their ids must not be reused). */
    ssds?: ReadonlyMap<string, SrscReader>;
    /** The template's splat TXD (`LEVEL1TS.TXD`); converted terrain textures are appended to it (ootfterrain.ts). */
    splatTxd?: Uint8Array;
    /**
     * The template's `Proc Textures` TXD (`PROCTEES.TXD`). When given, converted terrain textures are appended to it and
     * shipped as a replacement at `TERRAIN_TXD_PATH`; this is the only terrain texture route verified in the game
     * (docs/journal/2026-10-31/ootf-terrain.md). Takes precedence over `splatTxd`.
     */
    procTxd?: Uint8Array;
    /**
     * The host ODB's own MOD / TXD (`RESOURES.MOD` / `.TXD`). Converted models and their textures are appended to these and
     * shipped as whole-file replacements; classes cloned for the new models live in the same ODB, so their model ref is
     * `db 0` and no `.DB` or dependency changes (those stopped the Intro from loading, ootf-ingame.md bisect).
     */
    hostMod?: SrscReader;
    hostTxd?: SrscReader;
    /** The host ODB's ADB (`RESOURES.ADB`): converted creature clips are added as `new/<HOST>.ADB/` entries past its ids. */
    hostAdb?: SrscReader;
    /** The host ODB's SDB (RESOURES.SDB): converted sounds are added to it as `new/<HOST>.SDB/` entries with free ids. */
    hostSdb?: SrscReader;
    /** The disc's PS2MUSIC.SDB: the rendered OotF music is added to it with free ids (without it the PAL id layout is assumed). */
    musicSdb?: SrscReader;
    /**
     * PS2 MOD / ADB containers by upper-case stem (`NPCS`) beyond the host's: they tell which templates of ODBs that list the host are
     * skinned (clones go into those ODBs, model refs use the host's `db` there) and which PS2 rig and clips a name-mapped creature has.
     */
    mods?: ReadonlyMap<string, SrscReader>;
    adbs?: ReadonlyMap<string, SrscReader>;
    /**
     * The PS2 player's MOD / ADB (`SYSTEM.MOD` / `SYSTEM.ADB`, stem `playerStem`, default SYSTEM). Kept apart from `mods` / `adbs` so
     * the player is never name-mapped or overridden; only the PC clips the converted scenes play on the player are retargeted onto
     * its rig and added as NEW clips of its ADB (a sequence's animation ref resolves in the actor model's own ADB, and the PS2
     * Rynn's is SYSTEM.ADB). Without them the player's scene clips cannot be resolved and Rynn slides through her scenes.
     */
    playerMod?: SrscReader;
    playerAdb?: SrscReader;
    playerStem?: string;
    /**
     * Own MOD / TXD of template ODBs that may host converted models (`LEVEL1ON`, `WORLDCON`, `FX`, `MOUNTAON`), by upper-case stem.
     * Classes cloned from those ODBs (doors, gates, switches, ladders, ropes, flames: no template with a model in the host ODB) get
     * their converted model appended to that ODB's own MOD / TXD and name it with `db 0`, as a disc class of that ODB does.
     * (Naming a RESOURES model through the template ODB's `.DB` index hung the level load.)
     */
    hostFiles?: ReadonlyMap<string, { mod: SrscReader; txd: SrscReader }>;
    /** Upper-case names of the XDBs on the disc (`SYSTEM.XDB`). A class in an ODB without one (FX) gets no text ids: its string defaults are blanked. */
    xdbFiles?: ReadonlySet<string>;
    /**
     * Reads a TXD of the disc by its path relative to the language folder (`WORLDCON/WORLDCON/WORLDCON.TXD`): the source of the
     * Drakan 2 textures `OotfPipelineOptions.ps2Textures` copies in place of OotF ones. Without it no texture is replaced.
     */
    readPs2Txd?: (discPath: string) => Promise<Uint8Array | null>;
}

export interface OotfPipelineOptions {
    /**
     * Class ids of the previous build of the pack (`classIdPins` of its files): classes keep their ids and new ones are
     * added above them, so saves of the previous pack stay valid (savelayout.ts). Default none (ids in plan order).
     */
    classIdPins?: ClassIdPins;
    /** Lower trees that float over the ground all round onto it (ootftreeground.ts). Default true; env DRAKAN_TREE_GROUNDING=off. */
    treeGrounding?: boolean;
    textures?: boolean;
    /** Terrain texture conversion options (first id, max size, texture cap). */
    terrain?: TerrainTextureOptions;
    /** Put the terrain textures in the shared container (OOTFCOM.TXD, own dependency) instead of the splat TXD. */
    terrainInCommon?: boolean;
    /** Rewrite PS2 shading flags (high byte 0xff = opaque). Default true; collision holes are always converted. */
    terrainShading?: boolean;
    /** Debug: map each PC terrain texture to one of the template's own terrain textures (tests the blob path without new TXD data). */
    terrainDiscTextures?: boolean;
    models?: boolean;
    /** Cap on new ODB class records (see the plan stage). */
    maxNewClasses?: number;
    /** With `maxNewClasses`: keep classes whose model is a converted skinned model before the classes with the most objects. */
    preferCreatures?: boolean;
    /** Convert skinned models with their skeletons and clips (default true). */
    skinned?: boolean;
    /**
     * Refine the OotF characters that keep their PC model (ootfskinupgrade.ts: smoother mesh, a jaw that moves while they
     * speak in scenes). Default: the `DRAKAN_MODEL_UPGRADE` environment switch (`modelUpgradeFilter`), on when unset.
     */
    modelUpgrade?: boolean;
    /**
     * Authored replacement meshes (ootfauthored.ts, files made by the Blender scripts): a character whose PC model name has
     * one is drawn with it, with UVs, textures and weights taken from the PC model. Off with `modelUpgrade: false`.
     */
    authoredModels?: readonly AuthoredModel[];
    /**
     * Name-mapped creatures (PC class with a same-named PS2 class): retarget the PC clips onto the PS2 rig when it shares at least half
     * of the PC joints (overrides the PS2 clips of the same name), else convert the PC model instead (default true).
     */
    retarget?: boolean;
    /**
     * Clone classes that need a model (doors, switches ...) from template ODBs in `OotfPs2Context.hostFiles` when the host ODB has no
     * template; the converted model goes into that ODB's own MOD / TXD (default on when `hostFiles` is given; env OOTF_XODB=0 turns it off).
     */
    crossOdb?: boolean;
    /** Generate the 0x0211 display list for every static model, not only trees (default off; env OOTF_DL_ALL=1 turns it on). */
    displayListAll?: boolean;
    /** Stem of the host ODB (default RESOURES). */
    hostStem?: string;
    classes?: boolean;
    singletons?: boolean;
    /** Plan the campaign (titles, exits, strings) when more than one level is converted (default true). */
    campaign?: boolean;
    music?: boolean;
    /**
     * Render the PC DirectMusic segments of the install's `Music.rrc` into PS2MUSIC.SDB tracks (title menu, level start, music
     * triggers; ootfdmusic.ts). Default true; false (or no Music.rrc) keeps the palette of disc tracks.
     */
    ootfMusic?: boolean;
    /** Rewrite text defaults / parameters to new XDB strings (default true). */
    texts?: boolean;
    sounds?: boolean;
    /**
     * With `sounds`: convert the sounds that the PC classes name in their own defaults (death and hit voices, loops, door and
     * pickup sounds) and write them into the converted class records (ootfclasssounds.ts). Default true; false keeps the
     * template's sound defaults in every clone, as before.
     */
    classSounds?: boolean;
    /**
     * With `classSounds`: a PC sound field without a sound clears the template's (Drakan 2) sound in the clone. Default false:
     * the clone keeps the Drakan 2 sound there.
     */
    classSoundsClear?: boolean;
    /**
     * With `classSounds`: OotF creatures cloned from a different Drakan 2 creature whose template voices are emptied where the
     * PC class has none (ootfclasssounds.ts). Default `DEFAULT_TEMPLATE_VOICE_CLEARS`; `[]` keeps every template voice.
     */
    templateVoiceClears?: readonly TemplateVoiceClear[];
    /**
     * With `sounds`: Rynn and Arokh speak with their Order of the Flame voices in this campaign (ootfsoundswaps.ts). Their
     * records stay Drakan 2's; the pack's `sounds/swaps.ini` plays the PC clips in place of the Drakan 2 ones only while the
     * campaign is the current game. Default false: the Drakan 2 voices, as before.
     */
    pcVoices?: boolean;
    /**
     * With `sounds`: the grunts that the Drakan 2 Wartok models' standing and walking clips play. `drakan2` (default) keeps
     * them; `off` plays nothing there in this campaign (the Order of the Flame Wartoks have no idle sounds). Drakan 2 is not
     * changed either way.
     */
    wartokIdle?: 'drakan2' | 'off';
    sequences?: boolean;
    /**
     * Subtitle lines of the PC voice clips (ootfsubtitles.ts; made on the player's machine from the player's own audio). The
     * text of every converted clip is stored in its sound descriptor and the lines used are shipped as `story/subtitles.json`.
     */
    subtitles?: SubtitleTable;
    /** Name written into the header; default the PC level's name. */
    name?: (pc: PcLevel) => string;
    log?: (msg: string) => void;
    /**
     * Drakan 2 textures in place of OotF ones where the curated table has a counterpart (ootfps2tex.ts). Default on with
     * `DEFAULT_PS2_TEXTURE_SUBSTITUTIONS`; `{ enabled: false }` keeps every OotF texture. Needs `OotfPs2Context.readPs2Txd`.
     */
    ps2Textures?: Ps2TextureSwapOptions;
    /**
     * Drakan 2 models for OotF enemies and weapons where the curated table has a counterpart (ootfps2model.ts). Default on with
     * `DEFAULT_PS2_MODEL_SUBSTITUTIONS` (enemies keep the disc's own clips, `enemyAnimations: 'ootf'` retargets the PC clips
     * onto the disc rigs as before); `{ enabled: false }` converts the OotF models of the table's enemies and weapons.
     */
    ps2Models?: Ps2ModelSwapOptions;
    /**
     * The map screen of each level (ootfmap.ts): every campaign level gets a Map class with its Order of the Flame parchment and
     * calibration (default on; `false` keeps the template's map). A record keyed by the lower-case PC level path replaces the
     * picture, the world rectangle or the covered part of the picture of that level.
     */
    levelMaps?: false | Readonly<Record<string, LevelMapOverride>>;
}

export interface OotfStageResult {
    stage: string;
    ok: boolean;
    error?: string;
}

export interface OotfLevelOut {
    pcPath: string;
    title: string;
    /** A multiplayer arena (by the level's name id, else its `Multiplayer/` folder): see `isOotfArenaLevel`. */
    arena: boolean;
    arenaPickups?: OotfArenaPickup[];
    arenaOrder?: number;
    arenaLoadout?: number[];
    arenaDragon?: OotfNeutralDragon;
    parts: Ps2LevelParts;
    /** Per-level splat files to ship instead of the template's (`TXD` = template splat TXD plus the terrain textures). */
    splats: Record<string, Uint8Array>;
}

/** What became of one PC class (per level): the audit behind docs/journal/2026-11-01/ootf-props-audit.md. */
export interface ClassAuditRow {
    pcPath: string;
    /** PC `db:id` of the class in the level's dependency table. */
    key: string;
    name: string;
    rfl: number;
    kind: string;
    /** Objects of the class placed in the PC level. */
    objects: number;
    /**
     * `name-mapped` = same-named PS2 class (PS2 model), `cloned` = new record (PC model when `model` is set), `omitted` = left
     * out on purpose (`deliberateOmission`: reason is its kind, detail the note), `unsupported` = a gap.
     */
    outcome: 'name-mapped' | 'cloned' | 'omitted' | 'unsupported';
    ps2Name?: string;
    template?: string;
    /** `UnsupportedReason`, `max-classes`, `no-plan`, `reference-only`, or the `OmissionKind` of an `omitted` row. */
    reason?: string;
    detail?: string;
    /** The PC class names a model: converted (`ok`), why it was skipped, or `none` when the class has no model. */
    model: 'none' | 'ok' | string;
    /** The PS2 class the object got has a model block. */
    ps2HasModel?: boolean;
}

export interface OotfPipelineResult {
    classAudit: ClassAuditRow[];
    levels: OotfLevelOut[];
    /** Mod-pack files that are not the LVL: `files/...` and `new/...` / `overrides/...` entries. */
    files: Record<string, Uint8Array>;
    stages: OotfStageResult[];
    assets: AssetReport | null;
    classPlan: ClassPlan | null;
    warnings: string[];
    /** Language of the PC install and the source checks (ootfsource.ts); null when no level loaded. */
    source: OotfSourceProfile | null;
    /** The rendered OotF music (PC id -> PS2MUSIC.SDB id, title track); null when not rendered. */
    music: OotfMusicPack | null;
    /** Converted voice clips that got subtitle text (`OotfPipelineOptions.subtitles`). */
    subtitles?: { lines: number; language: string };
    /**
     * Levels whose scenes frame flat pictures for a 4:3 screen (the Ruined Village Book's paintings): PS2 level title ->
     * the aspect they must be shown at. The pack manifest carries it as `level_aspect`.
     */
    levelAspect?: Record<string, string>;
    /**
     * Relayed exits that the pack offers again after a backed-out save and that close once taken (ootfexitseq.ts):
     * `PS2 level title @ x, y, z` of the exit object. The pack manifest carries them as `one_way_exits`.
     */
    oneWayExits?: string[];
    /**
     * Effects the conversion retired from objects that spawned them (a falling tree's Mover carried its template's
     * "Special Effect" flame): the class, its inert twin of the same engine class (same database) and where the object
     * stands. Saves of an earlier pack restore such spawned effects; the pack's `save_replaced_effects` (saverevisions.ts)
     * lets the game give them the inert class when it loads such a save.
     */
    saveEffectSwaps?: SaveEffectSwap[];
    /** Dragons and the Dragon Power-ups they link, per level (the pack's `save_relinked_powerups`, saverevisions.ts). */
    saveRelinks?: SaveRelink[];
    /** Zone-culling togglers per level title (the pack's `save_reset_togglers`, saverevisions.ts). */
    saveTogglers?: Record<string, number[]>;
    /** Level objects whose saved records an old save must give another class (the pack's `save_reclassed_objects`). */
    saveReclasses?: SaveReclass[];
    /** `<level title>|<object id>` -> the object an old save must still name for the id to be added (saverevisions.ts). */
    saveAddRequires?: Record<string, number>;
    /** Drakan 2 textures used in place of OotF ones (`OotfPipelineOptions.ps2Textures`), and rows that could not be used. */
    ps2Textures?: { used: { ootf: string; ps2: string; label: string }[]; skipped: { ootf: string; reason: string }[] };
    /** Drakan 2 models used for OotF classes (`OotfPipelineOptions.ps2Models`), by OotF class name. */
    ps2Models?: { used: { ootf: string; ps2: string; label: string; category: string }[] };
}

const hex4 = (n: number): string => n.toString(16).padStart(4, '0');

/** Engine id of the PS2 particle effect (fire, sparks: "Flaming BoltFire Effect" and the torch fires). */
const PARTICLE_EFFECT_RFL = 67;
/** Sprite animation (a textured card that grows, fades and may animate its frames): smoke, puffs and explosions. */
const SPRITE_ANIMATION_RFL = 1;
/** The fields an inert twin of a particle effect sets to 0: nothing is drawn or heard. */
const INERT_EFFECT_FIELDS = [
    'Flame Particle Texture',
    'Max Particles per sec',
    'Length (lu)',
    'Start Sound',
    'Looped Sound',
];

function cloneObject(o: LvlObject, id: number): LvlObject {
    return {
        ...o,
        id,
        pos: [...o.pos],
        rot: [...o.rot],
        scale: o.scale ? [...o.scale] : null,
        links: [],
        params: o.params.map((p) => ({ ...p, nameRaw: p.nameRaw.slice() })),
        data: [...o.data],
    };
}

/** The culling rewrite of the scenes of PC scene file `container` (path without extension), if it has a plan. */
function cullRewrite(culling: LevelCulling | null, container: string): ((seq: PcSequence) => PcSequence) | undefined {
    const plan = culling?.plans.get(sceneFileKey(container));
    return plan ? (seq) => applyCulling(seq, plan) : undefined;
}

async function buildPs2OdbIn(stem: string, dbIndex: number, odb: SrscReader): Promise<Ps2OdbIn> {
    const classes = await parseOdbClasses(odb);
    const raw = new Map<number, Uint8Array>();
    const group = new Map<number, number>();
    for (const e of odb.entries) {
        if (e.type !== ODB_CLASS_TYPE) continue;
        raw.set(e.id, await odb.readRaw(e));
        group.set(e.id, e.sub);
    }
    const fe = odb.entries.find((e) => e.type === ODB_FIELDS_TYPE);
    return {
        dbIndex,
        file: `${stem}.ODB`,
        classes,
        raw: (id) => raw.get(id),
        group: (id) => group.get(id),
        fieldLists: fe ? { id: fe.id, sub: fe.sub, stored: await odb.readRaw(fe) } : undefined,
    };
}

function owner(pc: PcLevel, db: number): string | null {
    const p = pc.odbPaths.get(db);
    return p ? p.replace(/\.odb$/i, '') : null;
}

/** Test aid: OOTF_TEXMODE=auto|indexed|truecolor and OOTF_TEXMAX=<edge> and OOTF_TEXPIX=<pixels> override the texture writer defaults. */
function ootfTextureEnv(): Ps2TextureOptions | undefined {
    const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
    const mode = env?.['OOTF_TEXMODE'];
    const max = Number(env?.['OOTF_TEXMAX'] ?? 0);
    const pix = Number(env?.['OOTF_TEXPIX'] ?? 0); // largest 32 bpp texture, in pixels (Infinity = never quantise)
    if (!mode && !max && !pix) return undefined;
    return {
        ...(mode ? { mode: mode as TextureMode } : {}),
        ...(max ? { maxSize: max } : {}),
        ...(pix ? { maxTruecolorPixels: pix } : {}),
    };
}

/** A PC `Multiplayer/*` level (an arena, not a campaign chapter). */
export function isOotfArenaPath(path: string): boolean {
    return /^multiplayer[\\/]/i.test(path);
}

/** Convert one or more PC levels that share an asset container and class plan. */
export async function convertOotfLevels(
    src: PcFileSource,
    pcPaths: readonly string[],
    ps2: OotfPs2Context,
    opt: OotfPipelineOptions = {},
): Promise<OotfPipelineResult> {
    const log = opt.log ?? (() => {});
    const dbgEnv0 = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};
    const res: OotfPipelineResult = {
        classAudit: [],
        levels: [],
        files: {},
        stages: [],
        assets: null,
        classPlan: null,
        warnings: [],
        source: null,
        music: null,
    };
    const stage = async <T>(name: string, fn: () => Promise<T>): Promise<T | null> => {
        try {
            const v = await fn();
            res.stages.push({ stage: name, ok: true });
            return v;
        } catch (e) {
            const msg = e instanceof Error ? `${e.message}` : String(e);
            res.stages.push({ stage: name, ok: false, error: msg });
            res.warnings.push(`stage ${name} failed: ${msg}`);
            log(`stage ${name} failed: ${msg}\n${(e as Error).stack ?? ''}`);
            return null;
        }
    };

    const tplHeader = parseLevelHeader(
        await ps2.template.readRaw(ps2.template.entries.find((x) => x.type === LVL_TYPE_HEADER)!),
    );
    const tplList = parseObjectList(
        await ps2.template.readRaw(ps2.template.entries.find((x) => x.type === LVL_TYPE_OBJECTS)!),
    );
    const layersEntry = ps2.template.entries.find((x) => x.type === LVL_TYPE_LAYERS)!;
    const layersRaw = await ps2.template.readRaw(layersEntry);
    const introWarn = introTemplateWarning(tplHeader.dependencies.map((d) => d.path.text));
    if (introWarn) res.warnings.push(`template: ${introWarn}`);
    const fallback = dominantTexture(parsePs2Terrain(layersRaw));
    const discRefs = (() => {
        const n = new Map<number, number>();
        for (const L of parsePs2Terrain(layersRaw))
            for (const r of L.cellTexLeft) if (r < 0xfffffffe) n.set(r, (n.get(r) ?? 0) + 1);
        return [...n]
            .sort((a, b) => b[1] - a[1])
            .slice(0, 12)
            .map((x) => x[0]);
    })();
    const classes = ps2ClassTables(tplHeader, await buildOdbIndex(new Map([...ps2.odbs])));

    const pcs: PcLevel[] = [];
    for (const p of pcPaths) {
        const pc = await stage(`load ${p}`, () => loadPcLevel(src, p));
        if (pc) pcs.push(pc);
    }
    if (pcPaths.length && !pcs.length) {
        // Every selected level failed to read: say so (with the reader's reasons) instead of returning an empty pack.
        const why = res.stages
            .filter((x) => !x.ok)
            .map((x) => `${x.stage}: ${x.error}`)
            .slice(0, 3);
        throw new OotfSourceError(
            `None of the ${pcPaths.length} selected level(s) could be read as Order of the Flame PC levels.\n` +
                `- ${why.join('\n- ') || 'unknown reason'}\n` +
                'Check that you chose the folder of the installed game (the one with the level folders and Dragon.rrc), not a disc image, ' +
                'and that the install is complete. Localized releases (for example German) are supported; if this install is one, ' +
                'please report it on GitHub issue #3 with the converter log.',
        );
    }

    // ---- campaign plan, text plan
    // Multiplayer/* levels are arenas, not campaign chapters: one conversion can hold both (a campaign pack and an arena
    // pack converted separately collide on RESOURES/WORLDCON/PROCTEES and on the new class ids). The arenas stay out of
    // the campaign plan (no exits, default titles) and sort after the chapters in `levels`.
    const campaignPcs = pcs.filter((p) => !isOotfArenaLevel(p));
    const arenaOrder = campaignPcs.length < pcs.length ? await readOotfArenaOrder(src) : new Map<string, number>();
    const campaignOn = opt.campaign !== false && campaignPcs.length > 1;
    // The install's language and the facts a localized install could break: fail here with the reasons instead of
    // writing a pack whose levels have lost classes or exits (docs/journal/2026-11-06/issue-3-localized-ootf.md).
    const rrc = await loadRrcStrings(src);
    if (pcs.length) {
        res.source = checkOotfSource(pcs, rrc, (c) => transitionFieldIndex(c.fields) >= 0, campaignOn);
        log(`source language: ${res.source.language.language} (${res.source.language.evidence})`);
        for (const w of res.source.warnings) res.warnings.push(`source: ${w}`);
        assertOotfSource(res.source);
    }
    const plan0: CampaignPlan | null = campaignOn ? planCampaign(campaignPcs, { prefix: 'OotF' }) : null;
    if (plan0) for (const w of plan0.warnings) res.warnings.push(`campaign: ${w}`);
    const textPlan = new TextPlan({ rrc: rrc.strings });

    // ---- shared assets
    const hostStem = (opt.hostStem ?? 'RESOURES').toUpperCase();
    const hostFile = `${hostStem}.ODB`;
    const hostDir = ps2.dbFiles?.get(hostStem)?.dir;
    const hostOk = !!(ps2.hostMod && ps2.hostTxd && hostDir);
    const maxId = (r: SrscReader | undefined, type: number): number =>
        (r?.entries ?? []).reduce((m, e) => (e.type === type ? Math.max(m, e.id) : m), 0);
    const hostGroup = ps2.hostMod?.entries.find((e) => e.type === 0x0200)?.sub ?? 1;
    // Drakan 2 textures for OotF ones (ootfps2tex.ts): read once here, copied by the asset builders on first use.
    const ps2Subs =
        ps2.readPs2Txd && opt.textures !== false
            ? await stage('drakan 2 textures', () =>
                  resolvePs2Substitutes(effectiveSubstitutions(opt.ps2Textures), ps2.readPs2Txd!),
              )
            : null;
    for (const s of ps2Subs?.skipped ?? [])
        res.warnings.push(`drakan 2 texture for ${s.row.ootf} not used: ${s.reason}`);
    const builder = new OotfAssetBuilder(src, {
        ps2Textures: ps2Subs?.byOotf,
        firstModelId: maxId(ps2.hostMod, 0x0200) + 1,
        firstTextureId: maxId(ps2.hostTxd, 0x0040) + 1,
        // Past every clip id of the host ADB and of the ADBs of ODBs that may host clones (the clips ship to each of them).
        firstAnimId:
            Math.max(maxId(ps2.hostAdb, 0x0501), ...[...(ps2.adbs?.values() ?? [])].map((a) => maxId(a, 0x0501)), 99) +
            1,
        skinned: opt.skinned,
        skinUpgrade: modelUpgradeFilter(opt),
        authored: authoredFilter(opt),
        texture: ootfTextureEnv(),
        displayList:
            (opt.displayListAll ??
            (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.['OOTF_DL_ALL'] ===
                '1')
                ? /./
                : undefined,
    });
    const splatDb = findSplatDbIndex(tplHeader);
    // `db` index the host has in the `.DB` of an ODB stem (0 for the host itself), null when it is not a dependency.
    const hostDbForStem = (stem: string): number | null => {
        if (stem === hostStem) return 0;
        const text = ps2.dbFiles?.get(stem)?.text;
        for (const m of text?.matchAll(/^(\d+)\s+(.+?)\s*$/gm) ?? []) {
            if (odbStemForDependency(m[2]!) === hostStem) return Number(m[1]);
        }
        return null;
    };
    // MOD / ADB container behind a `db` index of the ODB `stem` (0 = its own).
    const containerStem = (stem: string, db: number): string | null => {
        if (db === 0) return stem;
        const text = ps2.dbFiles?.get(stem)?.text;
        for (const m of text?.matchAll(/^(\d+)\s+(.+?)\s*$/gm) ?? []) {
            if (Number(m[1]) === db) return odbStemForDependency(m[2]!);
        }
        return null;
    };
    const modOf = (stem: string): SrscReader | undefined =>
        (stem === hostStem ? ps2.hostMod : undefined) ?? ps2.mods?.get(stem);
    const adbOf = (stem: string): SrscReader | undefined =>
        (stem === hostStem ? ps2.hostAdb : undefined) ?? ps2.adbs?.get(stem);
    /** Name-mapped creatures retargeted onto a PS2 rig (class, model container stem, model id, PC creature owner/ref, PS2 skeleton). */
    const retargetTodo: {
        pc: OdbClass;
        ps2Stem: string;
        modelId: number;
        sk: ReturnType<typeof parseSkeleton>;
        key: string;
    }[] = [];
    const retargetNotes: string[] = [];
    // Planned class key -> source clips actually written for its compatible native target rig.
    const sequenceRetargetMaps = new Map<string, Map<number, number>>();
    const player = playerClipBuilder(ps2);
    // Scene-only Wartoks (rfl 17 props cloned from the Lil' Goblin) shown with the disc Wartok model and rig (ootfps2model.ts).
    const sceneTocks = new Map<OdbClass, SceneTock>();
    const sceneClips = discClipWriter(adbOf);
    // Jaw clips of speaking scene actors (ootfskinupgrade.ts), by rig, SSD owner and PC sound ref; null = none possible.
    const jawClips = new Map<string, number | null>();
    /** PC classes whose converted model is cloned instead of name-mapping them to a PS2 class with a foreign rig. */
    const convertOwn = new Set<OdbClass>();

    // ---- classes (+ models for the classes that need one)
    const used = new Map<string, PcClassIn & { pc: PcLevel }>();
    for (const pc of pcs) {
        for (const o of pc.list.objects) {
            const cls = pc.classes.get(o.dbIndex)?.get(o.classId);
            const key = `${pc.path}|${o.dbIndex}:${o.classId}`;
            if (cls && !used.has(key)) used.set(key, { db: o.dbIndex, id: o.classId, cls, pc });
        }
        if (isOotfArenaLevel(pc) && !isOotfAirArenaLevel(pc)) {
            const starter = findOotfStartingWeapon(pc);
            if (starter) used.set(`${pc.path}|${starter.db}:${starter.id}`, { ...starter, pc });
        }
    }
    const ownerOf = new Map<OdbClass, string>();
    const ownedClasses = new Map<string, OdbClass>();
    for (const pc of pcs)
        for (const [db, table] of pc.classes) {
            const ow = owner(pc, db);
            if (!ow) continue;
            for (const [id, cls] of table) {
                ownerOf.set(cls, ow);
                ownedClasses.set(ownedClassKey(ow, id), cls);
            }
        }
    await stage('touching model faces', async () => {
        const uses = new Map<string, number>();
        const byLevel = [];
        for (const pc of pcs) {
            const staticMeshes = [];
            for (const at of pc.list.objects) {
                const cls = pc.classes.get(at.dbIndex)?.get(at.classId);
                const ow = cls && ownerOf.get(cls);
                if (!ow || !cls?.model) continue;
                const { db, id } = cls.model;
                await builder.registerOwner(ow);
                const container = builder.resolveContainer(ow, db);
                if (!container) continue;
                const source = container.toLowerCase();
                const key = `${source}#${id}`;
                uses.set(key, (uses.get(key) ?? 0) + 1);
                if (cls.rflClass === GROUND_OBJECT_RFL && isSeamPlacement(at))
                    staticMeshes.push({ source, key, owner: ow, db, id, at });
            }
            byLevel.push({ pc, staticMeshes });
        }
        for (const { pc, staticMeshes } of byLevel) {
            const placements: SeamPlacement[] = [];
            for (const { source, key, owner: ow, db, id, at } of staticMeshes) {
                if (uses.get(key) !== 1) continue;
                const model = await builder.readPcModel(ow, db, id);
                if (model && model.polygons.length > 4) placements.push({ source, model, at });
            }
            for (const [placement, offsets] of touchingModelOffsets(placements)) {
                builder.offsetSeamFaces(placement.source, placement.model.id, offsets);
                log(`touching model faces ${pc.path}: separated ${offsets.size} faces of "${placement.model.name}"`);
            }
        }
    });
    // Generators that show a model until they burst (the Ruined Village stone Arokh): the model becomes a prop of its own,
    // which the PS2 draws (ootfblowup.ts); its class is planned with the others and its scenes hide it with the generator.
    const blowUpProps = new Map<PcLevel, BlowUpProp[]>();
    for (const pc of pcs) {
        const props = addBlowUpProps(pc);
        if (!props.length) continue;
        blowUpProps.set(pc, props);
        for (const b of props) {
            const ow = owner(pc, b.db);
            if (ow) {
                ownerOf.set(b.cls, ow);
                ownedClasses.set(ownedClassKey(ow, b.classId), b.cls);
            }
            used.set(`${pc.path}|${b.db}:${b.classId}`, { db: b.db, id: b.classId, cls: b.cls, pc });
            log(
                `blow-up generator ${pc.path}: ${b.generator} shows its model through prop ${b.prop} ("${b.cls.name}")`,
            );
        }
    }
    // Generator logic the PS2 runs differently (ootfgenerators.ts): Timers that start generators with Blow Up send On, and
    // hidden power-ups a Visibility Toggler shows are released by a generator on the same message.
    const pickupGenerators = new Map<PcLevel, PickupGenerator[]>();
    /** Their placed crystals' converted classes, made inert after the class plan (and silent after the class sounds). */
    const inertPowerUps: ClassPlan['synthesized'][number][] = [];
    for (const pc of pcs) {
        const timers = timerBlowUpToOn(pc);
        for (const t of timers.fixed)
            log(
                `generator start ${pc.path}: timer ${t.timer} sends On instead of Blow Up to ${t.generators.join(' ')}`,
            );
        for (const t of timers.mixed)
            res.warnings.push(
                `${pc.path}: timer ${t.timer} blows up generators ${t.generators.join(' ')} with other objects; the PS2 generators end without releasing anything`,
            );
        const gens = addPickupGenerators(pc, (x, z, y) => terrainGroundBelow(pc.terrain, x, z, y));
        if (!gens.length) continue;
        pickupGenerators.set(pc, gens);
        for (const g of gens) {
            const ow = owner(pc, g.db);
            for (const [id, cls] of [
                [g.classId, g.cls],
                [g.shownId, g.shown],
            ] as const) {
                if (ow) {
                    ownerOf.set(cls, ow);
                    ownedClasses.set(ownedClassKey(ow, id), cls);
                }
                used.set(`${pc.path}|${g.db}:${id}`, { db: g.db, id, cls, pc });
            }
            log(
                `pickup generator ${pc.path}: power-up ${g.powerUp} ("${g.shown.name}") released by generator ${g.generator} ("${g.cls.name}") on the message of ${g.triggers.join(' ')} (toggler ${g.toggler}); the placed one is inert, without a model, under the ground`,
            );
        }
    }
    // Quickening Effects (PC engine 80, drawn round Arokh in the power-up scenes): a generator of the effect's lightning
    // that the scene moves onto Arokh and starts (ootfquickening.ts). After the pickup generators, whose ids it follows.
    const quickeningGenerators = new Map<PcLevel, QuickeningGenerator[]>();
    for (const pc of pcs) {
        const gens = addQuickeningGenerators(pc);
        if (!gens.length) continue;
        quickeningGenerators.set(pc, gens);
        for (const q of gens) {
            used.set(`${pc.path}|${q.db}:${q.classId}`, { db: q.db, id: q.classId, cls: q.cls, pc });
            log(
                `quickening generator ${pc.path}: effect ${q.effect} gets generator ${q.generator} of "${q.cls.name}", moved onto Arokh by its scene`,
            );
        }
    }
    // Trees Rynn fells over a gap (ootftree.ts): each gets a Mover class of its own model, planned with the other classes.
    const fallingTrees = new Map<
        PcLevel,
        { t: FallingTree; mover?: { db: number; id: number }; followers?: { db: number; id: number }[] }[]
    >();
    if (dbgEnv0['OOTF_NO_FALLING_TREES'] !== '1')
        for (const pc of pcs)
            await stage(`falling trees ${pc.path}`, async () => {
                const lengths = new Map<OdbClass, number>();
                const positions = new Map<OdbClass, ArrayLike<number>>();
                for (const o of pc.list.objects) {
                    const cls = pc.classes.get(o.dbIndex)?.get(o.classId);
                    const ow = cls ? ownerOf.get(cls) : undefined;
                    if (cls?.rflClass !== GROUND_OBJECT_RFL || !cls.model || !ow || lengths.has(cls)) continue;
                    if (!pcFieldNumber(pc, o, 'Push Over Mode')) continue;
                    const m = await builder.readPcModel(ow, cls.model.db, cls.model.id);
                    const box = m ? modelBoxOf(m.positions) : null;
                    if (box) lengths.set(cls, box.max[1]);
                    if (m) positions.set(cls, m.positions);
                }
                const sign = dbgEnv0['OOTF_TREE_TURN_SIGN'] === '-1' ? -1 : 1;
                const list: {
                    t: FallingTree;
                    mover?: { db: number; id: number };
                    followers?: { db: number; id: number }[];
                }[] = [];
                for (const t of findFallingTrees(
                    pc,
                    (c) => lengths.get(c),
                    (c) => positions.get(c),
                )) {
                    const table = pc.classes.get(t.tree.dbIndex)!;
                    const plan = (member: { o: LvlObject; cls: OdbClass }): { db: number; id: number } => {
                        const tab = pc.classes.get(member.o.dbIndex)!;
                        const id = freeClassId(tab);
                        const cls = fallingTreeMoverClass(t, id, sign, member);
                        tab.set(id, cls);
                        const ow = owner(pc, member.o.dbIndex);
                        if (ow) {
                            ownerOf.set(cls, ow);
                            ownedClasses.set(ownedClassKey(ow, id), cls);
                        }
                        used.set(`${pc.path}|${member.o.dbIndex}:${id}`, { db: member.o.dbIndex, id, cls, pc });
                        return { db: member.o.dbIndex, id };
                    };
                    void table;
                    if (t.kind === 'break') {
                        list.push({ t });
                        log(
                            `push-over ${pc.path}: ${t.tree.id} "${t.cls.name.trim()}" breaks at a blow (no gap to bridge)`,
                        );
                        continue;
                    }
                    const mover = plan({ o: t.tree, cls: t.cls });
                    // The fallen trunk collides as a trunk: its branches over the walk surface do not stop Rynn.
                    {
                        const tow = ownerOf.get(t.cls);
                        if (tow && t.cls.model)
                            await builder.requireTrunkCollision(
                                tow,
                                t.cls.model.db,
                                t.cls.model.id,
                                t.toward[1] === 'x' ? 0 : 2,
                                t.toward[0] === '+' ? -1 : 1,
                            );
                    }
                    const followers = t.followers.map((f) => plan(f));
                    list.push({ t, mover, followers });
                    // Roots at the foot: only their low polygons collide, so Rynn walks over them onto the trunk.
                    for (const f of treeFootProps(pc, t)) {
                        if (t.followers.some((x) => x.o === f.o)) continue;
                        const fow = ownerOf.get(f.cls);
                        if (fow && f.cls.model)
                            await builder.requireLowCollision(fow, f.cls.model.db, f.cls.model.id, f.maxY);
                        log(
                            `falling tree ${pc.path}: ${f.o.id} "${f.cls.name.trim()}" at its foot collides up to ${Math.round(f.maxY)}`,
                        );
                    }
                    log(
                        `falling tree ${pc.path}: ${t.tree.id} "${t.cls.name.trim()}" falls toward model ${t.toward} (world ${t.dir.map((v) => v.toFixed(2)).join(', ')}), ${Math.round(t.length)} long, sinks ${t.sink}${t.followers.length ? `, with ${t.followers.map((f) => f.o.id).join(', ')}` : ''}`,
                    );
                }
                if (list.length) fallingTrees.set(pc, list);
            });
    // Pressure plates and the blocks Rynn pushes onto them (ootfpush.ts). Every plate becomes a native Pressure Plate
    // (ootfclass.ts) and its model gets a box the plate can be pressed through. A push block stays a Rigid Body with its PC
    // sphere bounds; one that stands on a model floor gets a terrain layer at the height of that floor, because the PS2
    // Rigid Body rests on terrain only.
    for (const pc of pcs)
        await stage(`push puzzles ${pc.path}`, async () => {
            for (const o of pc.list.objects) {
                const cls = pc.classes.get(o.dbIndex)?.get(o.classId);
                const ow = cls ? ownerOf.get(cls) : undefined;
                if (cls?.rflClass !== 29 || !cls.model || !ow) continue;
                await builder.requirePlateBox(ow, cls.model.db, cls.model.id, plateSinkDistance(pc, o));
            }
            for (const z of findPushPuzzles(pc)) {
                const cls = pc.classes.get(z.block.dbIndex)?.get(z.block.classId);
                const ow = cls ? ownerOf.get(cls) : undefined;
                if (!cls?.model || !ow) continue;
                const model = await builder.readPcModel(ow, cls.model.db, cls.model.id);
                const box = model ? modelBoxOf(model.positions) : null;
                if (model && !pushableBounds(model.bounds))
                    res.warnings.push(
                        `${pc.path}: push block ${z.block.id}: its model has no sphere bounds; the PS2 Rigid Body cannot be pushed`,
                    );
                // The block does not follow a plate down: its lowest sphere must still reach the sunk tile.
                const sink = Math.max(0, ...z.plates.map((p) => plateSinkDistance(pc, p)));
                if (
                    z.plates.length &&
                    !(await builder.requireSunkSphere(ow, cls.model.db, cls.model.id, sink + PUSH_SPHERE_REACH))
                )
                    res.warnings.push(
                        `${pc.path}: push block ${z.block.id}: its model was converted before its bounds could be adjusted`,
                    );
                if (!box || !standsOnModel(pc, z.block, box)) continue;
                const floors: FloorTriangle[][] = [];
                const [px, , pz] = z.block.pos as [number, number, number];
                for (const o of pc.list.objects) {
                    const c = pc.classes.get(o.dbIndex)?.get(o.classId);
                    const cow = c ? ownerOf.get(c) : undefined;
                    if (c?.rflClass !== 17 || !c.model || !cow) continue;
                    const m = await builder.readPcModel(cow, c.model.db, c.model.id);
                    const mb = m ? modelBoxOf(m.positions) : null;
                    if (!m || !mb) continue;
                    const wb = worldBox(o, mb);
                    if (px < wb.min[0] || px > wb.max[0] || pz < wb.min[2] || pz > wb.max[2]) continue;
                    floors.push(modelTriangles(o, m));
                }
                const pf = pushFloor(pc.terrain, z.block, worldBox(z.block, box).min[1], floors);
                if (!pf) {
                    res.warnings.push(
                        `${pc.path}: push block ${z.block.id} stands on a model but no floor layer could be made: it will fall through`,
                    );
                    continue;
                }
                addPushFloor(pc.terrain, pf);
                console.log(
                    `push floor ${pc.path}: block ${z.block.id} rests on new invisible layer ${pf.layer.index} (${pf.layer.width} x ${pf.layer.height} cells) at ${Math.round(pf.floor)}: ${pf.solid} solid, ${pf.holes} hole triangles, named by ${pf.listedBy.length} layers`,
                );
            }
        });
    /** The PC class's own model: converted (`ok`), why the asset builder skipped it, or `none` when the class has none. */
    const modelStateOf = (cls: OdbClass): string => {
        if (!cls.model) return 'none';
        const ow = ownerOf.get(cls);
        const nid = ow ? builder.mapModelRef(cls.model.db, cls.model.id, ow) : null;
        const c = ow ? builder.resolveContainer(ow, cls.model.db) : null;
        const why = c ? builder.report.skipped.get(`model ${c.toLowerCase()}#${cls.model.id}`) : undefined;
        return nid !== null ? 'ok' : (why ?? (ow ? 'not converted' : 'owner unknown'));
    };
    /** `model 3918 is not in Alwarren.mod` when the install itself lacks the class's model, else undefined. */
    const missingModelOf = (cls: OdbClass): string | undefined => {
        const state = modelStateOf(cls);
        if (state !== 'no such model' && !/\.mod not found$/i.test(state)) return undefined;
        const ow = ownerOf.get(cls);
        const c = ow ? builder.resolveContainer(ow, cls.model!.db) : null;
        const file = (c ?? ow ?? 'its container').replace(/^.*[\\/]/, '');
        return `model ${cls.model!.id} is not in ${file}.mod`;
    };
    if (opt.classes !== false) {
        const loaded = new Set<string>();
        const initial = [...used.values()].flatMap((u) => {
            const ow = ownerOf.get(u.cls);
            return ow ? [{ owner: ow, id: u.id, cls: u.cls }] : [];
        });
        const resolveReference = async (sourceOwner: string, ref: number) => {
            await builder.registerOwner(sourceOwner);
            const container = builder.resolveContainer(sourceOwner, ref >>> 16);
            if (!container) return null;
            const key = ownedClassKey(container, ref & 0xffff);
            if (!ownedClasses.has(key) && !loaded.has(container.toLowerCase())) {
                loaded.add(container.toLowerCase());
                const bytes = await src.read(`${container}.odb`);
                if (bytes)
                    for (const [id, cls] of await parsePcOdbClasses(await SrscReader.fromBytes(bytes))) {
                        const classKey = ownedClassKey(container, id);
                        if (ownedClasses.has(classKey)) continue;
                        ownedClasses.set(classKey, cls);
                        ownerOf.set(cls, container);
                    }
            }
            const cls = ownedClasses.get(key);
            return cls ? { owner: container, id: ref & 0xffff, cls } : null;
        };
        const resolveDefault = (source: (typeof initial)[number], ref: number) => resolveReference(source.owner, ref);
        const closure = await classReferenceClosure(initial, resolveDefault);
        // Placed creatures can override their weapon with a class that is never placed anywhere in the campaign.
        // Discover those after the existing default references so the class plan retains its established order.
        const overrides = new Map<string, Set<number>>();
        for (const pc of pcs) {
            for (const object of pc.list.objects) {
                const sourceOwner = owner(pc, object.dbIndex);
                if (!sourceOwner) continue;
                for (const spec of objectParamSpecs(object)) {
                    if (fieldBase(spec.type) !== FIELD_CLASS) continue;
                    const refs = overrides.get(sourceOwner) ?? new Set<number>();
                    for (const ref of Array.isArray(spec.value) ? spec.value : [spec.value]) {
                        if (typeof ref === 'number' && ref) refs.add(ref);
                    }
                    overrides.set(sourceOwner, refs);
                }
            }
        }
        const overrideTargets: typeof initial = [];
        for (const [sourceOwner, refs] of overrides) {
            for (const ref of refs) {
                const target = await resolveReference(sourceOwner, ref);
                if (target) overrideTargets.push(target);
            }
        }
        const overrideClosure = await classReferenceClosure(overrideTargets, resolveDefault);
        for (const c of [...closure, ...overrideClosure])
            if (
                ![...used.values()].some(
                    (u) => ownedClassKey(ownerOf.get(u.cls) ?? '', u.id) === ownedClassKey(c.owner, c.id),
                )
            ) {
                ownerOf.set(c.cls, c.owner);
                used.set(`reference|${ownedClassKey(c.owner, c.id)}`, { db: -1, id: c.id, cls: c.cls, pc: pcs[0]! });
            }
    }
    // Put the retail meshes on scenery classes so an authoritative pickup can hide and show them without native Use.
    const arenaDisplays = new Map<string, OdbClass>();
    const addArenaDisplay = (pc: PcLevel, source: OdbClass) => {
        const ow = ownerOf.get(source);
        if (!ow) return false;
        const key = ownedClassKey(ow, source.id);
        if (arenaDisplays.has(key)) return true;
        const cls = ootfPickupDisplay(source);
        if (!cls) return false;
        arenaDisplays.set(key, cls);
        ownerOf.set(cls, ow);
        used.set(`arena-display|${key}`, { db: -1, id: source.id, cls, pc });
        return true;
    };
    for (const pc of pcs.filter(isOotfArenaLevel)) {
        for (const o of pc.list.objects) {
            const cls = pc.classes.get(o.dbIndex)?.get(o.classId);
            if (!cls || ![86, 120, 126, 138].includes(cls.rflClass ?? 0)) continue;
            if (addArenaDisplay(pc, cls) || cls.rflClass !== 120) continue;
            const ow = ownerOf.get(cls);
            if (!ow) continue;
            for (const ref of ootfPickupItemRefs(cls, o)) {
                const container = builder.resolveContainer(ow, ref >>> 16);
                const item = container && ownedClasses.get(ownedClassKey(container, ref & 0xffff));
                if (item) addArenaDisplay(pc, item);
            }
        }
    }
    // Drakan 2 models for OotF enemies and weapons (ootfps2model.ts): weapon class name -> model of the host's own MOD.
    const modelSwap = planPs2Models(opt.ps2Models);
    const modelSwapsUsed = new Map<string, { ootf: string; ps2: string; label: string; category: string }>();
    const ps2WeaponModels = new Map<string, number>();
    /** Host models that converted weapon classes show (their disc model ids). */
    const nativeWeaponModels = new Set<number>();
    // A disc weapon is its handle model plus the child part its class record names (`classCompanionRef`), by disc class name.
    const ps2WeaponCompanions = new Map<string, number>();
    /** Swapped PC weapon class name -> the child part reference of the disc weapon whose model it shows. */
    const weaponCompanions = new Map<string, number>();
    {
        const hostOdb = ps2.odbs.get((opt.hostStem ?? 'RESOURES').toUpperCase());
        if (hostOdb)
            for (const c of (await parseOdbClasses(hostOdb)).values())
                if (c.model && c.model.db === 0 && !ps2WeaponModels.has(modelKey(c.name))) {
                    ps2WeaponModels.set(modelKey(c.name), c.model.id);
                    const e = hostOdb.entries.find((x) => x.type === ODB_CLASS_TYPE && x.id === c.id);
                    const ref = e ? classCompanionRef(await hostOdb.readRaw(e)) : 0;
                    if (ref) ps2WeaponCompanions.set(modelKey(c.name), ref);
                }
    }
    // Drakan 2 prop models (ootfps2model.ts, props): the disc model of a named class, read once with its textures.
    const discModels = new Map<
        string,
        Promise<{ src: DiscModelSource; box: { min: number[]; max: number[] } } | string>
    >();
    const discFile = async (stem: string, ext: 'MOD' | 'TXD'): Promise<SrscReader | null> => {
        const hosted = ps2.hostFiles?.get(stem);
        if (hosted) return ext === 'MOD' ? hosted.mod : hosted.txd;
        if (stem === hostStem) return (ext === 'MOD' ? ps2.hostMod : ps2.hostTxd) ?? null;
        if (ext === 'MOD' && ps2.mods?.get(stem)) return ps2.mods.get(stem)!;
        const dir = ps2.dbFiles?.get(stem)?.dir.replace(/^[^/]+\//, '');
        const bytes = dir && ps2.readPs2Txd ? await ps2.readPs2Txd(`${dir}/${stem}.${ext}`) : null;
        return bytes ? SrscReader.fromBytes(bytes) : null;
    };
    const discTxds = new Map<string, Promise<SrscReader | null>>();
    const discModelOf = (row: Ps2ModelSubstitution) => {
        const k = `${row.odb}|${modelKey(row.ps2)}`;
        let p = discModels.get(k);
        if (!p) {
            p = (async () => {
                const stem = (row.odb ?? '').toUpperCase();
                const odb = ps2.odbs.get(stem);
                if (!odb) return `no ${stem}.ODB`;
                const cls = [...(await parseOdbClasses(odb)).values()].find(
                    (c) => modelKey(c.name) === modelKey(row.ps2),
                );
                if (!cls?.model) return `no class "${row.ps2}" with a model in ${stem}`;
                const mStem = containerStem(stem, cls.model.db);
                const mod = mStem ? await discFile(mStem, 'MOD') : null;
                if (!mStem || !mod) return `the model container of "${row.ps2}" is not available`;
                const id = cls.model.id;
                const records: { type: number; data: Uint8Array }[] = [];
                for (const e of mod.entries)
                    if (e.id === id && e.type >= 0x0200 && e.type < 0x0300)
                        records.push({ type: e.type, data: await mod.readRaw(e) });
                const parsed = await parseModel(mod, id).catch(() => null);
                const model = await readPs2Neutral(mod, id).catch(() => null);
                if (!parsed || !model) return `model ${mStem}#${id} does not read`;
                const textures: DiscModelSource['textures'] = [];
                for (const t of parsed.textures) {
                    const tStem = containerStem(mStem, t.db);
                    let txd = tStem ? discTxds.get(tStem) : undefined;
                    if (tStem && !txd) discTxds.set(tStem, (txd = discFile(tStem, 'TXD')));
                    const r = txd ? await txd : null;
                    const frames: Uint8Array[] = [];
                    for (let n = t.id; r && frames.length < 64 && n <= 0xffff; n++) {
                        const e = r.find(TXD_ENTRY_TYPE, n);
                        if (!e) break;
                        const b = (await r.read(e)).data;
                        if (frames.length && !((b[37] ?? 0) & 0x20)) break;
                        frames.push(b);
                    }
                    if (!frames.length) return `texture ${t.db}:${t.id} of ${mStem}#${id} is not available`;
                    const dir = ps2.dbFiles?.get(tStem!)?.dir.replace(/^[^/]+\//, '') ?? tStem;
                    const key = new DataView(frames[0]!.buffer, frames[0]!.byteOffset).getUint32(20, true);
                    textures.push({
                        ref: `${dir}/${tStem}.TXD#${t.id}`,
                        frames,
                        hasAlpha: key !== 0xffffffff || ((frames[0]![37] ?? 0) & 0x02) !== 0,
                    });
                }
                return {
                    src: { records, model, textures },
                    box: { min: [...parsed.bounds.min], max: [...parsed.bounds.max] },
                };
            })();
            discModels.set(k, p);
        }
        return p;
    };
    const propRows = new Set(
        effectiveModelSubstitutions(opt.ps2Models)
            .filter((r) => r.category === 'props')
            .map((r) => modelKey(r.ootf)),
    );
    const propNotes = new Set<string>();
    /** Converted flame classes (`dbIndex:classId`) that burn with Drakan 2 fire: their objects move to the flame foot. */
    const flameClasses = new Set<string>();
    /** PC flame classes whose model keeps its flat embers (moved to the flame foot) instead of the particle carrier. */
    const flameEmbers = new Set<OdbClass>();
    /** Per converted flame class: its fields and the candle fire its small placements name (ootfflames.ts). */
    const smallFlameFire = new Map<string, { fields: OdbClass['fields']; fire: number }>();
    let culling: LevelCulling | null = null;
    if (opt.models !== false && opt.classes !== false && hostOk) {
        await stage('models', async () => {
            // Inward shells (the Intro's black backdrop box) lose the walls the PC culls from outside cut-scene cameras:
            // the PS2 culls no back faces, so those walls hid the whole Intro opening (ootfshell.ts).
            const readModel = async (c: OdbClass) => {
                const ow = ownerOf.get(c);
                return ow && c.model ? builder.readPcModel(ow, c.model.db, c.model.id) : null;
            };
            const shells = await planShellTrims(pcs, src, readModel);
            // The PC culls back faces in the Intro's scenes too: polygons never seen from the front are left out and models
            // turned away from the camera are hidden by the converted scenes (ootfcull.ts).
            culling = dbgEnv0['OOTF_NO_CULL'] === '1' ? null : await planLevelCulling(pcs, src, readModel);
            const drops = new Map<OdbClass, Set<number>>([...shells].map(([c, t]) => [c, new Set(t.drop)]));
            for (const [c, d] of culling?.drops ?? []) drops.set(c, new Set([...(drops.get(c) ?? []), ...d]));
            for (const [c, d] of drops)
                if (await builder.dropPolygonsOf(ownerOf.get(c)!, c.model!.db, c.model!.id, d)) {
                    const t = shells.get(c);
                    if (t) log(`shell ${c.name}: ${t.drop.size} of ${t.walls} walls left out (${t.placements} placed)`);
                    const k = culling?.drops.get(c);
                    if (k) log(`cull ${c.name}: ${k.size} polygon(s) never seen from the front left out`);
                }
            for (const [k, p] of culling?.plans ?? []) {
                const n = [...p.visibility.values()].reduce((m, v) => m + v.size, 0);
                if (n) log(`cull ${k}: ${n} show / hide timeline(s) in ${p.visibility.size} scene(s)`);
            }
            // Models a Morph Plug (99) shows in turn: morphing blends their vertices one to one, so a frame drawn from another
            // mesh (a Drakan 2 model, a remake) would tear the morph into spikes. Their props rows are not used.
            const morphFrames = new Set<string>();
            for (const u of used.values()) {
                const ow = ownerOf.get(u.cls);
                if (u.cls.rflClass !== 99 || !ow) continue;
                await builder.registerOwner(ow);
                const refs = morphModelRefs(u.cls);
                if (u.cls.model) refs.push((u.cls.model.db << 16) | u.cls.model.id);
                for (const r of refs) {
                    const c = builder.resolveContainer(ow, r >>> 16);
                    if (c) morphFrames.add(`${c.toLowerCase()}#${r & 0xffff}`);
                }
            }
            for (const u of used.values()) {
                const m = u.cls.model;
                const ow = ownerOf.get(u.cls);
                if (!m || !ow || isArrowFlame(u.cls)) continue;
                ownerOf.set(u.cls, ow);
                // A flame that burns with Drakan 2 fire keeps only its flat embers (if any), moved with its object to the
                // flame foot; a flame of upright cards alone shows the invisible particle carrier instead (ootfflames.ts).
                if (u.cls.rflClass === FLAME_RFL && modelSwap.flame(u.cls.name)) {
                    const pcm = await builder.readPcModel(ow, m.db, m.id);
                    const foot = pcm ? flameFoot(pcm.positions) : null;
                    const cards = pcm ? uprightPolygons(pcm.positions, pcm.polygons) : null;
                    if (
                        pcm &&
                        foot &&
                        cards &&
                        cards.size < pcm.polygons.length &&
                        (await builder.dropPolygonsOf(ow, m.db, m.id, cards)) &&
                        (await builder.shiftModel(ow, m.db, m.id, foot))
                    )
                        flameEmbers.add(u.cls);
                }
                // A Drakan 2 prop model in place of the PC one (ootfps2model.ts, props): the disc model copied into the pack.
                await builder.registerOwner(ow);
                const container = builder.resolveContainer(ow, m.db);
                const morphFrame = container !== null && morphFrames.has(`${container.toLowerCase()}#${m.id}`);
                if (propRows.has(modelKey(u.cls.name)) && morphFrame) {
                    const note = `drakan 2 model for ${u.cls.name.trim()} not used: its model is also a morph frame`;
                    if (!propNotes.has(note)) {
                        propNotes.add(note);
                        res.warnings.push(note);
                    }
                } else if (propRows.has(modelKey(u.cls.name))) {
                    const pcm = await builder.readPcModel(ow, m.db, m.id);
                    const row = pcm ? modelSwap.prop(u.cls.name, pcm.name) : null;
                    if (pcm && row?.refine) {
                        if ((await builder.refineDrawing(ow, m.db, m.id, row.refine)) !== null) {
                            modelSwapsUsed.set(modelKey(u.cls.name), { ...row, ootf: u.cls.name.trim() });
                            continue;
                        }
                    } else if (pcm && row?.bridge) {
                        // a rope bridge piece with boards and round ropes (ootfbridgemodel.ts)
                        const disc = await discModelOf(row);
                        const how = row.bridge;
                        const nid =
                            typeof disc === 'string'
                                ? null
                                : await builder.composeDrawing(ow, m.db, m.id, disc.src.textures, (mm) =>
                                      bridgeMesh(mm, mm.textures.length, how),
                                  );
                        if (nid !== null) {
                            modelSwapsUsed.set(modelKey(u.cls.name), { ...row, ootf: u.cls.name.trim() });
                            continue;
                        }
                        const note = `drakan 2 model for ${u.cls.name.trim()} not used: ${typeof disc === 'string' ? disc : 'the bridge could not be built'}`;
                        if (!propNotes.has(note)) {
                            propNotes.add(note);
                            res.warnings.push(note);
                        }
                    } else if (pcm && row?.compose) {
                        // OotF parts kept, the body drawn with a Drakan 2 model (ootfpropcompose.ts)
                        const disc = await discModelOf(row);
                        const how = row.compose;
                        const nid =
                            typeof disc === 'string'
                                ? null
                                : await builder.composeDrawing(ow, m.db, m.id, disc.src.textures, (mm) =>
                                      composeBody(mm, disc.src.model, mm.textures.length, how),
                                  );
                        if (nid !== null) {
                            modelSwapsUsed.set(modelKey(u.cls.name), { ...row, ootf: u.cls.name.trim() });
                            continue;
                        }
                        const note = `drakan 2 model for ${u.cls.name.trim()} not used: ${typeof disc === 'string' ? disc : 'the composed model could not be built'}`;
                        if (!propNotes.has(note)) {
                            propNotes.add(note);
                            res.warnings.push(note);
                        }
                    } else if (pcm && row) {
                        const disc = await discModelOf(row);
                        const p = pcm.positions;
                        const box = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
                        for (let i = 0; i + 2 < p.length; i += 3)
                            for (let k = 0; k < 3; k++) {
                                box.min[k] = Math.min(box.min[k]!, p[i + k]!);
                                box.max[k] = Math.max(box.max[k]!, p[i + k]!);
                            }
                        // A fitted row is stretched onto the OotF box, so only rows drawn as they are must already fit.
                        const why = typeof disc === 'string' ? disc : row.fit ? null : discModelMismatch(box, disc.box);
                        const nid =
                            why === null && typeof disc !== 'string'
                                ? await builder.useDiscModel(ow, m.db, m.id, disc.src, {
                                      fit: row.fit === true,
                                      keepTextures: row.keepTextures,
                                      tint: row.tint,
                                      seal: row.seal,
                                  })
                                : null;
                        if (nid !== null) {
                            modelSwapsUsed.set(modelKey(u.cls.name), { ...row, ootf: u.cls.name.trim() });
                            continue;
                        }
                        const note = `drakan 2 model for ${u.cls.name.trim()} not used: ${why ?? 'its OotF model is already converted for another class'}`;
                        if (!propNotes.has(note)) {
                            propNotes.add(note);
                            res.warnings.push(note);
                        }
                    }
                }
                // A Drakan 2 weapon model in place of the PC one (ootfps2model.ts): a model of the host's own MOD.
                const swap = [14, 39, 79].includes(u.cls.rflClass ?? -1) ? modelSwap.weapon(u.cls.name) : null;
                const native = swap ? ps2WeaponModels.get(modelKey(swap.ps2)) : undefined;
                if (swap && native === undefined)
                    res.warnings.push(
                        `drakan 2 model for ${u.cls.name.trim()} not used: no ${swap.ps2} in ${hostStem}`,
                    );
                if (swap && native !== undefined && (await builder.useNativeModel(ow, m.db, m.id, native))) {
                    nativeWeaponModels.add(native);
                    modelSwapsUsed.set(modelKey(u.cls.name), { ...swap, ootf: u.cls.name.trim() });
                    const part = ps2WeaponCompanions.get(modelKey(swap.ps2));
                    if (part) weaponCompanions.set(modelKey(u.cls.name), part);
                    continue;
                }
                // The disc carries these same ice meshes, including the shard's strip draw list.
                const iceModel = hostStem === 'RESOURES' ? NATIVE_ICE_MODELS.get(m.id) : undefined;
                if (iceModel && /^common\/resources\/resources$/i.test(builder.resolveContainer(ow, m.db) ?? '')) {
                    const mod = modOf(hostStem);
                    const record = mod?.find(0x0200, m.id);
                    if (
                        mod &&
                        record &&
                        parseModelName(await mod.readRaw(record))
                            .name.trim()
                            .toLowerCase() === iceModel &&
                        (await builder.useNativeModel(ow, m.db, m.id, m.id))
                    )
                        continue;
                }
                // Generic props and quivers need a strip display list even when their model is rigid.
                const needsDisplayList = u.cls.rflClass === 17 || u.cls.rflClass === 39;
                const modelId = await builder.addModelRef(ow, m.db, m.id, needsDisplayList);
                // A sprite animation's card is drawn by the PS2 only in the layout of the disc's smoke sprites.
                if (u.cls.rflClass === SPRITE_ANIMATION_RFL && modelId !== null) builder.discSpriteLayout(modelId);
                // A Morph Plug (99) shows the models of its "Morphing Models" in turn: convert all of them (`mapModelFor`),
                // drawn like the disc's morph frames (display list) and with one collision shape each (`singleShapeBounds`).
                if (u.cls.rflClass === 99)
                    for (const r of morphModelRefs(u.cls)) {
                        const id = await builder.addModelRef(ow, r >>> 16, r & 0xffff, true);
                        if (id !== null) builder.singleShapeBounds(id);
                    }
            }
        });
    }
    /** Static models appended to a template ODB's own MOD / TXD (no skinned models), by ODB stem. */
    const crossBuilders = new Map<string, OotfAssetBuilder>();
    const classDefaultsKey = (c: OdbClass): string => {
        const owner = ownerOf.get(c) ?? '';
        const refOwner = classDefaultReferences(c).length ? owner : '';
        return `${c.name}|${c.rflClass}|${(c.data ?? []).join(',')}|${refOwner}`;
    };
    // Cable loads must keep the geometry that the level positions under the cable. Grimstone's elevator and
    // Succubus Lair's final platform have identical class names and defaults but different decks and pivots.
    const ropeLoadKeys = new Set<string>();
    for (const pc of pcs) {
        const objectById = new Map(pc.list.objects.map((object) => [object.id, object]));
        for (const o of pc.list.objects) {
            if (pc.classes.get(o.dbIndex)?.get(o.classId)?.rflClass !== ROPE_RFL) continue;
            for (const link of o.links) {
                const load = objectById.get(link);
                const cls = load && pc.classes.get(load.dbIndex)?.get(load.classId);
                if (cls?.model && cls.rflClass === GROUND_OBJECT_RFL) ropeLoadKeys.add(classDefaultsKey(cls));
            }
        }
    }
    const sig = (c: OdbClass): string => {
        const key = classDefaultsKey(c);
        const model =
            c.model && (isGroundableTree(c, 0) || ropeLoadKeys.has(key))
                ? builder.mapModelRef(c.model.db, c.model.id, ownerOf.get(c) ?? '')
                : null;
        return `${key}|${model ?? ''}`;
    };
    const planKey = new Map<string, { db: number; id: number }>();
    let plan: ClassPlan | null = null;
    let ps2Odbs: Ps2OdbIn[] = [];
    if (opt.classes !== false) {
        plan = await stage('classes', async () => {
            ps2Odbs = [];
            for (const d of tplHeader.dependencies) {
                const stem = odbStemForDependency(d.path.text);
                const odb = ps2.odbs.get(stem);
                if (odb) ps2Odbs.push(await buildPs2OdbIn(stem, d.dbIndex, odb));
            }
            const input: PcClassIn[] = [];
            // One plan for all levels: the plan keys classes by (db, id), which differ per level, so each distinct
            // class gets a unique pseudo db. Tree classes with the same defaults can show different models (pines and palms).
            for (const u of used.values()) {
                const k = sig(u.cls);
                if (planKey.has(k)) continue;
                planKey.set(k, { db: planKey.size + 1, id: u.id });
                input.push({ db: planKey.size, id: u.id, cls: u.cls });
            }
            if (opt.models !== false && hostOk) {
                for (const { cls } of input) {
                    // Tultal has his own mesh and clips. The Primitive Giant is only his engine template.
                    if (cls.rflClass === 59 && modelKey(cls.name) === 'starvingwargiant') convertOwn.add(cls);
                }
            }
            // Creatures with a same-named PS2 class: retarget onto its rig when it fits, else convert the PC model (PlanOptions.keepOwnModel).
            if (opt.retarget !== false && opt.models !== false && hostOk) {
                const norm = (c: OdbClass): string =>
                    `${c.rflClass}|${c.name.toLowerCase().replace(/[^a-z0-9]+/g, '')}`;
                const byName = new Map<string, { odb: Ps2OdbIn; cls: OdbClass }>();
                // Disc models a Drakan 2 enemy row plays with its own clips: a class of the same model (the dragons'
                // AnimWay Points) must not retarget PC clips over them in the shared ADB.
                const discClipModels = new Set<number>();
                for (const odb of [...ps2Odbs].sort((a, b) => b.dbIndex - a.dbIndex))
                    for (const cls of odb.classes.values()) byName.set(norm(cls), { odb, cls });
                const hitOf = (c: OdbClass) =>
                    byName.get(norm(c)) ?? byName.get(`${c.rflClass}|${aliasSquash(c.name)}`);
                for (const i of input) {
                    const model = modelSwap.enemy(i.cls.name) === 'drakan2' ? hitOf(i.cls)?.cls.model : undefined;
                    if (model) discClipModels.add(model.id);
                }
                for (const i of input) {
                    if (convertOwn.has(i.cls)) continue;
                    const ow = ownerOf.get(i.cls);
                    const m = i.cls.model;
                    const newId = ow && m ? builder.mapModelRef(m.db, m.id, ow) : null;
                    if (!ow || !m || newId === null || !builder.report.creatures.some((c) => c.id === newId)) continue;
                    const hit = hitOf(i.cls);
                    if (!hit?.cls.model) continue;
                    // Drakan 2 enemies (ootfps2model.ts): the disc's own clips need no retarget; a row turned off keeps the PC model.
                    if (modelSwap.enemyOff(i.cls.name)) {
                        convertOwn.add(i.cls);
                        retargetNotes.push(`convert ${i.cls.name}: Drakan 2 model turned off`);
                        continue;
                    }
                    const enemy = modelSwap.enemy(i.cls.name);
                    if (enemy)
                        modelSwapsUsed.set(modelKey(i.cls.name), {
                            category: 'enemies',
                            ootf: i.cls.name.trim(),
                            ps2: hit.cls.name.trim(),
                            label: `${i.cls.name.trim()} as ${hit.cls.name.trim()}`,
                        });
                    if (enemy === 'drakan2' || discClipModels.has(hit.cls.model.id)) {
                        retargetNotes.push(`drakan 2 ${i.cls.name}: PS2 model ${hit.cls.model.id} with its own clips`);
                        // Its scene clips name PC animations the disc model does not have: play the disc clip of the same
                        // name instead (Ruined Village scene 1.3: the Scavenger's "run" was dropped and it slid across the
                        // shot without moving its legs).
                        const dStem = containerStem(hit.odb.file.replace(/\.ODB$/i, ''), hit.cls.model.db);
                        const dRec = dStem ? modOf(dStem)?.find(0x0208, hit.cls.model.id) : undefined;
                        const dAdb = dStem ? adbOf(dStem) : undefined;
                        const pcSrc = dRec && dAdb ? await builder.creatureSource(ow, m.db, m.id) : null;
                        if (dStem && dRec && dAdb && pcSrc) {
                            const dSk = parseSkeleton(await modOf(dStem)!.readRaw(dRec), 'ps2');
                            const byClipName = new Map<string, number>();
                            for (const id of [...dSk.animIds].sort((a, b) => a - b)) {
                                const e = dAdb.find(0x0501, id);
                                // disc clip names may carry a suffix such as ".rea" ("run.rea" for the PC's "run")
                                const n = e ? clipKey(animName(await dAdb.readRaw(e))) : '';
                                if (n && !byClipName.has(n)) byClipName.set(n, id);
                            }
                            const clips = new Map<number, number>();
                            for (const [pcId, a] of pcSrc.anims) {
                                const id = byClipName.get(clipKey(a.name));
                                if (id !== undefined) clips.set(pcId, id);
                            }
                            if (clips.size) {
                                sequenceRetargetMaps.set(`${i.db}:${i.id}`, clips);
                                retargetNotes.push(`drakan 2 ${i.cls.name}: ${clips.size} scene clip(s) by name`);
                            }
                        }
                        continue;
                    }
                    const mStem = containerStem(hit.odb.file.replace(/\.ODB$/i, ''), hit.cls.model.db);
                    const rec = mStem ? modOf(mStem)?.find(0x0208, hit.cls.model.id) : undefined;
                    if (!mStem || !rec) continue; // the PS2 class is not skinned: nothing to retarget onto
                    const src = await builder.creatureSource(ow, m.db, m.id);
                    if (!src) continue;
                    const sk = parseSkeleton(await modOf(mStem)!.readRaw(rec), 'ps2');
                    const choice = chooseRetargetTarget(src.skeleton, [{ id: hit.cls.model.id, skeleton: sk }]);
                    if (choice) {
                        retargetTodo.push({
                            pc: i.cls,
                            ps2Stem: mStem,
                            modelId: hit.cls.model.id,
                            sk,
                            key: `${i.db}:${i.id}`,
                        });
                        retargetNotes.push(
                            `retarget ${i.cls.name}: PC ${src.skeleton.joints.length} joints -> PS2 model ${hit.cls.model.id} (${choice.match.matched} matched)`,
                        );
                    } else {
                        convertOwn.add(i.cls);
                        retargetNotes.push(
                            `convert ${i.cls.name}: no PS2 rig above 50% (PS2 model ${hit.cls.model.id})`,
                        );
                    }
                }
                res.warnings.push(...retargetNotes);
            }
            // Ropes keep the PC rope mesh the level scales to length, whatever the disc's same-named class shows (ootfownmodel.ts).
            if (opt.models !== false && hostOk) {
                const ropes = ownModelClasses(
                    input.map((i) => {
                        const ow = ownerOf.get(i.cls);
                        const m = i.cls.model;
                        const id = ow && m ? builder.mapModelRef(m.db, m.id, ow) : null;
                        return { cls: i.cls, model: id === null ? null : String(id) };
                    }),
                );
                for (const c of ropes) convertOwn.add(c);
                if (ropes.length)
                    log(`ropes: ${[...new Set(ropes.map((c) => c.name.trim()))].join(', ')} keep the PC rope model`);

                // Rift Crystal's trial uses Tall Damager for contact damage. A separate generator draws the fire.
                for (const { cls } of input) {
                    if (cls.rflClass !== EMITTER_RFL || !cls.model) continue;
                    const owner = ownerOf.get(cls);
                    if (!owner) continue;
                    const model = await builder.readPcModel(owner, cls.model.db, cls.model.id);
                    if (model && modelKey(model.name) === 'talldamager') convertOwn.add(cls);
                }
            }
            if (opt.models !== false && hostOk) {
                for (const i of input) {
                    const target = i.cls.rflClass === 17 ? modelSwap.enemyTarget(i.cls.name) : null;
                    if (!target) continue;
                    const note = (why: string): number => retargetNotes.push(`scene ${i.cls.name}: ${why}`);
                    const ow = ownerOf.get(i.cls);
                    const m = i.cls.model;
                    let hit: { odb: Ps2OdbIn; cls: OdbClass } | undefined;
                    for (const odb of ps2Odbs)
                        for (const c of odb.classes.values())
                            if (!hit && c.model && modelKey(c.name) === modelKey(target)) hit = { odb, cls: c };
                    const mStem = hit?.cls.model
                        ? containerStem(hit.odb.file.replace(/\.ODB$/i, ''), hit.cls.model.db)
                        : null;
                    const rec = mStem ? modOf(mStem)?.find(0x0208, hit!.cls.model!.id) : undefined;
                    const adb = mStem ? adbOf(mStem) : undefined;
                    const src = ow && m ? await builder.creatureSource(ow, m.db, m.id) : null;
                    if (!hit || !mStem || !rec || !adb || !src) {
                        note(`kept the PC model (no disc ${target} rig or no PC rig)`);
                        continue;
                    }
                    const sk = parseSkeleton(await modOf(mStem)!.readRaw(rec), 'ps2');
                    if (!chooseRetargetTarget(src.skeleton, [{ id: hit.cls.model!.id, skeleton: sk }])) {
                        note(`kept the PC model (fewer than half of its joints match ${target})`);
                        continue;
                    }
                    const names = buildRig(sk, 0).names;
                    const match = matchJoints(buildRig(src.skeleton, 0), buildRig(sk, 0));
                    const pairs = leafFramePairs(src.skeleton, sk);
                    // Disc joints with no PC partner take a native Wartok pose (first key of its idle), not the bind pose.
                    const native = await nativePose(adb, sk, ['idle', 'randomidle', 'walk']);
                    const holdPose = new Map<number, readonly [number, number, number, number]>();
                    match.map.forEach((s, d) => {
                        const q = native.get(d);
                        if (s < 0 && !pairs.has(d) && q) holdPose.set(d, q);
                    });
                    const floor = Math.max(0, ...builder.animEntries().map((e) => e.id)) + 1;
                    const r = retargetCreature(src.skeleton, sk, src.anims, {
                        holdPose,
                        pairs,
                        worldJoints: [...pairs.keys()],
                    });
                    const clips = new Map<number, number>();
                    for (const a of r.anims) clips.set(a.id, sceneClips.put(mStem, floor, a.anim));
                    // Lowest foot of each clip on the disc model, to stand the scene keys on the ground (settleCreatureFeet).
                    const feet = new Map<number, number>();
                    const mesh = await readPs2Neutral(modOf(mStem)!, hit.cls.model!.id).catch(() => null);
                    const lod = sk.lods[0];
                    if (mesh && lod) {
                        const skin = buildRig(sk, mesh.positions.length / 3);
                        for (const a of r.anims) {
                            const low = lowestFoot(skin, mesh.positions, lod.firstVertex, lod.vertexCount, a.anim);
                            if (low !== undefined) feet.set(a.id, low);
                        }
                    }
                    const table = creatureChannelTable(src.skeleton, sk);
                    const channels = new Map<number, number>();
                    for (const row of table) if (row.ps2Channel >= 0) channels.set(row.pcChannel, row.ps2Channel);
                    const bounds = splitClassRecord(hit.odb.raw!(hit.cls.id)!).body.slice(16, 80);
                    sceneTocks.set(i.cls, {
                        stem: mStem,
                        modelId: hit.cls.model!.id,
                        joints: names.length,
                        clips,
                        feet,
                        channels,
                        bounds,
                    });
                    modelSwapsUsed.set(modelKey(i.cls.name), {
                        category: 'enemies',
                        ootf: i.cls.name.trim(),
                        ps2: hit.cls.name.trim(),
                        label: `${i.cls.name.trim()} as ${hit.cls.name.trim()} (scene)`,
                    });
                    note(
                        `${hit.cls.name.trim()} model ${hit.cls.model!.id} of ${mStem}: ${match.matched + pairs.size}/${names.length} joints driven, ` +
                            `${native.size ? holdPose.size : 0} on a native pose, ${clips.size} clips (${r.skipped.length} skipped), ` +
                            `channels ${table.map((x) => `${x.pcChannel}:${x.pcJoint}->${x.ps2Channel}:${x.ps2Joint}(${x.how})`).join(' ')}`,
                    );
                }
                res.warnings.push(...retargetNotes.filter((n) => n.startsWith('scene ')));
            }
            const modelFiles = new Set<string>();
            const crossOn = (opt.crossOdb ?? dbgEnv0['OOTF_XODB'] !== '0') && hostOk;
            const crossOnly = dbgEnv0['OOTF_XODB_ONLY'] ? dbgEnv0['OOTF_XODB_ONLY'].split(',') : null;
            for (const odb of ps2Odbs) {
                const st = odb.file.replace(/\.ODB$/i, '');
                if (st === hostStem) continue;
                if (crossOn && ps2.hostFiles?.has(st) && (!crossOnly || crossOnly.includes(st)))
                    modelFiles.add(odb.file);
                else if (hostDbForStem(st) !== null && ps2.mods?.has(st)) modelFiles.add(odb.file);
            }
            const crossWant: { stem: string; cls: OdbClass }[] = [];
            const skinnedIds = new Set(builder.report.creatures.map((creature) => creature.id));
            const modelSkinned = (cls: OdbClass): boolean => {
                const owner = ownerOf.get(cls);
                const id = owner && cls.model ? builder.mapModelRef(cls.model.db, cls.model.id, owner) : null;
                return id !== null && skinnedIds.has(id);
            };
            const planOpts: PlanOptions = {
                ...(opt.classIdPins ? { pinnedIds: opt.classIdPins } : {}),
                modelOdbFiles: modelFiles,
                keepOwnModel: (cls) => convertOwn.has(cls),
                // A PC weapon shown with a disc weapon model carries that weapon's child part (the mace head ...); the part
                // is a class of the host ODB, so only a clone made there can name it.
                companionFor: (cls, file) =>
                    file === hostFile && [14, 39, 79].includes(cls.rflClass ?? -1)
                        ? weaponCompanions.get(modelKey(cls.name))
                        : undefined,
                rewriteText:
                    opt.texts === false || ootfDebugFlag('OOTF_NO_CLSTEXT')
                        ? undefined
                        : (file, fields, data) => {
                              const xdb = file.replace(/\.ODB$/i, '.XDB');
                              if (ps2.xdbFiles && !ps2.xdbFiles.has(xdb.toUpperCase())) {
                                  fields.forEach((f, i) => {
                                      if (isTextField(f) && data[i] !== undefined) data[i] = 0; // no XDB to hold the text
                                  });
                              } else rewriteClassTextDefaults(fields, data, textPlan, xdb);
                          },
                substituteEngineId: PS2_SUBSTITUTES,
                modelOdbFile: hostFile,
                modelSkinned,
                templateSkinned: (c, file) => {
                    const st = c.model ? containerStem(file.replace(/\.ODB$/i, ''), c.model.db) : null;
                    return !!c.model && !!st && !!modOf(st)?.find(0x0208, c.model.id);
                },
                modelBounds: (id, file, db) => {
                    const stem = file.replace(/\.ODB$/i, '');
                    const disc = [...sceneTocks.values()].find(
                        (t) => t.modelId === id && t.stem === containerStem(stem, db),
                    );
                    if (disc) return disc.bounds;
                    // Cross-ODB models have their own id namespace. A coincident root-builder id is another model.
                    const destination = stem !== hostStem && db === 0 ? crossBuilders.get(stem) : builder;
                    return dbgEnv0['OOTF_NO_BOUNDS'] ? destination?.skeletonBounds(id) : destination?.modelBounds(id);
                },
                mapModelFor: hostOk
                    ? (cls, file) => {
                          const ow = ownerOf.get(cls);
                          const fStem = file.replace(/\.ODB$/i, '');
                          if (!ow) return undefined;
                          // A break-away floor's pieces live in its template ODB's own MOD and are named with db 0 there, as on
                          // the disc. Pieces not converted yet (the first planning pass) keep the template's list for now.
                          if (
                              cls.rflClass === BREAKAWAY_RFL &&
                              fStem !== hostStem &&
                              crossOn &&
                              ps2.hostFiles?.has(fStem) &&
                              modelFiles.has(file)
                          ) {
                              const cb = crossBuilders.get(fStem);
                              return (ref) => cb?.mapModelRef(ref >>> 16, ref & 0xffff, ow) ?? null;
                          }
                          // Only the host's own models can be named from here (cross-ODB models live in that ODB's MOD).
                          if (cls.rflClass !== 99 || fStem !== hostStem) return undefined;
                          const db = hostDbForStem(fStem);
                          if (db === null) return undefined;
                          return (ref) => {
                              const id = builder.mapModelRef(ref >>> 16, ref & 0xffff, ow);
                              return id === null ? null : ((db << 16) | id) >>> 0;
                          };
                      }
                    : undefined,
                mapAnimFor: (cls) => {
                    const tock = sceneTocks.get(cls);
                    if (tock) return tock.clips;
                    const ow = ownerOf.get(cls);
                    return ow && cls.model
                        ? (builder.mapAnimRef(cls.model.db, cls.model.id, ow) ?? undefined)
                        : undefined;
                },
                modelFor: hostOk
                    ? (cls, file) => {
                          const ow = ownerOf.get(cls);
                          const fStem = file.replace(/\.ODB$/i, '');
                          // A scene Wartok is shown with the disc Wartok model, named through the ODB's dependency on its MOD.
                          const tock = sceneTocks.get(cls);
                          if (tock) {
                              for (let d = 0; d < 64; d++)
                                  if (containerStem(fStem, d) === tock.stem) return { id: tock.modelId, db: d };
                              return null;
                          }
                          // The shared builder owns skeletons and clips. A class in another ODB must
                          // reference that model through its dependency, even if it has its own static MOD.
                          if (
                              !modelSkinned(cls) &&
                              fStem !== hostStem &&
                              ps2.hostFiles?.has(fStem) &&
                              modelFiles.has(file)
                          ) {
                              if (!ow || !cls.model) return null;
                              // Particle / flame classes (engine 43, 71, 97) hung the level load while their "Particle Life Time" was 0
                              // (`mergeDefaults` now sets 0.5 s); OOTF_XODB_FX=0 keeps them out of template ODBs again.
                              if (CROSS_FX_RFL.has(cls.rflClass ?? -1) && dbgEnv0['OOTF_XODB_FX'] === '0') return null;
                              const cb = crossBuilders.get(fStem);
                              if (!cb) {
                                  crossWant.push({ stem: fStem, cls });
                                  return { id: 0, db: 0 }; // first planning pass: the model is converted afterwards
                              }
                              const cid = cb.mapModelRef(cls.model.db, cls.model.id, ow);
                              return cid === null ? null : { id: cid, db: 0 };
                          }
                          const db = ow && cls.model ? hostDbForStem(fStem) : null;
                          if (!ow || !cls.model || db === null) return null;
                          const id = builder.mapModelRef(cls.model.db, cls.model.id, ow);
                          return id === null ? null : { id, db };
                      }
                    : undefined,
            };
            // Joint count of every skinned template model and of the converted PC models (rig checks in the class merge).
            const tplJoints = new Map<string, number>();
            for (const odb of ps2Odbs)
                for (const c of odb.classes.values()) {
                    if (!c.model) continue;
                    const st = containerStem(odb.file.replace(/\.ODB$/i, ''), c.model.db);
                    const rec = st ? modOf(st)?.find(0x0208, c.model.id) : undefined;
                    if (!st || !rec) continue;
                    const k = `${st}#${c.model.id}`;
                    if (!tplJoints.has(k))
                        tplJoints.set(k, parseSkeleton(await modOf(st)!.readRaw(rec), 'ps2').joints.length);
                }
            planOpts.templateJoints = (c, file) => {
                const st = c.model ? containerStem(file.replace(/\.ODB$/i, ''), c.model.db) : null;
                return st && c.model ? tplJoints.get(`${st}#${c.model.id}`) : undefined;
            };
            planOpts.modelJoints = (cls) => {
                const tock = sceneTocks.get(cls);
                if (tock) return tock.joints;
                const ow = ownerOf.get(cls);
                const id = ow && cls.model ? builder.mapModelRef(cls.model.db, cls.model.id, ow) : null;
                return id === null ? undefined : builder.report.creatures.find((c) => c.id === id)?.joints;
            };
            let result = planClassMapping(input, ps2Odbs, planOpts);
            const inputByKey = new Map<string, OdbClass>(input.map((i) => [`${i.db}:${i.id}`, i.cls]));
            const pieceWant = crossOn
                ? breakawayPieceHosts(
                      result,
                      (key) => inputByKey.get(key),
                      (stem) => !!ps2.hostFiles?.has(stem),
                  )
                : [];
            if (crossWant.length || pieceWant.length) {
                // Models of classes cloned from template ODBs go into that ODB's own MOD / TXD: convert them, then plan again.
                const crossBuilder = (stem: string): OotfAssetBuilder => {
                    const hf = ps2.hostFiles!.get(stem)!;
                    let cb = crossBuilders.get(stem);
                    if (!cb) {
                        cb = new OotfAssetBuilder(src, {
                            firstModelId: maxId(hf.mod, 0x0200) + 1,
                            firstTextureId: maxId(hf.txd, 0x0040) + 1,
                            skinned: false,
                            ps2Textures: ps2Subs?.byOotf,
                            displayList: /./, // models of template ODBs draw nothing without the strip display list 0x0211
                        });
                        crossBuilders.set(stem, cb);
                    }
                    return cb;
                };
                for (const w of crossWant) {
                    const cb = crossBuilder(w.stem);
                    const ow = ownerOf.get(w.cls);
                    if (ow && w.cls.model) await cb.addModelRef(ow, w.cls.model.db, w.cls.model.id);
                }
                // Break-away floor pieces: one collision box each, like the disc's (a one-shape OBB 0x0207 per piece).
                for (const w of pieceWant) {
                    const cb = crossBuilder(w.stem);
                    const ow = ownerOf.get(w.cls);
                    if (!ow) continue;
                    for (const r of morphModelRefs(w.cls)) {
                        const known = cb.mapModelRef(r >>> 16, r & 0xffff, ow);
                        const id = known ?? (await cb.addModelRef(ow, r >>> 16, r & 0xffff, true));
                        if (id !== null && known === null) cb.singleShapeBounds(id);
                    }
                }
                result = planClassMapping(input, ps2Odbs, planOpts);
            }
            // The engine broke when an ODB grew by about 3 records / 600 bytes of field lists (ootf-ingame.md); `maxNewClasses`
            // keeps the classes used by the most objects and drops the rest, so a level can still be tested.
            if (opt.maxNewClasses !== undefined && result.synthesized.length > opt.maxNewClasses) {
                const count = new Map<string, number>();
                for (const u of used.values()) {
                    const k = sig(u.cls);
                    count.set(
                        k,
                        (count.get(k) ?? 0) +
                            u.pc.list.objects.filter((o) => o.dbIndex === u.db && o.classId === u.id).length,
                    );
                }
                const isSkinned = (s: { cls: OdbClass }): boolean =>
                    builder.report.creatures.some((c) => c.id === s.cls.model?.id);
                const objs = (s: { pcKeys: string[] }): number =>
                    s.pcKeys.reduce((n, key) => {
                        const e = [...planKey].find(([, v]) => `${v.db}:${v.id}` === key);
                        return n + (e ? (count.get(e[0]) ?? 0) : 0);
                    }, 0);
                const keep = new Set(
                    [...result.synthesized]
                        .sort(
                            (x, y) =>
                                (opt.preferCreatures ? Number(isSkinned(y)) - Number(isSkinned(x)) : 0) ||
                                objs(y) - objs(x),
                        )
                        .slice(0, opt.maxNewClasses)
                        .flatMap((x) => x.pcKeys),
                );
                const mapped = new Set(result.mapped.keys());
                // Classes that were to be converted but lost their slot go back to their same-named PS2 class.
                const sub = input.filter(
                    (i) => keep.has(`${i.db}:${i.id}`) || mapped.has(`${i.db}:${i.id}`) || convertOwn.has(i.cls),
                );
                const dropped = [...convertOwn].filter(
                    (c) =>
                        !sub.some((i) => i.cls === c) ||
                        !keep.has(`${input.find((i) => i.cls === c)!.db}:${input.find((i) => i.cls === c)!.id}`),
                );
                for (const c of dropped) convertOwn.delete(c);
                if (opt.preferCreatures)
                    res.warnings.push(
                        `classes: candidates ${result.synthesized.map((x) => `${x.name} (rfl ${x.rfl}${keep.has(x.pcKeys[0]!) ? ', kept' : ''}${isSkinned(x) ? ', SKINNED' : ''})`).join('; ')}`,
                    );
                result = planClassMapping(sub, ps2Odbs, planOpts);
                res.warnings.push(
                    `classes: limited to ${opt.maxNewClasses} new class records (engine limit under investigation)`,
                );
            }
            return result;
        });
        res.classPlan = plan;
        if (plan) {
            const sourceByKey = new Map<string, OdbClass>(
                [...used.values()].map((u) => {
                    const k = planKey.get(sig(u.cls))!;
                    return [`${k.db}:${k.id}`, u.cls] as const;
                }),
            );
            res.warnings.push(
                ...relocateClassDefaultReferences(
                    plan,
                    (key) => sourceByKey.get(key),
                    (key, ref, file) => {
                        const source = sourceByKey.get(key);
                        const ow = source && ownerOf.get(source);
                        const container = ow && builder.resolveContainer(ow, ref >>> 16);
                        const cls = container && ownedClasses.get(ownedClassKey(container, ref & 0xffff));
                        const targetKey = cls && planKey.get(sig(cls));
                        const target = targetKey && plan!.resolve(targetKey.db, targetKey.id);
                        if (!target) return null;
                        const targetStem = ps2Odbs
                            .find((o) => o.dbIndex === target.dbIndex)
                            ?.file.replace(/\.ODB$/i, '');
                        const fromStem = file.replace(/\.ODB$/i, '');
                        if (!targetStem) return null;
                        if (fromStem === targetStem) return target.classId;
                        const dbText = ps2.dbFiles?.get(fromStem)?.text;
                        for (const match of dbText?.matchAll(/^(\d+)\s+(.+?)\s*$/gm) ?? [])
                            if (odbStemForDependency(match[2]!) === targetStem)
                                return ((Number(match[1]) << 16) | target.classId) >>> 0;
                        return null;
                    },
                    (key, ref) => {
                        // An unresolved reference to a PC-only effect class (trails, gibs, flashes ...) is expected.
                        const source = sourceByKey.get(key);
                        const ow = source && ownerOf.get(source);
                        const container = ow && builder.resolveContainer(ow, ref >>> 16);
                        const cls = container && ownedClasses.get(ownedClassKey(container, ref & 0xffff));
                        return cls ? REFERENCE_ENGINES.get(cls.rflClass ?? -1) : undefined;
                    },
                    (key, ref) => {
                        const source = sourceByKey.get(key);
                        const ow = source && ownerOf.get(source);
                        const container = ow && builder.resolveContainer(ow, ref >>> 16);
                        return container ? ownedClasses.get(ownedClassKey(container, ref & 0xffff))?.name : undefined;
                    },
                    (target, fieldName, key, ref) => {
                        // A Dragon Power-up whose PC breath has no PS2 class takes a Drakan 2 power-up's breath.
                        const source = sourceByKey.get(key);
                        const ow = source && ownerOf.get(source);
                        const container = ow && builder.resolveContainer(ow, ref >>> 16);
                        const pc = container ? ownedClasses.get(ownedClassKey(container, ref & 0xffff)) : undefined;
                        if (!source || isArenaPowerUp(source, ow)) return null;
                        const hit = breathStandIn(target, fieldName, pc, ps2Odbs);
                        return hit
                            ? {
                                  ref: hit.ref,
                                  note: `PC breath "${pc?.name.trim()}" has no PS2 class; the ${fieldName} of Drakan 2's "${hit.powerUp}" stands in`,
                              }
                            : null;
                    },
                    (target, fieldName, key, ref) => {
                        // The native weapon needs a generator even when the PC effect has no direct PS2 mapping.
                        const source = sourceByKey.get(key);
                        const ow = source && ownerOf.get(source);
                        const container = ow && builder.resolveContainer(ow, ref >>> 16);
                        const pc = container ? ownedClasses.get(ownedClassKey(container, ref & 0xffff)) : undefined;
                        if (
                            target.rfl === DRAGON_POWERUP_RFL &&
                            ((fieldName === 'Weapon' && pc?.name.trim() === 'Main Ice Weapon') ||
                                ((fieldName === 'Weapon' || fieldName === 'Alt. Weapon') && pc?.rflClass === 108)) &&
                            source &&
                            isArenaPowerUp(source, ow)
                        )
                            return { ref: 0, note: 'the arena host supplies this breath attack' };
                        const hit = secondaryStandIn(target, fieldName, pc, ps2Odbs);
                        return hit
                            ? {
                                  ref: hit.ref,
                                  note: `PC special attack "${pc?.name.trim()}" uses Drakan 2's "${hit.generator}" to spawn its effect`,
                              }
                            : null;
                    },
                ),
            );
            // The placed crystals that a generator now releases (ootfgenerators.ts): their class record loses its model,
            // breath and sound once the references are relocated.
            for (const gens of pickupGenerators.values())
                for (const g of gens) {
                    const k = planKey.get(sig(g.inert));
                    const s = k && plan.synthesized.find((x) => x.pcKeys.includes(`${k.db}:${k.id}`));
                    const made = s && inertPowerUpRecord(s.record, s.cls.fields ?? []);
                    if (!s || !made) {
                        res.warnings.push(
                            `pickup generator: class "${g.inert.name.trim()}" was not converted; it stays visible`,
                        );
                        continue;
                    }
                    s.record = made.record;
                    s.cls = { ...s.cls, model: null, data: made.data };
                    inertPowerUps.push(s);
                    log(
                        `pickup generator: class "${s.name}" (${s.file} ${s.classId}) is inert: no model, breath or sound`,
                    );
                }
            // The HUD's breath icon comes from the power-up (a PS2-only field the PC class lacks): the icon of the disc
            // power-up with the same breath, the green orb for the converted poison gas.
            for (const s of plan.synthesized) {
                // arena power-ups breathe through the host (drakan_pvp.cpp), their icon stays
                if (s.rfl !== DRAGON_POWERUP_RFL || inertPowerUps.includes(s) || isArenaPowerUp(s, undefined)) continue;
                const fields = s.cls.fields ?? [];
                const body = parseClassBody(splitClassRecord(s.record).body);
                const odb = ps2Odbs.find((o) => o.file.toUpperCase() === s.file.toUpperCase());
                const natives = [...(odb?.classes.values() ?? [])].filter((c) => c.rflClass === DRAGON_POWERUP_RFL);
                const hud = body && powerUpHudIndex(fields, body.data, natives, s.name);
                const i = fields.findIndex((f) => f.name === HUD_INDEX_FIELD);
                if (!body || hud === null || i < 0 || i >= body.data.length || body.data[i] === hud) continue;
                const data = [...body.data];
                data[i] = hud;
                s.record = cloneClassRecord(s.record, s.name, data);
                s.cls = { ...s.cls, data };
                log(`breath icon: class "${s.name}" (${s.file} ${s.classId}) shows HUD icon ${hud}`);
            }
            const iceWeapon = plan.synthesized.find((s) => s.file === 'RESOURES.ODB' && s.name === 'Main Ice Weapon');
            const iceAlternate = plan.synthesized.find(
                (s) => s.file === 'RESOURES.ODB' && s.name === 'Alternative Ice Weapon',
            );
            if (iceWeapon && iceAlternate)
                res.files['gameplay/ice-breath.ini'] = strToU8(`${iceWeapon.classId} ${iceAlternate.classId}`);
            const bowAim = buildBowAimMetadata(plan, (key) => sourceByKey.get(key));
            if (bowAim.text) res.files['gameplay/bows.ini'] = strToU8(bowAim.text);
            res.warnings.push(...bowAim.warnings);
            // Magic Crystals cast their PC effect at Rynn through the runtime (drakan_crystals.cpp, ootfcrystal.ts).
            const crystals = buildCrystalMetadata(
                plan,
                (key) => sourceByKey.get(key),
                (from, ref) => {
                    const ow = ownerOf.get(from);
                    const container = ow && builder.resolveContainer(ow, ref >>> 16);
                    const cls = container ? ownedClasses.get(ownedClassKey(container, ref & 0xffff)) : undefined;
                    if (!cls) return null;
                    const key = planKey.get(sig(cls));
                    const target = key && plan!.resolve(key.db, key.id);
                    return { pc: cls, target: target ? { dbIndex: target.dbIndex, classId: target.classId } : null };
                },
                ps2Odbs,
            );
            if (crystals.text) res.files['gameplay/crystals.ini'] = strToU8(crystals.text);
            res.warnings.push(...crystals.warnings);
            // Drakan 2 particle fire for converted flames (ootfps2model.ts flames rows, ootfflames.ts): the class names the fire
            // generator of the row's Drakan 2 torch and shows the invisible particle carrier; its objects move to the flame foot.
            if (hostOk && ps2.hostMod) {
                const hostMod = ps2.hostMod;
                const flameRows = plan.synthesized.filter((x) => x.rfl === FLAME_RFL && modelSwap.flame(x.name));
                const effectRows = plan.synthesized.filter((x) => modelSwap.effect(x.name));
                let carrier: { id: number; bounds: Uint8Array } | null | undefined;
                const fires = new Map<string, number | string>();
                /** A class reference field of a Drakan 2 class, named from database `to`; a string says why not. */
                const discRef = async (odbStem: string, clsName: string, field: string, to: string) => {
                    const key = `${odbStem}|${modelKey(clsName)}|${field}|${to}`;
                    if (!fires.has(key)) {
                        const stem = odbStem.toUpperCase();
                        const odb = ps2.odbs.get(stem);
                        const cls = odb
                            ? [...(await parseOdbClasses(odb)).values()].find(
                                  (c) => modelKey(c.name) === modelKey(clsName),
                              )
                            : undefined;
                        const j = cls?.fields?.findIndex((f) => f.name.trim() === field) ?? -1;
                        const ref =
                            cls && j >= 0 ? moveClassRef(cls.data?.[j] ?? 0, stem, to, containerStem, indexIn) : null;
                        fires.set(
                            key,
                            ref ??
                                (cls
                                    ? `the ${field} of ${clsName} cannot be named from ${to}`
                                    : `no class "${clsName}" in ${stem}`),
                        );
                    }
                    return fires.get(key)!;
                };
                const indexIn = (a: string, b: string): number | null => {
                    if (a === b) return 0;
                    for (const m of ps2.dbFiles?.get(a)?.text.matchAll(/^(\d+)\s+(.+?)\s*$/gm) ?? [])
                        if (odbStemForDependency(m[2]!) === b) return Number(m[1]);
                    return null;
                };
                // A grown copy of a Drakan 2 torch fire (`fireScale`), made once per row in FX: a model-less FX generator
                // record holds the disc generator's values (the disc torch generators carry a torch-head model, which drew
                // as a dark block in the OotF cages), and each particle class it spawns is copied with the scale applied.
                const fxOdb = ps2Odbs.find((o) => o.file.toUpperCase() === 'FX.ODB');
                // Pinned (savelayout.ts): a grown fire class keeps the id the previous pack gave its name.
                const firePins = new ClassIdPinner(opt.classIdPins);
                let fxTop = fxOdb
                    ? Math.max(
                          0,
                          ...fxOdb.classes.keys(),
                          ...plan.synthesized.filter((s) => s.file === fxOdb.file).map((s) => s.classId),
                          firePins.top(fxOdb.file),
                      )
                    : 0;
                const grownFires = new Map<string, number | string>();
                const grownFire = async (row: Ps2ModelSubstitution, to: string): Promise<number | string> => {
                    const scale = row.fireScale ?? 1;
                    if (scale === 1) return discRef(row.odb ?? '', row.ps2, FLAME_FIRE_FIELD, to);
                    const key = `${row.odb}|${modelKey(row.ps2)}|${scale}|${to}`;
                    const known = grownFires.get(key);
                    if (known !== undefined) return known;
                    const done = (v: number | string) => (grownFires.set(key, v), v);
                    if (!fxOdb) return done('no FX database in the template');
                    const fx = fxOdb.file.replace(/\.ODB$/i, '');
                    const torchStem = (row.odb ?? '').toUpperCase();
                    const genRef = await discRef(torchStem, row.ps2, FLAME_FIRE_FIELD, torchStem);
                    if (typeof genRef === 'string') return done(genRef);
                    const genStem = containerStem(torchStem, genRef >>> 16);
                    const genOdb = genStem ? ps2.odbs.get(genStem) : undefined;
                    const genClasses = genOdb ? await parseOdbClasses(genOdb) : undefined;
                    const gen = genClasses?.get(genRef & 0xffff);
                    const fxTemplate = (rfl: number, fieldCount: number) =>
                        [...fxOdb.classes.entries()].find(
                            ([id, c]) =>
                                c.rflClass === rfl && !c.model && c.fields?.length === fieldCount && !!fxOdb.raw?.(id),
                        );
                    if (!gen?.fields || !gen.data || !genStem || !genClasses)
                        return done(`the fire of ${row.ps2} does not read`);
                    const genTpl = fxTemplate(gen.rflClass ?? -1, gen.fields.length);
                    if (!genTpl) return done(`FX has no model-less class to copy the fire of ${row.ps2} into`);
                    const add = (name: string, tpl: [number, OdbClass], data: number[]): number => {
                        const [tplId, tplCls] = tpl;
                        const classId =
                            firePins.take(fxOdb.file, name, tplCls.rflClass ?? 0, new Set(fxOdb.classes.keys())) ??
                            ++fxTop;
                        const group = fxOdb.group?.(tplId) ?? tplCls.group;
                        plan!.synthesized.push({
                            pcKeys: [],
                            name,
                            file: fxOdb.file,
                            dbIndex: fxOdb.dbIndex,
                            classId,
                            group,
                            rfl: tplCls.rflClass ?? 0,
                            template: { dbIndex: fxOdb.dbIndex, classId: tplId, name: tplCls.name },
                            record: cloneClassRecord(fxOdb.raw!(tplId)!, name, data),
                            cls: { ...tplCls, id: classId, name, group, data },
                            copied: [],
                            skipped: [],
                            coverage: 1,
                        });
                        return classId;
                    };
                    const fromGen = (r: number) => moveClassRef(r, genStem, fx, containerStem, indexIn);
                    // Particle classes the generator spawns (in its own database) are copied grown; anything else is named.
                    const copies = new Map<number, number>();
                    const move = (r: number): number | null => {
                        if (r >>> 16 === 0) {
                            const p = genClasses.get(r & 0xffff);
                            const tpl = p?.fields && p.data ? fxTemplate(p.rflClass ?? -1, p.fields.length) : undefined;
                            if (p?.fields && p.data && p.rflClass === 43 && tpl) {
                                let id = copies.get(r);
                                if (id === undefined) {
                                    id = add(
                                        `OotF ${p.name.trim()} x${scale}`.slice(0, 31),
                                        tpl,
                                        movedClassData(p.fields, p.data, fromGen, scale),
                                    );
                                    copies.set(r, id);
                                }
                                return id;
                            }
                        }
                        return fromGen(r);
                    };
                    const genId = add(
                        `OotF fire: ${row.ps2}`.slice(0, 31),
                        genTpl,
                        movedClassData(gen.fields, gen.data, move),
                    );
                    const ref = moveClassRef(genId, fx, to, containerStem, indexIn);
                    log(`flames: ${row.ps2} fire grown x${scale} as FX ${genId} (${copies.size} particle classes)`);
                    return done(ref ?? `FX cannot be named from ${to}`);
                };
                for (const x of flameRows) {
                    const row = modelSwap.flame(x.name)!;
                    const stem = x.file.replace(/\.ODB$/i, '');
                    if (carrier === undefined) {
                        carrier = null;
                        const odb = ps2.odbs.get(hostStem);
                        for (const e of hostMod.entries) {
                            if (e.type !== 0x0200) continue;
                            if (parseModelName(await hostMod.readRaw(e)).name !== FLAME_CARRIER_MODEL) continue;
                            // The bounds block of a disc class that carries the model (a projectile).
                            const user = odb
                                ? [...(await parseOdbClasses(odb)).values()].find(
                                      (c) => c.model?.db === 0 && c.model.id === e.id,
                                  )
                                : undefined;
                            const rec = user
                                ? odb!.entries.find((r) => r.type === ODB_CLASS_TYPE && r.id === user.id)
                                : undefined;
                            const body = rec ? splitClassRecord(await odb!.readRaw(rec)).body : null;
                            if (body && body.length >= 80) carrier = { id: e.id, bounds: body.slice(16, 80) };
                            break;
                        }
                    }
                    const fire = await grownFire(row, stem);
                    if (typeof fire === 'string' || !carrier) {
                        res.warnings.push(
                            `drakan 2 fire for ${x.name} not used: ${typeof fire === 'string' ? fire : `no ${FLAME_CARRIER_MODEL} model in ${hostStem}`}`,
                        );
                        continue;
                    }
                    const src = x.pcKeys.map((k) => sourceByKey.get(k)).find((c) => !!c);
                    if (!src || !flameEmbers.has(src)) {
                        x.record = patchRecordModel(x.record, { id: carrier.id, db: 0 }, carrier.bounds);
                        x.cls = { ...x.cls, model: { id: carrier.id, db: 0 } };
                    }
                    res.warnings.push(...setSynthesizedDefaults(x, [[FLAME_FIRE_FIELD, fire]]));
                    flameClasses.add(`${x.dbIndex}:${x.classId}`);
                    const candle = await discRef('WORLDCON', FLAME_SMALL_TORCH, FLAME_FIRE_FIELD, stem);
                    if (typeof candle === 'number')
                        smallFlameFire.set(`${x.dbIndex}:${x.classId}`, { fields: x.cls.fields, fire: candle });
                    modelSwapsUsed.set(modelKey(x.name), { ...row, ootf: x.name });
                }
                // Drakan 2 effects (ootfps2model.ts effects rows): the named class references become the Drakan 2 class's.
                for (const x of effectRows) {
                    const row = modelSwap.effect(x.name)!;
                    const stem = x.file.replace(/\.ODB$/i, '');
                    const edits: [string, number][] = [];
                    const notes: string[] = [];
                    for (const f of row.fields ?? []) {
                        // "Drakan 2 field>OotF field" copies into another field of the converted class.
                        const [from, to = from] = f.split('>').map((x) => x.trim()) as [string, string?];
                        const own = x.cls.fields?.some((g) => g.name.trim() === to);
                        const ref = own ? await discRef(row.odb ?? '', row.ps2, from, stem) : `${x.name} has no ${to}`;
                        if (typeof ref === 'string') notes.push(ref);
                        else edits.push([to, ref]);
                    }
                    if (notes.length) {
                        res.warnings.push(`drakan 2 effect for ${x.name} not used: ${notes.join('; ')}`);
                        continue;
                    }
                    // A class edited before (a puzzle default) keeps that value; the reference fields are not among them.
                    res.warnings.push(...setSynthesizedDefaults(x, edits));
                    modelSwapsUsed.set(modelKey(x.name), { ...row, ootf: x.name });
                }
            }
        }
        if (plan && opt.models !== false && hostOk) {
            const drawOwner = (file: string, db: number) => {
                const stem = containerStem(file.replace(/\.ODB$/i, ''), db);
                return stem === hostStem ? builder : stem ? crossBuilders.get(stem) : undefined;
            };
            requireGenericPropDrawLists(plan, drawOwner);
            requireRigidWeaponDrawLists(plan, drawOwner);
            // The longbow and the ring have their broad face in the XY plane.
            const longBowModel = ps2WeaponModels.get(modelKey('Wood Bow:  Long'));
            const specifyAxes = 'Specify Orientation Axes for Inventory?';
            for (const target of plan.synthesized) {
                const model = target.cls.model;
                if (!model || drawOwner(target.file, model.db) !== builder) continue;
                const longBow = target.rfl === 79 && model.id === longBowModel;
                const ring = target.rfl === 89 && modelKey(target.name) === 'ringofinvisibility';
                if (!longBow && !ring) continue;
                if (classFieldDefault(target.cls, classFieldIndex(target.cls, specifyAxes)) !== 0) continue;
                res.warnings.push(
                    ...setSynthesizedDefaults(target, [
                        [specifyAxes, 1],
                        ['Up Axis for Inventory', 1], // Y
                        ['Side Axis for Inventory', 0], // X
                    ]),
                );
            }
        }
        if (plan) {
            // PC clips retargeted onto the PS2 rig of a name-mapped creature replace the PS2 clips of the same name.
            await stage('retarget', async () => {
                const done = new Set<string>();
                for (const t of retargetTodo) {
                    const inp = [...used.values()].find((u) => u.cls === t.pc);
                    const m = t.pc.model;
                    const ow = ownerOf.get(t.pc);
                    if (
                        !inp ||
                        !m ||
                        !ow ||
                        !plan!.mapped.has(`${planKey.get(sig(t.pc))?.db}:${planKey.get(sig(t.pc))?.id}`)
                    )
                        continue;
                    const src = await builder.creatureSource(ow, m.db, m.id);
                    const adb = adbOf(t.ps2Stem);
                    if (!src || !adb) continue;
                    const res2 = retargetCreature(src.skeleton, t.sk, src.anims);
                    const own = new Map<string, number>();
                    for (const id of [...t.sk.animIds].sort((a, b) => a - b)) {
                        const e = adb.find(0x0501, id);
                        if (e) own.set(animName(await adb.readRaw(e)).toLowerCase(), id);
                    }
                    let n = 0;
                    const clips = new Map<number, number>();
                    for (const a of res2.anims) {
                        const id = own.get(a.anim.name.toLowerCase());
                        const k = `${t.ps2Stem}|${id}`;
                        if (id === undefined || done.has(k)) continue;
                        done.add(k);
                        const e1 = adb.find(0x0501, id)!;
                        // PC clips carry no loop flag (0 on 1626 of 1722 install clips; the PC engine decides by use), the
                        // PS2 engine reads it from the clip: a death clip written looping replays from its standing first
                        // frame, so a killed creature ended upright. The replaced disc clip's flags say how it is used.
                        const w = writePs2Anim({ ...a.anim, flags: ps2AnimFlags(await adb.readRaw(e1)) });
                        const e2 = adb.find(0x0502, id);
                        if (!e2) continue;
                        res.files[`overrides/${t.ps2Stem}.ADB/0501_${id}_${e1.sub}.bin`] = w.info;
                        res.files[`overrides/${t.ps2Stem}.ADB/0502_${id}_${e2.sub}.bin`] = w.data;
                        clips.set(a.id, id);
                        n++;
                    }
                    sequenceRetargetMaps.set(t.key, clips);
                    res.warnings.push(
                        `retarget ${t.pc.name}: ${n} PS2 clips of ${t.ps2Stem}.ADB replaced (${res2.anims.length} converted, ${res2.skipped.length} skipped)`,
                    );
                }
            });
        }
        if (plan) {
            const used = new Set(plan.synthesized.flatMap((s) => (s.cls.model ? [s.cls.model.id] : [])));
            builder.pruneSkinned((id) => used.has(id));
        }
        // ---- audit rows: what became of every PC class used by a level (per level, with its object count)
        for (const u of used.values()) {
            const k = planKey.get(sig(u.cls));
            const key = k ? `${k.db}:${k.id}` : '';
            const t = plan?.resolve(k?.db ?? -1, k?.id ?? -1) ?? null;
            const un = plan?.unsupported.get(key);
            const syn = plan?.synthesized.find((s) => s.pcKeys.includes(key));
            const model = modelStateOf(u.cls);
            const info = ENGINE_CLASSES.get(u.cls.rflClass ?? -1);
            res.classAudit.push({
                pcPath: u.pc.path,
                key: `${u.db}:${u.id}`,
                name: u.cls.name.trim(),
                rfl: u.cls.rflClass ?? -1,
                kind: info?.kind ?? (REFERENCE_ENGINES.has(u.cls.rflClass ?? -1) ? 'effect-reference' : 'unknown'),
                objects: u.pc.list.objects.filter((o) => o.dbIndex === u.db && o.classId === u.id).length,
                outcome: syn ? 'cloned' : t ? 'name-mapped' : 'unsupported',
                ps2Name: t?.cls.name,
                template: syn?.template.name,
                reason: t ? undefined : (un?.reason ?? (plan ? 'max-classes' : 'no-plan')),
                detail: un?.detail,
                model,
                ps2HasModel: t ? !!t.cls.model : undefined,
            });
        }
    }

    const findPs2Class = (pred: (c: OdbClass) => boolean): { t: ClassTarget; cls: OdbClass } | null => {
        for (const [dbIndex, table] of classes) {
            for (const [classId, cls] of table) if (pred(cls)) return { t: { dbIndex, classId, cls }, cls };
        }
        return null;
    };
    const musicClass = findPs2Class((c) => /^triggered music loop$/i.test(c.name.trim()) && !!c.fields);
    /** Dependency index of PS2 Music in the template level's table (LEVEL1NA: 14), what sequence music refs name. */
    const musicDb =
        tplHeader.dependencies.find((d) => odbStemForDependency(d.path.text) === 'PS2MUSIC')?.dbIndex ?? null;
    if (opt.music !== false && opt.ootfMusic !== false && pcs.length) {
        res.music = await stage('music tracks', async () => {
            const rrc = await src.read('Music.rrc');
            if (!rrc) {
                res.warnings.push('music: no Music.rrc in the install; the levels use disc tracks');
                return null;
            }
            const iface = await src.read('Common/Interface/Interface.odb');
            const interfaceMusic = iface
                ? pcInterfaceMusic(await parsePcOdbClasses(await SrscReader.fromBytes(iface)))
                : { background: 0, credits: 0 };
            const m = await buildOotfMusicPack(rrc, { hostSdb: ps2.musicSdb, interfaceMusic });
            for (const w of m.warnings) res.warnings.push(`music: ${w}`);
            Object.assign(res.files, m.files);
            log(
                `music: ${m.tracks.length} tracks (${m.tracks.map((t) => `${t.pcId}->${t.ps2Id} ${t.name} ${t.seconds.toFixed(0)}s`).join(', ')}), title ${m.title}`,
            );
            return m;
        });
    }
    const exitClass = findPs2Class((c) => c.rflClass === 55 && transitionFieldIndex(c.fields) >= 0);
    const detectorClass = findPs2Class((c) => c.rflClass === 61 && /^trigger detector$/i.test(c.name.trim()));
    const timerClass = findPs2Class((c) => c.rflClass === 62 && /^timer$/i.test(c.name.trim()) && !!c.fields);
    // Audit: music triggers never go through the class plan (the resolver below maps them to the Trigger Detector class and
    // `applyLevelMusic` rewrites them), and multiplayer pads / crystals have no PS2 object at all (the editor exports them as
    // arena spawns and markers: `ootfArenaFromPc`). Say so instead of reporting them as unsupported.
    for (const row of res.classAudit) {
        if (row.outcome !== 'unsupported') continue;
        const pc = pcs.find((p) => p.path === row.pcPath);
        if (opt.music !== false && musicClass && detectorClass && pc && musicTriggerClassNames(pc).includes(row.name)) {
            row.outcome = 'name-mapped';
            row.ps2Name = detectorClass.cls.name;
            row.reason = undefined;
            row.detail = 'music trigger: rewritten to Trigger Detectors that switch Triggered Music Loops';
        } else if (row.objects > 0 && pc) {
            const cls = pc.classes.get(Number(row.key.split(':')[0]))?.get(Number(row.key.split(':')[1]));
            const omit = cls
                ? deliberateOmission(cls, { arena: isOotfArenaLevel(pc), missingModel: missingModelOf(cls) })
                : null;
            if (omit) {
                row.outcome = 'omitted';
                row.reason = omit.kind;
                row.detail = omit.note;
            }
        } else if (row.objects === 0 && REFERENCE_ENGINES.has(row.rfl)) {
            row.reason = 'reference-only';
            row.detail = `${REFERENCE_ENGINES.get(row.rfl)} (engine ${row.rfl}): only referenced by other classes; the reference stays empty`;
        }
    }
    const resolverFor = (pc: PcLevel): ((db: number, id: number) => ClassTarget | null) | undefined => {
        if (!plan) return undefined;
        const music = opt.music !== false && musicClass && detectorClass ? new Set(musicTriggerClassNames(pc)) : null;
        return (db, id) => {
            const cls = pc.classes.get(db)?.get(id);
            if (cls && music?.has(cls.name)) return detectorClass!.t;
            const k = cls ? planKey.get(sig(cls)) : undefined;
            return k ? plan!.resolve(k.db, k.id) : null;
        };
    };
    /** For `ConvertOptions.omitClass`: the note of a class left out on purpose (ootfcoverage.ts), else null. */
    const omitterFor = (pc: PcLevel): ((db: number, id: number) => string | null) => {
        const arena = isOotfArenaLevel(pc);
        return (db, id) => {
            const cls = pc.classes.get(db)?.get(id);
            return cls ? (deliberateOmission(cls, { arena, missingModel: missingModelOf(cls) })?.note ?? null) : null;
        };
    };

    // ---- resource helpers shared by the stages below
    const fileOfTarget = (t: ClassTarget): string => {
        const dep = tplHeader.dependencies.find((d) => d.dbIndex === t.dbIndex);
        return `${odbStemForDependency(dep?.path.text ?? '')}.ODB`;
    };
    interface Need {
        owner: string;
        ref: number;
        target: ClassTarget | null;
    }
    /** Levels whose own sequence the PC engine starts at the load (no Stomp Player in the level). */
    const isAutoPlayLevel = (pc: PcLevel): boolean => bookSceneOn() && AUTO_PLAY_LEVEL.test(pc.path);
    const sequencePlayerTarget = (): ClassTarget | null => sequencePlayer?.t ?? null;
    /**
     * The scene a PC detector plays from its class default when the object names none itself (Wartok Canyons' Warrior
     * Detector plays "newwarrior" so): converted and relayed like an object's own (relayDetectorSequences).
     */
    const classSequenceRefs = (pc: PcLevel, o: LvlObject): number[] => {
        const cls = pc.classes.get(o.dbIndex)?.get(o.classId);
        if (cls?.rflClass !== 61 || objectParamSpecs(o).some((sp) => resourceKind(sp.type) === 'sequence')) return [];
        return (cls.fields ?? []).flatMap((f, i) => {
            if (resourceKind(f.type) !== 'sequence') return [];
            const v = decodeFieldValue(f.type, cls.data?.[i] ?? 0, cls.data ?? []);
            return (Array.isArray(v) ? v : [v])
                .filter((x): x is number => typeof x === 'number' && x !== 0)
                .map((x) => x >>> 0);
        });
    };
    const scan = async (pc: PcLevel, kind: ResourceKind): Promise<Need[]> => {
        const out: Need[] = [];
        const resolve = resolverFor(pc);
        for (const o of pc.list.objects) {
            const ow = owner(pc, o.dbIndex);
            if (!ow) continue;
            for (const sp of objectParamSpecs(o)) {
                if (resourceKind(sp.type) !== kind) continue;
                await builder.registerOwner(ow);
                const vals = Array.isArray(sp.value) ? sp.value : [sp.value];
                for (const v of vals) {
                    if (typeof v === 'number' && v)
                        out.push({ owner: ow, ref: v >>> 0, target: resolve?.(o.dbIndex, o.classId) ?? null });
                }
            }
            // The sounds a pressure plate or a push block takes from its class (ootfpuzzle.ts `pushPuzzles` sets them).
            if (kind === 'sound')
                for (const v of pushPuzzleSoundRefs(pc, o)) {
                    await builder.registerOwner(ow);
                    out.push({ owner: ow, ref: v, target: resolve?.(o.dbIndex, o.classId) ?? null });
                }
            if (kind === 'sequence')
                for (const v of classSequenceRefs(pc, o)) {
                    await builder.registerOwner(ow);
                    out.push({ owner: ow, ref: v, target: resolve?.(o.dbIndex, o.classId) ?? null });
                }
            // A Stomp Player without its own list plays its PC class's default list (convertStompPlayers writes it out).
            const stomp = kind === 'sequence' ? pcStompPlayer(pc, o) : null;
            if (stomp?.sequencesFromClass && stomp.sequences.length) {
                await builder.registerOwner(ow);
                for (const v of stomp.sequences)
                    out.push({ owner: ow, ref: v, target: resolve?.(o.dbIndex, o.classId) ?? null });
            }
        }
        // The Ruined Village Book has no Stomp Player: the PC engine plays the level's own "backstory" sequence. Name it here
        // so it converts like a listed one; autoPlayBookScene below starts it.
        if (kind === 'sequence' && sequencePlayerTarget && isAutoPlayLevel(pc)) {
            for (const [db] of pc.odbPaths) {
                const ow = owner(pc, db);
                const bytes = ow ? await src.read(`${ow}.ssd`) : null;
                if (!ow || !bytes) continue;
                await builder.registerOwner(ow);
                for (const e of (await SrscReader.fromBytes(bytes)).entries)
                    if (e.type === SSD_SEQUENCE) out.push({ owner: ow, ref: e.id, target: sequencePlayerTarget() });
            }
        }
        return out;
    };

    // A ref is `(db << 16) | id`, db relative to the owning ODB's `.DB` list (0 = its own stem). Converted sounds sit in the
    // host SDB: db 0 for the host's own classes, else the index the owner's `.DB` gives the host (null: not reachable).
    const hostDbOf = (stem: string): number | null => {
        if (stem === hostStem) return 0;
        const text = ps2.dbFiles?.get(stem)?.text;
        if (!text) return null;
        for (const m of text.matchAll(/^(\d+)\s+(.+?)\s*$/gm)) {
            if (odbStemForDependency(m[2]!) === hostStem) return Number(m[1]);
        }
        return null;
    };
    const stemOfTarget = (t: Parameters<typeof fileOfTarget>[0]): string => fileOfTarget(t).replace(/\.ODB$/i, '');
    /** Index the `.DB` of database `from` gives database `to` (0: the same one; null: not listed). */
    const dbIndexIn = (from: string, to: string): number | null => {
        if (from === to) return 0;
        const text = ps2.dbFiles?.get(from)?.text;
        if (!text) return null;
        for (const m of text.matchAll(/^(\d+)\s+(.+?)\s*$/gm))
            if (odbStemForDependency(m[2]!) === to) return Number(m[1]);
        return null;
    };
    // A sequence ref is read from the SSD of the class's own database. Converted detectors live in FX / SYSTEM, which have no
    // SSD on the disc: their scenes go to the SSD of the template's Stomp Player database instead, and a player there runs
    // them (relayDetectorSequences).
    const hasSsd = (stem: string): boolean => !!ps2.ssds?.has(stem);
    const sequencePlayer = ((): { t: ClassTarget; stem: string } | null => {
        for (const [dbIndex, table] of classes) {
            for (const [classId, cls] of table) {
                if (cls.rflClass !== 51 || !cls.fields || !/^stomp player$/i.test(cls.name.trim())) continue;
                const t: ClassTarget = { dbIndex, classId, cls };
                if (hasSsd(stemOfTarget(t))) return { t, stem: stemOfTarget(t) };
            }
        }
        return null;
    })();
    /** SSD stem that receives the sequences of a class in `stem` (null: none can). */
    const sequenceStem = (stem: string): string | null =>
        sequenceSsdStem(stem, ps2.ssds ?? new Map(), sequencePlayer?.stem ?? null);
    // ---- sounds: the sounds that object parameters name, in one new SDB of the shared container
    let soundLookup: ((ownerPath: string, ref: number) => number | null) | null = null;
    // Samples of a converted sound (for the jaw clips of speaking scene actors), by owner and PC ref.
    let soundSamples: ((ownerPath: string, ref: number) => { pcm: Int16Array; rate: number } | null) | null = null;
    if (opt.sounds === true) {
        await stage('sounds', async () => {
            const banks = new Map<string, PcSoundBank>();
            const want = new Map<string, Set<number>>();
            for (const pc of pcs) {
                for (const n of await scan(pc, 'sound')) {
                    if (!n.target || hostDbOf(stemOfTarget(n.target)) === null) continue; // dropped object or unreachable host SDB
                    const c = builder.resolveContainer(n.owner, n.ref >>> 16);
                    if (!c) continue;
                    const k = sdbKey(`${c}.sdb`);
                    (want.get(k) ?? want.set(k, new Set()).get(k)!).add(n.ref & 0xffff);
                }
                // A felled tree's PC "Hit Ground Sound" (the PS2 Ground Object has no such field, so no scan asks for it):
                // it plays as its Mover's stop sound (ootftree.ts).
                for (const { t, mover } of fallingTrees.get(pc) ?? []) {
                    const hit = mover ? pcFieldNumber(pc, t.tree, 'Hit Ground Sound') : undefined;
                    const ow = hit ? owner(pc, t.tree.dbIndex) : null;
                    const c = ow ? builder.resolveContainer(ow, hit! >>> 16) : null;
                    if (!c) continue;
                    const k = sdbKey(`${c}.sdb`);
                    (want.get(k) ?? want.set(k, new Set()).get(k)!).add(hit! & 0xffff);
                }
                if (opt.sequences !== false) {
                    const cinematicBanks = new Map<string, Set<number>>();
                    for (const need of await scan(pc, 'sequence')) {
                        if (!need.target || hostDbOf(stemOfTarget(need.target)) === null) continue;
                        const container = builder.resolveContainer(need.owner, need.ref >>> 16);
                        if (container)
                            (
                                cinematicBanks.get(container) ??
                                cinematicBanks.set(container, new Set()).get(container)!
                            ).add(need.ref & 0xffff);
                    }
                    for (const [container, ids] of cinematicBanks) {
                        const bytes = await src.read(`${container}.ssd`);
                        if (!bytes) {
                            res.warnings.push(`cinematic sounds: missing ${container}.ssd`);
                            continue;
                        }
                        await builder.registerOwner(container);
                        try {
                            for (const ref of await sequenceSoundRefs(await SrscReader.fromBytes(bytes), ids)) {
                                const bank = builder.resolveContainer(container, ref >>> 16);
                                if (!bank) {
                                    res.warnings.push(
                                        `cinematic sounds: ${container} cannot resolve sound 0x${ref.toString(16)}`,
                                    );
                                    continue;
                                }
                                const key = sdbKey(`${bank}.sdb`);
                                (want.get(key) ?? want.set(key, new Set()).get(key)!).add(ref & 0xffff);
                            }
                        } catch (error) {
                            res.warnings.push(`cinematic sounds: ${container}: ${String(error)}`);
                        }
                    }
                }
            }
            // Class-default sounds of the clones (ootfclasssounds.ts): the PC sounds their fields name join the pack.
            const classSounds: { s: Synthesized; db: number; per: { owner: string; fields: ClassSoundField[] }[] }[] =
                [];
            // Clips that only a looping field of a clone plays (a torch's crackle in the PS2 flame's "Looping Sound") get the
            // loop flag; the PS2 engine plays a clip without it once. Clips any other field, object or scene names keep theirs.
            const plainUse = new Set([...want].flatMap(([k, ids]) => [...ids].map((id) => `${k}#${id}`)));
            const loopUse = new Set<string>();
            if (opt.classSounds !== false && plan) {
                const sourceOf = new Map<string, OdbClass>();
                const placed = new Set<string>();
                for (const [uk, u] of used) {
                    const k = planKey.get(sig(u.cls));
                    if (k && !uk.startsWith('reference|')) placed.add(`${k.db}:${k.id}`);
                }
                for (const u of used.values()) {
                    const k = planKey.get(sig(u.cls));
                    if (k && !sourceOf.has(`${k.db}:${k.id}`)) sourceOf.set(`${k.db}:${k.id}`, u.cls);
                }
                for (const s of plan.synthesized) {
                    const db = hostDbOf(s.file.replace(/\.ODB$/i, ''));
                    if (db === null) continue;
                    const per: { owner: string; fields: ClassSoundField[] }[] = [];
                    for (const key of s.pcKeys) {
                        const source = sourceOf.get(key);
                        const ow = source && ownerOf.get(source);
                        if (!source || !ow) continue;
                        // A creature shown with its Drakan 2 model plays the Drakan 2 clips, whose animation events voice it: it
                        // keeps the template's (that creature's) sound set, so its voice stays one creature's.
                        if (modelSwap.enemy(source.name) === 'drakan2') continue;
                        await builder.registerOwner(ow);
                        const m = matchClassSounds(
                            source,
                            s.cls,
                            opt.classSoundsClear === true || modelKey(source.name) === 'alwarrenmagicflame',
                            templateVoiceClears(source.name, opt.templateVoiceClears ?? DEFAULT_TEMPLATE_VOICE_CLEARS),
                        );
                        const minerDeath = matchMinerDeathSound(source, s.cls);
                        if (minerDeath) {
                            for (const clip of minerDeath.clips) {
                                const sound = await builder.pcClipSound(ow, clip);
                                if (!sound) continue;
                                m.fields = m.fields.filter((f) => f.field !== minerDeath.field);
                                per.push({
                                    owner: sound.owner,
                                    fields: [
                                        {
                                            name: 'Death Sounds',
                                            field: minerDeath.field,
                                            array: true,
                                            refs: [sound.ref],
                                        },
                                    ],
                                });
                                break;
                            }
                        }
                        if (m.unmatched.length && dbgEnv0['DRAKAN_DBG_CLASSSOUNDS'])
                            log(
                                `class sounds ${s.name}: no field in "${s.template.name}" for ${m.unmatched.join(', ')}`,
                            );
                        if (m.fields.length) per.push({ owner: ow, fields: m.fields });
                        // Sounds a PC class names through a sound effect class (a torch's crackle): that class's own sounds.
                        for (const o of matchSoundObjects(source, s.cls)) {
                            const container = builder.resolveContainer(ow, o.ref >>> 16);
                            const fx = container
                                ? ownedClasses.get(ownedClassKey(container, o.ref & 0xffff))
                                : undefined;
                            const refs =
                                fx?.rflClass === 6
                                    ? pcClassSoundRefs(fx).find((r) => /^sounds$/i.test(r.name))
                                    : undefined;
                            if (!container || !refs) continue;
                            await builder.registerOwner(container);
                            per.push({
                                owner: container,
                                fields: [{ name: o.name, field: o.field, array: o.array, refs: refs.refs }],
                            });
                        }
                    }
                    // A sound effect class (engine class 6) that no level object places is only the PC flame's way of naming
                    // its sound (`matchSoundObjects`): its own clone is never spawned, so its use does not stop the loop.
                    const soundObjectOnly = s.pcKeys.every((k) => sourceOf.get(k)?.rflClass === 6 && !placed.has(k));
                    for (const { owner: ow, fields } of per)
                        for (const f of fields)
                            for (const ref of f.refs) {
                                const c = builder.resolveContainer(ow, ref >>> 16);
                                if (!c) continue;
                                const k = sdbKey(`${c}.sdb`);
                                (want.get(k) ?? want.set(k, new Set()).get(k)!).add(ref & 0xffff);
                                if (/loop/i.test(s.cls.fields![f.field]!.name)) loopUse.add(`${k}#${ref & 0xffff}`);
                                else if (!soundObjectOnly) plainUse.add(`${k}#${ref & 0xffff}`);
                            }
                    if (per.length) classSounds.push({ s, db, per });
                }
                if (dbgEnv0['DRAKAN_DBG_CLASSSOUNDS'])
                    for (const [key, t] of plan.mapped) {
                        const source = sourceOf.get(key);
                        const snd = source ? pcClassSoundRefs(source).map((r) => r.name) : [];
                        if (snd.length)
                            log(
                                `class sounds mapped ${source!.name} -> ${t.cls.name}: keeps its own; PC has ${snd.join(', ')}`,
                            );
                    }
            }
            // Campaign sound swaps (ootfsoundswaps.ts): Drakan 2 sounds of shared records played as others in this campaign only.
            const swaps: SoundSwap[] = [];
            const voiceSwaps: { from: number[]; owner: string; refs: number[]; why: string }[] = [];
            const pcOfKey = new Map<string, OdbClass>();
            for (const u of used.values()) {
                const k = planKey.get(sig(u.cls));
                if (k && !pcOfKey.has(`${k.db}:${k.id}`)) pcOfKey.set(`${k.db}:${k.id}`, u.cls);
            }
            const sourceOfKey = (key: string): OdbClass | undefined => pcOfKey.get(key);
            const playId = (stem: string | null, ref: number): number | null => {
                const dep = stem
                    ? tplHeader.dependencies.find((d) => odbStemForDependency(d.path.text) === stem)
                    : null;
                return dep ? ((dep.dbIndex << 16) | (ref & 0xffff)) >>> 0 : null;
            };
            if (plan && opt.wartokIdle === 'off') {
                // Drakan 2 creature models voice themselves through their clips' sound lists (ADB 0x0505), standing and
                // walking (survey item 2): with the option off those sounds play nothing in this campaign.
                const done = new Set<string>();
                for (const [key, t] of plan.mapped) {
                    const source = sourceOfKey(key);
                    if (!source || modelSwap.enemy(source.name) !== 'drakan2' || !WARTOK_CLASS.test(t.cls.name))
                        continue;
                    const stem = stemOfTarget(t);
                    const from: number[] = [];
                    for (const ref of classAnimations(t.cls)) {
                        const aStem = containerStem(stem, ref >>> 16);
                        const adb = aStem ? adbOf(aStem) : undefined;
                        const e = adb?.find(0x0501, ref & 0xffff);
                        if (!adb || !e || done.has(`${aStem}#${e.id}`)) continue;
                        done.add(`${aStem}#${e.id}`);
                        if (!IDLE_CLIP_NAMES.test(animName(await adb.readRaw(e)).trim())) continue;
                        const s = adb.find(0x0505, e.id);
                        for (const id of s ? clipSoundList(await adb.readRaw(s)) : []) {
                            const p = id ? playId(aStem, id) : null;
                            if (p !== null && !from.includes(p)) from.push(p);
                        }
                    }
                    if (from.length)
                        swaps.push({ from, to: [], why: `${t.cls.name.trim()}: idle and walk sounds off` });
                }
            }
            if (plan && opt.pcVoices === true) {
                // Rynn's and Arokh's records stay Drakan 2's: their PC sounds join the pack and are swapped in at play time.
                const seen = new Set<string>();
                for (const [key, t] of plan.mapped) {
                    const source = sourceOfKey(key);
                    const ow = source && ownerOf.get(source);
                    if (!source || !ow || !PC_VOICE_CLASSES.includes(source.name.trim().toLowerCase())) continue;
                    if (seen.has(`${t.dbIndex}:${t.classId}`)) continue; // one record, several PC classes: the first
                    seen.add(`${t.dbIndex}:${t.classId}`);
                    await builder.registerOwner(ow);
                    const stem = stemOfTarget(t);
                    const m = matchClassSounds(source, t.cls);
                    if (m.unmatched.length && dbgEnv0['DRAKAN_DBG_CLASSSOUNDS'])
                        log(`sound swaps ${t.cls.name.trim()}: no Drakan 2 field for ${m.unmatched.join(', ')}`);
                    for (const f of m.fields) {
                        const field = t.cls.fields![f.field]!.name.trim();
                        if (!f.refs.length || PC_VOICE_SKIPPED_FIELDS.test(field)) continue;
                        const from = classFieldSounds(t.cls, f.field)
                            .map((r) => playId(containerStem(stem, r >>> 16), r))
                            .filter((p): p is number => p !== null);
                        if (!from.length && dbgEnv0['DRAKAN_DBG_CLASSSOUNDS'])
                            log(
                                `sound swaps ${t.cls.name.trim()}: ${field} has no Drakan 2 sound to play the PC one in`,
                            );
                        if (!from.length) continue;
                        voiceSwaps.push({ from, owner: ow, refs: f.refs, why: `${t.cls.name.trim()}: ${field}` });
                        for (const ref of f.refs) {
                            const c = builder.resolveContainer(ow, ref >>> 16);
                            if (!c) continue;
                            const k = sdbKey(`${c}.sdb`);
                            (want.get(k) ?? want.set(k, new Set()).get(k)!).add(ref & 0xffff);
                            plainUse.add(`${k}#${ref & 0xffff}`);
                        }
                    }
                }
            }
            const writeSwaps = (): void => {
                const m = mergeSoundSwaps(swaps);
                if (!m.swaps.length) return;
                res.files[SOUND_SWAPS_PATH] = strToU8(writeSoundSwaps(m.swaps));
                log(
                    `sound swaps: ${m.swaps.length} line(s), ${m.swaps.reduce((n, s) => n + s.from.length, 0)} Drakan 2 sound(s)${m.shared ? `, ${m.shared} named by two fields (targets merged)` : ''}`,
                );
                if (dbgEnv0['DRAKAN_DBG_CLASSSOUNDS'])
                    for (const s of m.swaps)
                        log(
                            `sound swap ${s.why}: ${s.from.map((x) => x.toString(16)).join(' ')} -> ${s.to.map((x) => x.toString(16)).join(' ') || 'none'}`,
                        );
            };
            writeSwaps();
            for (const k of want.keys()) {
                const bytes = await src.read(`${k}.sdb`);
                if (!bytes) {
                    res.warnings.push(`sounds: missing ${k}.sdb (${want.get(k)!.size} referenced clip ids)`);
                    continue;
                }
                const bank = await parsePcSounds(bytes);
                for (const warning of bank.warnings) res.warnings.push(`sounds ${k}: ${warning}`);
                banks.set(k, { ...bank, sounds: bank.sounds.filter((x) => want.get(k)!.has(x.id)) });
            }
            if (!banks.size) return;
            // Reuse gaps first, then extend the sound index. Native sound descriptor requests use full resource ids.
            const host = ps2.hostSdb;
            const perGroup = new Map<number, number>();
            for (const e of host?.entries ?? [])
                if (e.type === 0x302) perGroup.set(e.sub, (perGroup.get(e.sub) ?? 0) + 1);
            const group = [...perGroup].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 1;
            const freeId = host ? soundIdAllocator(host.entries) : undefined;
            const looped = new Set<PcSound>();
            for (const [k, bank] of banks)
                for (const x of bank.sounds)
                    if (loopUse.has(`${k}#${x.id}`) && !plainUse.has(`${k}#${x.id}`) && !(x.flags & 8)) looped.add(x);
            if (looped.size)
                log(`class sounds: ${looped.size} clip(s) played only by a looping field get the loop flag`);
            const conv = convertPcSounds(
                banks,
                { firstId: 1, groupId: group, groupName: 'Order of the Flame', nextId: freeId },
                {
                    ...(looped.size ? { flags: (x: PcSound) => (looped.has(x) || x.flags & 8 ? 0xa : 0x2) } : {}),
                    maxBytes: 0x3f000,
                    fitRates: [22050, 11025],
                    text: (key, pc) => opt.subtitles?.clipText(key, pc.id) ?? null,
                },
            );
            if (opt.subtitles) {
                // The lines this pack uses, as engine-neutral data beside the engine's own copy in the descriptors.
                const used: SubtitleLine[] = [];
                for (const [key, bank] of banks)
                    for (const pc of bank.sounds) {
                        const line = conv.map.get(key, pc.id) !== null ? opt.subtitles.line(key, pc.id) : null;
                        if (line && conv.sounds.some((x) => x.id === (conv.map.get(key, pc.id)! & 0xffff) && x.text))
                            used.push(line);
                    }
                if (used.length) {
                    res.subtitles = { lines: used.length, language: opt.subtitles.language };
                    res.files['story/subtitles.json'] = strToU8(
                        JSON.stringify({
                            format: SUBTITLE_FORMAT,
                            version: SUBTITLE_VERSION,
                            language: opt.subtitles.language,
                            lines: used,
                        }),
                    );
                }
            }
            for (const w of conv.warnings) res.warnings.push(`sounds: ${w}`);
            if (!conv.sounds.length) return;
            if (host) {
                for (const r of ps2SoundEntries(conv.sounds))
                    res.files[`new/${hostStem}.SDB/${hex4(r.type)}_${r.id}_${r.sub}.bin`] = r.data;
            } else {
                res.files[`files/${hostDir ?? 'ENGLISH/COMMON/RESOURES'}/${hostStem}.SDB.new`] = writePs2Sdb(
                    conv.sounds,
                    [conv.group],
                );
            }
            soundLookup = (ow, ref) => {
                const c = builder.resolveContainer(ow, ref >>> 16);
                const m = c ? conv.map.get(sdbKey(`${c}.sdb`), ref & 0xffff) : null;
                return m === null ? null : m & 0xffff;
            };
            soundSamples = (ow, ref) => {
                const id = soundLookup!(ow, ref);
                const x = id === null ? undefined : conv.sounds.find((y) => y.id === id);
                return x ? { pcm: x.pcm, rate: x.rate } : null;
            };
            let written = 0;
            let cleared = 0;
            let conflicts = 0;
            for (const { s, db, per } of classSounds) {
                const values = new Map<number, number[]>();
                for (const { owner: ow, fields } of per)
                    for (const f of fields) {
                        const ids = f.refs
                            .map((r) => soundLookup!(ow, r))
                            .filter((id): id is number => id !== null)
                            .map((id) => ((db << 16) | id) >>> 0);
                        if (f.refs.length && !ids.length) continue; // none converted: keep the template's
                        const had = values.get(f.field);
                        if (!had) values.set(f.field, f.array ? ids : ids.slice(0, 1));
                        else if (had.join() !== (f.array ? ids : ids.slice(0, 1)).join()) {
                            conflicts++;
                            if (dbgEnv0['DRAKAN_DBG_CLASSSOUNDS'])
                                log(`class sounds ${s.name}: folded PC classes differ in ${f.name}; first kept`);
                        }
                    }
                if (dbgEnv0['DRAKAN_DBG_CLASSSOUNDS'])
                    for (const [j, ids] of values)
                        log(
                            `class sounds ${s.name} (${s.template.name}, ${s.file}#${s.classId}): ${s.cls.fields![j]!.name.trim()} = ${ids.map((x) => `0x${x.toString(16)}`).join(' ') || 'none'}`,
                        );
                if (dbgEnv0['DRAKAN_DBG_CLASSSOUNDS']) {
                    const kept = (s.cls.fields ?? []).flatMap((f, j) =>
                        fieldBase(f.type) === FIELD_SOUND && !values.has(j) && s.cls.data?.[j] ? [f.name.trim()] : [],
                    );
                    if (kept.length)
                        log(`class sounds ${s.name} (${s.template.name}): template keeps ${kept.join(', ')}`);
                }
                if (values.size) writeClassSounds(s, values);
                written += values.size;
                for (const ids of values.values()) if (!ids.length) cleared++;
            }
            if (classSounds.length)
                log(
                    `class sounds: ${written} field(s) of ${classSounds.length} converted classes (${cleared} cleared: the PC class plays none there, classSoundsClear)${conflicts ? `, ${conflicts} field(s) differ between folded PC classes (first kept)` : ''}`,
                );
            const hostPlay = (id: number): number | null => playId(hostStem, id);
            for (const v of voiceSwaps) {
                const to = v.refs
                    .map((r) => soundLookup!(v.owner, r))
                    .filter((id): id is number => id !== null)
                    .map(hostPlay)
                    .filter((p): p is number => p !== null);
                if (to.length) swaps.push({ from: v.from, to, why: `${v.why} (Order of the Flame voices)` });
                else res.warnings.push(`sound swaps: ${v.why}: no PC sound converted, the Drakan 2 one stays`);
            }
            if (voiceSwaps.length) writeSwaps();
        });
    }
    // The class sounds above give the inert crystals their PC pickup sound again: clear it.
    for (const s of inertPowerUps) {
        const made = inertPowerUpRecord(s.record, s.cls.fields ?? []);
        if (!made) continue;
        s.record = made.record;
        s.cls = { ...s.cls, data: made.data };
    }
    const emitterTextures = new Map<string, number>();
    if (hostOk && plan && opt.textures !== false) {
        for (const source of new Set([...used.values()].map((u) => u.cls).filter(isArrowFlame))) {
            const owner = ownerOf.get(source);
            const model = source.model;
            const key = planKey.get(sig(source));
            const target = key && plan.resolve(key.db, key.id);
            const clone = target && plan.synthesized.find((s) => s.cls === target.cls);
            if (!owner || !model || !clone) continue;
            // The PC model is a texture carrier. PAL draws the particles with a single explicit texture reference.
            const db = hostDbForStem(clone.file.replace(/\.ODB$/i, ''));
            const pcModel = await builder.readPcModel(owner, model.db, model.id);
            const modelOwner = builder.resolveContainer(owner, model.db);
            const texture = pcModel?.textures[0];
            if (modelOwner) await builder.registerOwner(modelOwner);
            const bank = modelOwner && texture ? builder.resolveContainer(modelOwner, texture.db) : null;
            const id = bank && texture ? await builder.addTexture(bank, texture.id) : null;
            if (id === null || db === null) {
                res.warnings.push('Arrow Fire: original particle texture could not be mapped');
                continue;
            }
            res.warnings.push(...setSynthesizedDefaults(clone, [['Flame Particle Texture', (db << 16) | id]]));
        }
        // Particle trails: the PC model is the texture carrier, PAL draws the sprites of the "Textures" list
        // (`particleTrailTextures`). The list names every converted texture of the model.
        const trails = new Set([...used.values()].map((u) => u.cls).filter((c) => c.rflClass === PARTICLE_TRAIL_RFL));
        for (const source of trails) {
            const owner = ownerOf.get(source);
            const model = source.model;
            const key = planKey.get(sig(source));
            const target = key && plan.resolve(key.db, key.id);
            const clone = target && plan.synthesized.find((s) => s.cls === target.cls);
            if (!owner || !model || !clone) continue;
            const db = hostDbForStem(clone.file.replace(/\.ODB$/i, ''));
            const pcModel = await builder.readPcModel(owner, model.db, model.id);
            const modelOwner = builder.resolveContainer(owner, model.db);
            if (modelOwner) await builder.registerOwner(modelOwner);
            const refs: number[] = [];
            for (const texture of pcModel?.textures ?? []) {
                const bank = modelOwner ? builder.resolveContainer(modelOwner, texture.db) : null;
                const id = bank ? await builder.addTexture(bank, texture.id) : null;
                if (id !== null && db !== null && !refs.includes(((db << 16) | id) >>> 0))
                    refs.push(((db << 16) | id) >>> 0);
            }
            if (!refs.length) {
                res.warnings.push(
                    `${source.name.trim()}: particle textures could not be mapped (the trail draws nothing)`,
                );
                continue;
            }
            const data = particleTrailTextures(clone, refs);
            if (!data) continue;
            clone.record = cloneClassRecord(clone.record, clone.name, data);
            clone.cls.data = data;
        }
        const isAlwarrenEmitter = (cls: OdbClass | undefined): cls is OdbClass =>
            cls?.rflClass === EMITTER_RFL && ['alwarrenmagicflame', 'waterparticles1'].includes(modelKey(cls.name));
        const addEmitterTexture = async (owner: string, ref: number): Promise<number | null> => {
            const key = `${owner}|${ref}`;
            const known = emitterTextures.get(key);
            if (known !== undefined) return known;
            await builder.registerOwner(owner);
            const container = builder.resolveContainer(owner, ref >>> 16);
            const id = container ? await builder.addTexture(container, ref & 0xffff) : null;
            if (id !== null) emitterTextures.set(key, id);
            else res.warnings.push(`Alwarren emitter: ${owner} texture ${ref.toString(16)} could not be converted`);
            return id;
        };
        for (const source of new Set([...used.values()].map((u) => u.cls).filter(isAlwarrenEmitter))) {
            const owner = ownerOf.get(source);
            const key = planKey.get(sig(source));
            const target = key && plan.resolve(key.db, key.id);
            const clone = target && plan.synthesized.find((s) => s.cls === target.cls && s.file === hostFile);
            if (!owner || !clone) continue;
            const field = classFieldIndex(clone.cls, 'Textures');
            const refs = classFieldDefault(source, classFieldIndex(source, 'Textures'));
            if (field < 0 || !Array.isArray(refs) || !refs.length) continue;
            const textures: number[] = [];
            for (const ref of refs) {
                const texture = await addEmitterTexture(owner, ref);
                if (texture !== null) textures.push(texture);
            }
            if (textures.length !== refs.length) continue;
            const data = [...(clone.cls.data ?? [])];
            data[field] = (textures.length << 16) | data.length;
            data.push(...textures);
            clone.record = cloneClassRecord(clone.record, clone.name, data);
            clone.cls.data = data;
        }
        for (const pc of pcs) {
            for (const object of pc.list.objects) {
                if (!isAlwarrenEmitter(pc.classes.get(object.dbIndex)?.get(object.classId))) continue;
                const container = owner(pc, object.dbIndex);
                if (!container) continue;
                for (const spec of objectParamSpecs(object)) {
                    if (fieldBase(spec.type) !== FIELD_TEXTURE || !Array.isArray(spec.value)) continue;
                    for (const ref of spec.value)
                        if (typeof ref === 'number' && ref) await addEmitterTexture(container, ref);
                }
            }
        }
    }
    const seqIds = new Map<string, number>();
    /** PC level path -> object id of the synthetic player its converted scenes hold (cinematic-only levels). */
    const heldPlayer = new Map<string, number>();
    /** PC level path -> the Rynn prop its scenes no longer play and the synthetic player that takes its place. */
    const rynnPropSwap = new Map<string, { prop: number; player: number }>();
    const mapResource = (kind: ResourceKind, ref: number, ctx: ResourceContext): number | null => {
        const ow = owner(ctx.pc, ctx.ownerDb);
        if (!ow) return null;
        try {
            // Sequences live in the SSD of the owner's stem (db 0), whatever the ODB.
            // A class in a database without an SSD cannot name one: relayDetectorSequences gives it a Stomp Player instead.
            if (kind === 'sequence')
                return ctx.target && !hasSsd(stemOfTarget(ctx.target))
                    ? null
                    : (seqIds.get(`${ctx.pc.path}|${ow}|${ref}`) ?? null);
            if (kind === 'sound') {
                const db = soundLookup ? hostDbOf(stemOfTarget(ctx.target)) : null;
                const id = db === null ? null : soundLookup!(ow, ref);
                return db === null || id === null ? null : ((db << 16) | id) >>> 0;
            }
            // Other refs resolve through the owning ODB; only the host ODB's own MOD (db 0) carries converted models.
            if (fileOfTarget(ctx.target) !== hostFile) return null;
            if (kind === 'model') return builder.mapModelRef(ref >>> 16, ref & 0xffff, ow);
            if (kind === 'texture') return emitterTextures.get(`${ow}|${ref}`) ?? null;
        } catch {
            return null;
        }
        return null;
    };
    const ssdUsed = new Map<string, Set<number>>();
    const ssdFiles: Record<string, Uint8Array> = {};
    // Class refs in object parameters (an item a detector asks for, a creature's weapon or drops) number `db` in the .db of
    // the object's class ODB on both games, like class defaults; the level's dependency numbers only match by chance (Volcanic
    // Detector 1994's Rune Cage Key: PC db 2 is Resources in Volcano.db but the level itself in the LVL header).
    const mapObjectClassRef = (ref: number, ctx: ResourceContext): number | null => {
        const ow = owner(ctx.pc, ctx.ownerDb);
        const container = ow ? builder.resolveContainer(ow, ref >>> 16) : null;
        const cls = container ? ownedClasses.get(ownedClassKey(container, ref & 0xffff)) : undefined;
        const k = cls ? planKey.get(sig(cls)) : undefined;
        const target = k && plan ? plan.resolve(k.db, k.id) : null;
        if (!target) return null;
        const from = stemOfTarget(ctx.target);
        const to = stemOfTarget(target);
        if (from === to) return target.classId;
        for (const m of ps2.dbFiles?.get(from)?.text.matchAll(/^(\d+)\s+(.+?)\s*$/gm) ?? [])
            if (odbStemForDependency(m[2]!) === to) return ((Number(m[1]) << 16) | target.classId) >>> 0;
        return null;
    };

    const procDb = findTerrainDbIndex(tplHeader);
    const terrBuilder =
        opt.textures !== false && !opt.terrainInCommon && ps2.procTxd && procDb !== undefined
            ? await TerrainTextureBuilder.create(src, ps2.procTxd, procDb, {
                  ...opt.terrain,
                  // Drakan 2 ground for whole OotF ground families (`DEFAULT_PS2_TERRAIN_FAMILIES`), with the object swaps
                  native:
                      opt.terrain?.native ??
                      (opt.ps2Textures ? effectiveTerrainSubstitutions(opt.ps2Textures) : undefined),
              })
            : null;

    // ---- level maps: one Map class (picture, world rectangle, picture rectangle) per level with an Order of the Flame parchment
    const levelMaps = new Map<string, { spec: LevelMapSpec; synth: Synthesized; texture?: Uint8Array }>();
    if (opt.levelMaps !== false && plan && ps2Odbs.length) {
        await stage('level maps', async () => {
            let rrcReader: SrscReader | null = null;
            try {
                const bytes = rrc.path ? await src.read(rrc.path) : null;
                rrcReader = bytes ? await SrscReader.fromBytes(bytes) : null;
            } catch {
                rrcReader = null;
            }
            let tpl: { odb: Ps2OdbIn; id: number; cls: OdbClass } | undefined;
            for (const odb of ps2Odbs)
                for (const [id, cls] of odb.classes)
                    if (!tpl && cls.data && isMapClass(cls) && odb.raw?.(id)) tpl = { odb, id, cls };
            if (!tpl) {
                res.warnings.push('level maps: the template has no Map class; levels keep its map');
                return;
            }
            const overrides: Readonly<Record<string, LevelMapOverride>> = opt.levelMaps || {};
            // Pinned (savelayout.ts): a level's map class keeps the id the previous pack gave its name.
            const mapPins = new ClassIdPinner(opt.classIdPins);
            let top = Math.max(
                0,
                ...tpl.odb.classes.keys(),
                ...plan.synthesized.filter((x) => x.file === tpl.odb.file).map((x) => x.classId),
                mapPins.top(tpl.odb.file),
            );
            for (const pc of pcs) {
                if (isOotfArenaLevel(pc)) continue;
                const spec = applyMapOverride(
                    rrcReader ? await defaultLevelMap(pc, rrcReader) : null,
                    overrides[pc.path.toLowerCase()],
                );
                if (!spec) continue;
                const name = `OotF Map ${pcLevelName(pc.header)}`.slice(0, 40);
                const classId =
                    mapPins.take(tpl.odb.file, name, tpl.cls.rflClass ?? 0, new Set(tpl.odb.classes.keys())) ?? ++top;
                const data = [...tpl.cls.data!];
                for (const [fname, v] of mapClassValues(spec)) {
                    const j = classFieldIndex(tpl.cls, fname);
                    if (j >= 0) data[j] = v >>> 0;
                }
                const group = tpl.odb.group?.(tpl.id) ?? tpl.cls.group;
                const synth: Synthesized = {
                    pcKeys: [],
                    name,
                    file: tpl.odb.file,
                    dbIndex: tpl.odb.dbIndex,
                    classId,
                    group,
                    rfl: tpl.cls.rflClass ?? 0,
                    template: { dbIndex: tpl.odb.dbIndex, classId: tpl.id, name: tpl.cls.name },
                    record: cloneClassRecord(tpl.odb.raw!(tpl.id)!, name, data),
                    cls: { ...tpl.cls, id: classId, name, group, data },
                    copied: [],
                    skipped: [],
                    coverage: 1,
                };
                plan.synthesized.push(synth);
                levelMaps.set(pc.path, { spec, synth });
                log(`${pc.path}: map class ${classId} (${name})`);
            }
        });
    }

    // ---- inert effect twins (saverevisions.ts): an effect class with no particles, length or sound, same engine class
    // and database as the effect it stands for, so a save's spawned record of the effect restores as nothing.
    const inertPins = new ClassIdPinner(opt.classIdPins);
    const inertTwins = new Map<string, number>();
    const inertTop = new Map<string, number>();
    const inertEffectTwin = (dbIndex: number, ref: number): number | string => {
        if (ref >>> 16) return `its effect ${ref.toString(16)} is in another database`;
        const odb = ps2Odbs.find((o) => o.dbIndex === dbIndex);
        const tpl = odb?.classes.get(ref);
        if (!odb || !tpl?.data || !tpl.fields || !odb.raw?.(ref)) return `its effect class ${ref} does not read`;
        if (tpl.rflClass !== PARTICLE_EFFECT_RFL) return `its effect class ${ref} is not a particle effect`;
        const key = `${odb.file}|${ref}`;
        const known = inertTwins.get(key);
        if (known !== undefined) return known;
        const name = `${tpl.name.trim()} (off)`.slice(0, 31);
        let top =
            inertTop.get(odb.file) ??
            Math.max(
                0,
                ...odb.classes.keys(),
                ...(plan?.synthesized.filter((x) => x.file === odb.file).map((x) => x.classId) ?? []),
                inertPins.top(odb.file),
            );
        const classId = inertPins.take(odb.file, name, tpl.rflClass ?? 0, new Set(odb.classes.keys())) ?? ++top;
        inertTop.set(odb.file, Math.max(top, classId));
        if (classId > 0xffff) return `no class id left in ${odb.file}`;
        const data = [...tpl.data];
        for (const f of INERT_EFFECT_FIELDS) {
            const j = classFieldIndex(tpl, f);
            if (j >= 0) data[j] = 0;
        }
        const group = odb.group?.(ref) ?? tpl.group;
        plan?.synthesized.push({
            pcKeys: [],
            name,
            file: odb.file,
            dbIndex: odb.dbIndex,
            classId,
            group,
            rfl: tpl.rflClass ?? 0,
            template: { dbIndex: odb.dbIndex, classId: ref, name: tpl.name },
            record: cloneClassRecord(odb.raw(ref)!, name, data),
            cls: { ...tpl, id: classId, name, group, data },
            copied: [],
            skipped: [],
            coverage: 1,
        });
        inertTwins.set(key, classId);
        log(`inert twin ${classId} (${name}) of effect class ${ref} in ${odb.file}`);
        return classId;
    };

    // Classes mapped onto a PS2 class by name (no clone): their objects take the PC class defaults explicitly.
    const nameMapped = new Set([...(plan?.mapped.values() ?? [])].map((t) => `${t.dbIndex}:${t.classId}`));

    // ---- levels
    for (const pc of pcs) {
        for (const db of pc.odbPaths.keys()) {
            const ow = owner(pc, db);
            if (ow) await builder.registerOwner(ow);
        }
        const procMap = terrBuilder ? await stage(`terrain textures ${pc.path}`, () => terrBuilder.addLevel(pc)) : null;
        const tex =
            !terrBuilder && opt.textures !== false && !opt.terrainInCommon && ps2.splatTxd && splatDb !== undefined
                ? await stage(`textures ${pc.path}`, () =>
                      convertTerrainTextures(pc, src, ps2.splatTxd!, splatDb, opt.terrain),
                  )
                : null;
        // Campaign titles are already runtime-safe; caller names of a localized install may hold umlauts, which the runtime
        // refuses in a level name (it then ignores the level): transliterate them (ASCII names are unchanged).
        const title =
            (plan0 && campaignTitle(plan0, pc.path)) ||
            asciiLevelTitle(opt.name ? opt.name(pc) : pcLevelName(pc.header))
                .slice(0, 60)
                .trim();
        let terrain = opt.terrainDiscTextures ? pc.terrain : ((procMap ?? tex?.mapTexture)?.terrain ?? pc.terrain);
        if (pc.path.toLowerCase() === 'islands world/rift crystal/rift crystal.lvl') {
            // These flat cap cells intersect the relief on the Straight01 roofs below. Keep the authored floor
            // collision above the corridor, and let the installed replacement meshes provide the ceiling artwork.
            const caps = [
                { objectId: 978, z: 77 },
                { objectId: 979, z: 78 },
            ];
            terrain = terrain.map((layer) => {
                if (
                    layer.id !== 836 ||
                    layer.originX !== 71 ||
                    layer.originZ !== 77 ||
                    layer.width !== 5 ||
                    layer.height !== 3
                )
                    return layer;
                const cellTexLeft = layer.cellTexLeft.slice();
                const cellTexRight = layer.cellTexRight.slice();
                for (const { objectId, z } of caps) {
                    const roof = pc.list.objects.find((o) => o.id === objectId);
                    if (
                        !roof ||
                        roof.pos[0] !== 74 * CELL_SIZE ||
                        roof.pos[1] !== 212320 ||
                        roof.pos[2] !== z * CELL_SIZE
                    )
                        continue;
                    const model = pc.classes.get(roof.dbIndex)?.get(roof.classId)?.model;
                    const ow = owner(pc, roof.dbIndex);
                    if (!model || !ow || !builder.discDrawnPositions(ow, model.db, model.id)) continue;
                    const index = (z - layer.originZ) * layer.width + 73 - layer.originX;
                    cellTexLeft[index] = cellTexRight[index] = TEX_INVISIBLE;
                }
                return { ...layer, cellTexLeft, cellTexRight };
            });
        }
        const convertOnce = (): Ps2LevelParts =>
            convertPcLevel(terrain === pc.terrain ? pc : { ...pc, terrain }, {
                template: { header: tplHeader, classes },
                textureFallback: fallback,
                resolveClass: resolverFor(pc),
                mapTexture: opt.terrainDiscTextures
                    ? (r) => (discRefs.length ? discRefs[r % discRefs.length]! : null)
                    : procMap
                      ? procMap
                      : tex
                        ? tex.mapTexture
                        : undefined,
                mapTextureCell: opt.terrainDiscTextures ? undefined : procMap?.cell,
                mapResource,
                mapClassRef: opt.classes !== false ? mapObjectClassRef : undefined,
                keepPcDefaults: (c, t) => keepsPcDefaults(c.rflClass) && nameMapped.has(`${t.dbIndex}:${t.classId}`),
                keepPcDefaultsSkip: (c) => pcDefaultsSkipped(c.rflClass),
                omitClass: omitterFor(pc),
                paramAlias: pcParamAlias,
                name: title,
            });
        // Sequences (`<container>|<id>`) a Stomp Player of this level plays after the conversion below.
        const playedSequences = new Set<string>();
        let parts = await stage(`convert ${pc.path}`, async () => convertOnce());
        if (parts && opt.sequences !== false) {
            // Sequences need the final object ids, so convert once, convert the sequences, then convert again with their refs.
            const first = parts;
            const again = await stage(`sequences ${pc.path}`, async () => {
                const needs = await scan(pc, 'sequence');
                const groups = new Map<string, { stem: string; ow: string; db: number; ids: Set<number> }>();
                for (const n of needs) {
                    if (!n.target) continue;
                    const own = fileOfTarget(n.target).replace(/\.ODB$/, '');
                    const stem = sequenceStem(own) ?? own;
                    const k = `${stem}|${n.owner}|${n.ref >>> 16}`;
                    (
                        groups.get(k) ?? groups.set(k, { stem, ow: n.owner, db: n.ref >>> 16, ids: new Set() }).get(k)!
                    ).ids.add(n.ref & 0xffff);
                }
                let any = false;
                let converted = 0;
                for (const g of groups.values()) {
                    const ssd = ps2.ssds?.get(g.stem);
                    const c = builder.resolveContainer(g.ow, g.db);
                    const bytes = c ? await src.read(`${c}.ssd`) : null;
                    if (!ssd || !bytes) {
                        res.warnings.push(
                            `sequences: no ${g.stem}.SSD target or ${c}.ssd source; ${g.ids.size} sequence(s) dropped`,
                        );
                        continue;
                    }
                    for (const id of g.ids) playedSequences.add(`${(c ?? '').toLowerCase()}|${id}`);
                    const used = ssdUsed.get(g.stem) ?? ssdUsed.set(g.stem, usedIdsOf(ssd)).get(g.stem)!;
                    const actorId = (engineClass: number): number | undefined => {
                        const object = pc.list.objects.find(
                            (o) => pc.classes.get(o.dbIndex)?.get(o.classId)?.rflClass === engineClass,
                        );
                        return object ? first.objectIdMap.get(object.id) : undefined;
                    };
                    // A level with no PC player (the cinematic Intro) gets the template's Rynn from ensureSingletons, with the
                    // next free object id; its scenes hold that player so the native HUD stays hidden, as in the disc Intro.
                    const syntheticPlayer =
                        actorId(9) === undefined &&
                        opt.singletons !== false &&
                        tplList.objects.some((o) => classes.get(o.dbIndex)?.get(o.classId)?.rflClass === 9)
                            ? first.objects.objects.reduce((m, o) => Math.max(m, o.id), 0) + 1
                            : undefined;
                    if (syntheticPlayer !== undefined) heldPlayer.set(pc.path, syntheticPlayer);
                    const ssdReader = await SrscReader.fromBytes(bytes);
                    // A level without a PC player can show Rynn as a prop of her model (the Intro's "Rynn", engine class 17,
                    // the PC Rynn model): its scenes play the synthetic PS2 player instead, which takes the prop's place.
                    const rynnProp =
                        syntheticPlayer === undefined
                            ? undefined
                            : pc.list.objects.find((o) => {
                                  const c = pc.classes.get(o.dbIndex)?.get(o.classId);
                                  return !!c?.model && c.rflClass !== 9 && /^w?rynn$/i.test(c.name.trim());
                              });
                    const propTarget = rynnProp && first.objectIdMap.get(rynnProp.id);
                    if (rynnProp && propTarget !== undefined && syntheticPlayer !== undefined)
                        rynnPropSwap.set(pc.path, { prop: propTarget, player: syntheticPlayer });
                    const sceneObjectIds: RefLookup = {
                        get: (id) => (rynnProp && id === rynnProp.id ? syntheticPlayer : first.objectIdMap.get(id)),
                    };
                    // Arokh's scene channels (attach points and animation channels) by joint name, PC rig -> PS2 rig: the PC
                    // saddle is channel 19, the PS2 saddle 14 (19 is a neck joint there).
                    const dragonId = actorId(28);
                    const dragonChannels = await (async () => {
                        const object = pc.list.objects.find(
                            (o) => pc.classes.get(o.dbIndex)?.get(o.classId)?.rflClass === 28,
                        );
                        const cls = object && pc.classes.get(object.dbIndex)?.get(object.classId);
                        const ow = cls && ownerOf.get(cls);
                        if (dragonId === undefined || !cls?.model || !ow) return undefined;
                        return dragonSceneChannels(ps2Odbs, modOf, containerStem, () =>
                            builder.creatureSource(ow, cls.model!.db, cls.model!.id),
                        );
                    })();
                    // The player's scene clips, retargeted onto the PS2 player rig (new clips of its ADB), and its channel map.
                    const playerId = actorId(9) ?? (rynnProp ? syntheticPlayer : undefined);
                    const playerScene = await (async () => {
                        const object =
                            pc.list.objects.find((o) => pc.classes.get(o.dbIndex)?.get(o.classId)?.rflClass === 9) ??
                            rynnProp;
                        const cls = object && pc.classes.get(object.dbIndex)?.get(object.classId);
                        const ow = cls && ownerOf.get(cls);
                        if (playerId === undefined || !cls?.model || !ow || !player.rig) return null;
                        const refs = new Set<number>();
                        for (const e of ssdReader.entries) {
                            if (e.type !== SSD_SEQUENCE || !g.ids.has(e.id)) continue;
                            let seq;
                            try {
                                seq = parsePcSequence(e.id, e.sub, (await ssdReader.read(e)).data);
                            } catch {
                                continue;
                            }
                            for (const a of seq.actors) {
                                const mapped = a.actorType === 1 ? sceneObjectIds.get(a.objectId) : undefined;
                                if (mapped !== playerId && !(mapped === undefined && /^w?rynn$/i.test(a.name.trim())))
                                    continue;
                                for (const x of a.actions) {
                                    if (x.type !== 1) continue;
                                    const ref = new DataView(x.payload.buffer, x.payload.byteOffset).getUint32(4, true);
                                    if (ref >>> 16 === 0) refs.add(ref);
                                }
                            }
                        }
                        const source = await builder.creatureSource(ow, cls.model.db, cls.model.id);
                        const container = builder.resolveContainer(ow, cls.model.db);
                        if (!source || !container) return null;
                        const clips = await player.add(`${container}#${cls.model.id}`, source, refs);
                        for (const w of clips.warnings) res.warnings.push(`sequences ${pc.path}: player clips: ${w}`);
                        return {
                            clips: clips.map,
                            channels: player.channelMap(source.skeleton),
                            source,
                            idle: await player.nativeClip('ncidle'),
                            // A scene that ends with her still riding Arokh (PC clip "ride") ends on the disc Ride
                            // clip: the standing idle left her standing on his back after the scene.
                            ride: await player.nativeClip('ride'),
                        };
                    })();
                    // Arokh's scene clips on the disc dragon (ootfdragon.ts) and his channel map, PC rig -> disc rig.
                    const dragonScene = await (async () => {
                        const object = pc.list.objects.find(
                            (o) => pc.classes.get(o.dbIndex)?.get(o.classId)?.rflClass === 28,
                        );
                        const cls = object && pc.classes.get(object.dbIndex)?.get(object.classId);
                        const ow = cls && ownerOf.get(cls);
                        if (dragonId === undefined || !cls?.model || !ow || !player.rig) return null;
                        const refs = new Set<number>();
                        for (const e of ssdReader.entries) {
                            if (e.type !== SSD_SEQUENCE || !g.ids.has(e.id)) continue;
                            let seq;
                            try {
                                seq = parsePcSequence(e.id, e.sub, (await ssdReader.read(e)).data);
                            } catch {
                                continue;
                            }
                            for (const a of seq.actors) {
                                if (a.actorType !== 1 || sceneObjectIds.get(a.objectId) !== dragonId) continue;
                                for (const x of a.actions) {
                                    if (x.type !== 1) continue;
                                    const ref = new DataView(x.payload.buffer, x.payload.byteOffset).getUint32(4, true);
                                    if (ref >>> 16 === 0) refs.add(ref);
                                }
                            }
                        }
                        const source = await builder.creatureSource(ow, cls.model.db, cls.model.id);
                        const container = builder.resolveContainer(ow, cls.model.db);
                        if (!source || !container) return null;
                        const disc = ps2Odbs
                            .flatMap((o) => [...o.classes.values()])
                            .find((k) => k.rflClass === 28 && !!k.model);
                        const r = await player.addDragon(
                            `${container}#${cls.model.id}`,
                            source,
                            refs,
                            disc ? nativeDragonClips(cls, disc) : new Map(),
                        );
                        for (const w of r.warnings) res.warnings.push(`sequences ${pc.path}: dragon clips: ${w}`);
                        return r.map.size
                            ? {
                                  ...r,
                                  idle: disc ? dragonReadyClip(disc) : undefined,
                                  flight: disc ? dragonFlightClips(cls, disc) : new Map<number, number>(),
                              }
                            : null;
                    })();
                    // Skeleton and clips of every skinned creature the scenes place, for the carried-creature poses (ootfcarry.ts).
                    const creatureRigs = new Map<number, CarrierRig>();
                    const propReaches = new Map<number, number>();
                    for (const e of ssdReader.entries) {
                        if (e.type !== SSD_SEQUENCE || !g.ids.has(e.id)) continue;
                        let seq;
                        try {
                            seq = parsePcSequence(e.id, e.sub, (await ssdReader.read(e)).data);
                        } catch {
                            continue;
                        }
                        for (const a of seq.actors) {
                            if (a.actorType !== 1 || creatureRigs.has(a.objectId)) continue;
                            const object = pc.list.objects.find((o) => o.id === a.objectId);
                            const cls = object && pc.classes.get(object.dbIndex)?.get(object.classId);
                            const ow = cls && ownerOf.get(cls);
                            if (!cls?.model || !ow) continue;
                            const rig = await builder.creatureSource(ow, cls.model.db, cls.model.id);
                            if (rig) creatureRigs.set(a.objectId, { skeleton: rig.skeleton, anims: rig.anims });
                            else {
                                const m = await builder.readPcModel(ow, cls.model.db, cls.model.id);
                                if (m && m.positions.length >= 3) {
                                    let reach = 0;
                                    for (let i = 2; i < m.positions.length; i += 3)
                                        reach = Math.max(reach, Math.abs(m.positions[i]!));
                                    propReaches.set(a.objectId, reach * 2048);
                                }
                            }
                        }
                    }
                    // Lowest joint of the player's pose in a scene clip, for the lying-pose height (see `settlePlayerLying`).
                    const lowRig = playerScene && buildRig(playerScene.source.skeleton, 0);
                    const lowPose = new Map<string, ReturnType<typeof convertPcAnimToPs2>>();
                    // lowest and highest joint height over the origin of the player's pose in a scene clip at t
                    const jointSpan = (ref: number, t: number): [number, number] | undefined => {
                        const a = ref >>> 16 === 0 ? playerScene?.source.anims.get(ref & 0xffff) : undefined;
                        if (!a || !lowRig) return undefined;
                        let ps2 = lowPose.get(a.name);
                        if (!ps2) lowPose.set(a.name, (ps2 = convertPcAnimToPs2(a, bindBasis(lowRig))));
                        const w = localToWorld(lowRig, sampleClip(lowRig, ps2, t));
                        let low = Infinity;
                        let high = -Infinity;
                        for (let j = 0; j < lowRig.jointCount; j++) {
                            low = Math.min(low, w[j * 12 + 10]! * 2048);
                            high = Math.max(high, w[j * 12 + 10]! * 2048);
                        }
                        return [low, high];
                    };
                    const playerGround: PlayerGround | undefined =
                        playerScene && lowRig
                            ? {
                                  groundAt: (x, z, y) => terrainGroundBelow(pc.terrain, x, z, y),
                                  lowestJoint: (ref, t) => jointSpan(ref, t)?.[0],
                                  highestJoint: (ref, t) => jointSpan(ref, t)?.[1],
                              }
                            : undefined;
                    const carry = (seq: PcSequence): PcSequence =>
                        carryCreatures(seq, {
                            rigOf: (a) => (a.actorType === 1 ? creatureRigs.get(a.objectId) : undefined),
                            propReach: (a) => (a.actorType === 1 ? propReaches.get(a.objectId) : undefined),
                        });
                    // The scene Wartok class a scene actor plays on (undefined for every other actor). This level's class
                    // objects are not the plan's, so the lookup also matches by signature (`sceneTockLookup`).
                    const tockFor = sceneTockLookup(sceneTocks, sig);
                    const sceneFeetOn = !/^(off|0)$/i.test(dbgEnv0['DRAKAN_SCENE_FEET'] ?? '');
                    // What a scene creature may stand on besides the terrain (bridges, carts, rocks), for its feet
                    // (settleCreatureFeet); only read for a level that places a scene creature.
                    const supports =
                        sceneFeetOn &&
                        pc.list.objects.some((o) => {
                            const k = pc.classes.get(o.dbIndex)?.get(o.classId);
                            return !!k && !!tockFor(k);
                        })
                            ? await sceneSupports(pc, (k) => {
                                  const ow = ownerOf.get(k);
                                  return ow && k.model
                                      ? builder.readPcModel(ow, k.model.db, k.model.id)
                                      : Promise.resolve(null);
                              })
                            : null;
                    const tockOf = (actor: PcSeqActor, targetId: number): SceneTock | undefined => {
                        if (!sceneTocks.size) return undefined;
                        const sourceId =
                            actor.actorType === 1 && first.objectIdMap.get(actor.objectId) === targetId
                                ? actor.objectId
                                : undefined;
                        const object = pc.list.objects.find((o) =>
                            sourceId !== undefined ? o.id === sourceId : first.objectIdMap.get(o.id) === targetId,
                        );
                        const cls = object && pc.classes.get(object.dbIndex)?.get(object.classId);
                        return cls ? tockFor(cls) : undefined;
                    };
                    const cull = c ? cullRewrite(culling, c) : undefined;
                    const rflObjects = (rfl: number): Set<number> =>
                        new Set(
                            pc.list.objects
                                .filter((o) => pc.classes.get(o.dbIndex)?.get(o.classId)?.rflClass === rfl)
                                .map((o) => o.id),
                        );
                    const conv = await convertPcSequences(ssdReader, {
                        maps: {
                            objectIdMap: sceneObjectIds,
                            channelMapForActor: (actor, targetId) =>
                                targetId === playerId
                                    ? playerScene?.channels
                                    : targetId === dragonId
                                      ? (dragonScene?.channels ?? dragonChannels)
                                      : tockOf(actor, targetId)?.channels,
                            // The PS2 Rynn class has a Jaw Channel: her speech gets the lip-sync bit (tracks: ootfsound.ts).
                            lipSyncForActor: (_actor, targetId) => targetId === playerId,
                            // Upgraded speakers with a synthetic jaw (scene props cannot bind lip-sync tracks): a jaw clip per line.
                            jawForActor: (actor, targetId) => {
                                if (targetId === playerId || targetId === dragonId || tockOf(actor, targetId))
                                    return undefined;
                                const sourceId =
                                    actor.actorType === 1 && first.objectIdMap.get(actor.objectId) === targetId
                                        ? actor.objectId
                                        : undefined;
                                const object = pc.list.objects.find((o) =>
                                    sourceId !== undefined
                                        ? o.id === sourceId
                                        : first.objectIdMap.get(o.id) === targetId,
                                );
                                const cls = object && pc.classes.get(object.dbIndex)?.get(object.classId);
                                const ow = cls && ownerOf.get(cls);
                                const rig = cls?.model && ow ? builder.jawRigOf(cls.model.db, cls.model.id, ow) : null;
                                if (!rig || !cls?.model || !ow) return undefined;
                                const rigKey = `${ow}#${cls.model.db}:${cls.model.id}`;
                                return {
                                    channel: rig.channel,
                                    clip: (ref) => {
                                        const k = `${rigKey}|${c}|${ref}`;
                                        if (jawClips.has(k)) return jawClips.get(k) ?? undefined;
                                        const samples = c && soundSamples ? soundSamples(c, ref) : null;
                                        const id = samples
                                            ? builder.addClip(
                                                  jawClip(
                                                      rig,
                                                      speechOpenings(samples.pcm, samples.rate),
                                                      `jaw ${ref & 0xffff}`,
                                                  ),
                                                  sceneClips.top(),
                                              )
                                            : null;
                                        jawClips.set(k, id);
                                        return id ?? undefined;
                                    },
                                };
                            },
                            endIdleForActor: (actor, targetId) => {
                                const last = lastBodyClip(actor);
                                const own = last !== undefined && last >>> 16 === 0 ? last & 0xffff : undefined;
                                if (targetId === playerId) {
                                    const name = own !== undefined ? playerScene?.source.anims.get(own)?.name : '';
                                    return /^ride$/i.test(name?.trim() ?? '')
                                        ? (playerScene?.ride ?? playerScene?.idle)
                                        : playerScene?.idle;
                                }
                                if (targetId === dragonId)
                                    return (
                                        (own !== undefined ? dragonScene?.flight.get(own) : undefined) ??
                                        dragonScene?.idle
                                    );
                                return undefined;
                            },
                            // Every key keeps the actor's object scale (the two Wartoks of scene 1.1 placed at 1.5).
                            scaleForActor: (actor, targetId) => {
                                if (targetId === playerId || targetId === dragonId) return undefined;
                                const sourceId =
                                    actor.actorType === 1 && first.objectIdMap.get(actor.objectId) === targetId
                                        ? actor.objectId
                                        : undefined;
                                const object = pc.list.objects.find((o) =>
                                    sourceId !== undefined
                                        ? o.id === sourceId
                                        : first.objectIdMap.get(o.id) === targetId,
                                );
                                return object?.scale;
                            },
                            // A scene Wartok stands its clip's lowest foot on the ground (settleCreatureFeet).
                            // (DRAKAN_SCENE_FEET=off keeps the PC heights)
                            feetForActor: (actor, targetId): CreatureGround | undefined => {
                                const tock = sceneFeetOn ? tockOf(actor, targetId) : undefined;
                                return tock?.feet.size
                                    ? {
                                          groundAt: (x, z, y) => {
                                              const ground = terrainGroundBelow(pc.terrain, x, z, y);
                                              const top = supports ? supportUnder(supports, x, z, y) : NaN;
                                              if (top === Infinity) return NaN;
                                              return Number.isFinite(top) && !(top <= ground) ? top : ground;
                                          },
                                          lowestFoot: (ref) =>
                                              ref >>> 16 === 0 ? tock.feet.get(ref & 0xffff) : undefined,
                                      }
                                    : undefined;
                            },
                            animMapForActor: (actor, targetId) => {
                                // The PS2 player is the PS2 Rynn whatever the PC class's model: its clips live in its own ADB.
                                if (targetId === playerId && player.rig) {
                                    const clips = playerScene?.clips;
                                    return { get: (ref) => (ref >>> 16 === 0 ? clips?.get(ref & 0xffff) : undefined) };
                                }
                                // Arokh on the disc dragon plays the disc clip of the same class field or his retargeted clip.
                                if (targetId === dragonId && dragonScene) {
                                    const clips = dragonScene.map;
                                    return { get: (ref) => (ref >>> 16 === 0 ? clips.get(ref & 0xffff) : undefined) };
                                }
                                // A scene Wartok on the disc rig plays its retargeted clips (also through the channel table above).
                                const tock = tockOf(actor, targetId);
                                if (tock)
                                    return {
                                        get: (ref) => (ref >>> 16 === 0 ? tock.clips.get(ref & 0xffff) : undefined),
                                    };
                                // Prefer the explicit source identity, but only when it resolves to this target.
                                // Assigned/current actors have no source object id; their fallback ids are supplied
                                // by actorId() above and are actual mapped level object ids, not sentinel refs.
                                const sourceId =
                                    actor.actorType === 1 && first.objectIdMap.get(actor.objectId) === targetId
                                        ? actor.objectId
                                        : undefined;
                                const object = pc.list.objects.find((o) =>
                                    sourceId !== undefined
                                        ? o.id === sourceId
                                        : first.objectIdMap.get(o.id) === targetId,
                                );
                                const cls = object && pc.classes.get(object.dbIndex)?.get(object.classId);
                                const model = cls?.model;
                                const ow = cls && ownerOf.get(cls);
                                if (!cls || !model || !ow) return undefined;
                                const key = planKey.get(sig(cls));
                                // pruneSkinned already removed unshipped source models and their clip maps.
                                const clips =
                                    builder.mapAnimRef(model.db, model.id, ow) ??
                                    (key ? sequenceRetargetMaps.get(`${key.db}:${key.id}`) : undefined);
                                return clips
                                    ? { get: (ref) => (ref >>> 16 === 0 ? clips.get(ref & 0xffff) : undefined) }
                                    : undefined;
                            },
                            soundMap: {
                                get: (ref) => {
                                    const db = hostDbOf(g.stem);
                                    const id = c && soundLookup ? soundLookup(c, ref) : null;
                                    return db === null || id === null ? undefined : ((db << 16) | id) >>> 0;
                                },
                            },
                            // cut scene music (PC action 8): the rendered OotF track. Unlike sounds, a sequence's music
                            // ref names the LEVEL's dependency index of PS2 Music (disc: LEVEL0RO 7, LEVEL1NA 14,
                            // LEVEL2RE 18, LEVEL8OS 19 match their LVL tables, not the SSD stem's `.DB`)
                            musicMap: {
                                get: (pcId) => {
                                    const id = res.music?.ids.get(pcId);
                                    const db = musicDb;
                                    return id === undefined || db === null ? undefined : ((db << 16) | id) >>> 0;
                                },
                            },
                        },
                        playerObjectId: playerId,
                        dragonObjectId: dragonId,
                        cameraObjectId: actorId(27),
                        cameraFov: pcLevelFov(pc),
                        holdPlayerObjectId: syntheticPlayer,
                        // the Book's backstory holds Rynn and the camera to the level's end, then hands back to Ruined Village
                        releaseHeldAtEnd: isAutoPlayLevel(pc),
                        // ...and its end, watched or skipped, takes the level's exit (the level Timer alone outlasted a skip)
                        endMessages: isAutoPlayLevel(pc) ? autoPlayEndMessages(pc, first.objectIdMap) : undefined,
                        playerGround,
                        // scene faders start on On on the PS2, whatever number the PC scene sends them (only faders that
                        // finish by themselves: one whose Faded Time is -1 waits for a second message, untested on the PS2)
                        screenFaders: new Set(
                            pc.list.objects
                                .filter((o) => {
                                    const k = pc.classes.get(o.dbIndex)?.get(o.classId);
                                    if (k?.rflClass !== FADER_RFL || k.model) return false;
                                    const i = k.fields?.findIndex((f) => /^faded time/i.test(f.name.trim())) ?? -1;
                                    const own = i < 0 ? -1 : o.params.findIndex((p) => p.fieldIndex === i);
                                    const faded = own >= 0 ? paramValue(o, own) : i >= 0 ? classFieldDefault(k, i) : 0;
                                    return typeof faded === 'number' && faded >= 0;
                                })
                                .map((o) => o.id),
                        ),
                        // generators start on any message but 0, and Blow Up removes them unreleased (SequenceConvertOptions)
                        generators: new Set(
                            pc.list.objects
                                .filter((o) => pc.classes.get(o.dbIndex)?.get(o.classId)?.rflClass === GENERATOR_RFL)
                                .map((o) => o.id),
                        ),
                        rewrite: (seq) =>
                            carry(
                                quickeningAtDragon(
                                    addBlowUpPropActors(
                                        cull ? cull(seq) : seq,
                                        new Map((blowUpProps.get(pc) ?? []).map((b) => [b.generator, b.prop])),
                                    ),
                                    new Map((quickeningGenerators.get(pc) ?? []).map((q) => [q.effect, q.generator])),
                                    rflObjects(28),
                                    pickupGenerators.get(pc)?.find((g) => g.inert.name === 'Magma Quickening Power up')
                                        ?.generator,
                                ),
                            ),
                        usedIds: used,
                        only: g.ids,
                        pcDbIndex: g.db,
                        ps2Db: 0,
                        folderName: `OotF ${title}`.slice(0, 40),
                    });
                    Object.assign(ssdFiles, ssdPackFiles(`${g.stem}.SSD`, conv.entries));
                    for (const warning of conv.report.warnings)
                        res.warnings.push(`sequences ${pc.path} (${c}): ${warning}`);
                    if (conv.report.creatureFeet)
                        console.warn(
                            `sequences ${pc.path} (${c}): ${conv.report.creatureFeet} scene creature key(s) moved or added to stand the feet on the ground`,
                        );
                    for (const [k, v] of conv.idMap) seqIds.set(`${pc.path}|${g.ow}|${k}`, v);
                    any = any || conv.idMap.size > 0;
                    converted += conv.idMap.size;
                }
                const referenced = [...groups.values()].reduce((n, g) => n + g.ids.size, 0);
                console.warn(`sequences ${title}: ${referenced} referenced, ${converted} converted`);
                return any ? convertOnce() : first;
            });
            parts = again ?? first;
        }
        if (!parts) continue;
        if (opt.sequences !== false) {
            // Faders that only an unconverted cut scene starts (the Ruined Village Book's backstory) would run on their own.
            const faders = new Set(
                pc.list.objects
                    .filter((o) => {
                        const k = pc.classes.get(o.dbIndex)?.get(o.classId);
                        return k?.rflClass === FADER_RFL && !k.model;
                    })
                    .map((o) => o.id),
            );
            if (faders.size) {
                const seqs: { key: string; seq: PcSequence }[] = [];
                for (const db of pc.odbPaths.keys()) {
                    const ow = owner(pc, db);
                    const bytes = ow ? await src.read(`${ow}.ssd`) : null;
                    if (!ow || !bytes) continue;
                    const reader = await SrscReader.fromBytes(bytes);
                    for (const e of reader.entries) {
                        if (e.type !== SSD_SEQUENCE) continue;
                        try {
                            seqs.push({
                                key: `${ow.toLowerCase()}|${e.id}`,
                                seq: parsePcSequence(e.id, e.sub, (await reader.read(e)).data),
                            });
                        } catch {
                            // an unreadable sequence plays nothing either way
                        }
                    }
                }
                const unplayed = unplayedSceneActors(seqs, playedSequences, faders);
                if (unplayed.size) {
                    const gone = new Set([...unplayed].map((id) => parts!.objectIdMap.get(id) ?? id));
                    parts = {
                        ...parts,
                        objects: { ...parts.objects, objects: parts.objects.objects.filter((o) => !gone.has(o.id)) },
                    };
                    log(`${pc.path}: ${unplayed.size} scene fader(s) of unconverted sequences left out`);
                }
            }
        }
        {
            // The engine fades every level in by itself; a PC fader that does the same at the start cut the picture back
            // to dark a moment into the opening scene (ootffade.ts).
            const held = holdLevelStartFaders(
                pc,
                parts.objects,
                parts.objectIdMap,
                (o) =>
                    classes.get(o.dbIndex)?.get(o.classId) ??
                    plan?.synthesized.find((x) => x.dbIndex === o.dbIndex && x.classId === o.classId)?.cls,
            );
            if (held.length) log(`${pc.path}: ${held.length} level-start fader(s) left to the engine's fade-in`);
        }
        if (opt.singletons !== false) {
            await stage(`singletons ${pc.path}`, async () => {
                ensureSingletons(parts, pc, tplList.objects, classes);
                // No engine fade when a scene takes the camera: the OotF scenes fade with their own faders (ootffade.ts).
                const levelProps = parts.objects.objects.find(
                    (o) => classes.get(o.dbIndex)?.get(o.classId)?.rflClass === 54,
                );
                const propsFields = levelProps && classes.get(levelProps.dbIndex)?.get(levelProps.classId)?.fields;
                if (dropStompFader(pc, parts.objects, levelProps, propsFields))
                    log(`${pc.path}: Level Properties Stomp Fader 0 (scenes fade with their own faders)`);
                const lm = levelMaps.get(pc.path);
                const props =
                    lm && parts.objects.objects.find((o) => classes.get(o.dbIndex)?.get(o.classId)?.rflClass === 54);
                if (lm && props) {
                    const cur = objectParamSpecs(props);
                    const spec = cur.find((x) => x.name.trim() === 'Map Object');
                    const fields = classes.get(props.dbIndex)?.get(props.classId)?.fields;
                    const j = fields?.findIndex((f) => f.name.trim() === 'Map Object') ?? -1;
                    if (spec) spec.value = lm.synth.classId;
                    else if (fields && j >= 0)
                        cur.push({ fieldIndex: j, type: fields[j]!.type, name: 'Map Object', value: lm.synth.classId });
                    if (spec || j >= 0) setObjectParams(parts.objects, props.id, cur);
                    else res.warnings.push(`${title}: Level Properties has no Map Object field`);
                }
                const swap = rynnPropSwap.get(pc.path);
                const objs = parts.objects.objects;
                const prop = swap && objs.find((o) => o.id === swap.prop);
                const synthetic = swap && objs.find((o) => o.id === swap.player);
                if (prop && synthetic) {
                    // The PS2 Rynn stands where the PC prop stood; the prop goes (its scenes now play her).
                    synthetic.pos = [...prop.pos];
                    synthetic.rot = [...prop.rot];
                    parts.objects.objects = objs.filter((o) => o !== prop);
                    for (const o of parts.objects.objects) o.links = o.links.filter((l) => l !== prop.id);
                }
                const held = heldPlayer.get(pc.path);
                const rynn = parts.objects.objects.find((o) => classes.get(o.dbIndex)?.get(o.classId)?.rflClass === 9);
                if (held !== undefined && rynn?.id !== held)
                    res.warnings.push(
                        `${title}: the scenes hold player ${held} but the level's player is ${rynn?.id ?? 'missing'}; the HUD may show in its scenes`,
                    );
            });
        }
        const lvl = parts;
        const puzzleClassRef = (pcDb: number, pcClassId: number, holder: { dbIndex: number }): number | null => {
            const t = resolverFor(pc)?.(pcDb, pcClassId);
            if (!t) return null;
            // An object's class-ref parameter is read in the frame of its own class's database (the disc's
            // carry-gated detectors name Resources with the index their database's .DB gives it).
            const db = dbIndexIn(stemOfTarget({ dbIndex: holder.dbIndex } as ClassTarget), stemOfTarget(t));
            return db === null ? null : ((db << 16) | t.classId) >>> 0;
        };
        const xdbOf = (o: LvlObject): string | null => {
            const d = tplHeader.dependencies.find((x) => x.dbIndex === o.dbIndex);
            const xdb = d ? `${odbStemForDependency(d.path.text)}.XDB` : null;
            return xdb && (!ps2.xdbFiles || ps2.xdbFiles.has(xdb)) ? xdb : null;
        };
        if (opt.music !== false && musicClass) {
            await stage(`music ${pc.path}`, async () => {
                const mc = {
                    dbIndex: musicClass.t.dbIndex,
                    classId: musicClass.t.classId,
                    fields: musicClass.cls.fields!,
                };
                const rynn = lvl.objects.objects.find((o) => classes.get(o.dbIndex)?.get(o.classId)?.rflClass === 9);
                const dc = detectorClass?.cls.fields
                    ? {
                          dbIndex: detectorClass.t.dbIndex,
                          classId: detectorClass.t.classId,
                          fields: detectorClass.cls.fields,
                      }
                    : null;
                // The level's start music (PC Level Properties `Initial Music ID`) and the Music Trigger boxes.
                const r = applyLevelMusic(lvl.objects, findMusicTriggers(pc), {
                    musicClass: mc,
                    detectorClass: dc,
                    levelPath: ootfLevelKey(pc),
                    initialPcId: res.music ? pcInitialMusicId(pc) : 0,
                    loopPos: rynn ? [...rynn.pos] : [0, 0, 0],
                    trackIds: res.music?.ids,
                });
                for (const w of r.warnings) res.warnings.push(`${title}: music: ${w}`);
                if (r.loops.size)
                    log(
                        `${title}: music: ${r.loops.size} loop(s) (${[...r.tracks].map(([k, t]) => `${k}->${t}`).join(', ')}), ${r.detectors} detector(s)`,
                    );
            });
        }
        if (dbgEnv0['OOTF_NO_PUZZLE'] !== '1') {
            await stage(`puzzles ${pc.path}`, async () => {
                const ps2Class = (o: LvlObject) =>
                    classes.get(o.dbIndex)?.get(o.classId) ??
                    plan?.synthesized.find((x) => x.dbIndex === o.dbIndex && x.classId === o.classId)?.cls;
                // Werokh and Tultal use their original rigs. Migrate a saved object when its replacement uses the
                // same engine class and schema in the NPCS database.
                const originalRig =
                    title === 'OotF 05 - Grotto'
                        ? { id: 85, fromId: 5604, from: 'Ice Dragon 1', to: 'Ice Dragon', engine: 30 }
                        : title === 'OotF 07 - Alwarren'
                          ? { id: 2016, fromId: 3035, from: 'Primitive Giant', to: 'starving wargiant', engine: 59 }
                          : null;
                if (originalRig) {
                    const actor = lvl.objects.objects.find((o) => o.id === originalRig.id);
                    const target = actor && ps2Class(actor);
                    const db = actor && ps2Odbs.find((o) => o.dbIndex === actor.dbIndex && o.file === 'NPCS.ODB');
                    const old = db?.classes.get(originalRig.fromId);
                    if (
                        actor &&
                        target?.name.trim() === originalRig.to &&
                        target.rflClass === originalRig.engine &&
                        old?.name.trim() === originalRig.from &&
                        old.rflClass === target.rflClass &&
                        target.fields &&
                        old.fields?.length === target.fields.length &&
                        old.fields.every(
                            (field, i) =>
                                field.name === target.fields?.[i]?.name && field.type === target.fields[i]?.type,
                        )
                    ) {
                        (res.saveReclasses ??= []).push({
                            level: title,
                            id: actor.id,
                            fromClass: old.id,
                            toClass: target.id,
                        });
                    }
                }
                // Dragons and the Dragon Power-ups they link (their breath, ootfbreath.ts): a save of an earlier pack can
                // hold a dragon that already used up a power-up whose breath was still empty; the pack's
                // `save_relinked_powerups` lets the game link them again so the dragon takes the breath (saverevisions.ts).
                for (const d of pc.list.objects) {
                    if (pc.classes.get(d.dbIndex)?.get(d.classId)?.rflClass !== 28) continue;
                    const powerUps = d.links.filter((id) => {
                        const p = pc.list.objects.find((x) => x.id === id);
                        return p && pc.classes.get(p.dbIndex)?.get(p.classId)?.rflClass === DRAGON_POWERUP_RFL;
                    });
                    const kept = powerUps.filter((id) => lvl.objects.objects.some((x) => x.id === id));
                    if (kept.length && lvl.objects.objects.some((x) => x.id === d.id))
                        (res.saveRelinks ??= []).push({ level: title, dragon: d.id, powerUps: kept });
                }
                // Zone-culling togglers (ootfzonecull.ts, applied with the objects): a save of an earlier pack can hold one
                // in its hidden state, which it applies again on load; `save_reset_togglers` clears that state.
                const zoneTogglers = findZoneCulls(
                    pc.list,
                    (o) => pc.classes.get(o.dbIndex)?.get(o.classId),
                    (rfl) => ENGINE_CLASSES.get(rfl)?.kind === 'creature',
                )
                    .map((z) => z.toggler)
                    .filter((id) => lvl.objects.objects.some((x) => x.id === id));
                if (zoneTogglers.length) (res.saveTogglers ??= {})[title] = zoneTogglers;
                // Sound objects given a PC class default Play Mode: a save of an earlier pack restores them with the
                // parameter list that pack gave them and the PS2 class defaults, so a one-shot line loops (Grimstone's
                // crusher line); `save_reclassed_objects` gives such a record a class of the same database whose defaults
                // are the PC values. Location and period changes only move or pace a sound and are left alone.
                for (const o of lvl.report.pcDefaultObjects ?? []) {
                    if (
                        o.target.cls.rflClass !== 6 ||
                        !o.fields.has('play mode') ||
                        !lvl.objects.objects.some((x) => x.id === o.id)
                    )
                        continue;
                    const table = classes.get(o.target.dbIndex);
                    const to = table ? reclassTarget(table, o.target.cls, o.fields) : null;
                    if (to)
                        (res.saveReclasses ??= []).push({
                            level: title,
                            id: o.id,
                            fromClass: o.target.classId,
                            toClass: to.id,
                        });
                    else
                        res.warnings.push(
                            `${title}: sound object ${o.id} ("${o.target.cls.name.trim()}") takes PC class defaults, but no class of its database has them; old saves keep the PS2 defaults`,
                        );
                }
                // A blow-up generator's prop is only added to an old save that still holds the generator (it is gone once
                // it burst under an earlier pack, and the prop would stand in an empty lair).
                for (const b of blowUpProps.get(pc) ?? [])
                    (res.saveAddRequires ??= {})[`${title}|${b.prop}`] = b.generator;
                const rep = applyPuzzleLogic({
                    pc,
                    list: lvl.objects,
                    title,
                    classOf: ps2Class,
                    soundRef: (o, ref, field) => {
                        const src = pc.list.objects.find((x) => x.id === o.id);
                        const target = plan?.synthesized.find(
                            (x) => x.dbIndex === o.dbIndex && x.classId === o.classId,
                        );
                        return src && target
                            ? mapResource('sound', ref, {
                                  pc,
                                  ownerDb: src.dbIndex,
                                  classId: src.classId,
                                  field,
                                  target: { dbIndex: target.dbIndex, classId: target.classId, cls: target.cls },
                              })
                            : null;
                    },
                    ...(detectorClass
                        ? { detector: { dbIndex: detectorClass.t.dbIndex, classId: detectorClass.t.classId } }
                        : {}),
                    ...(timerClass ? { timer: { dbIndex: timerClass.t.dbIndex, classId: timerClass.t.classId } } : {}),
                    textId: (o, text) => {
                        const xdb = xdbOf(o);
                        return xdb ? textPlan.idFor(xdb, text) : null;
                    },
                    setClassDefaults: (o, values) => {
                        const s = plan?.synthesized.find((x) => x.dbIndex === o.dbIndex && x.classId === o.classId);
                        if (s) res.warnings.push(...setSynthesizedDefaults(s, values));
                    },
                    classRef: puzzleClassRef,
                    warnings: res.warnings,
                    ...(levelMaps.get(pc.path)
                        ? { mapPixel: (x: number, z: number) => mapPixelOf(levelMaps.get(pc.path)!.spec, x, z) }
                        : {}),
                });
                const trees = (fallingTrees.get(pc) ?? []).flatMap(({ t, mover, followers }) => {
                    if (!mover) return [{ t }];
                    const resolve = (m: { db: number; id: number }) => {
                        const target = resolverFor(pc)?.(m.db, m.id);
                        return target ? { dbIndex: target.dbIndex, classId: target.classId, target } : null;
                    };
                    const lead = resolve(mover);
                    if (!lead) {
                        res.warnings.push(`${title}: falling tree ${t.tree.id}: its Mover class was not planned`);
                        return [];
                    }
                    const fm = (followers ?? []).map(resolve);
                    // The PC "Hit Ground Sound" of the tree plays as the Mover's stop sound, when it was converted.
                    const hit = pcFieldNumber(pc, t.tree, 'Hit Ground Sound');
                    const stopSound = hit
                        ? mapResource('sound', hit, {
                              pc,
                              ownerDb: t.tree.dbIndex,
                              classId: t.tree.classId,
                              field: 'Hit Ground Sound',
                              target: lead.target,
                          })
                        : null;
                    return [
                        {
                            t,
                            mover: { dbIndex: lead.dbIndex, classId: lead.classId },
                            followerMovers: fm.flatMap((x) => (x ? [{ dbIndex: x.dbIndex, classId: x.classId }] : [])),
                            ...(stopSound ? { stopSound } : {}),
                        },
                    ];
                });
                if (trees.length) {
                    // The level's own converted Visibility Toggler (engine 121) shows each hidden falling Mover.
                    const togglerSrc = pc.list.objects.find(
                        (x) => pc.classes.get(x.dbIndex)?.get(x.classId)?.rflClass === 121,
                    );
                    const togglerObj = togglerSrc ? lvl.objects.objects.find((x) => x.id === togglerSrc.id) : undefined;
                    const movers: LvlObject[] = [];
                    const n = placeFallingTrees(lvl.objects, trees, (o) => ps2Class(o)?.fields, res.warnings, title, {
                        visible: dbgEnv0['OOTF_TREE_VISIBLE'] === '1',
                        ...(togglerObj
                            ? { toggler: { dbIndex: togglerObj.dbIndex, classId: togglerObj.classId } }
                            : {}),
                        movers,
                    });
                    // The Movers' class "Special Effect" was cleared on each object; saves of an earlier pack still hold
                    // the flames those Movers spawned, so each such effect class gets an inert twin to swap them for.
                    for (const m of movers) {
                        const cls = ps2Class(m);
                        const i = cls ? classFieldIndex(cls, 'Special Effect') : -1;
                        const ref = i >= 0 ? Number(classFieldDefault(cls!, i)) >>> 0 : 0;
                        if (!ref) continue;
                        const twin = inertEffectTwin(m.dbIndex, ref);
                        if (typeof twin === 'string') {
                            res.warnings.push(
                                `${title}: falling tree Mover ${m.id}: ${twin}; old saves keep its flame`,
                            );
                            continue;
                        }
                        (res.saveEffectSwaps ??= []).push({
                            level: title,
                            fromClass: ref,
                            toClass: twin,
                            x: m.pos[0],
                            z: m.pos[2],
                        });
                    }
                    console.warn(`puzzles ${title}: ${n} falling tree(s)`);
                }
                if (
                    rep.plates ||
                    rep.nativePlates ||
                    rep.pushBlocks ||
                    rep.bossHeads ||
                    rep.markers ||
                    rep.messengers ||
                    rep.questLocks
                )
                    console.warn(
                        `puzzles ${title}: ${rep.nativePlates} native plates, ${rep.pushBlocks} push blocks, ${rep.plates} plates -> ${rep.detectors} detectors, ${rep.bossHeads} boss heads (${rep.deathCounters} counters), ${rep.messengers} messengers, ${rep.markers} markers (${rep.markersSkipped} skipped), ${rep.quieted} cloud ring links removed, ${rep.questLocks} quest item locks`,
                    );
            });
        }
        if (sequencePlayer && opt.sequences !== false) {
            await stage(`sequence players ${pc.path}`, async () => {
                const resolve = resolverFor(pc);
                const classOf = (o: LvlObject): OdbClass | undefined =>
                    classes.get(o.dbIndex)?.get(o.classId) ??
                    plan?.synthesized.find((x) => x.dbIndex === o.dbIndex && x.classId === o.classId)?.cls;
                // PC and PS2 number List Play Order differently and start scenes differently (ootfstomp.ts).
                const stomps = convertStompPlayers({
                    pc,
                    list: lvl.objects,
                    title,
                    classOf,
                    mapSequence: (o, ref) => {
                        const ow = owner(pc, o.dbIndex);
                        return ow ? (seqIds.get(`${pc.path}|${ow}|${ref >>> 0}`) ?? null) : null;
                    },
                    warnings: res.warnings,
                });
                const changed = stomps.filter((s) => s.ps2Order !== s.before || s.classList);
                if (changed.length)
                    console.warn(
                        `sequences ${title}: Stomp Players ${changed.map((s) => `${s.id} order ${s.before}->${s.ps2Order}${s.classList ? ' (class list)' : ''}`).join(', ')}`,
                    );
                const n = relayDetectorSequences({
                    pc,
                    list: lvl.objects,
                    title,
                    classOf,
                    player: { dbIndex: sequencePlayer.t.dbIndex, classId: sequencePlayer.t.classId },
                    relayed: (o) => {
                        const t = resolve?.(o.dbIndex, o.classId);
                        const ow = owner(pc, o.dbIndex);
                        if (!t || !ow || hasSsd(stemOfTarget(t))) return [];
                        const refs: number[] = [];
                        for (const sp of objectParamSpecs(o)) {
                            if (resourceKind(sp.type) !== 'sequence') continue;
                            for (const v of Array.isArray(sp.value) ? sp.value : [sp.value]) {
                                const m =
                                    typeof v === 'number' && v ? seqIds.get(`${pc.path}|${ow}|${v >>> 0}`) : undefined;
                                if (m !== undefined) refs.push(m);
                            }
                        }
                        for (const v of classSequenceRefs(pc, o)) {
                            const m = seqIds.get(`${pc.path}|${ow}|${v}`);
                            if (m !== undefined) refs.push(m);
                        }
                        return refs;
                    },
                    warnings: res.warnings,
                });
                if (n) console.warn(`sequences ${title}: ${n} detector scene(s) given a Stomp Player`);
                if (isAutoPlayLevel(pc)) {
                    const refs = [...seqIds].filter(([k]) => k.startsWith(`${pc.path}|`)).map(([, v]) => v);
                    const cam = lvl.objects.objects.find((o) => classOf(o)?.rflClass === 27);
                    const id = addAutoPlayStomp(
                        lvl.objects,
                        classOf,
                        { dbIndex: sequencePlayer.t.dbIndex, classId: sequencePlayer.t.classId },
                        refs,
                        cam ? ([...cam.pos] as [number, number, number]) : [0, 0, 0],
                        res.warnings,
                        title,
                    );
                    if (id !== null)
                        console.warn(
                            `sequences ${title}: ${refs.length} own sequence(s) started by Stomp Player ${id}`,
                        );
                    // Its scene pans a camera over flat pictures that fill a 4:3 screen at the PC field of view; a wider
                    // view runs past their edges, so the level is shown at 4:3 (manifest `level_aspect`).
                    if (id !== null)
                        (res.levelAspect ??= {})[title] =
                            dbgEnv0['OOTF_PICTURE_FILL'] === '1'
                                ? `${PICTURE_SCENE_ASPECT} fill`
                                : PICTURE_SCENE_ASPECT;
                }
            });
        }
        const cl = plan0?.byPath.get(normalizeLevelRef(pc.path));
        if (plan0 && cl && exitClass) {
            await stage(`exits ${pc.path}`, async () => {
                const exitField = (o: LvlObject) => {
                    const c = classes.get(o.dbIndex)?.get(o.classId);
                    const i = c?.rflClass === 55 ? transitionFieldIndex(c.fields) : -1;
                    return i >= 0 ? { fieldIndex: i, type: c!.fields![i]!.type, name: c!.fields![i]!.name } : null;
                };
                const i = transitionFieldIndex(exitClass.cls.fields);
                // Converted PC detectors are clones of a PS2 detector class (synthesized for this pack) or template classes.
                const detectorFieldsOf = (o: LvlObject) => {
                    const c =
                        classes.get(o.dbIndex)?.get(o.classId) ??
                        plan?.synthesized.find((x) => x.dbIndex === o.dbIndex && x.classId === o.classId)?.cls;
                    if (c?.rflClass !== 61 || !c.fields) return null;
                    return { fields: c.fields, defaults: (k: number) => Number(classFieldDefault(c, k) ?? 0) };
                };
                const r = applyCampaignExits(lvl.objects, cl, plan0, {
                    exitFieldOf: exitField,
                    detectorFieldsOf,
                    terrain: pc.terrain,
                    ...(detectorClass
                        ? { detectorClass: { dbIndex: detectorClass.t.dbIndex, classId: detectorClass.t.classId } }
                        : {}),
                    ...(detectorClass
                        ? (() => {
                              const wi = detectorClass.cls.fields!.findIndex((f) =>
                                  /^detect which\?$/i.test(f.name.trim()),
                              );
                              return wi >= 0
                                  ? {
                                        mountDetector: {
                                            fieldIndex: wi,
                                            type: detectorClass.cls.fields![wi]!.type,
                                            name: detectorClass.cls.fields![wi]!.name,
                                        },
                                    }
                                  : {};
                          })()
                        : {}),
                    ...(detectorClass
                        ? {
                              // Exit detectors send ON (as on the disc); the Trigger Detector defaults differ per database, so never rely on them.
                              detectorParams: exitDetectorParams(
                                  detectorClass.cls.fields!,
                                  dbgEnv0['OOTF_DETECT_WHICH'] === undefined ? 0 : Number(dbgEnv0['OOTF_DETECT_WHICH']),
                              ),
                          }
                        : {}),
                    ...(timerClass
                        ? {
                              timerClass: {
                                  dbIndex: timerClass.t.dbIndex,
                                  classId: timerClass.t.classId,
                                  fields: timerClass.cls.fields!,
                              },
                          }
                        : {}),
                    exitClass: {
                        dbIndex: exitClass.t.dbIndex,
                        classId: exitClass.t.classId,
                        field: {
                            fieldIndex: i,
                            type: exitClass.cls.fields![i]!.type,
                            name: exitClass.cls.fields![i]!.name,
                        },
                        ...(() => {
                            const mi = exitClass.cls.fields!.findIndex((f) =>
                                /^maintain player position$/i.test(f.name.trim()),
                            );
                            return mi >= 0
                                ? {
                                      maintain: {
                                          fieldIndex: mi,
                                          type: exitClass.cls.fields![mi]!.type,
                                          name: exitClass.cls.fields![mi]!.name,
                                          default: Number(classFieldDefault(exitClass.cls, mi) ?? 1),
                                      },
                                  }
                                : {};
                        })(),
                    },
                });
                for (const w of r.warnings) res.warnings.push(w);
                // A Timer-fired exit of a level whose scenes end it on the PC (the Intro's GUI trigger): those scenes take
                // the exit themselves, watched or skipped; the Timer stays as the fallback (the Book does this by its own scene).
                if (r.timedExits.length && !isAutoPlayLevel(pc)) {
                    for (const end of await guiEndScenes(pc, src, seqIds)) {
                        const messages = r.timedExits.map((ref) => ({
                            ref,
                            message: EXIT_TIMER_MESSAGE,
                            name: 'Level Exit',
                            time: end.time,
                        }));
                        if (rewriteSceneEnd(ssdFiles, end.id, messages))
                            console.warn(
                                `exits ${title}: scene ${end.id} takes the exit at ${end.time.toFixed(2)} s (watched or skipped)`,
                            );
                        else res.warnings.push(`exits ${title}: scene ${end.id} not found to take the exit`);
                    }
                }
                // The PC transitions' exit / entrance scenes (the walk down the church stair): the rewrite above gave the exits
                // fresh bodies, so name the converted sequences on them again.
                // The PC transitions' exit / entrance scenes (the walk down the church stair): relayed through a Stomp Player and a
                // Timer in front of the exit (ootfexitseq.ts).
                // Not in a level whose own sequence is its exit scene and already plays at the load (the Book: its transition's
                // ExitSequence is the backstory, which addAutoPlayStomp starts and the level's timer outlasts).
                // Not in Volcanic either: its exit scene "9.9" (Arokh into the rift, Rynn mounted) stalled the game at the rift box
                // when it was relayed (journal 2026-11-12/ootf-church-cinematic.md); OOTF_EXIT_SCENES=all relays it for a test.
                const exitScenesOff = EXIT_SCENE_SKIP.test(pc.path) && dbgEnv0['OOTF_EXIT_SCENES'] !== 'all';
                if (exitScenesOff && pcTransitionSequences(pc).length)
                    res.warnings.push(
                        `exits ${title}: exit sequence not played (known to stall the engine in this level)`,
                    );
                if (sequencePlayer?.t.cls.fields && timerClass?.cls.fields && !isAutoPlayLevel(pc) && !exitScenesOff) {
                    const lengths = new Map<string, Map<number, number>>();
                    const parsed = new Map<string, Map<number, PcSequence>>();
                    const lengthsOf = async (ow: string): Promise<Map<number, number>> => {
                        let m = lengths.get(ow);
                        if (!m) {
                            m = new Map();
                            lengths.set(ow, m);
                            const p = new Map<number, PcSequence>();
                            parsed.set(ow, p);
                            const bytes = await src.read(`${ow}.ssd`);
                            const reader = bytes ? await SrscReader.fromBytes(bytes) : null;
                            for (const e of reader?.entries ?? []) {
                                if (e.type !== SSD_SEQUENCE) continue;
                                try {
                                    const seq = parsePcSequence(e.id, e.sub, (await reader!.read(e)).data);
                                    m.set(
                                        e.id,
                                        Math.max(0, ...seq.actors.flatMap((x) => x.actions.map((y) => y.time))),
                                    );
                                    p.set(e.id, seq);
                                } catch {
                                    // an unreadable sequence was reported by the sequence stage
                                }
                            }
                        }
                        return m;
                    };
                    const owners = new Map<number, Map<number, number>>();
                    for (const t of pcTransitionSequences(pc)) {
                        const o = pc.list.objects.find((x) => x.id === t.objectId)!;
                        const ow = owner(pc, o.dbIndex);
                        if (ow && !owners.has(o.dbIndex)) owners.set(o.dbIndex, await lengthsOf(ow));
                    }
                    const relays = relayExitSequences({
                        pc,
                        list: lvl.objects,
                        title,
                        player: {
                            dbIndex: sequencePlayer.t.dbIndex,
                            classId: sequencePlayer.t.classId,
                            fields: sequencePlayer.t.cls.fields,
                        },
                        timer: {
                            dbIndex: timerClass.t.dbIndex,
                            classId: timerClass.t.classId,
                            fields: timerClass.cls.fields,
                        },
                        mapSequence: (o, ref) => {
                            const ow = owner(pc, o.dbIndex);
                            return ow ? (seqIds.get(`${pc.path}|${ow}|${ref >>> 0}`) ?? null) : null;
                        },
                        seconds: (o, ref) => owners.get(o.dbIndex)?.get(ref & 0xffff) ?? null,
                        // the exit is offered again after a backed-out save (ootfexitseq.ts, buildReoffer)
                        ...(detectorClass?.cls.fields
                            ? {
                                  detector: {
                                      dbIndex: detectorClass.t.dbIndex,
                                      classId: detectorClass.t.classId,
                                      fields: detectorClass.cls.fields,
                                  },
                              }
                            : {}),
                        endMessages: (id, messages) => rewriteSceneEnd(ssdFiles, id, messages),
                        reofferAt: (o, ref) => {
                            const ow = owner(pc, o.dbIndex);
                            const seq = ow ? parsed.get(ow)?.get(ref & 0xffff) : undefined;
                            return seq ? sceneFootPoint(pc, seq) : null;
                        },
                        warnings: res.warnings,
                    });
                    for (const r of relays) {
                        const exit = lvl.objects.objects.find((o) => o.id === r.exitId);
                        if (r.reofferId !== null && exit)
                            (res.oneWayExits ??= []).push(
                                `${title} @ ${exit.pos.map((v) => Math.round(v)).join(', ')}`,
                            );
                    }
                    for (const r of relays)
                        console.warn(
                            `exits ${title}: transition ${r.exitId} plays ${r.sequences.length} scene(s) first (${r.seconds.toFixed(1)} s, started by ${r.senders.join(', ')})`,
                        );
                }
            });
        }
        if (flameClasses.size)
            await stage(`flames ${pc.path}`, async () => {
                // The Drakan 2 fire, light and sound start at the object's origin: put it at the foot of the OotF flame card.
                const pcIdOf = new Map([...(parts.objectIdMap ?? new Map<number, number>())].map(([a, b]) => [b, a]));
                const feet = new Map<OdbClass, [number, number, number] | null>();
                let moved = 0;
                let candles = 0;
                for (const o of lvl.objects.objects) {
                    if (!flameClasses.has(`${o.dbIndex}:${o.classId}`)) continue;
                    const srcObj = pc.list.objects.find((x) => x.id === (pcIdOf.get(o.id) ?? o.id));
                    const pcCls = srcObj ? pc.classes.get(srcObj.dbIndex)?.get(srcObj.classId) : undefined;
                    const ow = pcCls ? ownerOf.get(pcCls) : undefined;
                    if (!pcCls?.model || !ow) continue;
                    if (!feet.has(pcCls)) {
                        const m = await builder.readPcModel(ow, pcCls.model.db, pcCls.model.id);
                        feet.set(pcCls, m ? flameFoot(m.positions) : null);
                    }
                    const foot = feet.get(pcCls);
                    const d = foot ? flameOffset(o, foot) : null;
                    if (!d) {
                        res.warnings.push(
                            `${title}: flame ${o.id} stays at its origin (tilted with its flame far from the origin, or no flame model)`,
                        );
                        continue;
                    }
                    o.pos = [o.pos[0] + d[0], o.pos[1] + d[1], o.pos[2] + d[2]];
                    moved++;
                    const small = smallFlameFire.get(`${o.dbIndex}:${o.classId}`);
                    if (
                        small &&
                        isSmallFlame(o) &&
                        setNamedParam(lvl.objects, o, small.fields, FLAME_FIRE_FIELD, small.fire)
                    )
                        candles++;
                }
                if (moved)
                    log(
                        `${title}: ${moved} flame(s) moved to the foot of their flame for the Drakan 2 fire, ${candles} small one(s) burn as candles`,
                    );
            });
        // Emitters that burn for good on the PC but carry no visible flag (Alwarren's crystal rings): drawn, harmless
        // (ootfps2model.ts `harmlessShow`, ootfpropremake.ts).
        // Ground snap (ootftreeground.ts; owner's decisions of 15 and 16 November, DRAKAN_TREE_GROUNDING=off keeps the PC
        // heights): classes drawn with a disc model of their own keep the PC model's bottom (the Ballisata Base), trees whose
        // trunk floats on any side drop onto the lowest ground under the trunk, props floating a little all round touch down;
        // nothing moves with another object's mesh under it.
        if (treeGroundingOn(opt.treeGrounding, dbgEnv0))
            await stage(`ground snap ${pc.path}`, async () => {
                const pcIdOf = new Map([...(parts.objectIdMap ?? new Map<number, number>())].map(([a, b]) => [b, a]));
                const pcModels = new Map<OdbClass, PcModel | null>();
                const pcModelOf = async (c: OdbClass): Promise<PcModel | null> => {
                    if (!pcModels.has(c)) {
                        const ow = ownerOf.get(c);
                        pcModels.set(c, ow && c.model ? await builder.readPcModel(ow, c.model.db, c.model.id) : null);
                    }
                    return pcModels.get(c)!;
                };
                // The disc model a class mapped by name onto a disc class is drawn with (null: drawn with its PC model).
                const nativeModels = new Map<OdbClass, Promise<ArrayLike<number> | null>>();
                const nativeModelOf = (c: OdbClass): Promise<ArrayLike<number> | null> => {
                    let p = nativeModels.get(c);
                    if (!p) {
                        p = (async () => {
                            const k = planKey.get(sig(c));
                            const t = k ? plan?.mapped.get(`${k.db}:${k.id}`) : undefined;
                            if (!t?.cls.model) return null;
                            const mStem = containerStem(stemOfTarget(t), t.cls.model.db);
                            const mod = mStem ? await discFile(mStem, 'MOD') : null;
                            const m = mod ? await readPs2Neutral(mod, t.cls.model.id).catch(() => null) : null;
                            return m?.positions ?? null;
                        })();
                        nativeModels.set(c, p);
                    }
                    return p;
                };
                const meshes: PlacedMesh[] = [];
                const tilted: { id: number; min: number[]; max: number[] }[] = [];
                for (const x of pc.list.objects) {
                    const c = pc.classes.get(x.dbIndex)?.get(x.classId);
                    // Only drawn, solid classes carry: scenery and mechanisms (doors, movers), not sounds or markers.
                    const kind = c ? engineClassInfo(c.rflClass ?? -1)?.kind : undefined;
                    const m = c && (kind === 'scenery' || kind === 'mechanism') ? await pcModelOf(c) : null;
                    if (!m) continue;
                    const pm = placeMesh(x.id, x, m.positions, m.polygons);
                    if (pm) meshes.push(pm);
                    else {
                        // Tilted (no Euler order known): its bounding sphere counts as a support.
                        let r = 0;
                        for (let i = 0; i < m.positions.length; i++) r = Math.max(r, Math.abs(m.positions[i]!));
                        r *= CELL_SIZE * Math.max(...(x.scale ?? [1, 1, 1]));
                        tilted.push({
                            id: x.id,
                            min: [x.pos[0] - r, x.pos[1] - r, x.pos[2] - r],
                            max: [x.pos[0] + r, x.pos[1] + r, x.pos[2] + r],
                        });
                    }
                }
                const lifted: string[] = [];
                const liftedBases: LvlObject[] = [];
                const moved: string[] = [];
                const left = new Map<string, number>();
                for (const o of lvl.objects.objects) {
                    const pcId = pcIdOf.get(o.id) ?? o.id;
                    const srcObj = pc.list.objects.find((x) => x.id === pcId);
                    const pcCls = srcObj ? pc.classes.get(srcObj.dbIndex)?.get(srcObj.classId) : undefined;
                    const ow = pcCls ? ownerOf.get(pcCls) : undefined;
                    if (!srcObj || !pcCls?.model || !ow || pcCls.rflClass !== GROUND_OBJECT_RFL) continue;
                    const pushOver = pcFieldNumber(pc, srcObj, 'Push Over Mode') ?? 0;
                    const pcm = await pcModelOf(pcCls);
                    if (!pcm) continue;
                    const groundAt = (x: number, z: number, y: number) => terrainGroundBelow(pc.terrain, x, z, y + 100);
                    const placed = { pos: o.pos, rot: srcObj.rot, scale: o.scale };
                    const native = await nativeModelOf(pcCls);
                    if (native && !pushOver) {
                        // Keep the PC model's bottom when it stands on the ground (touches it somewhere under its base).
                        const pf = trunkFootprint(pcm.positions);
                        const nf = modelFoot(native);
                        const lift = pf && nf !== null ? nativeModelLift(pf.foot, nf, o.scale?.[1] ?? 1) : null;
                        if (pf && lift !== null) {
                            const pcBase = footprintBase(placed, pf);
                            const s = groundSnap(placed, pf, 'tree', (x, z) => groundAt(x, z, pcBase));
                            if (s.verdict !== 'no-ground' && s.floatLow >= -128 && s.floatAll <= 128) {
                                o.pos = [o.pos[0], o.pos[1] + lift, o.pos[2]];
                                lifted.push(`${o.id} "${pcCls.name.trim()}" up ${Math.round(lift)}`);
                                liftedBases.push(o);
                            }
                        }
                        continue;
                    }
                    if (native) continue;
                    const kind = isGroundableTree(pcCls, pushOver)
                        ? 'tree'
                        : isGroundableProp(pcCls, pushOver)
                          ? 'prop'
                          : null;
                    if (!kind) continue;
                    const drawn = builder.discDrawnPositions(ow, pcCls.model.db, pcCls.model.id);
                    const f = trunkFootprint(drawn ?? pcm.positions);
                    if (!f) continue;
                    const base = footprintBase(placed, f);
                    const s = groundSnap(
                        placed,
                        f,
                        kind,
                        (x, z) => groundAt(x, z, base),
                        (x, z, top) => {
                            for (const t of tilted)
                                if (
                                    t.id !== pcId &&
                                    x >= t.min[0]! &&
                                    x <= t.max[0]! &&
                                    z >= t.min[2]! &&
                                    z <= t.max[2]! &&
                                    t.min[1]! <= top
                                )
                                    return Math.min(top, t.max[1]!);
                            return meshUnder(meshes, x, z, top, pcId);
                        },
                    );
                    if (s.verdict === 'moved') {
                        moved.push(`${o.id} "${pcCls.name.trim()}" down ${Math.round(o.pos[1] - s.y!)}`);
                        o.pos = [o.pos[0], s.y!, o.pos[2]];
                    } else if (s.verdict !== 'touching') {
                        const k = `${kind} ${s.verdict}`;
                        left.set(k, (left.get(k) ?? 0) + 1);
                        if (dbgEnv0['DRAKAN_DBG_GROUND']) {
                            const by =
                                s.verdict === 'supported'
                                    ? meshes
                                          .filter((m) =>
                                              footprintSamples(placed, f).some(([x, z]) =>
                                                  Number.isFinite(meshUnder([m], x, z, base + 32, pcId)),
                                              ),
                                          )
                                          .map((m) => {
                                              const so = pc.list.objects.find((x) => x.id === m.id);
                                              const sc = so ? pc.classes.get(so.dbIndex)?.get(so.classId) : undefined;
                                              return `${m.id} ${sc?.name.trim() ?? '?'}`;
                                          })
                                          .concat(
                                              tilted
                                                  .filter((t) =>
                                                      footprintSamples(placed, f).some(
                                                          ([x, z]) =>
                                                              x >= t.min[0]! &&
                                                              x <= t.max[0]! &&
                                                              z >= t.min[2]! &&
                                                              z <= t.max[2]!,
                                                      ),
                                                  )
                                                  .map((t) => {
                                                      const so = pc.list.objects.find((x) => x.id === t.id);
                                                      const sc = so
                                                          ? pc.classes.get(so.dbIndex)?.get(so.classId)
                                                          : undefined;
                                                      return `tilted ${t.id} ${sc?.name.trim() ?? '?'} rfl ${sc?.rflClass} r ${Math.round((t.max[0]! - t.min[0]!) / 2)}`;
                                                  }),
                                          )
                                          .join('; ')
                                    : '';
                            log(
                                `ground snap ${title}: ${o.id} "${pcCls.name.trim()}" left (${s.verdict}, ${Math.round(s.floatLow)} over the lowest ground, ${Math.round(s.floatAll)} over the highest) ${by}`,
                            );
                        }
                    }
                }
                // A turret on a lifted disc base sits where the disc puts it on that base (`turretOnBase`): the PC ballista
                // stands on a pillar 2000 units tall, the disc base is a low platform the swivel goes into.
                const seated: string[] = [];
                for (const o of lvl.objects.objects) {
                    const srcObj = pc.list.objects.find((x) => x.id === (pcIdOf.get(o.id) ?? o.id));
                    const pcCls = srcObj ? pc.classes.get(srcObj.dbIndex)?.get(srcObj.classId) : undefined;
                    if (!pcCls || !(await nativeModelOf(pcCls))) continue;
                    const base = liftedBases.find((b) => Math.hypot(b.pos[0] - o.pos[0], b.pos[2] - o.pos[2]) < 256);
                    const y = base ? turretOnBase(pcCls, base.pos[1]) : null;
                    if (y === null || o.pos[1] <= y) continue;
                    seated.push(`${o.id} "${pcCls.name.trim()}" down ${Math.round(o.pos[1] - y)}`);
                    o.pos = [o.pos[0], y, o.pos[2]];
                }
                if (lifted.length)
                    log(
                        `ground snap ${title}: ${lifted.length} disc-model object(s) kept on the PC bottom: ${lifted.join(', ')}`,
                    );
                if (seated.length)
                    log(`ground snap ${title}: ${seated.length} turret(s) seated on their base: ${seated.join(', ')}`);
                if (moved.length)
                    log(`ground snap ${title}: ${moved.length} object(s) lowered onto the ground: ${moved.join(', ')}`);
                if (left.size)
                    log(`ground snap ${title}: floating, left: ${[...left].map(([k, n]) => `${n} ${k}`).join(', ')}`);
            });
        await stage(`harmless fires ${pc.path}`, async () => {
            const pcIdOf = new Map([...(parts.objectIdMap ?? new Map<number, number>())].map(([a, b]) => [b, a]));
            const pcCls = (x: LvlObject) => pc.classes.get(x.dbIndex)?.get(x.classId);
            const cands = pc.list.objects.filter((x) => {
                const c = pcCls(x);
                return c?.rflClass === EMITTER_RFL && modelSwap.harmlessShow(c.name) && !(x.flags & FLAG_VISIBLE);
            });
            if (!cands.length) return;
            const show = unswitchedEmitters(
                pc.list.objects,
                cands.map((x) => ({ id: x.id, initialState: pcFieldNumber(pc, x, 'Initial State') })),
            );
            let shown = 0;
            for (const o of lvl.objects.objects) {
                const id = pcIdOf.get(o.id) ?? o.id;
                if (!show.has(id)) continue;
                const cls =
                    classes.get(o.dbIndex)?.get(o.classId) ??
                    plan?.synthesized.find((x) => x.dbIndex === o.dbIndex && x.classId === o.classId)?.cls;
                // never shown without its damage set to 0
                if (!setNamedParam(lvl.objects, o, cls?.fields, 'Damage (hp/s)', 0)) continue;
                // nor with the effect its fire puts on what it touches
                setNamedParam(lvl.objects, o, cls?.fields, 'Damage Effect', 0);
                o.flags |= FLAG_VISIBLE;
                shown++;
                const c = pcCls(pc.list.objects.find((x) => x.id === id)!);
                if (c)
                    modelSwapsUsed.set(modelKey(c.name), { ...modelSwap.harmlessShow(c.name)!, ootf: c.name.trim() });
            }
            if (shown) log(`${title}: ${shown} unswitched fire emitter(s) shown with no damage`);
        });
        await stage(`pickup generators ${pc.path}`, async () => {
            // The released power-up takes the placed one's links (a PS2-only generator field, ootfgenerators.ts).
            const gens = new Set((pickupGenerators.get(pc) ?? []).map((g) => g.generator));
            if (!gens.size) return;
            const pcIdOf = new Map([...(parts.objectIdMap ?? new Map<number, number>())].map(([a, b]) => [b, a]));
            for (const o of lvl.objects.objects) {
                if (!gens.has(pcIdOf.get(o.id) ?? o.id)) continue;
                const cls =
                    classes.get(o.dbIndex)?.get(o.classId) ??
                    plan?.synthesized.find((x) => x.dbIndex === o.dbIndex && x.classId === o.classId)?.cls;
                for (const [name, value] of PICKUP_GENERATOR_PS2_PARAMS)
                    if (!setNamedParam(lvl.objects, o, cls?.fields, name, value))
                        res.warnings.push(`${pc.path}: pickup generator ${o.id} has no field "${name}"`);
            }
        });
        // Story change: a pickup that takes a quest item from Rynn (the Runeblade takes the Rift Crystal). Its detector is
        // appended after every other added object so that saves of earlier packs keep their object ids.
        if (dbgEnv0['OOTF_NO_PUZZLE'] !== '1' && detectorClass)
            await stage(`pickup consumption ${pc.path}`, async () => {
                const added = consumeItemsOnPickup({
                    pc,
                    list: lvl.objects,
                    title,
                    classOf: (o) =>
                        classes.get(o.dbIndex)?.get(o.classId) ??
                        plan?.synthesized.find((x) => x.dbIndex === o.dbIndex && x.classId === o.classId)?.cls,
                    detector: { dbIndex: detectorClass.t.dbIndex, classId: detectorClass.t.classId },
                    classRef: puzzleClassRef,
                    warnings: res.warnings,
                });
                for (const d of added) log(`${title}: pickup consumption detector ${d.id}`);
            });
        // Last change of object flags: dynamic lights of a class with the "Light Source" cube are not drawn (ootfmarkers.ts).
        await stage(`markers ${pc.path}`, async () => {
            const hidden = hideLightMarkers(
                lvl.objects,
                (o) =>
                    classes.get(o.dbIndex)?.get(o.classId) ??
                    plan?.synthesized.find((x) => x.dbIndex === o.dbIndex && x.classId === o.classId)?.cls,
            );
            if (hidden.length)
                console.warn(`markers ${title}: ${hidden.length} dynamic light(s) no longer draw their marker cube`);
        });
        if (opt.texts !== false)
            await stage(`texts ${pc.path}`, async () => void rewriteObjectTexts(lvl.objects, textPlan, xdbOf));
        if (opt.terrainShading !== false)
            parts.terrain = parts.terrain.map((L) => ({ ...L, cellFlags: ps2CellFlags(L) }));
        parts.terrain = limitVisibleEntries(parts.terrain);
        const dbgEnv = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {};
        if (dbgEnv['DRAKAN_DBG_MAXLAYERS'])
            parts.terrain = parts.terrain.slice(0, Number(dbgEnv['DRAKAN_DBG_MAXLAYERS']));
        const dbgName = (o: LvlObject): string =>
            classes.get(o.dbIndex)?.get(o.classId)?.name ??
            plan?.synthesized.find((x) => x.dbIndex === o.dbIndex && x.classId === o.classId)?.name ??
            '';
        if (dbgEnv['DRAKAN_DBG_LINKS']) {
            // Test aid: objects whose class name matches the regex, with the names of their link targets and of their linkers.
            const re = new RegExp(dbgEnv['DRAKAN_DBG_LINKS'], 'i');
            const objs = parts.objects.objects;
            const nm = (id: number): string => {
                const t = objs.find((x) => x.id === id);
                return t ? `${dbgName(t)}#${t.id}` : `?#${id}`;
            };
            for (const o of objs)
                if (re.test(dbgName(o)))
                    console.warn(
                        `LINKS ${dbgName(o)}#${o.id} at ${o.pos.map(Math.round)} -> [${o.links.map(nm).join(', ')}] <- [${objs
                            .filter((x) => x.links.includes(o.id))
                            .map((x) => nm(x.id))
                            .join(', ')}]`,
                    );
        }
        // DRAKAN_DBG_PULLIDS=<id,id,...> restricts DRAKAN_DBG_PULL to those object ids (limit 8), the i-th id goes to ring slot i (+x, -x, +z, -z).
        const pullArr = dbgEnv['DRAKAN_DBG_PULLIDS'] ? dbgEnv['DRAKAN_DBG_PULLIDS'].split(',').map(Number) : null;
        const pullIds = pullArr ? new Set(pullArr) : null;
        const pullIdOk = (o: LvlObject): boolean => !pullIds || pullIds.has(o.id);
        {
            // Zone culling togglers (ootfzonecull.ts): scenery the PC hides until a detector pair shows it is shown from the
            // start, with the hidden creatures the Show detector wakes among it; the Hide detectors no longer reach the toggler.
            const culls = findZoneCulls(
                pc.list,
                (o) => pc.classes.get(o.dbIndex)?.get(o.classId),
                (rfl) => ENGINE_CLASSES.get(rfl)?.kind === 'creature',
            );
            const shown = applyZoneCulls(parts.objects, culls);
            for (const z of culls)
                log(
                    `${pc.path}: zone culling toggler ${z.toggler}: ${z.shown.length} hidden object(s) and ${z.creatures.length} creature(s) shown from the start, hide source(s) ${z.hideSources.join(' ') || 'none'} cut`,
                );
            if (culls.length) log(`${pc.path}: zone culling: ${culls.length} toggler(s), ${shown} object(s) shown`);
        }
        {
            // PC creatures whose "visible" flag (0x01) is clear start hidden: a Detect and Execute / timer link shows them later (Death Mages,
            // Hueges: proven in game). One that nothing links to would stay invisible for ever (the Queen has no links at all), so it is shown.
            const linked = new Set(parts.objects.objects.flatMap((x) => x.links));
            let shown = 0;
            parts.objects = {
                ...parts.objects,
                objects: parts.objects.objects.map((o) => {
                    const rfl =
                        classes.get(o.dbIndex)?.get(o.classId)?.rflClass ??
                        plan?.synthesized.find((x) => x.dbIndex === o.dbIndex && x.classId === o.classId)?.rfl ??
                        -1;
                    if (o.flags & 1 || linked.has(o.id) || ENGINE_CLASSES.get(rfl)?.kind !== 'creature') return o;
                    shown++;
                    return { ...o, flags: o.flags | 1 };
                }),
            };
            if (shown) res.warnings.push(`${pc.path}: ${shown} hidden creature(s) nothing links to made visible`);
        }
        {
            // An enemy row's pcFields retain their PC values even when a Drakan 2 class plays the creature. The
            // object's own values take precedence over the PC class defaults.
            const pcById = new Map(pc.list.objects.map((x) => [x.id, x]));
            const kept = new Map<string, number>();
            for (const o of parts.objects.objects) {
                const src = pcById.get(o.id);
                const pcCls = src ? pc.classes.get(src.dbIndex)?.get(src.classId) : undefined;
                if (!src || !pcCls) continue;
                const pcFields = modelSwap.enemyPcFields(pcCls.name);
                if (!pcFields.length) continue;
                const ps2Cls = classes.get(o.dbIndex)?.get(o.classId);
                if (!ps2Cls?.fields || modelKey(ps2Cls.name) !== modelKey(modelSwap.enemyTarget(pcCls.name) ?? ''))
                    continue;
                const pcSpecs = objectParamSpecs(src);
                const pcValue = (name: string): unknown => {
                    const own = pcSpecs.find((sp) => sp.name.trim() === name);
                    if (own) return own.value;
                    const i = pcCls.fields?.findIndex((f) => f.name.trim() === name) ?? -1;
                    return i >= 0 ? classFieldDefault(pcCls, i) : undefined;
                };
                const pcHealth = pcValue('Initial Health');
                const dead = typeof pcHealth === 'number' && pcHealth <= 0;
                const values = new Map<string, number>();
                for (const name of pcFields) {
                    const v = pcValue(name);
                    if (typeof v === 'number' && Number.isFinite(v) && !(dead && name === 'Initial Health'))
                        values.set(name, v);
                }
                const specs = objectParamSpecs(o);
                let changed = false;
                for (const [name, value] of values) {
                    const fieldIndex = ps2Cls.fields.findIndex((f) => f.name.trim() === name);
                    if (fieldIndex < 0) continue;
                    const at = specs.findIndex((sp) => sp.name.trim() === name);
                    if (at >= 0) specs.splice(at, 1);
                    specs.push({ fieldIndex, type: ps2Cls.fields[fieldIndex]!.type, name, value });
                    changed = true;
                }
                if (!changed) continue;
                setObjectParams(parts.objects, o.id, specs);
                kept.set(pcCls.name.trim(), (kept.get(pcCls.name.trim()) ?? 0) + 1);
            }
            if (kept.size)
                res.warnings.push(
                    `${pc.path}: swapped creatures kept Order of the Flame values: ${[...kept].map(([n, c]) => `${n} x${c}`).join(', ')}`,
                );
        }
        {
            // PC levels place a few creatures already dead (Ruined Village's grunt with Initial Health -50, dead slaves with 0) and the
            // PC draws them as corpses. The PS2 engine spawns such a creature dead without playing any death clip, so it stood in its
            // idle (the disc never places one). Its idle becomes its death pose: the class's Idle Death clip, else its Death clip,
            // which plays once and holds the last frame.
            let laid = 0;
            for (const o of parts.objects.objects) {
                const cls =
                    classes.get(o.dbIndex)?.get(o.classId) ??
                    plan?.synthesized.find((x) => x.dbIndex === o.dbIndex && x.classId === o.classId)?.cls;
                const pose = cls && placedCorpsePose(o, cls);
                if (!pose) continue;
                setObjectParams({ objects: [o], warnings: [] }, o.id, pose);
                laid++;
            }
            if (laid) res.warnings.push(`${pc.path}: ${laid} creature(s) placed dead start in their death pose`);
        }
        {
            // Ambush doors wait for the trigger that sends their creature out instead of the PS2 auto-open (ootfdoors.ts).
            const held = holdLinkedDoors(
                parts.objects,
                (o) => {
                    const t = plan?.synthesized.find((x) => x.dbIndex === o.dbIndex && x.classId === o.classId);
                    return t ? { ...t.cls, rflClass: t.rfl } : classes.get(o.dbIndex)?.get(o.classId);
                },
                (o) => {
                    if (o.flags & 1) return false;
                    const rfl =
                        classes.get(o.dbIndex)?.get(o.classId)?.rflClass ??
                        plan?.synthesized.find((x) => x.dbIndex === o.dbIndex && x.classId === o.classId)?.rfl ??
                        -1;
                    return ENGINE_CLASSES.get(rfl)?.kind === 'creature';
                },
            );
            if (held.length) log(`${pc.path}: ${held.length} ambush door(s) keep Auto-Open? 0`);
        }
        if (opt.sequences !== false) {
            // Doors whose auto-open would fire for the player while a scene moves her stay shut until it ends (ootfdoors.ts).
            const classOf = (o: LvlObject): OdbClass | undefined => {
                const t = plan?.synthesized.find((x) => x.dbIndex === o.dbIndex && x.classId === o.classId);
                return t ? { ...t.cls, rflClass: t.rfl } : classes.get(o.dbIndex)?.get(o.classId);
            };
            const players = parts.objects.objects.filter((o) => classOf(o)?.rflClass === 9).map((o) => o.id);
            const ids = [...seqIds].filter(([k]) => k.startsWith(`${pc.path}|`)).map(([, v]) => v & 0xffff);
            const doors = holdSceneDoors(ssdFiles, ids, (actors) =>
                sceneAutoOpenDoors(
                    parts!.objects,
                    classOf,
                    players.flatMap((p) => actorKeyPositions(actors, p)),
                ),
            );
            if (doors) log(`${pc.path}: ${doors} door hold(s) keep auto-open doors shut during scenes`);
        }
        if (dbgEnv['DRAKAN_DBG_DROP']) {
            // Test aid: remove every object whose class name matches the regex (bisecting a crash to a class).
            const re = new RegExp(dbgEnv['DRAKAN_DBG_DROP'], 'i');
            parts.objects = { ...parts.objects, objects: parts.objects.objects.filter((o) => !re.test(dbgName(o))) };
        }
        if (dbgEnv['DRAKAN_DBG_NOOBJ']) {
            const keep = (o: LvlObject): boolean =>
                [9, 27, 54].includes(classes.get(o.dbIndex)?.get(o.classId)?.rflClass ?? -1) ||
                classes.get(o.dbIndex)?.get(o.classId)?.name === 'Procedural Sky' ||
                (!!dbgEnv['DRAKAN_DBG_PULL'] &&
                    new RegExp(dbgEnv['DRAKAN_DBG_PULL'], 'i').test(dbgName(o)) &&
                    pullIdOk(o));
            parts.objects = { ...parts.objects, objects: parts.objects.objects.filter(keep) };
        }
        if (dbgEnv['DRAKAN_DBG_STOMP'] !== undefined) {
            // Test aid: list the sequence players; DRAKAN_DBG_STOMP=<n> also sets their Initial State to n (-1 = list only).
            const want = Number(dbgEnv['DRAKAN_DBG_STOMP']);
            for (const o of parts.objects.objects) {
                if (dbgName(o) !== 'Stomp Player') continue;
                console.warn(
                    `stomp obj ${o.id} pos ${o.pos.map(Math.round)} params ${o.params.map((p, i) => `${p.name}=${o.data[i]}`).join(' ')}`,
                );
                if (want >= 0)
                    o.params.forEach((p, i) => {
                        if (p.name.startsWith('Initial State')) o.data[i] = want;
                    });
            }
        }
        if (dbgEnv['DRAKAN_DBG_OBJSPLIT'] || dbgEnv['DRAKAN_DBG_DROPRFL'] || dbgEnv['DRAKAN_DBG_DROPNAME']) {
            // Test aids for bisecting a level that breaks: OBJSPLIT=n,k keeps essentials (rfl 9/27/54, sky) plus objects with
            // index % n == k; DROPRFL=a,b drops objects of those rfl classes; DROPNAME=<regex> drops objects by class name.
            const [sn, sk] = (dbgEnv['DRAKAN_DBG_OBJSPLIT'] ?? '').split(',').map(Number);
            const dropRfl = (dbgEnv['DRAKAN_DBG_DROPRFL'] ?? '').split(',').filter(Boolean).map(Number);
            const dropRe = dbgEnv['DRAKAN_DBG_DROPNAME'] ? new RegExp(dbgEnv['DRAKAN_DBG_DROPNAME'], 'i') : null;
            const rflOf2 = (o: LvlObject): number => classes.get(o.dbIndex)?.get(o.classId)?.rflClass ?? -1;
            parts.objects = {
                ...parts.objects,
                objects: parts.objects.objects.filter((o, i) => {
                    const essential = [9, 27, 54].includes(rflOf2(o)) || dbgName(o) === 'Procedural Sky';
                    if (essential) return true;
                    if (dropRfl.includes(rflOf2(o))) return false;
                    if (dropRe?.test(dbgName(o))) return false;
                    return sn ? i % sn === sk : true;
                }),
            };
        }
        if (dbgEnv['DRAKAN_DBG_DROPIDS']) {
            // Test aid: DRAKAN_DBG_DROPIDS=<id>,<id>... drops those objects (ids are PC ids).
            const ids = new Set(dbgEnv['DRAKAN_DBG_DROPIDS'].split(',').filter(Boolean).map(Number));
            parts.objects = { ...parts.objects, objects: parts.objects.objects.filter((o) => !ids.has(o.id)) };
        }
        if (dbgEnv['DRAKAN_DBG_MAXNAME']) {
            // Test aid: DRAKAN_DBG_MAXNAME=<regex>=<n> keeps only the first n objects whose class name matches.
            const cut = dbgEnv['DRAKAN_DBG_MAXNAME'].lastIndexOf('=');
            const re = new RegExp(dbgEnv['DRAKAN_DBG_MAXNAME'].slice(0, cut), 'i');
            const max = Number(dbgEnv['DRAKAN_DBG_MAXNAME'].slice(cut + 1));
            let seen = 0;
            parts.objects = {
                ...parts.objects,
                objects: parts.objects.objects.filter((o) => !re.test(dbgName(o)) || seen++ < max),
            };
        }
        if (dbgEnv['DRAKAN_DBG_DUMPNAME']) {
            // Test aid: print every object whose class name matches the regex (id, position, field values by name).
            const re = new RegExp(dbgEnv['DRAKAN_DBG_DUMPNAME'], 'i');
            for (const o of parts.objects.objects)
                if (re.test(dbgName(o)))
                    console.warn(
                        `DUMP ${o.id} ${dbgName(o)} pos=${o.pos.map(Math.round)} ${o.params.map((p, i) => `${p.name}=${o.data[i]}`).join(' ')}`,
                    );
        }
        if (dbgEnv['DRAKAN_DBG_LIST']) {
            const h = new Map<string, number>();
            for (const o of parts.objects.objects) h.set(dbgName(o), (h.get(dbgName(o)) ?? 0) + 1);
            console.warn(`objects: ${[...h].map(([k, v]) => `${k}x${v}`).join(', ')}`);
        }
        if (dbgEnv['DRAKAN_DBG_CLSINFO']) {
            // Test aid: how the classes whose name matches the regex were mapped (template, model, fields kept).
            const re = new RegExp(dbgEnv['DRAKAN_DBG_CLSINFO'], 'i');
            for (const s of plan?.synthesized ?? []) {
                if (!re.test(s.name)) continue;
                console.warn(
                    `CLSINFO ${s.name} -> ${s.file}#${s.classId} rfl=${s.rfl} template="${s.template.name}"#${s.template.classId} model=${JSON.stringify(s.cls.model)} cov=${s.coverage.toFixed(2)} tskin=${(() => {
                        const o = ps2Odbs.find((x) => x.dbIndex === s.template.dbIndex);
                        const tc = o?.classes.get(s.template.classId);
                        const st = tc?.model && o ? containerStem(o.file.replace(/\.ODB$/i, ''), tc.model.db) : null;
                        return !!tc?.model && !!st && !!modOf(st)?.find(0x0208, tc.model.id);
                    })()} flags=${(() => {
                        const bd = splitClassRecord(s.record).body;
                        return bd.length >= 10
                            ? new DataView(bd.buffer, bd.byteOffset, bd.byteLength).getUint32(6, true)
                            : -1;
                    })()} data=${s.cls.data?.join(',')}`,
                );
                if (dbgEnv['DRAKAN_DBG_CLSFIELDS'])
                    (s.cls.fields ?? []).forEach((f, i) =>
                        console.warn(`  F ${i} ${f.name} t=${f.type} v=${s.cls.data?.[i]}`),
                    );
            }
        }
        if (dbgEnv['DRAKAN_DBG_LISTCLS']) {
            // Test aid: histogram of the placed objects' class names (after the other filters), to compare passing and failing splits.
            const h = new Map<string, number>();
            for (const o of parts.objects.objects) h.set(dbgName(o), (h.get(dbgName(o)) ?? 0) + 1);
            console.warn(
                `LISTCLS ${[...h]
                    .sort()
                    .map(([k, v]) => `${k}=${v}`)
                    .join('; ')}`,
            );
        }
        if (dbgEnv['DRAKAN_DBG_AT']) {
            // Test aid: DRAKAN_DBG_AT=<x>,<y>,<z> puts Rynn at that world position (terrain lookups pick the wrong layer on multi-layer levels).
            const [ax, ay, az] = dbgEnv['DRAKAN_DBG_AT'].split(',').map(Number);
            const rynn = parts.objects.objects.find(
                (o) => (classes.get(o.dbIndex)?.get(o.classId)?.rflClass ?? -1) === 9,
            );
            if (rynn && ax !== undefined && ay !== undefined && az !== undefined) rynn.pos = [ax, ay, az];
        }
        if (dbgEnv['DRAKAN_DBG_PULL']) {
            // Test aid: move up to 4 objects whose class name matches the regex next to the player start.
            const re = new RegExp(dbgEnv['DRAKAN_DBG_PULL'], 'i');
            const rflOf = (o: LvlObject): number => classes.get(o.dbIndex)?.get(o.classId)?.rflClass ?? -1;
            const found = parts.objects.objects.find((o) => rflOf(o) === 9);
            // DRAKAN_DBG_PULLAT=x,y,z centres the ring there instead of on the PC start object (the PS2 player can start elsewhere,
            // e.g. mounted on a dragon: read her position from a world dump).
            const at = (dbgEnv['DRAKAN_DBG_PULLAT'] ?? '').split(',').map(Number);
            const start =
                at.length === 3 && at.every(Number.isFinite)
                    ? ({ pos: [at[0]!, at[1]!, at[2]!] } as {
                          pos: typeof found extends undefined ? never : NonNullable<typeof found>['pos'];
                      })
                    : found;
            let n = 0;
            const pulled = new Set<number>();
            const slotOf = (o: LvlObject): number => (pullArr ? pullArr.indexOf(o.id) : n - 1);
            // DRAKAN_DBG_PULLDIST=<d>,<dy>: ring distance (default 1200) and height offset (default 0) of the pulled objects.
            const [pd, pdy] = (dbgEnv['DRAKAN_DBG_PULLDIST'] ?? '1200,0').split(',').map(Number);
            if (start)
                parts.objects = {
                    ...parts.objects,
                    objects: parts.objects.objects.map((o) =>
                        n < (pullIds ? 8 : 4) &&
                        re.test(dbgName(o)) &&
                        pullIdOk(o) &&
                        (n++,
                        pulled.add(o.id),
                        console.warn(
                            `pull ${dbgName(o)} obj ${o.id} rot=${o.rot.map(Math.round)} from ${o.pos.map(Math.round)}${dbgEnv['DRAKAN_DBG_PULLP'] ? ` r=${o.radius} flags=${o.flags.toString(16)} links=${o.links} ` + o.params.map((p, i) => `${p.name}=${o.data[i]}`).join(' ') : ''}`,
                        ),
                        true)
                            ? {
                                  ...o,
                                  // DRAKAN_DBG_PULLROT=<deg> adds degrees to the pulled objects' yaw (rot[1]); a door seen face-on shows its swing.
                                  rot: [
                                      o.rot[0],
                                      o.rot[1] + Number(dbgEnv['DRAKAN_DBG_PULLROT'] ?? 0),
                                      o.rot[2],
                                  ] as typeof o.rot,
                                  // DRAKAN_DBG_PULLFLAGS=<hex> ORs object flags (1 = the PC "visible" bit): objects of flags 0 start hidden.
                                  flags: o.flags | Number.parseInt(dbgEnv['DRAKAN_DBG_PULLFLAGS'] ?? '0', 16),
                                  pos: [
                                      start.pos[0] + [pd!, -pd!, 0, 0][slotOf(o) % 4]! * (1 + (slotOf(o) >> 2) * 0.5),
                                      start.pos[1] + (pdy ?? 0),
                                      start.pos[2] + [0, 0, pd!, -pd!][slotOf(o) % 4]! * (1 + (slotOf(o) >> 2) * 0.5),
                                  ] as typeof o.pos,
                              }
                            : o,
                    ),
                };
            // DRAKAN_DBG_PULLSET=<field>=<int>;... sets fields of the pulled objects (added when the object leaves the field at
            // its class default), e.g. "Initial Health=1" so the harness can kill a creature with one blow and watch it die.
            const sets = (dbgEnv['DRAKAN_DBG_PULLSET'] ?? '').split(';').flatMap((kv) => {
                const at = kv.lastIndexOf('=');
                return at > 0 ? [{ name: kv.slice(0, at), value: Number(kv.slice(at + 1)) }] : [];
            });
            for (const o of sets.length ? parts.objects.objects : []) {
                if (!pulled.has(o.id)) continue;
                const fields = classes.get(o.dbIndex)?.get(o.classId)?.fields;
                const specs = objectParamSpecs(o);
                for (const { name, value } of sets) {
                    const have = specs.find((sp) => sp.name === name);
                    const i = fields?.findIndex((f) => f.name === name) ?? -1;
                    if (have) have.value = value;
                    else if (i >= 0) specs.push({ fieldIndex: i, type: fields![i]!.type, name, value });
                }
                setObjectParams({ objects: [o], warnings: [] }, o.id, specs);
            }
        }
        if (dbgEnv['DRAKAN_DBG_LINKADD']) {
            // Test aid: DRAKAN_DBG_LINKADD=<from>><to>,... adds link-target ids (object ids as DRAKAN_DBG_LINKS prints them), e.g. a switch to a door.
            for (const pair of dbgEnv['DRAKAN_DBG_LINKADD'].split(',')) {
                const [from, to] = pair.split('>').map(Number);
                const o = parts.objects.objects.find((x) => x.id === from);
                if (o && to !== undefined && !o.links.includes(to)) o.links = [...o.links, to];
            }
        }
        const lf = Number(
            (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.[
                'DRAKAN_TERRAIN_LAYERFLAGS'
            ] ?? 0,
        );
        if (lf) parts.terrain = parts.terrain.map((L) => ({ ...L, flags: L.flags | lf }));
        if (!opt.terrainDiscTextures && procMap?.steepUnderlays) parts.terrainTextureUnderlays = procMap.steepUnderlays;
        const arena = isOotfArenaLevel(pc);
        const resourceOf = (cls: OdbClass) => {
            const key = planKey.get(sig(cls));
            const mapped = key && plan?.resolve(key.db, key.id);
            return mapped ? ((mapped.dbIndex << 16) | mapped.classId) >>> 0 : undefined;
        };
        const visualOf = (source: OdbClass) => {
            const ow = ownerOf.get(source);
            const display = ow && arenaDisplays.get(ownedClassKey(ow, source.id));
            return display ? resourceOf(display) : undefined;
        };
        const resolveReward = (ow: string | null | undefined, ref: number) => {
            const container = ow ? builder.resolveContainer(ow, ref >>> 16) : null;
            const cls = container ? ownedClasses.get(ownedClassKey(container, ref & 0xffff)) : undefined;
            return cls ? { cls, resource: resourceOf(cls), visual: visualOf(cls) } : undefined;
        };
        const arenaPickups = arena
            ? readOotfArenaPickups(
                  pc,
                  (db, ref) => resolveReward(owner(pc, db), ref),
                  (cls, ref) => resolveReward(ownerOf.get(cls), ref),
                  visualOf,
                  (warning) => res.warnings.push(`${title}: ${warning}`),
              )
            : undefined;
        const start = arena && !isOotfAirArenaLevel(pc) ? findOotfStartingWeapon(pc) : undefined;
        const nativeStarter = start && resolverFor(pc)?.(start.db, start.id);
        const startResource = nativeStarter ? ((nativeStarter.dbIndex << 16) | nativeStarter.classId) >>> 0 : 0;
        if (arenaPickups) preloadOotfArenaItems(parts.objects, arenaPickups, startResource);
        res.levels.push({
            pcPath: pc.path,
            title,
            arena,
            arenaPickups,
            arenaOrder: arenaOrder.get(normalizeLevelRef(pc.path)),
            arenaLoadout: startResource ? [startResource] : undefined,
            arenaDragon: arena
                ? readOotfNeutralDragon(pc, (cls, ref) => resolveReward(ownerOf.get(cls), ref))
                : undefined,
            parts,
            // The level's own far textures (one per terrain group); the template's drew Surdana's colours and its magenta
            // filler on distant converted terrain (journal 2026-11-08/ootf-pink-textures.md).
            splats: tex
                ? { TXD: tex.txd }
                : terrBuilder
                  ? {
                        TXD: buildTerrainPoolTxd(
                            parts.terrain,
                            (r) => terrBuilder.meanOfRef(r),
                            (r) => terrBuilder.texelsOfRef(r),
                        ),
                    }
                  : {},
        });
    }
    // The pack lists the levels in this order (mod.toml `levels`, whose first entry is the campaign start): play order,
    // not the order the caller passed them in (a directory listing is alphabetical).
    if (plan0) {
        const at = (l: OotfLevelOut): number =>
            plan0.byPath.get(normalizeLevelRef(l.pcPath))?.index ?? Number.MAX_SAFE_INTEGER;
        res.levels.sort((a, b) => at(a) - at(b));
        const sourceByPath = new Map(pcs.map((pc) => [normalizeLevelRef(pc.path), pc]));
        const startingInventory = carryStartingInventory(
            res.levels.flatMap((level) => {
                const source = sourceByPath.get(normalizeLevelRef(level.pcPath));
                return source && plan0.byPath.has(normalizeLevelRef(level.pcPath))
                    ? [
                          {
                              source,
                              target: {
                                  dependencies: level.parts.header.dependencies,
                                  objects: level.parts.objects,
                                  objectIdMap: level.parts.objectIdMap,
                              },
                          },
                      ]
                    : [];
            }),
            (object) =>
                classes.get(object.dbIndex)?.get(object.classId) ??
                plan?.synthesized.find((s) => s.dbIndex === object.dbIndex && s.classId === object.classId)?.cls,
        );
        res.warnings.push(...startingInventory.warnings);
        if (startingInventory.copied)
            res.warnings.push(
                `campaign starting inventory: ${startingInventory.copied} source item(s) linked to the synthetic opening player`,
            );
    }

    // ---- files
    if (terrBuilder) {
        const procTextures = ps2Odbs.find((odb) => odb.file === 'PROCTEES.ODB');
        const floor = procTextures?.classes.get(TERRAIN_TEXTURE_SLOT);
        const lavaContainer = 'Volcanic World/Volcano/Volcano World Textures';
        const lavaTexture = 46;
        const damageField = 'Damage (hp/s)';
        const source = await terrBuilder.materialOf(lavaContainer, lavaTexture);
        if (plan && procTextures && floor?.data && floor.fields && source?.rflClass === PC_LIQUID_MATERIAL_CLASS) {
            const sourceIndex = classFieldIndex(source, damageField);
            const damage = classFieldDefault(source, sourceIndex);
            const floorIndex = classFieldIndex(floor, damageField);
            const raw = procTextures.raw?.(floor.id);
            const rfl = floor.rflClass;
            if (
                typeof damage === 'number' &&
                damage > 0 &&
                floorIndex >= 0 &&
                raw &&
                source.data &&
                rfl !== undefined
            ) {
                const name = 'OotF Volcanic Lava';
                const { file, dbIndex } = procTextures;
                const taken = new Set([
                    ...procTextures.classes.keys(),
                    ...plan.synthesized.filter((cls) => cls.file === file).map((cls) => cls.classId),
                ]);
                const pins = new ClassIdPinner(opt.classIdPins);
                const classId = pins.take(file, name, rfl, taken) ?? Math.max(pins.top(file), ...taken) + 1;
                if (classId <= 0xffff && terrBuilder.setTextureMaterial(lavaContainer, lavaTexture, classId)) {
                    const data = [...floor.data];
                    data[floorIndex] = source.data[sourceIndex]!;
                    const group = procTextures.group?.(floor.id) ?? floor.group;
                    plan.synthesized.push({
                        pcKeys: [],
                        name,
                        file,
                        dbIndex,
                        classId,
                        group,
                        rfl,
                        template: { dbIndex, classId: floor.id, name: floor.name },
                        record: cloneClassRecord(raw, name, data),
                        cls: { ...floor, id: classId, name, group, data },
                        copied: [],
                        skipped: [],
                        coverage: 1,
                    });
                    log(`Volcanic lava: ${damage} HP/s on the converted floor (material ${classId})`);
                }
            }
        }
        res.files[TERRAIN_TXD_PATH] = terrBuilder.build();
    }
    if (terrBuilder?.report.nativeCells) log(`drakan 2 ground: ${terrBuilder.report.nativeCells} cells`);
    if (terrBuilder?.report.steepCells)
        log(
            `drakan 2 ground, steep rock cells kept on their OotF texture: ${terrBuilder.report.steepCells} (${terrBuilder.report.steepTextures ?? 0} textures)`,
        );
    const opaque = terrBuilder?.report.nativeOpaque;
    if (opaque?.size) log(`drakan 2 ground, opaque copies: ${[...opaque].map(([b, c]) => `${b} -> ${c}`).join(', ')}`);
    res.assets = builder.report;
    res.ps2Models = { used: [...modelSwapsUsed.values()] };
    for (const u of modelSwapsUsed.values()) log(`drakan 2 model: ${u.ootf} -> ${u.ps2}`);
    if (ps2Subs) {
        const used = new Map<string, { ootf: string; ps2: string; label: string }>();
        const kept = new Map<string, string>();
        for (const r of [builder.report, ...[...crossBuilders.values()].map((c) => c.report)])
            for (const [ootf, u] of r.ps2Textures ?? []) {
                const label = ps2Subs.byOotf.get(ootf.toLowerCase())?.row.label ?? ootf;
                if (u.used) used.set(ootf.toLowerCase(), { ootf, ps2: u.ps2, label });
                else kept.set(ootf.toLowerCase(), u.reason ?? '');
            }
        res.ps2Textures = {
            used: [...used.values()],
            skipped: [
                ...ps2Subs.skipped.map((s) => ({ ootf: s.row.ootf, reason: s.reason })),
                ...[...kept].filter(([k]) => !used.has(k)).map(([ootf, reason]) => ({ ootf, reason })),
            ],
        };
        for (const u of used.values()) log(`drakan 2 texture: ${u.label} (${u.ootf} -> ${u.ps2})`);
        for (const [ootf, reason] of kept)
            if (!used.has(ootf)) res.warnings.push(`drakan 2 texture for ${ootf} not used: ${reason}`);
    }
    if (hostOk) {
        await stage('assets', async () => {
            // Both movable lava sheets in the Islands use this PC texture. Its material, not the mechanisms' impact
            // damage, makes the surface lethal whether it is stationary or lowering.
            const lavaContainer = 'Islands World/Tropical World Common/Tropical Common';
            const lavaTexture = 5458;
            const host = ps2Odbs.find((odb) => odb.file === hostFile);
            if (host && plan) {
                const ref = await builder.textureMaterialRef(lavaContainer, lavaTexture);
                const source = ref ? ownedClasses.get(ownedClassKey(ref.container, ref.id)) : undefined;
                const damage = source && classFieldDefault(source, classFieldIndex(source, 'Damage (hp/s)'));
                const template = [...host.classes.values()].find(
                    (cls) => cls.rflClass === 75 && modelKey(cls.name) === 'jarmaterial',
                );
                const raw = template && host.raw?.(template.id);
                if (
                    source?.rflClass === PC_LIQUID_MATERIAL_CLASS &&
                    typeof damage === 'number' &&
                    damage > 0 &&
                    template?.fields &&
                    raw
                ) {
                    const name = 'OotF Islands Lava';
                    const rfl = 75;
                    const taken = new Set([
                        ...host.classes.keys(),
                        ...plan.synthesized.filter((cls) => cls.file === hostFile).map((cls) => cls.classId),
                    ]);
                    const pins = new ClassIdPinner(opt.classIdPins);
                    const classId = pins.take(hostFile, name, rfl, taken) ?? Math.max(pins.top(hostFile), ...taken) + 1;
                    if (classId <= 0xffff) {
                        const data = template.fields.map(() => 0);
                        for (const field of ['Damage (hp/s)', 'Landable?', 'Material Density (0 soft - 1 hard)']) {
                            const i = classFieldIndex(template, field);
                            if (i >= 0) data[i] = source.data?.[classFieldIndex(source, field)] ?? 0;
                        }
                        const group = host.group?.(template.id) ?? template.group;
                        const material: Synthesized = {
                            pcKeys: [],
                            name,
                            file: hostFile,
                            dbIndex: host.dbIndex,
                            classId,
                            group,
                            rfl,
                            template: { dbIndex: host.dbIndex, classId: template.id, name: template.name },
                            record: cloneClassRecord(raw, name, data),
                            cls: { ...template, id: classId, name, group, data },
                            copied: [],
                            skipped: [],
                            coverage: 1,
                        };
                        if (builder.setTextureMaterial(lavaContainer, lavaTexture, classId)) {
                            plan.synthesized.push(material);
                            log(`Islands lava: ${damage} HP/s on the moving surface (material ${classId})`);
                        }
                    }
                }
            }
            const add = builder.entries(hostGroup);
            if (!add.models.length && !add.textures.length) return;
            const dir = `files/${hostDir}`;
            // Death clips of converted creatures must hold their last frame (see `holdLastFrame`).
            const oneShot = new Set(plan?.synthesized.flatMap((s) => deathClipIds(s.cls)) ?? []);
            const held = builder.holdLastFrame(oneShot);
            if (held) res.warnings.push(`creature clips: ${held} death clip(s) set to play once and hold`);
            const clips = builder.animEntries();
            if (clips.length) {
                // The clips ship to the host ADB and to the ADB of every ODB that got a cloned creature class (ids are free in all of them).
                const stems = new Set([hostStem]);
                for (const s of plan?.synthesized ?? []) {
                    const st = s.file.replace(/\.ODB$/i, '');
                    if (s.cls.model && adbOf(st)) stems.add(st);
                }
                for (const stem of stems) {
                    const adbR = adbOf(stem)!;
                    for (const r of clips) res.files[`new/${stem}.ADB/${hex4(r.type)}_${r.id}_${r.sub}.bin`] = r.data;
                    // 0x0500: u16 clip count, u16 ?, u16 highest id + 1 (NPCS.ADB 1861 clips / 5990, RESOURES.ADB 23).
                    const hc = adbR ? adbR.entries.find((e) => e.type === 0x0500) : undefined;
                    if (adbR && hc) {
                        const c = (await adbR.readRaw(hc)).slice();
                        const dv = new DataView(c.buffer);
                        const top = Math.max(...clips.map((r) => r.id)) + 1;
                        dv.setUint16(0, dv.getUint16(0, true) + clips.length / 2, true);
                        dv.setUint16(4, Math.max(dv.getUint16(4, true), top), true);
                        res.files[`overrides/${stem}.ADB/0500_${hc.id}_${hc.sub}.bin`] = c;
                    }
                }
            }
            const mod = ps2.hostMod!;
            const modEntries: Ps2Entry[] = [];
            for (const e of mod.entries) {
                let data = await mod.readRaw(e);
                if (e.type === 0x0202 && data.length >= 6) {
                    data = data.slice();
                    new DataView(data.buffer).setUint16(
                        4,
                        Math.max(add.lastModelId, new DataView(data.buffer).getUint16(4, true)),
                        true,
                    );
                }
                modEntries.push({ type: e.type, id: e.id, sub: e.sub, data });
            }
            // A held disc weapon is in Rynn's shadow only when it has a strip display list (heldItemRecords). The list needs
            // the vertex total padded to a multiple of 4, so its 0x0203 and 0x0208 records are replaced too.
            for (const id of [...nativeWeaponModels].sort((a, b) => a - b)) {
                const name = mod.find(0x0200, id);
                const skin = mod.find(0x0208, id);
                const verts = mod.find(0x0203, id);
                if (!name || !skin || !verts || mod.find(0x0211, id)) continue;
                let held: HeldItemRecords | null = null;
                let why = 'does not fit one vertex window';
                try {
                    const model = await readPs2Neutral(mod, id);
                    if (model) held = heldItemRecords(model, await mod.readRaw(verts), await mod.readRaw(skin));
                } catch (e) {
                    why = e instanceof Error ? e.message : String(e);
                }
                if (held) {
                    for (const e of modEntries) {
                        if (e.id !== id) continue;
                        if (e.type === 0x0203) e.data = held.vertices;
                        else if (e.type === 0x0208) e.data = held.skeleton;
                    }
                    modEntries.push({ type: 0x0211, id, sub: name.sub, data: held.list });
                    log(
                        `held weapon model ${id}: strip display list added for the character shadow` +
                            (held.padded ? ` (${held.padded} zero pad vertices)` : ''),
                    );
                } else res.warnings.push(`held weapon model ${id}: no strip display list, no shadow (${why})`);
            }
            res.files[`${dir}/${hostStem}.MOD`] = writePs2Srsc([...modEntries, ...add.models]);
            const txd = ps2.hostTxd!;
            const txdEntries: Ps2Entry[] = [];
            for (const e of txd.entries)
                txdEntries.push({ type: e.type, id: e.id, sub: e.sub, data: await txd.readRaw(e) });
            res.files[`${dir}/${hostStem}.TXD`] = writePs2Srsc([...txdEntries, ...add.textures]);
        });
    }
    if (crossBuilders.size) {
        await stage('template ODB assets', async () => {
            for (const [stem, cb] of crossBuilders) {
                const hf = ps2.hostFiles!.get(stem)!;
                const dir = ps2.dbFiles?.get(stem)?.dir;
                const grp = hf.mod.entries.find((e) => e.type === 0x0200)?.sub ?? 1;
                const add = cb.entries(grp);
                if (!dir || !add.models.length) continue;
                const modEntries: Ps2Entry[] = [];
                for (const e of hf.mod.entries) {
                    let data = await hf.mod.readRaw(e);
                    if (e.type === 0x0202 && data.length >= 6) {
                        data = data.slice();
                        const dv = new DataView(data.buffer);
                        dv.setUint16(4, Math.max(add.lastModelId, dv.getUint16(4, true)), true);
                    }
                    modEntries.push({ type: e.type, id: e.id, sub: e.sub, data });
                }
                res.files[`files/${dir}/${stem}.MOD`] = writePs2Srsc([...modEntries, ...add.models]);
                const txdEntries: Ps2Entry[] = [];
                for (const e of hf.txd.entries)
                    txdEntries.push({ type: e.type, id: e.id, sub: e.sub, data: await hf.txd.readRaw(e) });
                res.files[`files/${dir}/${stem}.TXD`] = writePs2Srsc([...txdEntries, ...add.textures]);
                res.warnings.push(
                    `template ODB ${stem}: ${cb.report.models.converted} models, ${cb.report.textures.converted} textures added to its own MOD / TXD`,
                );
            }
        });
    }
    if (levelMaps.size) {
        await stage('level map textures', async () => {
            const first = [...levelMaps.values()][0]!;
            const stem = first.synth.file.replace(/\.ODB$/i, '');
            const dir = ps2.dbFiles?.get(stem)?.dir;
            const hf = ps2.hostFiles?.get(stem);
            if (!dir || !hf) {
                res.warnings.push(
                    `level maps: ${stem} has no own TXD to hold the pictures; levels keep the template's map`,
                );
                for (const v of levelMaps.values()) v.synth.cls = { ...v.synth.cls };
                return;
            }
            const path = `files/${dir}/${stem}.TXD`;
            const base = res.files[path] ? await SrscReader.fromBytes(res.files[path]!) : hf.txd;
            const entries: Ps2Entry[] = [];
            for (const e of base.entries)
                entries.push({ type: e.type, id: e.id, sub: e.sub, data: await base.readRaw(e) });
            let next = maxId(base, 0x0040) + 1;
            for (const v of levelMaps.values()) {
                const tex = encodePs2Texture(mapTextureImage(v.spec.image), {
                    mode: 'truecolor',
                    maxTruecolorPixels: Infinity,
                    square: true,
                });
                entries.push({ type: 0x0040, id: next, sub: 0, data: tex.body });
                res.warnings.push(...setSynthesizedDefaults(v.synth, [['Map Texture', next]]));
                next++;
            }
            res.files[path] = writePs2Srsc(entries);
        });
    }
    if (plan && ps2Odbs.length) {
        await stage('class entries', async () => {
            for (const c of await buildClassEntries(plan!, ps2Odbs)) {
                const dir = c.isNew ? 'new' : 'overrides';
                res.files[`${dir}/${c.file}/${hex4(c.type)}_${c.id}_${c.sub}.bin`] = c.data;
            }
        });
    }
    if (plan0 && exitClass) {
        await stage('campaign strings', async () => {
            const xdb = `${odbStemForDependency(tplHeader.dependencies.find((d) => d.dbIndex === exitClass.t.dbIndex)?.path.text ?? '')}.XDB`;
            for (const c of campaignExitStrings(plan0, xdb)) {
                res.files[`new/${c.file}/${hex4(c.type)}_${c.id}_${c.sub}.bin`] = c.data;
            }
        });
    }
    await stage('texts', async () => {
        for (const c of textPlan.entries()) res.files[`new/${c.file}/${hex4(c.type)}_${c.id}_${c.sub}.bin`] = c.data;
        for (const w of textPlan.warnings.slice(0, 5)) res.warnings.push(`text: ${w}`);
    });
    Object.assign(res.files, ssdFiles);
    const crystalsPath = 'gameplay/crystals.ini';
    if (res.files[crystalsPath]) {
        const motion = await player.addCrystalUseMotion();
        if (motion) {
            const table = new TextDecoder().decode(res.files[crystalsPath]);
            const newline = table.indexOf('\n');
            res.files[crystalsPath] = strToU8(
                `${table.slice(0, newline + 1)}animation = ${motion}\n${table.slice(newline + 1)}`,
            );
        }
    }
    const playerFiles = await player.files();
    Object.assign(res.files, playerFiles);
    // `hangingHairOverrides` (ootfhair.ts) is not applied: re-weighting the ponytail did not make it hang in scenes and made some
    // gameplay poses worse (docs/journal/2026-11-09/ootf-rynn-rig-audit.md, sixth pass).
    await sceneClips.files(res.files);
    return res;
}

/**
 * Retargets the PC clips converted scenes play on the player onto the PS2 player rig (`OotfPs2Context.playerMod`), as new
 * clips of the player's ADB with fresh ids past its own (SYSTEM.ADB: 615 clips, ids up to 2306). The PC Rynn (33 joints) is a
 * subset by name of the PS2 Rynn (65 joints: face, fingers and sheaths added), so every PC joint finds its PS2 joint; the
 * extra joints keep their bind pose. A clip is converted once even when several levels play it.
 */
function playerClipBuilder(ps2: OotfPs2Context) {
    const stem = (ps2.playerStem ?? 'SYSTEM').toUpperCase();
    const mod = ps2.playerMod;
    const adb = ps2.playerAdb;
    let skeleton: Skeleton | null | undefined;
    // The skeleton every Rynn of SYSTEM.MOD shares: the character record with root joint `wrynn` and the most joints.
    const ps2Rig = async (): Promise<Skeleton | null> => {
        if (skeleton !== undefined) return skeleton;
        let best: Skeleton | null = null;
        for (const e of mod?.entries ?? []) {
            if (e.type !== MOD_CHARACTER) continue;
            try {
                const sk = parseSkeleton(await mod!.readRaw(e), 'ps2');
                if (buildRig(sk, 0).names[0]?.toLowerCase() !== 'wrynn') continue;
                if (!best || sk.joints.length > best.joints.length) best = sk;
            } catch {
                // not a character record of this layout
            }
        }
        skeleton = best;
        return skeleton;
    };
    // The finger joints the PC Rynn lacks take the grip of a native two-handed clip (first key, made for the PS2 long
    // sword), so a scene sword is held with both hands.
    const GRIP_CLIPS = ['2h_randomidle', '2h_walk', 'a_randomidle'];
    let held: Map<number, [number, number, number, number]> | undefined;
    const firstKeys = async (
        sk: Skeleton,
        clips: readonly string[],
        joints: readonly number[],
        into: Map<number, [number, number, number, number]>,
    ): Promise<void> => {
        if (!adb) return;
        for (const want of clips) {
            for (const id of sk.animIds) {
                const info = adb.find(0x0501, id);
                const data = adb.find(0x0502, id);
                if (!info || !data) continue;
                const raw = await adb.readRaw(info);
                if (animName(raw).toLowerCase() !== want) continue;
                try {
                    const a = parsePs2Anim(raw, await adb.readRaw(data));
                    for (const d of joints) {
                        const k = a.tracks[d]?.keys[0];
                        if (k) into.set(d, [k.q[0], k.q[1], k.q[2], k.q[3]]);
                    }
                } catch {
                    // not a clip of this rig
                }
                if (joints.every((d) => into.has(d))) return;
            }
        }
    };
    const fingerGripPose = async (sk: Skeleton, names: readonly string[]) => {
        if (held) return held;
        held = new Map();
        const fingers = names.flatMap((n, d) => (/^[lr]_(th|point|middle|ring)/i.test(n) ? [d] : []));
        await firstKeys(sk, GRIP_CLIPS, fingers, held);
        return held;
    };
    // The left hand frame of the native two-handed idle in the right weapon frame: where the off hand must sit on a sword grip.
    let holdSolved: HandHold | null | undefined;
    const handHold = async (sk: Skeleton): Promise<HandHold | undefined> => {
        if (holdSolved !== undefined) return holdSolved ?? undefined;
        holdSolved = null;
        if (!adb) return undefined;
        const rig = buildRig(sk, 0);
        const at = (n: string) => rig.names.findIndex((x) => x.toLowerCase() === n);
        const [uparm, forearm, hand, weapon] = ['luparm', 'lforearm', 'lhand', 'rweapon'].map(at) as [
            number,
            number,
            number,
            number,
        ];
        if ([uparm, forearm, hand, weapon].some((j) => j < 0)) return undefined;
        for (const want of ['2h_randomidle', '2h_walk']) {
            for (const id of sk.animIds) {
                const info = adb.find(0x0501, id);
                const data = adb.find(0x0502, id);
                if (!info || !data) continue;
                const raw = await adb.readRaw(info);
                if (animName(raw).toLowerCase() !== want) continue;
                try {
                    const world = localToWorld(rig, sampleClip(rig, parsePs2Anim(raw, await adb.readRaw(data)), 0));
                    const grip = mulMat12(
                        world.subarray(hand * 12, hand * 12 + 12),
                        invertMat12(world.subarray(weapon * 12, weapon * 12 + 12)),
                    );
                    holdSolved = { uparm, forearm, hand, weapon, grip: Array.from(grip) };
                    return holdSolved;
                } catch {
                    // not a clip of this rig
                }
            }
        }
        return undefined;
    };
    let nextId = (adb?.entries ?? []).reduce((m, e) => (e.type === 0x0501 ? Math.max(m, e.id) : m), 0) + 1;
    let crystalMotionId: number | undefined;
    const done = new Map<string, number>();
    const entries: { id: number; info: Uint8Array; data: Uint8Array }[] = [];
    // The disc Arokh shares SYSTEM.MOD / .ADB with Rynn: the character record with root joint `arokh` and the most joints.
    let dragonSkeleton: Skeleton | null | undefined;
    const dragonRig = async (): Promise<Skeleton | null> => {
        if (dragonSkeleton !== undefined) return dragonSkeleton;
        let best: Skeleton | null = null;
        for (const e of mod?.entries ?? []) {
            if (e.type !== MOD_CHARACTER) continue;
            try {
                const sk = parseSkeleton(await mod!.readRaw(e), 'ps2');
                if (buildRig(sk, 0).names[0]?.toLowerCase() !== 'arokh') continue;
                if (!best || sk.joints.length > best.joints.length) best = sk;
            } catch {
                // not a character record of this layout
            }
        }
        dragonSkeleton = best;
        return dragonSkeleton;
    };
    return {
        async addCrystalUseMotion(): Promise<number | undefined> {
            if (crystalMotionId) return crystalMotionId;
            const sk = await ps2Rig();
            if (!sk || !adb) return undefined;
            const motion = await crystalUseMotion(
                adb,
                sk,
                await handHold(sk),
                await fingerGripPose(sk, buildRig(sk, 0).names),
            );
            if (!motion) return undefined;
            crystalMotionId = nextId++;
            entries.push({ id: crystalMotionId, ...motion });
            return crystalMotionId;
        },
        /**
         * Arokh's scene clips on the disc dragon (ootfdragon.ts): a PC clip the PC Dragon class names in an animation field
         * plays the disc clip of that field (`native`, PC id -> disc id), every other one is retargeted onto the disc rig as a
         * new clip of this ADB. Returns PC clip id -> clip id in this ADB, and the PC channel -> disc channel map.
         */
        async addDragon(
            sourceKey: string,
            source: { skeleton: Skeleton; anims: Map<number, PcAnim> },
            refs: ReadonlySet<number>,
            native: ReadonlyMap<number, number>,
        ): Promise<{ map: Map<number, number>; channels?: Map<number, number>; warnings: string[] }> {
            const map = new Map<number, number>();
            const warnings: string[] = [];
            const sk = await dragonRig();
            if (!sk || !adb) return { map, warnings: ['no disc dragon rig'] };
            const src = buildRig(source.skeleton, 0);
            const dst = buildRig(sk, 0);
            if (!isDragonPair(src.names, dst.names))
                return { map, warnings: ['the PC dragon rig does not match the disc dragon table'] };
            const partner = dragonPartners(src.names, dst.names);
            const own = new Set(sk.animIds);
            const basis = bindBasis(src);
            const scale = rigSize(src) > 1e-9 ? rigSize(dst) / rigSize(src) : 1;
            for (const ref of refs) {
                const id = ref & 0xffff;
                const disc = native.get(id);
                if (disc !== undefined && own.has(disc)) {
                    map.set(id, disc);
                    continue;
                }
                const key = `dragon|${sourceKey}|${id}`;
                const have = done.get(key);
                if (have !== undefined) {
                    map.set(id, have);
                    continue;
                }
                const pcAnim = source.anims.get(id);
                if (!pcAnim) {
                    warnings.push(`clip 0x${id.toString(16)} is not a clip of the PC dragon model`);
                    continue;
                }
                try {
                    const anim = retargetDragonClip(convertPcAnimToPs2(pcAnim, basis), src, dst, partner, {
                        scale,
                        channels: sk.channels.length,
                    });
                    const nid = nextId++;
                    const w = writePs2Anim(anim);
                    entries.push({ id: nid, info: w.info, data: w.data });
                    done.set(key, nid);
                    map.set(id, nid);
                } catch (e) {
                    warnings.push(
                        `clip 0x${id.toString(16)} (${pcAnim.name}) not retargeted: ${e instanceof Error ? e.message : e}`,
                    );
                }
            }
            return { map, channels: dragonChannelMap(source.skeleton, src.names, sk, dst), warnings };
        },
        get rig(): boolean {
            return !!mod && !!adb;
        },
        /** Id of a native clip of the player's ADB by name (after `add`), for scene ends that hand Rynn back to the game. */
        async nativeClip(name: string): Promise<number | undefined> {
            if (!skeleton || !adb) return undefined;
            for (const id of skeleton.animIds) {
                const info = adb.find(0x0501, id);
                if (info && animName(await adb.readRaw(info)).toLowerCase() === name) return id;
            }
            return undefined;
        },
        /** PC channel -> PS2 channel by joint name (after `add`, which loads the PS2 rig). */
        channelMap(pcSkeleton: Skeleton): Map<number, number> | undefined {
            if (!skeleton) return undefined;
            return skeletonChannelMap(pcSkeleton, buildRig(pcSkeleton, 0).names, skeleton, buildRig(skeleton, 0).names);
        },
        /** Convert (once per source model and clip) the given PC clip refs; returns PC clip id -> new player ADB id. */
        async add(
            sourceKey: string,
            source: { skeleton: Skeleton; anims: Map<number, PcAnim> },
            refs: ReadonlySet<number>,
        ): Promise<{ map: Map<number, number>; warnings: string[] }> {
            const map = new Map<number, number>();
            const warnings: string[] = [];
            const sk = await ps2Rig();
            if (!sk || !adb) return { map, warnings: ['no PS2 player rig'] };
            const todo = new Map<number, PcAnim>();
            for (const ref of refs) {
                const id = ref & 0xffff;
                const have = done.get(`${sourceKey}|${id}`);
                if (have !== undefined) map.set(id, have);
                else if (source.anims.has(id)) todo.set(id, source.anims.get(id)!);
                else warnings.push(`clip 0x${id.toString(16)} is not a clip of the PC player model`);
            }
            if (!todo.size) return { map, warnings };
            // Held items keep the PC hand frames (the PS2 Rynn's Rweapon is turned about 104 degrees from the PC one).
            const names = buildRig(sk, 0).names;
            const worldJoints = names.flatMap((n, d) => (/^[lr]weapon$/i.test(n) ? [d] : []));
            const holdPose = await fingerGripPose(sk, names);
            const r = retargetCreature(source.skeleton, sk, todo, {
                worldJoints,
                holdPose,
                handHold: await handHold(sk),
            });
            for (const a of r.anims) {
                const id = nextId++;
                const w = writePs2Anim(a.anim);
                entries.push({ id, info: w.info, data: w.data });
                done.set(`${sourceKey}|${a.id}`, id);
                map.set(a.id, id);
            }
            for (const x of r.skipped)
                warnings.push(`clip 0x${x.id.toString(16)} (${x.name}) not retargeted: ${x.why}`);
            return { map, warnings };
        },
        /** `new/<stem>.ADB/` clip entries and the ADB header override (clip count, highest id + 1). */
        async files(): Promise<Record<string, Uint8Array>> {
            const out: Record<string, Uint8Array> = {};
            if (!adb || !entries.length) return out;
            for (const e of entries) {
                out[`new/${stem}.ADB/0501_${e.id}_0.bin`] = e.info;
                out[`new/${stem}.ADB/0502_${e.id}_0.bin`] = e.data;
            }
            // 0x0500: u16 clip count, u16 ?, u16 highest id + 1 (SYSTEM.ADB 615 / 2307), as for the host ADB.
            const hc = adb.entries.find((e) => e.type === 0x0500);
            if (hc) {
                const c = (await adb.readRaw(hc)).slice();
                const dv = new DataView(c.buffer);
                dv.setUint16(0, dv.getUint16(0, true) + entries.length, true);
                dv.setUint16(4, Math.max(dv.getUint16(4, true), Math.max(...entries.map((e) => e.id)) + 1), true);
                out[`overrides/${stem}.ADB/0500_${hc.id}_${hc.sub}.bin`] = c;
            }
            return out;
        },
    };
}

/** Make sure the level has Rynn, a Camera and Level Properties (the PC data lacks the last; MP maps may lack the others). */
function ensureSingletons(
    parts: Ps2LevelParts,
    pc: PcLevel,
    tpl: readonly LvlObject[],
    classes: ReadonlyMap<number, ReadonlyMap<number, OdbClass>>,
): void {
    const rflOf = (o: LvlObject): number | undefined => classes.get(o.dbIndex)?.get(o.classId)?.rflClass;
    const list = parts.objects;
    let nextId = list.objects.reduce((m, o) => Math.max(m, o.id), 0) + 1;
    for (const rfl of [9, 27, 54]) {
        const have = list.objects.find((o) => rflOf(o) === rfl);
        const t = tpl.find((o) => rflOf(o) === rfl);
        if (!t) continue;
        let target = have;
        if (!target) {
            target = cloneObject(t, nextId++);
            if (rfl === 9) {
                const L = pc.terrain[0];
                if (L) {
                    const x = (L.originX + L.width / 2) * CELL_SIZE;
                    const z = (L.originZ + L.height / 2) * CELL_SIZE;
                    const g = terrainHeightAt(pc.terrain, x, z);
                    target.pos = [x, (Number.isFinite(g) ? g : 0) + 400, z];
                }
            }
            list.objects.push(target);
        }
        if (rfl === 54) {
            const cls = classes.get(target.dbIndex)?.get(target.classId);
            let pcCls: OdbClass | undefined;
            for (const table of [...pc.classes].sort((a, b) => a[0] - b[0]).map((x) => x[1])) {
                for (const c of table.values()) if (!pcCls && c.rflClass === 54) pcCls = c;
            }
            if (cls && pcCls) {
                const { specs } = levelPropertiesParams(pcCls, cls);
                const merged = new Map<number, ParamSpec>();
                for (const s of objectParamSpecs(target)) merged.set(s.fieldIndex, s);
                for (const s of specs) merged.set(s.fieldIndex, s);
                if (specs.length) setObjectParams(list, target.id, [...merged.values()]);
            }
        }
    }
    // The sky is an object too (class 26 "Procedural Sky", db 11 in every PS2 level): without one the world has a plain
    // white backdrop and white distance fog. Every PC level has a "Sky" object, so clone the template's.
    const nameOf = (o: LvlObject): string | undefined => classes.get(o.dbIndex)?.get(o.classId)?.name;
    if (!list.objects.some((o) => nameOf(o) === 'Procedural Sky')) {
        const t = tpl.find((o) => nameOf(o) === 'Procedural Sky');
        if (t) list.objects.push(cloneObject(t, nextId++));
    }
    // Air matches link Rynn and the dragon in flight, including maps that already contain a parked Dragon object.
    const dbgDragon = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.[
        'DRAKAN_DBG_DRAGON'
    ];
    const air = isOotfAirArenaLevel(pc);
    let dragon = list.objects.find((o) => rflOf(o) === 28);
    if (dbgDragon === '0' || (!air && (dbgDragon !== '1' || dragon))) return;
    const rynn = list.objects.find((o) => rflOf(o) === 9);
    if (!rynn) return;
    if (!dragon) {
        const templateDragon = tpl.find((o) => rflOf(o) === 28);
        if (!templateDragon) return;
        dragon = cloneObject(templateDragon, nextId);
        list.objects.push(dragon);
    }
    const start = air ? pc.list.objects.find((o) => pc.classes.get(o.dbIndex)?.get(o.classId)?.rflClass === 127) : rynn;
    if (start) {
        rynn.pos = [...start.pos];
        rynn.rot = [...start.rot];
    }
    dragon.pos = [...rynn.pos];
    dragon.rot = [...rynn.rot];
    const fields = classes.get(dragon.dbIndex)?.get(dragon.classId)?.fields;
    const fieldIndex = fields?.findIndex((f) => /^Initial Mode/.test(f.name)) ?? -1;
    const mode = fields?.[fieldIndex];
    if (mode) {
        const specs = objectParamSpecs(dragon).filter((s) => s.fieldIndex !== fieldIndex);
        specs.push({ fieldIndex, type: mode.type, name: mode.name, value: 0 });
        setObjectParams(list, dragon.id, specs);
    }
}

export type { ConversionReport };

/** Dragon.rrc strings of the install (`<0xNNNN>` references), empty when the file is missing or unreadable. */
async function loadRrcStrings(
    src: PcFileSource,
): Promise<{ path: string | null; others: string[]; strings: Map<number, string> }> {
    const { path, others } = pickRrcPath(await src.list());
    try {
        const bytes = path ? await src.read(path) : null;
        return { path, others, strings: bytes ? await parseRrcStrings(await SrscReader.fromBytes(bytes)) : new Map() };
    } catch {
        return { path, others, strings: new Map() };
    }
}

/**
 * The language of an install, from its Dragon.rrc (the same detection the conversion logs). For the importer to show
 * "German install" as soon as a folder is chosen; never throws.
 */
export async function detectOotfInstallLanguage(
    src: PcFileSource,
): Promise<{ language: OotfLanguageGuess; rrcPath: string | null }> {
    const rrc = await loadRrcStrings(src);
    return { language: detectOotfLanguage(rrc.strings.values()), rrcPath: rrc.path };
}

/** Engine class of break-away floors: no class model; the pieces named by "Model List" make the intact floor. */
export const BREAKAWAY_RFL = 44;

/**
 * Break-away floors of a class plan that were cloned into a template ODB with its own MOD / TXD (`hosted(stem)`): each PC
 * class with that ODB's stem, once. Their "Model List" pieces must be converted into that MOD and named with db 0 there,
 * as the disc's floors do; a template ODB naming RESOURES models through its `.DB` hung level loads (ootf-props-audit.md 5).
 */
export function breakawayPieceHosts(
    plan: Pick<ClassPlan, 'synthesized'>,
    sourceOf: (pcKey: string) => OdbClass | undefined,
    hosted: (stem: string) => boolean,
): { stem: string; cls: OdbClass }[] {
    const out: { stem: string; cls: OdbClass }[] = [];
    for (const s of plan.synthesized) {
        if (s.rfl !== BREAKAWAY_RFL) continue;
        const stem = s.file.replace(/\.ODB$/i, '');
        if (!hosted(stem)) continue;
        for (const key of s.pcKeys) {
            const cls = sourceOf(key);
            if (cls && morphModelRefs(cls).length && !out.some((w) => w.cls === cls && w.stem === stem))
                out.push({ stem, cls });
        }
    }
    return out;
}

/** Model refs (`db << 16 | id`) named by the model-typed fields of a PC class (a Morph Plug's "Morphing Models"). */
export function morphModelRefs(cls: OdbClass): number[] {
    const out: number[] = [];
    (cls.fields ?? []).forEach((f, i) => {
        const dword = cls.data?.[i];
        if (fieldBase(f.type) !== FIELD_MODEL || dword === undefined) return;
        const refs = fieldIsIndirect(f.type) ? (decodeFieldValue(f.type, dword, cls.data ?? []) as number[]) : [dword];
        for (const r of refs) if (r && !out.includes(r)) out.push(r);
    });
    return out;
}

/** Class fields that start a creature's death; the clip they name ends lying down and must not loop. */
const DEATH_FIELDS: ReadonlySet<string> = new Set(['death', 'forward death', 'sleep death']);

/** Animation ids named by a class's death fields (`DEATH_FIELDS`). */
export function deathClipIds(cls: Pick<OdbClass, 'fields' | 'data'>): number[] {
    const out: number[] = [];
    cls.fields?.forEach((f, i) => {
        const dword = cls.data?.[i];
        if (dword === undefined || fieldBase(f.type) !== FIELD_ANIMATION) return;
        if (!DEATH_FIELDS.has(f.name.trim().toLowerCase())) return;
        const ids = fieldIsIndirect(f.type) ? (decodeFieldValue(f.type, dword, cls.data ?? []) as number[]) : [dword];
        for (const id of ids) if (id) out.push(id & 0xffff);
    });
    return out;
}

/**
 * Parameters that lay a creature placed dead (an `Initial Health` parameter of 0 or less) in its death pose: `Base Idle` = the
 * class's `Idle Death` clip, else its `Death` clip, and no spontaneous idles. Null when the object is not a placed corpse or the
 * class names no such clip.
 */
export function placedCorpsePose(
    o: Pick<LvlObject, 'params' | 'data'> & Partial<LvlObject>,
    cls: Pick<OdbClass, 'fields' | 'data'>,
): ParamSpec[] | null {
    const hp = o.params.findIndex((p) => p.name.trim() === 'Initial Health');
    if (hp < 0 || (o.data[hp]! | 0) > 0 || !cls.fields || !cls.data) return null;
    const clipOf = (name: string): number => {
        const i = cls.fields!.findIndex((f) => f.name.trim() === name && fieldBase(f.type) === FIELD_ANIMATION);
        if (i < 0) return 0;
        const f = cls.fields![i]!;
        const v = fieldIsIndirect(f.type)
            ? (decodeFieldValue(f.type, cls.data![i]!, cls.data!) as number[])[0]
            : cls.data![i];
        return v ?? 0;
    };
    const clip = clipOf('Idle Death') || clipOf('Death');
    const idle = cls.fields.findIndex((f) => f.name.trim() === 'Base Idle' && fieldBase(f.type) === FIELD_ANIMATION);
    if (!clip || idle < 0) return null;
    const specs = objectParamSpecs(o as LvlObject).filter(
        (sp) => sp.name.trim() !== 'Base Idle' && sp.name.trim() !== 'Spontaneous Idle Anims',
    );
    specs.push({ fieldIndex: idle, type: cls.fields[idle]!.type, name: cls.fields[idle]!.name, value: clip });
    const spont = cls.fields.findIndex((f) => f.name.trim() === 'Spontaneous Idle Anims');
    if (spont >= 0 && fieldIsIndirect(cls.fields[spont]!.type))
        specs.push({ fieldIndex: spont, type: cls.fields[spont]!.type, name: cls.fields[spont]!.name, value: [] });
    return specs;
}

/**
 * Finds the scene creature entry of a level's own class object. `tocks` is keyed by the class objects of the one class plan,
 * which keeps the first level's object for each class signature (`sig`: name, engine id, defaults); every other level parses
 * its own, equal objects. Looking them up by identity missed in every later level: Volcanic's scene orcs (first placed in
 * Ruined Village) then played the PC Heuge clips on the disc orc rig, or no clip at all, and Volcanic crashed at a direct
 * start or soon after the arrival (docs/journal/2026-11-12/ootf-volcanic-rift.md). So a miss falls back to the signature, the key the plan dedupes on.
 */
export function sceneTockLookup<T>(
    tocks: ReadonlyMap<OdbClass, T>,
    key: (cls: OdbClass) => string,
): (cls: OdbClass) => T | undefined {
    let byKey: Map<string, T> | undefined;
    return (cls) => {
        const hit = tocks.get(cls);
        if (hit !== undefined || !tocks.size) return hit;
        byKey ??= new Map([...tocks].map(([c, t]) => [key(c), t]));
        return byKey.get(key(cls));
    };
}

/**
 * PC Arokh channel -> PS2 Arokh channel by joint name (`skeletonChannelMap`), for the attach points and animation channels
 * of scene actions on the converted dragon. The PS2 rig is the skeleton of the first engine class 28 (Dragon) of the
 * template's databases that has a skinned model; without it only the saddle is mapped. A scene that hands Rynn over on
 * Arokh attaches her to his saddle: PC channel 19, PS2 channel 14. Kept unmapped, the PS2 engine put her on his neck joint
 * 19, and his dismount, which detaches the saddle, left her held there: she stood on his back and could not walk away
 * (Islands scene 5.1).
 */
async function dragonSceneChannels(
    ps2Odbs: readonly Ps2OdbIn[],
    modOf: (stem: string) => SrscReader | undefined,
    containerStem: (stem: string, db: number) => string | null,
    pcSource: () => Promise<{ skeleton: Skeleton } | null>,
): Promise<Map<number, number> | undefined> {
    let ps2: Skeleton | undefined;
    for (const odb of ps2Odbs) {
        for (const c of odb.classes.values()) {
            if (ps2 || c.rflClass !== 28 || !c.model) continue;
            const stem = containerStem(odb.file.replace(/\.ODB$/i, ''), c.model.db);
            const rec = stem ? modOf(stem)?.find(0x0208, c.model.id) : undefined;
            if (!stem || !rec) continue;
            try {
                ps2 = parseSkeleton(await modOf(stem)!.readRaw(rec), 'ps2');
            } catch {
                // not a skinned model
            }
        }
    }
    const pc = await pcSource();
    if (!pc) return undefined;
    const pcNames = buildRig(pc.skeleton, 0).names;
    if (ps2) return skeletonChannelMap(pc.skeleton, pcNames, ps2, buildRig(ps2, 0).names);
    // The extracted disc data does not always hold the dragon's MOD: the saddle alone, where every disc scene puts Rynn.
    const saddle = pc.skeleton.channels.findIndex((c) => /^saddle$/i.test(pcNames[c.joint] ?? ''));
    return saddle >= 0 ? new Map([[saddle, PS2_AROKH_SADDLE]]) : undefined;
}

/** Attach point of the PS2 Arokh's saddle: every disc scene that seats Rynn on him attaches her there (1.02, 3.01, 4.1, ...). */
export const PS2_AROKH_SADDLE = 14;

/** Placed scenery and mechanism meshes of a PC level (`placeMesh`), and the boxes of the tilted ones. */
interface SceneSupports {
    meshes: PlacedMesh[];
    tilted: { id: number; min: number[]; max: number[] }[];
}

/** Degrees off upright up to which a support is placed upright (`sceneSupports`). */
const SUPPORT_TILT = 10;

/** Not something to stand on: trees and plants (their branches hang over the ground), hanging and wall pieces. */
function isSupportClass(c: OdbClass): boolean {
    if (isGroundableTree(c, 0)) return false;
    return !/tree|pine|palm|bush|shrub|plant|grass|fern|flower|weed|sconce|hang|banner|vine|ivy|lamp|torch|light|web|rope|chain|flag|cocoon|cage/i.test(
        c.name,
    );
}

/**
 * Every drawn, solid object of a PC level (engine kinds `scenery` and `mechanism`: bridges, floors, carts, doors) as
 * something to stand on, as the ground snap stage reads them: upright ones as triangles, tilted ones (no Euler order known)
 * by their bounding sphere. Trees, plants and hanging pieces are left out (`isSupportClass`).
 */
async function sceneSupports(pc: PcLevel, modelOf: (c: OdbClass) => Promise<PcModel | null>): Promise<SceneSupports> {
    const models = new Map<OdbClass, Promise<PcModel | null>>();
    const out: SceneSupports = { meshes: [], tilted: [] };
    for (const x of pc.list.objects) {
        const c = pc.classes.get(x.dbIndex)?.get(x.classId);
        const kind = c ? engineClassInfo(c.rflClass ?? -1)?.kind : undefined;
        if (!c || (kind !== 'scenery' && kind !== 'mechanism') || !isSupportClass(c)) continue;
        if (!models.has(c))
            models.set(
                c,
                modelOf(c).catch(() => null),
            );
        const m = await models.get(c)!;
        if (!m) continue;
        // a few degrees off upright (the trees and rocks of a slope) is placed upright
        const tilt = (a: number | undefined) => Math.abs(((((a ?? 0) % 360) + 540) % 360) - 180);
        const upright = tilt(x.rot?.[0]) <= SUPPORT_TILT && tilt(x.rot?.[2]) <= SUPPORT_TILT;
        const pm = placeMesh(x.id, upright ? { ...x, rot: [0, x.rot?.[1] ?? 0, 0] } : x, m.positions, m.polygons);
        if (pm) out.meshes.push(pm);
        else {
            let r = 0;
            for (let i = 0; i < m.positions.length; i++) r = Math.max(r, Math.abs(m.positions[i]!));
            r *= CELL_SIZE * Math.max(...(x.scale ?? [1, 1, 1]));
            out.tilted.push({
                id: x.id,
                min: [x.pos[0] - r, x.pos[1] - r, x.pos[2] - r],
                max: [x.pos[0] + r, x.pos[1] + r, x.pos[2] + r],
            });
        }
    }
    return out;
}

/**
 * Highest support surface under (x, z) at or below `top` (NaN when none). Infinity under a tilted object's box: its surface is
 * not known, so the caller leaves the height as it is.
 */
function supportUnder(s: SceneSupports, x: number, z: number, top: number): number {
    for (const t of s.tilted)
        if (x >= t.min[0]! && x <= t.max[0]! && z >= t.min[2]! && z <= t.max[2]! && t.min[1]! <= top) return Infinity;
    return meshUnder(s.meshes, x, z, top);
}

/** A scene-only Wartok class shown with the disc Wartok model (`ootfps2model.ts` scene rows). */
interface SceneTock {
    /** MOD / ADB stem that holds the disc model and gets the retargeted scene clips (NPCS). */
    stem: string;
    modelId: number;
    joints: number;
    /** PC clip id -> new clip id in the disc ADB (every clip of the PC model, retargeted onto the disc rig). */
    clips: Map<number, number>;
    /** PC clip id -> lowest foot of the retargeted clip on the disc model (`lowestFoot`, units under the origin). */
    feet: Map<number, number>;
    /** PC scene channel index -> disc rig channel index (`creatureChannelTable`). */
    channels: Map<number, number>;
    /** The disc class's 64 byte model bounds. */
    bounds: Uint8Array;
}

/** First key of the first clip of the rig (by name, in order of preference) for every joint: a native resting pose. */
async function nativePose(
    adb: SrscReader,
    sk: Skeleton,
    names: readonly string[],
): Promise<Map<number, [number, number, number, number]>> {
    const out = new Map<number, [number, number, number, number]>();
    for (const want of names) {
        for (const id of sk.animIds) {
            const info = adb.find(0x0501, id);
            const data = adb.find(0x0502, id);
            if (!info || !data) continue;
            const raw = await adb.readRaw(info);
            if (animName(raw).toLowerCase() !== want) continue;
            try {
                const a = parsePs2Anim(raw, await adb.readRaw(data));
                a.tracks.forEach((t, d) => {
                    const k = t.keys[0];
                    if (k) out.set(d, [k.q[0], k.q[1], k.q[2], k.q[3]]);
                });
                return out;
            } catch {
                // not a clip of this rig
            }
        }
    }
    return out;
}

/**
 * `OotfPipelineOptions.modelUpgrade`, defaulting to the `DRAKAN_MODEL_UPGRADE` environment switch: unset or `on` = the
 * table of ootfskinupgrade.ts (jaws only where seen in game), `off` / `0` = none, anything else = a regular expression of
 * PC model names whose rows also get their jaw (e.g. `^(farmer|warrior2)$`; every row is upgraded either way). Returns the
 * builder's `skinUpgrade` (undefined = the default table).
 */
/** The builder's `authored` lookup: the pipeline's authored models unless the model upgrade is off. */
function authoredFilter(opt: {
    modelUpgrade?: boolean;
    authoredModels?: readonly AuthoredModel[];
}): ((name: string) => AuthoredModel | null) | undefined {
    if (opt.modelUpgrade === false || !opt.authoredModels?.length) return undefined;
    const byName = authoredIndex(opt.authoredModels);
    return (name) => {
        const key = name.trim().toLowerCase();
        return key === 'drevil(h)' ? null : (byName.get(key) ?? null);
    };
}

function modelUpgradeFilter(opt: {
    modelUpgrade?: boolean;
}): ((name: string) => ReturnType<typeof skinUpgradeFor>) | undefined {
    if (opt.modelUpgrade === false) return () => null;
    if (opt.modelUpgrade === true) return undefined;
    const v = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.[
        'DRAKAN_MODEL_UPGRADE'
    ]?.trim();
    if (!v || /^(on|1|true|yes)$/i.test(v)) return undefined;
    if (/^(off|0|false|no)$/i.test(v)) return () => null;
    let re: RegExp;
    try {
        re = new RegExp(v, 'i');
    } catch {
        throw new Error('DRAKAN_MODEL_UPGRADE must be on, off or a regular expression of PC model names.');
    }
    return (name) => skinUpgradeFor(name, undefined, re.test(name.trim()));
}

/**
 * New clips for disc creatures that scenes drive (the scene Wartoks): fresh ids past the ADB's own and past the converted
 * creature clips shipped to it (`floor`), as `new/<stem>.ADB/` entries plus the ADB header override (clip count, highest id + 1;
 * an override already written for the same ADB by the converted clips is extended, not replaced).
 */
function discClipWriter(adbOf: (stem: string) => SrscReader | undefined) {
    const next = new Map<string, number>();
    const entries = new Map<string, { id: number; info: Uint8Array; data: Uint8Array }[]>();
    return {
        /** One past the highest id handed out (0 before the first). */
        top(): number {
            let t = 0;
            for (const v of next.values()) t = Math.max(t, v);
            return t;
        },
        put(stem: string, floor: number, anim: Parameters<typeof writePs2Anim>[0]): number {
            const adb = adbOf(stem);
            const id =
                next.get(stem) ??
                Math.max(
                    floor,
                    (adb?.entries ?? []).reduce((m, e) => (e.type === 0x0501 ? Math.max(m, e.id) : m), 0) + 1,
                );
            next.set(stem, id + 1);
            const w = writePs2Anim(anim);
            const list = entries.get(stem) ?? entries.set(stem, []).get(stem)!;
            list.push({ id, info: w.info, data: w.data });
            return id;
        },
        async files(into: Record<string, Uint8Array>): Promise<void> {
            for (const [stem, list] of entries) {
                const adb = adbOf(stem);
                if (!adb || !list.length) continue;
                for (const e of list) {
                    into[`new/${stem}.ADB/0501_${e.id}_0.bin`] = e.info;
                    into[`new/${stem}.ADB/0502_${e.id}_0.bin`] = e.data;
                }
                const hc = adb.entries.find((e) => e.type === 0x0500);
                if (!hc) continue;
                const key = `overrides/${stem}.ADB/0500_${hc.id}_${hc.sub}.bin`;
                const c = (into[key] ?? (await adb.readRaw(hc))).slice();
                const dv = new DataView(c.buffer);
                dv.setUint16(0, dv.getUint16(0, true) + list.length, true);
                dv.setUint16(4, Math.max(dv.getUint16(4, true), Math.max(...list.map((e) => e.id)) + 1), true);
                into[key] = c;
            }
        },
    };
}
