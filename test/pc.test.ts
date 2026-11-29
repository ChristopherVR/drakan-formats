// Synthetic Order of the Flame fixtures only; no game bytes.
import { zlibSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { ps2CellFlags } from '../src/ootfterrain.ts';
import {
    SrscReader,
    TEX_HOLE,
    TEX_INVISIBLE,
    ps2TerrainBlock,
    buildOdbIndex,
    convertPcLevel,
    loadPcLevel,
    matchClass,
    parseObjectList,
    parsePcClassRecord,
    parsePcObjectList,
    parsePs2Terrain,
    pcDependencyKey,
    WATER_HOLE_DEPTH,
    WATER_HOLE_SINK,
    WATER_SEAM_SINK,
    cropWaterLayer,
    hasWaterTriangle,
    inertWaterLayer,
    joinWartokBridgeWater,
    splitSteppedWater,
    ps2BlobFor,
    readPs2Blob,
    waterHoleHeights,
    linkFarWater,
    splitPs2Terrain,
    ps2ClassTables,
    ps2VertexMask,
    ps2TriangleBits,
    ps2CellRef,
    layerHeightAt,
    CELL_SIZE,
    resolvePcPath,
    signedDegrees,
    writeObjectList,
    writePs2Terrain,
    writeSrsc,
    type LvlHeader,
    type PcFileSource,
    type TerrainLayer,
} from '../src/index.ts';

class W {
    b: number[] = [];
    u16(n: number): this {
        this.b.push(n & 255, (n >> 8) & 255);
        return this;
    }
    u32(n: number): this {
        this.b.push(n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255);
        return this;
    }
    f32(n: number): this {
        const d = new DataView(new ArrayBuffer(4));
        d.setFloat32(0, n, true);
        for (let i = 0; i < 4; i++) this.b.push(d.getUint8(i));
        return this;
    }
    str(s: string): this {
        const n = s.length + 1;
        this.u16(n + (n % 2));
        for (const c of s) this.b.push(c.charCodeAt(0));
        this.b.push(0);
        if (n % 2) this.b.push(0);
        return this;
    }
    bytes(): Uint8Array {
        return Uint8Array.from(this.b);
    }
}

type Spec = { type: number; id: number; sub: number; data: Uint8Array };

/** PC container: `SRSC, u16 0x0100, u32 indexOffset, u16 count`, data, index. */
function buildPcSrsc(specs: Spec[]): Uint8Array {
    const body: number[] = [];
    const offs: number[] = [];
    let pos = 12;
    for (const s of specs) {
        offs.push(pos);
        body.push(...s.data);
        pos += s.data.length;
    }
    const w = new W();
    w.b.push(0x53, 0x52, 0x53, 0x43);
    w.u16(0x0100).u32(pos).u16(specs.length);
    w.b.push(...body);
    specs.forEach((s, i) => w.u16(s.type).u16(s.id).u16(s.sub).u32(offs[i]!).u32(s.data.length));
    return w.bytes();
}

/** PS2 container (16-byte header). */
function buildPs2Srsc(specs: Spec[]): Uint8Array {
    const body: number[] = [];
    const offs: number[] = [];
    let pos = 16;
    for (const s of specs) {
        offs.push(pos);
        body.push(...s.data);
        pos += s.data.length;
    }
    const w = new W();
    w.b.push(0x53, 0x52, 0x53, 0x43);
    w.u16(0x0101).u32(pos).u32(specs.length).u16(0);
    w.b.push(...body);
    specs.forEach((s, i) => w.u16(s.type).u16(s.id).u16(s.sub).u32(offs[i]!).u32(s.data.length));
    return w.bytes();
}

interface PcObj {
    id: number;
    cls: number;
    db: number;
    pos: [number, number, number];
    flags?: number;
    links?: number[];
    rot?: [number, number, number];
    scale?: [number, number, number];
    params?: { index: number; type: number; name: string; dword: number }[];
    extra?: number[];
}

function pcObject(o: PcObj, w: W): void {
    w.u32(o.id).u16(o.cls).u16(o.db).u32(0);
    o.pos.forEach((v) => w.f32(v));
    w.u32(o.flags ?? 0).u16(1);
    w.u16((o.links ?? []).length);
    (o.links ?? []).forEach((l) => w.u16(l));
    (o.rot ?? [0, 0, 0]).forEach((r) => w.u16(r));
    if (o.scale) o.scale.forEach((v) => w.f32(v));
    const p = o.params ?? [];
    const data = [...p.map((x) => x.dword), ...(o.extra ?? [])];
    w.u32(data.length).u32(p.length);
    data.forEach((d) => w.u32(d));
    p.forEach((x) => w.u16(x.index));
    p.forEach((x) => w.u32(x.type).str(x.name));
}

function pcClass(
    name: string,
    group: number,
    model: [number, number],
    rfl: number,
    fields: [number, string, number][],
): Uint8Array {
    const w = new W().str(name).u16(group).u16(model[0]).u16(model[1]).u16(rfl).u16(0);
    w.u32(fields.length).u32(fields.length);
    fields.forEach((f) => w.u32(f[2]));
    fields.forEach((f) => w.u32(f[0]).str(f[1]));
    return w.bytes();
}

function pcTerrain(w: number, h: number, name: string): Uint8Array {
    const t = new W().u32(1);
    t.u32(7).u32(w).u32(h).u32(0).u32(4).u32(6).f32(1000).str(name);
    t.u32(0).f32(0).f32(0).u32(0x00ff80).u32(0x202020).u32(0).u32(0);
    t.u32(1);
    const nv = (w + 1) * (h + 1);
    const blk = new W();
    for (let v = 0; v < nv; v++) {
        blk.b.push(0, 1);
        blk.u16(0x8000 + v);
    }
    for (let c = 0; c < w * h; c++) {
        blk.u16(c & 1)
            .u32(0x00030005)
            .u32(0x00030005);
        for (let k = 0; k < 8; k++) blk.u16(k * 100);
    }
    const z = zlibSync(blk.bytes());
    t.u32(z.length);
    t.b.push(...z);
    return t.bytes();
}

describe('PC SRSC container', () => {
    it('reads the 12-byte header and rewrites it byte for byte', async () => {
        const f = buildPcSrsc([
            { type: 5, id: 1, sub: 0, data: Uint8Array.of(1, 2, 3, 4) },
            { type: 6, id: 2, sub: 1, data: Uint8Array.of(9, 9) },
        ]);
        const r = await SrscReader.fromBytes(f);
        expect(r.platform).toBe('pc');
        expect(r.entries.map((e) => e.type)).toEqual([5, 6]);
        expect([...(await r.readRaw(r.entries[1]!))]).toEqual([9, 9]);
        expect(await writeSrsc(r)).toEqual(f);
        const changed = await writeSrsc(r, new Map([[0, Uint8Array.of(7, 7, 7)]]));
        const r2 = await SrscReader.fromBytes(changed);
        expect(r2.platform).toBe('pc');
        expect([...(await r2.readRaw(r2.entries[0]!))]).toEqual([7, 7, 7]);
    });

    it('still reads the PS2 header', async () => {
        const r = await SrscReader.fromBytes(buildPs2Srsc([{ type: 1, id: 2, sub: 3, data: Uint8Array.of(1) }]));
        expect(r.platform).toBe('ps2');
        expect(r.entries[0]).toMatchObject({ type: 1, id: 2, sub: 3, size: 1 });
    });
});

describe('PC object list', () => {
    it('parses links, unsigned rotations, scale and parameters', () => {
        const w = new W().u16(2);
        pcObject(
            { id: 10, cls: 5, db: 2, pos: [1, 2, 3], flags: 0x101, links: [1, 7], rot: [270, 90, 0], scale: [1, 2, 3] },
            w,
        );
        pcObject(
            {
                id: 11,
                cls: 6,
                db: 2,
                pos: [4, 5, 6],
                params: [{ index: 3, type: 2, name: 'Speed', dword: 0x40000000 }],
            },
            w,
        );
        const list = parsePcObjectList(w.bytes());
        expect(list.objects).toHaveLength(2);
        const a = list.objects[0]!;
        // a PC link is the position of the target in the table (id 11 sits at position 1); position 7 is past the end and is dropped
        expect(a.links).toEqual([11]);
        expect(list.warnings.some((x) => /link 7/.test(x))).toBe(true);
        expect(a.rot).toEqual([270, 90, 0]);
        expect(a.scale).toEqual([1, 2, 3]);
        expect(list.objects[1]!.params[0]).toMatchObject({ name: 'Speed', fieldIndex: 3, type: 2 });
    });
    it('rejects trailing bytes', () => {
        const w = new W().u16(1);
        pcObject({ id: 1, cls: 1, db: 1, pos: [0, 0, 0] }, w);
        w.b.push(0);
        expect(() => parsePcObjectList(w.bytes())).toThrow();
    });
    it('folds angles into -180..180', () => {
        expect([signedDegrees(0), signedDegrees(180), signedDegrees(181), signedDegrees(359)]).toEqual([
            0, 180, -179, -1,
        ]);
    });
});

describe('PC class records', () => {
    it('parses name, model, engine class, defaults and field definitions', () => {
        const rec = pcClass('Torch', 4, [7, 1], 33, [
            [2, 'Speed', 0x3f800000],
            [1, 'Hits', 3],
        ]);
        const c = parsePcClassRecord({ id: 9, sub: 4 }, rec)!;
        expect(c).toMatchObject({ id: 9, name: 'Torch', group: 4, model: { id: 7, db: 1 }, rflClass: 33 });
        expect(c.fields!.map((f) => f.name)).toEqual(['Speed', 'Hits']);
        expect(c.data).toEqual([0x3f800000, 3]);
    });
    it('returns null for a truncated record', () => {
        expect(parsePcClassRecord({ id: 1, sub: 0 }, pcClass('X', 0, [0, 0], 1, []).subarray(0, 8))).toBeNull();
    });
});

describe('paths', () => {
    it('resolves dependency paths against the level folder', () => {
        expect(resolvePcPath('Multiplayer/Ground/Relic', '..\\..\\..\\Common\\FX\\FX')).toBe('Common/FX/FX');
        expect(pcDependencyKey('..\\..\\Common\\NPC\\NPCs')).toBe('npcs');
    });
});

// ---- conversion

/** PS2 class record without a model: name, 22 header bytes (engine class at +16), field/dword counts, defaults. */
function ps2ClassRecord(name: string, rfl: number, fields: [number, string, number][]): Uint8Array {
    const head = new Uint8Array(22);
    const dv = new DataView(head.buffer);
    dv.setUint16(16, rfl, true);
    dv.setUint16(18, 1, true);
    const body = new W();
    body.b.push(...head);
    body.u32(fields.length).u32(fields.length);
    fields.forEach((f) => body.u32(f[2]));
    return Uint8Array.from([...new W().str(name).bytes(), ...body.bytes()]);
}

async function ps2Odb(
    classes: { id: number; name: string; rfl: number; fields: [number, string, number][] }[],
): Promise<SrscReader> {
    const specs: Spec[] = classes.map((c) => ({
        type: 0x0102,
        id: c.id,
        sub: 1,
        data: ps2ClassRecord(c.name, c.rfl, c.fields),
    }));
    const lists = new W();
    for (const c of classes) {
        lists.u32(c.fields.length);
        c.fields.forEach((f) => lists.u32(f[0]).str(f[1]));
    }
    specs.push({ type: 0x0103, id: 0, sub: 0, data: zlibSync(lists.bytes()) });
    return SrscReader.fromBytes(buildPs2Srsc(specs));
}

function templateHeader(): LvlHeader {
    const str = (s: string) => ({ raw: new W().str(s).bytes().subarray(2), text: s });
    return {
        name: str('Template'),
        maxWidth: 256,
        maxHeight: 256,
        dependencies: [{ dbIndex: 1, zero: 0, path: str('..\\..\\Common\\Stuff\\Stuff') }],
        trailer: new Uint8Array(),
    };
}

async function fixture(ps2Extra: [number, string, number][] = []) {
    const objects = (() => {
        const w = new W().u16(4);
        pcObject(
            {
                id: 1,
                cls: 1,
                db: 1,
                pos: [100, 200, 300],
                links: [2, 3],
                rot: [270, 0, 0],
                params: [
                    { index: 0, type: 2, name: 'Speed', dword: 0x40000000 },
                    { index: 1, type: 0x0a, name: 'Tag', dword: (2 << 16) | 4 },
                    { index: 2, type: 5, name: 'Sound', dword: 0x00010004 },
                    { index: 3, type: 1, name: 'Gone', dword: 9 },
                ],
                extra: [0x00676162, 0],
            },
            w,
        );
        pcObject({ id: 2, cls: 1, db: 1, pos: [0, 0, 0] }, w);
        pcObject({ id: 3, cls: 2, db: 1, pos: [0, 0, 0] }, w); // class with no PS2 counterpart
        pcObject({ id: 2, cls: 1, db: 1, pos: [5, 5, 5] }, w); // duplicate id
        return w.bytes();
    })();
    const lvlBytes = buildPcSrsc([
        {
            type: 0,
            id: 0,
            sub: 0,
            data: new W()
                .str('<0x0123> Test Level')
                .u32(64)
                .u32(64)
                .u32(1)
                .u16(1)
                .u16(0)
                .str('..\\Common\\Stuff\\Stuff')
                .bytes(),
        },
        { type: 1, id: 0, sub: 0, data: pcTerrain(3, 2, 'layer 1') },
        { type: 0x20, id: 0, sub: 0, data: objects },
    ]);
    const odbBytes = buildPcSrsc([
        {
            type: 0x102,
            id: 1,
            sub: 1,
            data: pcClass('Lamp', 1, [0, 0], 40, [
                [2, 'Speed', 0x3f800000],
                [0x0a, 'Tag', 0],
                [5, 'Sound', 0],
                [1, 'Gone', 0],
            ]),
        },
        { type: 0x102, id: 2, sub: 1, data: pcClass('OnlyPc', 1, [0, 0], 41, []) },
    ]);
    const files = new Map<string, Uint8Array>([
        ['pack/test/test.lvl', lvlBytes],
        ['pack/common/stuff/stuff.odb', odbBytes],
    ]);
    const src: PcFileSource = {
        read: async (p) => files.get(p.toLowerCase()) ?? null,
        list: async () => [...files.keys()],
    };
    const pc = await loadPcLevel(src, 'pack/test/test.lvl');
    const odb = await ps2Odb([
        {
            id: 77,
            name: 'lamp',
            rfl: 40,
            fields: [[2, 'speed', 0x3f800000], [0x0a, 'Tag', 0], [5, 'Sound', 0], ...ps2Extra],
        },
    ]);
    const h = templateHeader();
    const classes = ps2ClassTables(h, await buildOdbIndex(new Map([['STUFF', odb]])));
    return { pc, h, classes };
}

describe('PC -> PS2 conversion', () => {
    it('loads a PC level with its class tables', async () => {
        const { pc } = await fixture();
        expect(pc.header.name.text).toContain('Test Level');
        expect(pc.list.objects).toHaveLength(4);
        expect(pc.terrain).toHaveLength(1);
        expect(pc.classes.get(1)!.get(1)!.name).toBe('Lamp');
        expect(pc.warnings.some((w) => w.includes('duplicate'))).toBe(true);
    });

    it('matches classes by name regardless of case', async () => {
        const { pc, classes } = await fixture();
        const t = matchClass(pc.classes.get(1)!.get(1)!, classes)!;
        expect(t).toMatchObject({ dbIndex: 1, classId: 77 });
        expect(matchClass(pc.classes.get(1)!.get(2)!, classes)).toBeNull();
    });

    it('converts objects, params, links and terrain to a readable PS2 layout', async () => {
        const { pc, h, classes } = await fixture();
        const r = convertPcLevel(pc, {
            template: { header: h, classes },
            textureFallback: 0x00090042,
            name: 'OotF Test',
        });
        const R = r.report;
        expect(R.objectsIn).toBe(4);
        expect(R.objectsOut).toBe(3);
        expect(R.unmappedClasses.get('OnlyPc')).toBe(1);
        expect(R.idsRenumbered).toBe(1);
        expect(R.zeroedResourceParams).toBe(1);
        expect(R.droppedParams.get('Gone')).toBe(1);
        expect(r.header.name.text).toBe('OotF Test');
        expect(r.header.maxWidth).toBe(64);

        const back = parseObjectList(writeObjectList(r.objects));
        const first = back.objects.find((o) => o.pos[0] === 100)!;
        expect(first.classId).toBe(77);
        expect(first.rot).toEqual([270, 0, 0]);
        expect(first.links).toEqual([2]); // id 3 was dropped
        expect(first.params.map((p) => p.name).sort()).toEqual(['Sound', 'Tag', 'speed']);
        const ids = back.objects.map((o) => o.id);
        expect(ids).toEqual([...ids].sort((a, b) => a - b));

        const L = r.terrain[0]!;
        expect(L.source).toBe('ps2');
        expect(R.cellsFallback).toBe(6);
        expect([...L.cellTexLeft]).toEqual(new Array(6).fill(0x00090042));
        expect([...L.vertexMask]).toEqual([...ps2VertexMask(3, 2)]);
    });

    it('counts a class left out on purpose apart from the real gaps, with its note', async () => {
        const { pc, h, classes } = await fixture();
        const r = convertPcLevel(pc, {
            template: { header: h, classes },
            textureFallback: 0x00090042,
            omitClass: (db, id) => (db === 1 && id === 2 ? 'a PC-only switch; the level keeps one sky' : null),
        });
        const R = r.report;
        expect(R.objectsOut).toBe(3);
        expect(R.unmappedClasses.size).toBe(0);
        expect(R.omittedClasses?.get('OnlyPc')).toEqual({
            objects: 1,
            note: 'a PC-only switch; the level keeps one sky',
        });
        expect(R.warnings).toContain(
            'kept out on purpose: "OnlyPc" (1 object): a PC-only switch; the level keeps one sky',
        );
        expect(R.warnings.some((w) => w.startsWith('no PS2 class for'))).toBe(false);
        // links to the kept-out object vanish like links to any object that is not converted
        expect(R.linksDropped).toBe(1);
    });

    it('carries a parameter that the PS2 class names differently through the alias hook', async () => {
        const { pc, h, classes } = await fixture([[1, 'Gone Slot 0', 0]]);
        const seen: string[] = [];
        const r = convertPcLevel(pc, {
            template: { header: h, classes },
            textureFallback: 0x00090042,
            paramAlias: (cls, name, slot) => {
                seen.push(`${cls.name}.${name}`);
                return name === 'Gone' ? `Gone Slot ${slot()}` : undefined;
            },
        });
        expect(seen).toEqual(['Lamp.Gone']);
        expect(r.report.droppedParams.has('Gone')).toBe(false);
        const first = parseObjectList(writeObjectList(r.objects)).objects.find((o) => o.pos[0] === 100)!;
        const gone = first.params.find((p) => p.name === 'Gone Slot 0')!;
        expect(gone).toMatchObject({ fieldIndex: 3, type: 1 });
    });

    it('preserves unsigned native rotation words above 180 degrees on every axis', async () => {
        const { pc, h, classes } = await fixture();
        for (const angle of [181, 270, 359]) {
            for (const axis of [0, 1, 2]) {
                const rot: [number, number, number] = [0, 0, 0];
                rot[axis] = angle;
                const w = new W().u16(1);
                pcObject({ id: 1, cls: 1, db: 1, pos: [0, 0, 0], rot }, w);
                const source = { ...pc, list: parsePcObjectList(w.bytes()) };
                const converted = convertPcLevel(source, {
                    template: { header: h, classes },
                    textureFallback: 0x00090042,
                });
                const payload = writeObjectList(converted.objects);
                // One 8-byte table entry follows the count; the fixed no-link body puts rotations at 38.
                // The native loader reads these words unsigned, not through our signed editor parser.
                const dv = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
                expect([38, 40, 42].map((offset) => dv.getUint16(offset, true))).toEqual(rot);
                expect(parseObjectList(payload).objects[0]!.rot).toEqual(rot);
            }
        }
    });

    it('serializes hole-aware adjacency without removing invisible collision cells', async () => {
        const { pc, h, classes } = await fixture();
        const terrain = pc.terrain[0]!;
        terrain.cellTexLeft[1] = terrain.cellTexRight[1] = TEX_HOLE;
        terrain.cellTexLeft[2] = terrain.cellTexRight[2] = TEX_INVISIBLE;
        const converted = convertPcLevel(pc, { template: { header: h, classes }, textureFallback: 0x00090042 });
        const layer = converted.terrain[0]!;
        const expected = [8, 4, 8, 4, 10, 13, 14, 5, 2, 3, 3, 1];
        expect([...layer.vertexMask]).toEqual(expected);
        const block = ps2TerrainBlock(layer);
        const dv = new DataView(block.buffer, block.byteOffset, block.byteLength);
        expect(expected.map((_, i) => dv.getUint16(i * 6 + 2, true))).toEqual(expected);
        // The hole's four quadrant bits are clear; the next invisible cell retains its collision adjacency.
        for (const [vertex, bit] of [
            [1, 8],
            [2, 4],
            [5, 2],
            [6, 1],
        ] as const) {
            expect(dv.getUint16(vertex * 6 + 2, true) & bit).toBe(0);
        }
        const payload = writePs2Terrain([layer], () => new Uint8Array(16));
        const native = await SrscReader.fromBytes(buildPs2Srsc([{ type: 1, id: 0, sub: 0, data: payload }]));
        const serialized = parsePs2Terrain(await native.readRaw(native.entries[0]!))[0]!;
        expect([...serialized.vertexMask]).toEqual(expected);
        expect([...serialized.cellTexLeft].slice(1, 3)).toEqual([TEX_HOLE, TEX_INVISIBLE]);
    });

    it('writes native triangle collision flags for holes while retaining invisible floors', async () => {
        const { pc, h, classes } = await fixture();
        const terrain = pc.terrain[0]!;
        terrain.cellTexLeft[1] = terrain.cellTexRight[1] = TEX_HOLE;
        terrain.cellTexLeft[2] = terrain.cellTexRight[2] = TEX_INVISIBLE;
        terrain.cellFlags[0] = 0xcd;
        terrain.cellFlags[1] = 1;
        terrain.cellFlags[2] = 0xc1;
        const converted = convertPcLevel(pc, { template: { header: h, classes }, textureFallback: 0x00090042 });
        const layer = converted.terrain[0]!;
        // Direct conversion (also used with terrainShading:false) must already have native collision semantics.
        // Invisible cells get the disc's 0x30 (which keeps collision); PC bits 0x10..0x80 are dropped.
        expect([...layer.cellFlags].slice(0, 3)).toEqual([0x0d, 0xc1, 0x31]);
        expect([...terrain.cellFlags].slice(0, 3)).toEqual([0xcd, 1, 0xc1]); // source untouched
        const direct = parsePs2Terrain(writePs2Terrain([layer], () => new Uint8Array(16)))[0]!;
        expect([...direct.cellFlags].slice(0, 3)).toEqual([0x0d, 0xc1, 0x31]);
        layer.cellFlags = ps2CellFlags(layer, 0x0d);
        const payload = writePs2Terrain([layer], () => new Uint8Array(16));
        const native = await SrscReader.fromBytes(buildPs2Srsc([{ type: 1, id: 0, sub: 0, data: payload }]));
        const serialized = parsePs2Terrain(await native.readRaw(native.entries[0]!))[0]!;
        expect([...serialized.cellFlags].slice(0, 3)).toEqual([0xff0d, 0xffc1, 0xff31]);
        // PAL collision tests gate the two triangles independently on 0x40 and 0x80, not the texture ref.
        expect(serialized.cellFlags[1]! & 0xc0).toBe(0xc0);
        expect(serialized.cellFlags[2]! & 0xc0).toBe(0);
        expect([...ps2CellFlags(layer, 0)].slice(0, 3)).toEqual([0xff00, 0xffc0, 0xff30]);
    });

    it('keeps the drawn triangle of a cell with one hole triangle and removes only the other one', async () => {
        const { pc, h, classes } = await fixture();
        const L = pc.terrain[0]!;
        const T = L.cellTexLeft[0]!;
        // cell 0: hole | texture, 1: texture | hole, 2: invisible | texture, 3: texture | invisible, 4: hole | invisible
        const pairs: [number, number][] = [
            [TEX_HOLE, T],
            [T, TEX_HOLE],
            [TEX_INVISIBLE, T],
            [T, TEX_INVISIBLE],
            [TEX_HOLE, TEX_INVISIBLE],
        ];
        pairs.forEach(([l, r], c) => {
            L.cellTexLeft[c] = l;
            L.cellTexRight[c] = r;
            L.cellFlags[c] = c === 1 ? 1 : 0; // cell 1 has the other diagonal
        });
        const conv = convertPcLevel(pc, { template: { header: h, classes }, textureFallback: 0x00090042 }).terrain[0]!;
        const mapped = conv.cellTexLeft[5]!; // an untouched textured cell: what T maps to
        expect([...conv.cellTexLeft].slice(0, 5)).toEqual([mapped, mapped, mapped, mapped, TEX_INVISIBLE]);
        expect([...conv.cellFlags].slice(0, 5)).toEqual([0x40, 0x81, 0x10, 0x20, 0x60]);
        // The terrain shading pass keeps the triangle bits; whole holes and invisible cells as before.
        expect([...ps2CellFlags(conv, 0x0d)].slice(0, 5)).toEqual([0xff40, 0xff81, 0xff10, 0xff20, 0xff70]);
        // Collision follows the PC: the hole triangle has none, the drawn one keeps it (both diagonals).
        const back = parsePs2Terrain(writePs2Terrain([{ ...conv, cellFlags: ps2CellFlags(conv) }], ps2BlobFor))[0]!;
        const { originX, originZ, heights } = back;
        const y = (cx: number, fx: number, fz: number) =>
            layerHeightAt(back, (originX + cx + fx) * CELL_SIZE, (originZ + fz) * CELL_SIZE);
        // diagonal b-c (bit 0 clear): the left (first) triangle is a-b-c, near the top-left corner.
        expect(y(0, 0.2, 0.2)).toBeNaN();
        expect(y(0, 0.8, 0.8)).not.toBeNaN();
        // diagonal a-d (bit 0 set): the right (second) triangle is a-d-b, above the diagonal.
        expect(y(1, 0.8, 0.2)).toBeNaN();
        expect(y(1, 0.2, 0.8)).not.toBeNaN();
        expect(heights.length).toBe(L.heights.length);
        // The textured half draws: the cell is in the chunk draw data and counts as solid for the adjacency mask.
        expect(conv.vertexMask[0]! & 8).toBe(8);
        expect(ps2TriangleBits(TEX_HOLE, TEX_HOLE)).toBe(0xc0);
        expect(ps2TriangleBits(TEX_INVISIBLE, TEX_INVISIBLE)).toBe(0x30);
        expect(ps2TriangleBits(T, T)).toBe(0);
        expect(ps2CellRef(TEX_HOLE, TEX_HOLE)).toBe(TEX_HOLE);
        expect(ps2CellRef(TEX_INVISIBLE, TEX_HOLE)).toBe(TEX_INVISIBLE);
        expect(ps2CellRef(TEX_HOLE, 7)).toBe(7);
        expect(ps2CellRef(5, 7)).toBe(5);
    });

    it('leaves water layers on whole-cell holes (the water pass draws every cell)', async () => {
        const { pc, h, classes } = await fixture();
        const floor = pc.terrain[0]!;
        const water = { ...floor, index: 1, id: 8, name: 'water', type: 2 };
        water.cellTexLeft = floor.cellTexLeft.slice();
        water.cellTexRight = floor.cellTexRight.slice();
        water.cellFlags = floor.cellFlags.slice();
        water.cellTexLeft[0] = TEX_HOLE;
        pc.terrain = [floor, water];
        const conv = convertPcLevel(pc, { template: { header: h, classes }, textureFallback: 0x00090042 }).terrain[1]!;
        expect(conv.cellTexLeft[0]).not.toBe(TEX_HOLE);
        expect(conv.cellFlags[0]! & 0xf0).toBe(0);
    });

    it('restores a rock triangle from a water layer to its matching shore tile', async () => {
        const { pc, h, classes } = await fixture();
        const floor = pc.terrain[0]!;
        const rock = floor.cellTexLeft[0]!;
        const sea = rock + 1;
        const water = {
            ...floor,
            index: 1,
            id: 8,
            type: 2,
            visible: [0, 1],
            heights: floor.heights.slice(),
            vertexFlags: new Uint16Array(floor.heights.length).fill(49),
            cellTexLeft: floor.cellTexLeft.map(() => sea),
            cellTexRight: floor.cellTexRight.map(() => sea),
            cellFlags: floor.cellFlags.slice(),
        };
        const viewer = { ...floor, index: 2, id: 9, type: 1, visible: [1] };
        floor.cellFlags[0] = water.cellFlags[0] = 0;
        floor.cellTexRight[0] = water.cellTexLeft[0] = TEX_HOLE;
        water.cellTexRight[0] = rock;
        const stride = water.width + 1;
        for (const vertex of [1, stride, stride + 1]) water.vertexFlags[vertex] = 0;
        pc.terrain = [floor, water, viewer];

        const converted = convertPcLevel(pc, {
            template: { header: h, classes },
            mapTexture: (ref) => ref,
            textureFallback: 0x00090042,
        }).terrain;
        expect(converted[0]!.cellFlags[0]! & 0xf0).toBe(0);
        expect(converted[0]!.cellTexLeft[0]).toBe(rock);
        expect(converted[1]!.cellTexLeft.every((ref) => ref === sea || ref === TEX_HOLE)).toBe(true);
        expect(converted[1]!.cellTexLeft).toContain(sea);
        expect(converted[2]!.visible).toContain(0);
        expect(floor.cellTexRight[0]).toBe(TEX_HOLE);
        expect(water.cellTexRight[0]).toBe(rock);
    });

    it('moves water vertex kinds into the PS2 water range and clears them on other layers', async () => {
        const { pc, h, classes } = await fixture();
        const floor = pc.terrain[0]!;
        floor.vertexFlags.fill(0);
        floor.vertexFlags[0] = 1;
        floor.vertexFlags[1] = 0x48; // a level colour on a floor: no PS2 counterpart
        const water = { ...floor, index: 1, id: 8, name: 'water', type: 2, vertexFlags: floor.vertexFlags.slice() };
        water.vertexFlags[1] = 49; // shallow water 60%
        water.vertexFlags[2] = 72; // first non-water kind (Alpha Color)
        water.vertexFlags[3] = 71; // last water kind (Underwater 8)
        pc.terrain = [floor, water];
        const r = convertPcLevel(pc, { template: { header: h, classes }, textureFallback: 0x00090042 });
        expect([...r.terrain[0]!.vertexFlags].every((v) => v === 0)).toBe(true);
        expect([...r.terrain[1]!.vertexFlags].slice(0, 5)).toEqual([0x41, 0x71, 0, 0x87, 0]);
        const payload = writePs2Terrain(r.terrain, ps2BlobFor);
        const parsed = parsePs2Terrain(payload);
        expect(parsed[1]!.type).toBe(2);
        expect([...parsed[1]!.vertexFlags].slice(0, 2)).toEqual([0x41, 0x71]);
        // Water layers carry no chunk draw data (the disc's empty form); the engine's water pass draws them.
        const blobs = splitPs2Terrain(payload).layers.map((s) => readPs2Blob(payload.subarray(s.defEnd, s.blobEnd)));
        expect(blobs.map((b) => b.empty)).toEqual([false, true]);
    });

    it('puts water hole vertices under the bank, hangs them down over a drop and leaves water triangles alone', () => {
        // 3 x 1 cells: water, hole, invisible. PC hole vertices are lifted to 5000 (up a bank) and 500.
        const L = {
            width: 3,
            height: 1,
            originX: 0,
            originZ: 0,
            heights: Float32Array.from([1000, 1000, 5000, 500, 1000, 1000, 5000, 500]),
            cellFlags: new Uint16Array(3),
            cellTexLeft: Uint32Array.from([7, TEX_HOLE, TEX_INVISIBLE]),
            cellTexRight: Uint32Array.from([7, TEX_HOLE, TEX_INVISIBLE]),
        };
        // a bank at 3000: never above the water it borders; a lower PC height is kept
        expect([...waterHoleHeights(L, undefined, () => 3000)]).toEqual([1000, 1000, 1000, 500, 1000, 1000, 1000, 500]);
        // a dip next to the water: under its ground
        expect(waterHoleHeights(L, undefined, () => 800)[2]).toBe(800 - WATER_HOLE_SINK);
        // a drop (the floor more than a cell's width down): the hole cell hangs down from the water's edge
        const deep = 1000 - WATER_HOLE_DEPTH;
        expect([...waterHoleHeights(L, undefined, () => -9000).slice(0, 4)]).toEqual([1000, 1000, deep, deep]);
        // no floor at all (a basin made of models): the water height
        expect([...waterHoleHeights(L).slice(0, 4)]).toEqual([1000, 1000, 1000, 500]);
        // another layer's water near that height (a seam inside one sea): just under it, before any floor rule
        const seam = waterHoleHeights(
            L,
            (x) => (x >= 2 * 2048 ? 1100 : NaN),
            () => -9000,
        );
        expect([...seam.slice(0, 4)]).toEqual([1000, 1000, 1100 - WATER_SEAM_SINK, 1100 - WATER_SEAM_SINK]);
        // water far above or below is another body: it does not count
        expect(
            waterHoleHeights(
                L,
                () => 9000,
                () => -9000,
            )[2],
        ).toBe(deep);
    });

    it('cuts a water layer down to the cells around its water', () => {
        const nc = 4 * 3;
        const tex = new Uint32Array(nc).fill(TEX_HOLE);
        tex[1 * 4 + 1] = 7; // one water cell at (1, 1); its right triangle only at (2, 1)
        const right = Uint32Array.from(tex);
        right[1 * 4 + 2] = 7;
        const L = {
            index: 3,
            id: 4,
            width: 4,
            height: 3,
            type: 2,
            originX: 10,
            originZ: 20,
            worldHeight: 0,
            name: 'pool',
            flags: 0,
            lightDirection: 0,
            lightAscension: 0,
            lightColor: 0,
            ambientColor: 0,
            lightDropoff: 0,
            visible: [3],
            heights: Float32Array.from({ length: 20 }, (_, i) => i),
            vertexFlags: new Uint16Array(20),
            vertexMask: new Uint8Array(20),
            cellFlags: Uint16Array.from({ length: nc }, (_, i) => i),
            cellTexLeft: tex,
            cellTexRight: right,
            cellUv: Uint16Array.from({ length: nc * 8 }, (_, i) => i),
            source: 'pc' as const,
        };
        const C = cropWaterLayer(L);
        expect([C.originX, C.originZ, C.width, C.height]).toEqual([11, 21, 2, 1]);
        expect([...C.heights]).toEqual([6, 7, 8, 11, 12, 13]);
        expect([...C.cellFlags]).toEqual([5, 6]);
        expect([...C.cellTexLeft]).toEqual([7, TEX_HOLE]);
        expect([...C.cellTexRight]).toEqual([7, 7]);
        expect([...C.cellUv.slice(8, 16)]).toEqual([48, 49, 50, 51, 52, 53, 54, 55]);
        expect(C.index).toBe(3);
        // a layer whose water fills it is returned as it is
        const full = { ...L, cellTexLeft: new Uint32Array(nc).fill(7) };
        expect(cropWaterLayer(full)).toBe(full);
    });

    it('counts each triangle of a shore cell on its own', () => {
        // One cell, water in the left triangle only (diagonal a-d: left = a b c). The right triangle's own corner d is lifted
        // up the bank on the PC; the converter draws the whole cell, so d goes under the edge.
        const L = {
            width: 1,
            height: 1,
            originX: 0,
            originZ: 0,
            heights: Float32Array.from([1000, 1000, 1000, 6000]),
            cellFlags: new Uint16Array(1),
            cellTexLeft: Uint32Array.from([7]),
            cellTexRight: Uint32Array.from([TEX_HOLE]),
        };
        const drop = (): number => -9000;
        expect([...waterHoleHeights(L, undefined, drop)]).toEqual([1000, 1000, 1000, 1000 - WATER_HOLE_DEPTH]);
        // over a bank it goes under the bank
        expect([...waterHoleHeights(L, undefined, () => 1500)]).toEqual([1000, 1000, 1000, 1000]);
        // with the other diagonal (left = c d a) the right triangle's own corner is b
        const B = { ...L, cellFlags: Uint16Array.from([1]), heights: Float32Array.from([1000, 6000, 1000, 1000]) };
        expect([...waterHoleHeights(B, undefined, drop)]).toEqual([1000, 1000 - WATER_HOLE_DEPTH, 1000, 1000]);
        // a layer with no water triangle keeps its heights (it becomes an inert floor instead)
        const none = { ...L, cellTexLeft: Uint32Array.from([TEX_HOLE]) };
        expect([...waterHoleHeights(none)]).toEqual([1000, 1000, 1000, 6000]);
    });

    it('turns a water layer with no visible triangle into an empty floor', () => {
        const base = {
            index: 0,
            id: 1,
            width: 2,
            height: 1,
            type: 2,
            originX: 0,
            originZ: 0,
            worldHeight: 0,
            name: 'invisible water',
            flags: 0,
            lightDirection: 0,
            lightAscension: 0,
            lightColor: 0,
            ambientColor: 0,
            lightDropoff: 0,
            visible: [0],
            heights: new Float32Array(6),
            vertexFlags: Uint16Array.from([1, 1, 1, 1, 1, 1]),
            vertexMask: new Uint8Array(6),
            cellFlags: Uint16Array.from([0x31, 0x30]),
            cellTexLeft: Uint32Array.from([TEX_INVISIBLE, TEX_HOLE]),
            cellTexRight: Uint32Array.from([TEX_INVISIBLE, TEX_HOLE]),
            cellUv: new Uint16Array(16),
            source: 'pc' as const,
        };
        expect(hasWaterTriangle(base)).toBe(false);
        expect(hasWaterTriangle({ ...base, cellTexRight: Uint32Array.from([TEX_INVISIBLE, 7]) })).toBe(true);
        const L = inertWaterLayer(base);
        expect(L.type).toBe(0);
        expect([...L.cellTexLeft]).toEqual([TEX_HOLE, TEX_HOLE]);
        expect([...L.cellFlags]).toEqual([0xc1, 0xc0]);
        expect([...L.vertexFlags]).toEqual([0, 0, 0, 0, 0, 0]);
        expect([...L.vertexMask]).toEqual([0, 0, 0, 0, 0, 0]);
    });

    it('joins the rope-bridge river without changing its painted cells or the layer indices', () => {
        const water = (index: number, id: number, originZ: number, width: number, height: number): TerrainLayer => {
            const vertices = (width + 1) * (height + 1);
            const cells = width * height;
            const texture = new Uint32Array(cells).fill(id);
            return {
                index,
                id,
                originZ,
                width,
                height,
                originX: 84,
                type: 2,
                name: '',
                worldHeight: 9000,
                flags: 0,
                lightDirection: 0,
                lightAscension: 0,
                lightColor: 0,
                ambientColor: 0,
                lightDropoff: 0,
                visible: [index],
                heights: new Float32Array(vertices).fill(10000),
                vertexFlags: new Uint16Array(vertices).fill(65),
                vertexMask: new Uint8Array(vertices),
                cellFlags: new Uint16Array(cells).fill(1),
                cellTexLeft: texture,
                cellTexRight: texture,
                cellUv: new Uint16Array(cells * 8).fill(id),
                source: 'ps2',
            };
        };
        const near = water(2, 316, 82, 5, 2);
        const far = water(1, 315, 84, 3, 4);
        const upstream = { ...water(0, 314, 88, 3, 1), visible: [0, 1, 2] };
        const fixed = joinWartokBridgeWater([upstream, far, near]);
        expect(fixed.map((layer) => layer.index)).toEqual([0, 1, 2]);
        expect(fixed[0]!.visible).toEqual([0, 2]);
        expect(fixed[1]!.type).toBe(0);
        expect([...fixed[1]!.cellTexLeft]).toEqual(new Array(12).fill(TEX_HOLE));
        const joined = fixed[2]!;
        expect([joined.width, joined.height]).toEqual([5, 6]);
        expect(joined.cellTexLeft.slice(5, 15)).toEqual(
            Uint32Array.of(316, 316, 316, 316, 316, 315, 315, 315, TEX_HOLE, TEX_HOLE),
        );
        expect(joined.cellUv[10 * 8]).toBe(315);
        expect(joined.heights.slice(12, 16)).toEqual(Float32Array.of(10000, 10000, 10000, 10000));
        expect(joined.vertexMask[13]).toBe(15);
        const differentHeights = { ...far, heights: new Float32Array(far.heights.length).fill(9000) };
        const differentRiver = [upstream, differentHeights, near];
        expect(joinWartokBridgeWater(differentRiver)).toBe(differentRiver);
    });

    it('splits stepped water into one flat layer per pool and links the new pools', () => {
        // A 6 x 1 cascade like Wartok layer 437: pool at 65000 (cell 0), fall (cell 1), pool at 49000 (cells 2, 3), fall
        // (cell 4), pool at 39000 (cell 5).
        const row = [65000, 65000, 49000, 49000, 49000, 39000, 39000];
        const cascade: TerrainLayer = {
            index: 1,
            id: 20,
            width: 6,
            height: 1,
            type: 2,
            originX: 29,
            originZ: 172,
            worldHeight: 65000,
            name: 'cascade',
            flags: 0,
            lightDirection: 0,
            lightAscension: 0,
            lightColor: 0,
            ambientColor: 0,
            lightDropoff: 0,
            visible: [1, 0],
            heights: Float32Array.from([...row, ...row]),
            vertexFlags: new Uint16Array(14).fill(65),
            vertexMask: new Uint8Array(14),
            cellFlags: new Uint16Array(6).fill(1),
            cellTexLeft: new Uint32Array(6).fill(7),
            cellTexRight: new Uint32Array(6).fill(7),
            cellUv: Uint16Array.from({ length: 48 }, (_, i) => i),
            source: 'ps2',
        };
        const floor: TerrainLayer = { ...cascade, index: 0, id: 30, type: 0, name: 'floor', visible: [0, 1] };
        const out = splitSteppedWater([floor, cascade]);
        expect(out.map((L) => L.index)).toEqual([0, 1, 2, 3]);
        const flat = (L: TerrainLayer): number[] => [...new Set(L.heights)];
        // the largest pool keeps the layer's index, id and list
        expect([out[1]!.originX, out[1]!.width, out[1]!.id]).toEqual([31, 2, 20]);
        expect(flat(out[1]!)).toEqual([49000]);
        expect([out[2]!.originX, out[2]!.width, out[2]!.id, ...flat(out[2]!)]).toEqual([29, 1, 31, 65000]);
        expect([out[3]!.originX, out[3]!.width, out[3]!.id, ...flat(out[3]!)]).toEqual([34, 1, 32, 39000]);
        expect([...out[3]!.cellUv.slice(0, 8)]).toEqual([40, 41, 42, 43, 44, 45, 46, 47]);
        // every list that names the cascade names its pools; a pool lists itself first
        expect(out[0]!.visible).toEqual([0, 1, 2, 3]);
        expect(out[1]!.visible).toEqual([1, 0, 2, 3]);
        expect(out[2]!.visible).toEqual([2, 1, 0, 3]);
        // water at one height (small shore differences included) is left as it is
        const pond = [
            floor,
            { ...cascade, heights: new Float32Array(14).fill(19000).map((h, i) => (i === 3 ? 19004 : h)) },
        ];
        expect(splitSteppedWater(pond)).toBe(pond);
    });

    it('writes terrain that the PS2 reader decodes (two layers)', async () => {
        const { pc, h, classes } = await fixture();
        const r = convertPcLevel(pc, { template: { header: h, classes }, textureFallback: 0x00090042 });
        const first = r.terrain[0]!;
        const second = { ...first, index: 1, id: 8, name: 'layer 2' };
        const payload = writePs2Terrain([first, second], () => new Uint8Array(16));
        const back = parsePs2Terrain(payload);
        expect(back).toHaveLength(2);
        expect(back[0]!.heights[5]).toBe(first.heights[5]);
        expect(back[1]!.name).toBe('layer 2');
        expect([...back[0]!.cellUv]).toEqual([...first.cellUv]);
    });
});

describe('linkFarWater', () => {
    const mk = (index: number, type: number, originX: number, visible: number[], h = 11000) =>
        ({
            index,
            type,
            originX,
            originZ: 0,
            width: 1,
            height: 1,
            visible,
            heights: new Float32Array(4).fill(h),
            cellTexLeft: new Uint32Array([5]),
        }) as never;
    it('links only sea-level water layers within reach, not rivers above the sea', () => {
        const layers = [
            mk(0, 0, 0, [0]),
            mk(1, 2, 20, [1]),
            mk(2, 2, 400, [2]),
            mk(3, 0, 25, [3, 1]),
            mk(4, 2, 30, [4], 19500),
            mk(5, 2, 40, [5]),
        ];
        const out = linkFarWater(layers, 96);
        expect(out[0]!.visible).toEqual([0, 1, 5]);
        expect(out[3]!.visible).toEqual([3, 1, 5]);
        expect(out[2]!.visible).toEqual([2]);
        expect(out[4]!.visible).toEqual([4, 1, 5]);
    });
});
