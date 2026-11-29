// Synthetic fixtures only; no game bytes.
import { describe, expect, it } from 'vitest';
import { SrscReader, convertPcLevel, decodeTxd, parsePs2Terrain, ps2BlobFor, writePs2Terrain } from '../src/index.ts';
import { writePs2Srsc } from '../src/ootfcontainer.ts';
import { buildPs2Txd, encodePs2Texture, setExactSink } from '../src/ootftex.ts';
import {
    PS2_LAVA_TEXTURE,
    PS2_SURDANA_WATER_TEXTURE,
    PS2_WATER_TEXTURE,
    TERRAIN_TEXTURE_SLOT,
    TerrainTextureBuilder,
    buildTerrainPoolTxd,
    cellTexelsOf,
    convertTerrainTextures,
    nativeWaterTextures,
    findSplatDbIndex,
    opaqueTextureCopy,
    cellGradient,
} from '../src/ootfterrain.ts';
import { planTerrainSlots } from '../src/terrainblob.ts';
import { CELL_FLAG_BACKSLASH, CELL_SIZE, TEX_HOLE, TEX_INVISIBLE, type TerrainLayer } from '../src/terrain.ts';
import type { PcFileSource, PcLevel } from '../src/pc.ts';

const u32 = (n: number): number[] => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
const u16 = (n: number): number[] => [n & 255, (n >> 8) & 255];

/** 24 bpp PC texture, one flat colour. */
function pcTex24(w: number, h: number, rgb: [number, number, number]): Uint8Array {
    const data: number[] = [];
    for (let i = 0; i < w * h; i++) data.push(...rgb);
    return Uint8Array.from([
        ...u32(w), ...u32(h), ...u32(w * 3), ...u16(24), ...u16(0), 0, 0, ...u32(0xffffffff),
        ...u32(0), ...u32(0), ...u32(0), 10, 0, ...u16(0), ...u32(0), ...u32(1), ...u32(0), ...u32(data.length),
        ...data,
    ]); // prettier-ignore
}

describe('terrain textures', () => {
    const pcTxd = writePs2Srsc([
        { type: 0x40, id: 5, sub: 0, data: pcTex24(32, 32, [200, 10, 10]) },
        { type: 0x40, id: 6, sub: 0, data: pcTex24(32, 32, [10, 200, 10]) },
        { type: 0x40, id: 7, sub: 0, data: pcTex24(32, 32, [12, 190, 12]) },
    ]);
    const src: PcFileSource = {
        read: async (p) => (p.toLowerCase() === 'lvl/lvl.txd' ? pcTxd : null),
        list: async () => [],
    };
    const pc = {
        path: 'Lvl/Lvl.lvl',
        header: { dependencies: [{ dbIndex: 24, path: { text: 'Lvl_splats' } }] },
        terrain: [
            {
                cellTexLeft: new Uint32Array([5, 6, 6, 0xffffffff, 0xffffffff, 0xfffffffe, 99]),
                cellTexRight: new Uint32Array([5, 6, 6, 7, 0xffffffff, 0xfffffffe, 99]),
            },
        ],
    } as unknown as PcLevel;
    const base = buildPs2Txd([
        { id: 3, body: encodePs2Texture({ width: 8, height: 8, rgba: new Uint8Array(256).fill(255) }).body },
    ]);

    it('appends converted textures to the target TXD under fresh ids', async () => {
        const t = await convertTerrainTextures(pc, src, base, 24, { minSize: 0 });
        expect(t.report.converted).toBe(3);
        expect(t.report.skipped.size).toBe(1); // id 99 does not exist
        const r = await SrscReader.fromBytes(t.txd);
        const ids = r.entries.filter((e) => e.type === 0x40).map((e) => e.id);
        expect(ids[0]).toBe(3);
        expect(new Set(ids).size).toBe(ids.length);
        const m5 = t.mapTexture((0 << 16) | 5, pc)!;
        expect(m5 >>> 16).toBe(24);
        expect(ids).toContain(m5 & 0xffff);
        const body = await r.readRaw(r.find(0x40, m5 & 0xffff)!);
        const img = decodeTxd(body);
        expect(img.bpp).toBe(8);
        expect(img.width).toBe(32);
        expect(Array.from(img.rgba.subarray(0, 3))).toEqual([200, 10, 10]);
        // material: a PROCTEES class that tiles once per cell like the PC ("Patchy Snow"), not 45 "Blue Snow" (2 x 2 cells)
        expect(new DataView(body.buffer, body.byteOffset, body.byteLength).getUint32(40, true)).toBe(
            TERRAIN_TEXTURE_SLOT,
        );
        expect(TERRAIN_TEXTURE_SLOT).toBe(55);
        expect(t.mapTexture(99, pc)).toBeNull();
        expect(t.mapTexture(0xffffffff, pc)).toBeNull();
    });

    it('bounds detailed terrain memory while retaining dimensions and an explicit truecolor override', async () => {
        const pixels = pcTex24(32, 32, [0, 0, 0]);
        for (let i = 0; i < 1024; i++) {
            pixels[54 + i * 3] = (i % 32) * 8;
            pixels[55 + i * 3] = Math.floor(i / 32) * 8;
            pixels[56 + i * 3] = (i * 17) % 256;
        }
        const rich = writePs2Srsc([{ type: 0x40, id: 5, sub: 0, data: pixels }]);
        const richSource: PcFileSource = { read: async () => rich, list: async () => [] };
        const indexed = await convertTerrainTextures(pc, richSource, base, 24, { minSize: 0 });
        const indexedReader = await SrscReader.fromBytes(indexed.txd);
        const body = await indexedReader.readRaw(indexedReader.find(0x40, indexed.mapTexture(5, pc)! & 0xffff)!);
        expect(decodeTxd(body).bpp).toBe(8);
        expect(decodeTxd(body).width).toBe(32);
        expect(body.length).toBeLessThan(32 * 32 * 4);
        const t = await convertTerrainTextures(pc, richSource, base, 24, {
            minSize: 0,
            texture: { mode: 'truecolor', maxTruecolorPixels: Infinity },
        });
        const r = await SrscReader.fromBytes(t.txd);
        const ref = t.mapTexture(5, pc)!;
        const img = decodeTxd(await r.readRaw(r.find(0x40, ref & 0xffff)!));
        expect(img.bpp).toBe(32);
        expect(img.width).toBe(32);
        expect(Array.from(img.rgba.subarray(0, 3))).toEqual([0, 248, 224]);
    });

    it('reduces to the most used textures by nearest colour', async () => {
        const t = await convertTerrainTextures(pc, src, base, 24, { maxTextures: 2 });
        expect(t.report.converted).toBe(2);
        expect(t.report.reduced).toBe(1);
        // 7 is nearly 6's colour, so it takes 6's texture
        expect(t.mapTexture(7, pc)).toBe(t.mapTexture(6, pc));
    });

    it('draws mapped textures with a Drakan 2 ground entry of the base TXD instead of converting them', async () => {
        const b = await TerrainTextureBuilder.create(src, base, 24, {
            minSize: 0,
            native: new Map([
                ['lvl/lvl#6', 3],
                ['lvl/lvl#7', 3],
                ['lvl/lvl#5', 4], // not in the base TXD: converted as before
            ]),
        });
        const map = await b.addLevel(pc);
        expect(map(6, pc)).toBe(((24 << 16) | 3) >>> 0);
        expect(map(7, pc)).toBe(map(6, pc));
        expect(map(5, pc)! & 0xffff).not.toBe(4);
        expect(b.report.converted).toBe(1);
        expect(b.report.nativeCells).toBe(3);
        // the far textures take a Drakan 2 entry's own picture, shrunk like a converted tile
        expect(b.texelsOfRef(map(6, pc)!)).not.toBeNull();
        expect(b.meanOfRef(map(6, pc)!)).toEqual([255, 255, 255]);
    });

    it('keeps the converted texture on steep cells of a Drakan 2 rock family (nativeSteepKeep)', async () => {
        // 3 x 1 cells of texture 6: flat, 30 degrees, 60 degrees
        const rise = [0, 0, Math.tan(Math.PI / 6) * 2048, Math.tan(Math.PI / 3) * 2048];
        const at = (i: number): number => rise.slice(0, i + 1).reduce((a, b) => a + b, 0);
        const row = [at(0), at(1), at(2), at(3)];
        const L = {
            type: 0,
            width: 3,
            height: 1,
            heights: Float32Array.from([...row, ...row]),
            cellFlags: new Uint16Array(3),
            cellTexLeft: new Uint32Array([6, 6, 0xfffffffe]),
            cellTexRight: new Uint32Array([6, 6, 6]),
        } as unknown as TerrainLayer;
        expect(cellGradient(L, 0)).toBeCloseTo(0);
        expect(cellGradient(L, 2)).toBeCloseTo(Math.sqrt(3));
        const lvl = { ...pc, terrain: [L] } as unknown as PcLevel;
        const opts = { minSize: 0, native: new Map([['lvl/lvl#6', 3]]), nativeSteepKeep: new Set([3]) };
        const b = await TerrainTextureBuilder.create(src, base, 24, opts);
        const map = await b.addLevel(lvl);
        expect(map(6, lvl)).toBe(((24 << 16) | 3) >>> 0);
        expect(map.cell!(6, L, 0)).toBeUndefined();
        expect(map.cell!(6, L, 1)).toBeUndefined(); // 30 degrees: under the default 40
        const steep = map.cell!(6, L, 2)!;
        expect(steep >>> 16).toBe(24);
        expect(steep & 0xffff).not.toBe(3);
        expect(map.steepUnderlays).toEqual(new Map([[steep, (24 << 16) | 3]]));
        expect(b.report.steepCells).toBe(1);
        expect(b.report.steepTextures).toBe(1);
        // off with an empty set or gradient 0
        const off = await TerrainTextureBuilder.create(src, base, 24, { ...opts, nativeSteepKeep: new Set<number>() });
        expect((await off.addLevel(lvl)).cell).toBeUndefined();
        const off2 = await TerrainTextureBuilder.create(src, base, 24, { ...opts, steepGradient: 0 });
        expect((await off2.addLevel(lvl)).cell).toBeUndefined();
    });

    it.each([
        [0, 6, Math.SQRT2 * 0.7],
        [CELL_FLAG_BACKSLASH, 6, 0.7],
        [0, TEX_HOLE, 0],
        [0, TEX_INVISIBLE, 0],
    ])('checks each visible triangle’s slope (flags %i, right texture %i)', (flags, right, gradient) => {
        const cell = {
            width: 1,
            heights: new Float32Array([0, 0, 0, 0.7 * CELL_SIZE]),
            cellFlags: new Uint16Array([flags]),
            cellTexLeft: new Uint32Array([6]),
            cellTexRight: new Uint32Array([right]),
        };
        expect(cellGradient(cell, 0)).toBeCloseTo(gradient);
    });

    /** Proc Textures style 32 bpp record: 4 x 4, header +16 alpha selector, +37 feature byte, +40 material. */
    const procTex32 = (alpha: (i: number) => number, selector = 7, feature = 0x02): Uint8Array => {
        const b = new Uint8Array(0x40 + 64);
        const dv = new DataView(b.buffer);
        [4, 4, 16, 32, selector].forEach((v, i) => dv.setUint32(i * 4, v, true));
        dv.setInt32(20, -1, true);
        b.set([10, feature, 0x80], 36);
        dv.setUint32(40, 92, true);
        dv.setFloat32(44, 1, true);
        for (let i = 0; i < 16; i++) b.set([130, 104, 68, alpha(i)], 0x40 + i * 4);
        return b;
    };

    it('makes an opaque copy of a texture drawn with texture alpha, and only then', () => {
        const rock = procTex32((i) => (i < 9 ? 0 : 0x20 + i));
        const copy = opaqueTextureCopy(rock)!;
        expect(copy).not.toBeNull();
        expect(Array.from(copy.subarray(0, 0x40))).toEqual(Array.from(rock.subarray(0, 0x40)));
        for (let i = 0; i < 16; i++) {
            expect(Array.from(copy.subarray(0x40 + i * 4, 0x44 + i * 4))).toEqual([130, 104, 68, 0x80]);
        }
        expect(rock[0x40 + 3]).toBe(0); // the source is left alone
        expect(opaqueTextureCopy(procTex32(() => 0x80))).toBeNull(); // already opaque
        expect(opaqueTextureCopy(procTex32(() => 0, 0))).toBeNull(); // selector 0: drawn without texture alpha
        expect(opaqueTextureCopy(procTex32(() => 0, 7, 0))).toBeNull(); // no alpha feature bit
        const pal = new Uint8Array(0x40 + 16 + 1024 + 16);
        const pv = new DataView(pal.buffer);
        [4, 4, 4, 8, 8].forEach((v, i) => pv.setUint32(i * 4, v, true));
        pv.setInt32(20, -1, true);
        pal[37] = 0x02;
        pv.setUint32(0x40, 1, true);
        pal.set([10, 20, 30, 0x40], 0x50); // palette entry 0, B G R A
        const pcopy = opaqueTextureCopy(pal)!;
        expect(Array.from(pcopy.subarray(0x50, 0x54))).toEqual([10, 20, 30, 0x80]);
    });

    it('points mapped ground at an opaque copy of a partly transparent Drakan 2 entry, once per pack', async () => {
        const rock = procTex32((i) => (i < 9 ? 0 : 0x40));
        const grass = encodePs2Texture({ width: 8, height: 8, rgba: new Uint8Array(256).fill(255) }).body;
        const base2 = buildPs2Txd([
            { id: 3, body: grass },
            { id: 621, body: rock },
        ]);
        const native = new Map([
            ['lvl/lvl#6', 621],
            ['lvl/lvl#7', 3],
        ]);
        const sunk: { body: Uint8Array; alpha: number[] }[] = [];
        setExactSink((body, img) => sunk.push({ body, alpha: Array.from(img.rgba.filter((_, i) => i % 4 === 3)) }));
        try {
            const b = await TerrainTextureBuilder.create(src, base2, 24, { minSize: 0, native });
            const map = await b.addLevel(pc);
            const ref = map(6, pc)!;
            expect(ref >>> 16).toBe(24);
            const cid = ref & 0xffff;
            expect(cid).toBeGreaterThan(621);
            expect(map(7, pc)).toBe(((24 << 16) | 3) >>> 0); // opaque entries are used as they are
            expect(b.report.nativeOpaque).toEqual(new Map([[621, cid]]));
            const again = await b.addLevel(pc);
            expect(again(6, pc)).toBe(ref); // one copy per pack
            const r = await SrscReader.fromBytes(b.build());
            expect(r.entries.filter((e) => e.type === 0x40 && e.id > 621).length).toBe(2); // the copy + converted #5
            expect(Array.from(await r.readRaw(r.find(0x40, 621)!))).toEqual(Array.from(rock)); // disc entry unchanged
            const copy = await r.readRaw(r.find(0x40, cid)!);
            expect(Array.from(copy.subarray(0, 0x40))).toEqual(Array.from(rock.subarray(0, 0x40)));
            expect(
                decodeTxd(copy)
                    .rgba.filter((_, i) => i % 4 === 3)
                    .every((a) => a === 255),
            ).toBe(true);
            // HD source of the copy: the disc entry's picture with its own alpha (PNG scale), so HD-on looks as before
            const hd = sunk.find((s) => Array.from(s.body).join() === Array.from(copy).join())!;
            expect(hd.alpha).toEqual(Array.from({ length: 16 }, (_, i) => (i < 9 ? 0 : 128)));
            expect(b.texelsOfRef(ref)).not.toBeNull();
            const off = await TerrainTextureBuilder.create(src, base2, 24, { minSize: 0, native, nativeOpaque: false });
            expect((await off.addLevel(pc))(6, pc)).toBe(((24 << 16) | 621) >>> 0);
        } finally {
            setExactSink(null);
        }
    });

    it('finds the splat dependency', () => {
        expect(findSplatDbIndex(pc.header)).toBe(24);
    });
});

describe('terrain far textures (the level splat TXD)', () => {
    const layer = (index: number, width: number, height: number, originX: number, cells: number[]): TerrainLayer =>
        ({
            index,
            width,
            height,
            originX,
            originZ: 0,
            cellTexLeft: Uint32Array.from(cells),
        }) as unknown as TerrainLayer;
    const colors = new Map<number, [number, number, number]>([
        [(9 << 16) | 1001, [200, 40, 40]],
        [(9 << 16) | 1002, [40, 200, 40]],
    ]);
    const A = (9 << 16) | 1001;
    const B = (9 << 16) | 1002;
    // 3 x 2 cells with a hole, and a 2 x 1 layer beside it: one group, slots shelf-packed side by side.
    const layers = [layer(0, 3, 2, 0, [A, B, A, B, 0xffffffff, A]), layer(1, 2, 1, 3, [B, 0xfffffffe])];

    it('writes one pool texture per group at the blob slots, 4 texels per cell, holes and spare texels in the group mean', async () => {
        const plan = planTerrainSlots(layers);
        const r = await SrscReader.fromBytes(buildTerrainPoolTxd(layers, (ref) => colors.get(ref) ?? null));
        const texs = r.entries.filter((e) => e.type === 0x40);
        expect(texs.map((e) => e.id)).toEqual([...new Set([...plan.values()].map((s) => s.seq))].sort((a, b) => a - b));
        expect(texs.length).toBe(1);
        const body = await r.readRaw(texs[0]!);
        const dv = new DataView(body.buffer, body.byteOffset, body.byteLength);
        const img = decodeTxd(body, { upright: false });
        const pool = plan.get(0)!.pool;
        expect([img.width, img.height, img.bpp]).toEqual([pool, pool, 8]);
        // disc far-texture header: opaque (flags 0), no family number at +40, 256.0 at +44
        expect([dv.getUint32(16, true), dv.getUint32(40, true), dv.getFloat32(44, true)]).toEqual([0, 0, 256]);
        const at = (x: number, z: number): number[] =>
            Array.from(img.rgba.subarray((z * pool + x) * 4, (z * pool + x) * 4 + 3));
        const s0 = plan.get(0)!;
        const s1 = plan.get(1)!;
        // cell (cx, cz) of layer 0 covers texels xLo + 4cx .. +3, zLo + 4cz .. +3 (stored row order)
        // Layer 0 is A B A / B hole A. A texel blends the textures of the cells round the cell's corners, weighted by how
        // many of a corner's cells use them (the blob's vertex weights), interpolated to the texel centre:
        // cell (0, 0) at texel (0, 0): A 1, B 0.25 -> (168, 72, 40); cell (1, 0) at texel (3, 3): A 1.77, B 1.11.
        const near = (got: number[], want: number[]): void =>
            got.forEach((v, k) => expect(Math.abs(v - want[k]!)).toBeLessThanOrEqual(1));
        near(at(s0.xLo + 0, s0.zLo + 0), [168, 72, 40]);
        near(at(s0.xLo + 4 + 3, s0.zLo + 3), [138, 102, 40]);
        // a cell next to another texture is not one flat colour any more
        expect(at(s0.xLo + 0, s0.zLo + 0)).not.toEqual(at(s0.xLo + 3, s0.zLo + 3));
        // layer 1 is B beside an invisible cell: nothing to blend with
        expect(at(s1.xLo + 2, s1.zLo + 1)).toEqual([40, 200, 40]);
        // the hole (layer 0 cell 1,1), the invisible cell (layer 1 cell 1,0) and the unused pool corner: group mean of 6 cells
        const mean = [Math.round((3 * 200 + 3 * 40) / 6), Math.round((3 * 40 + 3 * 200) / 6), 40];
        expect(at(s0.xLo + 4 + 1, s0.zLo + 4 + 1)).toEqual(mean);
        expect(at(s1.xLo + 4 + 1, s1.zLo + 1)).toEqual(mean);
        expect(at(pool - 1, pool - 1)).toEqual(mean);
        for (let i = 0; i < pool * pool; i++) expect(img.rgba[i * 4 + 1]).not.toBe(100); // never the disc's magenta filler
    });

    it('draws each texture with its own shrunk picture, and one colour where a cell and its neighbours share a texture', async () => {
        const all = (c: number): number[] => Array.from({ length: 9 }, () => c);
        const one = [layer(0, 3, 3, 0, all(A))];
        const plan = planTerrainSlots(one);
        const s = plan.get(0)!;
        const read = async (bytes: Uint8Array) => {
            const r = await SrscReader.fromBytes(bytes);
            const img = decodeTxd(await r.readRaw(r.entries.find((e) => e.type === 0x40)!), { upright: false });
            return (x: number, z: number): number[] =>
                Array.from(img.rgba.subarray((z * s.pool + x) * 4, (z * s.pool + x) * 4 + 3));
        };
        const flat = await read(buildTerrainPoolTxd(one, (ref) => colors.get(ref) ?? null));
        for (let z = 0; z < 12; z++)
            for (let x = 0; x < 12; x++) expect(flat(s.xLo + x, s.zLo + z)).toEqual([200, 40, 40]);
        // a 4 x 4 picture: red rising with the column, green with the row
        const pic = new Float32Array(48);
        for (let ty = 0; ty < 4; ty++)
            for (let tx = 0; tx < 4; tx++) pic.set([40 + 50 * tx, 40 + 50 * ty, 40], (ty * 4 + tx) * 3);
        const grain = await read(
            buildTerrainPoolTxd(
                one,
                (ref) => colors.get(ref) ?? null,
                (ref) => (ref === A ? pic : null),
            ),
        );
        for (let tz = 0; tz < 4; tz++)
            for (let tx = 0; tx < 4; tx++)
                expect(grain(s.xLo + 4 + tx, s.zLo + 4 + tz)).toEqual([40 + 50 * tx, 40 + 50 * tz, 40]);
    });

    it('shrinks a texture to 4 x 4 texels by box filter', () => {
        const rgba = new Uint8Array(8 * 8 * 4);
        for (let y = 0; y < 8; y++)
            for (let x = 0; x < 8; x++) rgba.set([x < 4 ? 0 : 200, y * 10, 7, 255], (y * 8 + x) * 4);
        const t = cellTexelsOf({ width: 8, height: 8, rgba });
        expect(Array.from(t.subarray(0, 3))).toEqual([0, 5, 7]);
        expect(Array.from(t.subarray((3 * 4 + 3) * 3, (3 * 4 + 3) * 3 + 3))).toEqual([200, 65, 7]);
    });

    it('gives the mean colour of converted and template terrain textures by cell ref', async () => {
        const red = new Uint8Array(8 * 8 * 4);
        for (let i = 0; i < 64; i++) red.set([180, 20, 30, 255], i * 4);
        const base = buildPs2Txd([{ id: 3, body: encodePs2Texture({ width: 8, height: 8, rgba: red }).body }]);
        const src: PcFileSource = { read: async () => null, list: async () => [] };
        const b = await TerrainTextureBuilder.create(src, base, 9);
        expect(b.meanOfRef((9 << 16) | 3)).toEqual([180, 20, 30]);
        expect(b.meanOfRef((9 << 16) | 4)).toBeNull();
        expect(Array.from(b.texelsOfRef((9 << 16) | 3)!.subarray(0, 3))).toEqual([180, 20, 30]);
        expect(b.texelsOfRef((9 << 16) | 4)).toBeNull();
    });
});

/** PC 0x0102 class record: `string name, u16 group, u16 model id, u16 model db, u16 rfl class, u16 icon, fields`. */
function pcClassRecord(name: string, rfl: number, fields: [type: number, name: string, dword: number][]): Uint8Array {
    const str = (s: string): number[] => {
        const n = s.length + 1 + ((s.length + 1) % 2);
        const out = [...u16(n), ...Array.from(s, (c) => c.charCodeAt(0))];
        while (out.length < 2 + n) out.push(0);
        return out;
    };
    return Uint8Array.from([
        ...str(name), ...u16(0), ...u16(0), ...u16(0), ...u16(rfl), ...u16(0),
        ...u32(fields.length), ...u32(fields.length), ...fields.flatMap((f) => u32(f[2])),
        ...fields.flatMap((f) => [...u32(f[0]), ...str(f[1])]),
    ]); // prettier-ignore
}

describe('liquid terrain textures', () => {
    const f32 = (v: number): number => new Uint32Array(Float32Array.of(v).buffer)[0]!;
    const withMaterial = (t: Uint8Array, ref: number): Uint8Array => {
        const out = t.slice();
        out.set(u32(ref), 38);
        return out;
    };
    const translucent = (): Uint8Array => {
        const w = 8;
        const pixels = new Uint8Array(54 + w * w * 4);
        pixels.set(pcTex24(w, w, [0, 0, 0]).subarray(0, 54));
        const dv = new DataView(pixels.buffer);
        dv.setUint32(8, w * 4, true);
        dv.setUint16(12, 32, true);
        dv.setUint16(14, 8, true);
        pixels[35] = 2;
        for (let i = 54; i < pixels.length; i += 4) pixels.set([0, 0, 190, 128], i);
        return withMaterial(pixels, 3);
    };
    const pcTxd = writePs2Srsc([
        { type: 0x40, id: 5, sub: 0, data: withMaterial(pcTex24(32, 32, [20, 40, 60]), 1) }, // water
        { type: 0x40, id: 6, sub: 0, data: withMaterial(pcTex24(32, 32, [200, 60, 0]), 2) }, // lava
        { type: 0x40, id: 7, sub: 0, data: withMaterial(pcTex24(32, 32, [90, 80, 70]), 3) }, // a ground material
        { type: 0x40, id: 8, sub: 0, data: translucent() },
        { type: 0x40, id: 9, sub: 0, data: withMaterial(pcTex24(8, 8, [0, 100, 200]), 3) },
        { type: 0x40, id: 10, sub: 0, data: withMaterial(pcTex24(8, 8, [0, 100, 200]), 99) },
    ]);
    const pcOdb = writePs2Srsc([
        { type: 0x0102, id: 1, sub: 0, data: pcClassRecord('Water', 0x72, [[2, 'Damage (hp/s)', f32(0)]]) },
        { type: 0x0102, id: 2, sub: 0, data: pcClassRecord('Lava FX', 0x72, [[2, 'Damage (hp/s)', f32(25)]]) },
        { type: 0x0102, id: 3, sub: 0, data: pcClassRecord('Dirt', 0x4b, [[2, 'Damage (hp/s)', f32(0)]]) },
    ]);
    const src: PcFileSource = {
        read: async (p) => ({ 'lvl/lvl.txd': pcTxd, 'lvl/lvl.odb': pcOdb })[p.toLowerCase()] ?? null,
        list: async () => [],
    };
    const water = {
        type: 2,
        cellTexLeft: new Uint32Array([5, 0xffffffff, 7, 5]),
        cellTexRight: new Uint32Array([5, 6, 7, 5]),
    } as unknown as TerrainLayer;
    const floor = {
        type: 0,
        cellTexLeft: new Uint32Array([7, 5]),
        cellTexRight: new Uint32Array([7, 5]),
    } as unknown as TerrainLayer;
    const pc = { path: 'Lvl/Lvl.lvl', header: { dependencies: [] }, terrain: [water, floor] } as unknown as PcLevel;
    const opaque = { width: 8, height: 8, rgba: new Uint8Array(256).fill(255) };
    const base = buildPs2Txd(
        [3, PS2_WATER_TEXTURE, PS2_LAVA_TEXTURE, PS2_SURDANA_WATER_TEXTURE].map((id) => ({
            id,
            body: encodePs2Texture(opaque).body,
        })),
    );

    function overlayLevel(): PcLevel {
        const layer = (index: number, type: number, left: number[], right: number[]): TerrainLayer => ({
            index,
            id: 50 + index,
            name: 'Test',
            type,
            originX: 5,
            originZ: 7,
            width: 3,
            height: 1,
            worldHeight: 1000,
            heights: Float32Array.of(1000, 1000, 3000, 3000, 1000, 1000, 3000, 3000),
            vertexFlags: new Uint16Array(8),
            vertexMask: new Uint8Array(8),
            cellFlags: new Uint16Array(3),
            cellTexLeft: Uint32Array.from(left),
            cellTexRight: Uint32Array.from(right),
            cellUv: new Uint16Array(24),
            flags: 0,
            lightDirection: 0,
            lightAscension: 0,
            lightColor: 0,
            ambientColor: 0,
            lightDropoff: 0,
            visible: [0, 1],
            source: 'pc',
        });
        const overlay = layer(0, 2, [TEX_HOLE, TEX_HOLE, 7], [8, 8, 7]);
        const ground = layer(1, 0, [7, 9, 7], [7, 9, 7]);
        ground.heights = ground.heights.map((y) => y - 128);
        const collision = layer(2, 0, [TEX_INVISIBLE, TEX_HOLE, TEX_INVISIBLE], Array(3).fill(TEX_INVISIBLE));
        return {
            path: 'Lvl/Lvl.lvl',
            header: {
                name: { raw: new Uint8Array(), text: 'Test' },
                maxWidth: 64,
                maxHeight: 64,
                dependencies: [],
                trailer: new Uint8Array(),
            },
            terrain: [overlay, ground, collision],
            list: { objects: [], warnings: [] },
            classes: new Map(),
            odbPaths: new Map(),
            warnings: [],
        };
    }

    it('bakes a decorative overlay over each original ground tile and keeps the collision geometry', async () => {
        const level = overlayLevel();
        const { mapTexture, txd } = await convertTerrainTextures(level, src, base, 9, { minSize: 0 });
        const converted = convertPcLevel(
            { ...level, terrain: mapTexture.terrain },
            { template: { header: level.header, classes: new Map() }, textureFallback: 0x90003, mapTexture },
        );
        const [overlay, ground, floor] = parsePs2Terrain(writePs2Terrain(converted.terrain, ps2BlobFor));
        expect(overlay!.type).toBe(0);
        expect(overlay!.cellTexLeft.every((ref) => ref === TEX_HOLE)).toBe(true);
        expect(ground!.visible).toContain(2);
        expect(floor!.heights).toEqual(level.terrain[2]!.heights);
        expect([...floor!.cellFlags.slice(0, 2)].map((flags) => flags & 0xf0)).toEqual([0x10, 0x40]);
        expect(level.terrain[2]!.cellTexRight[0]).toBe(TEX_INVISIBLE);
        const textures = await SrscReader.fromBytes(txd);
        const pixel = async (ref: number) => {
            const img = decodeTxd(await textures.readRaw(textures.find(0x40, ref & 0xffff)!));
            return Array.from(img.rgba.subarray(0, 4));
        };
        expect(await pixel(floor!.cellTexLeft[0]!)).toEqual([140, 40, 35, 254]);
        expect(await pixel(floor!.cellTexLeft[1]!)).toEqual([95, 50, 100, 254]);
        expect(floor!.cellTexLeft[2]).toBe(ground!.cellTexLeft[2]);
    });

    it.each([
        ['real water', 5, false, false],
        ['lava', 6, false, false],
        ['a water texture on the second triangle', 5, true, false],
        ['a material that cannot be resolved', 10, false, false],
        ['water vertex types', 8, false, true],
    ] as const)(
        'leaves %s on the water path even with a matching collision floor',
        async (_, ref, mixed, waterVertex) => {
            const level = overlayLevel();
            const water = level.terrain[0]!;
            water.cellTexRight[2] = ref;
            if (!mixed) water.cellTexLeft[2] = ref;
            if (!mixed && (ref === 5 || ref === 6)) {
                water.cellTexLeft.fill(ref);
                water.cellTexRight.fill(ref);
            }
            if (waterVertex) water.vertexFlags[0] = 1;
            const { mapTexture } = await convertTerrainTextures(level, src, base, 9, { minSize: 0 });
            expect(mapTexture.terrain).toBe(level.terrain);
            if (ref === 5 && !mixed) expect(mapTexture(ref, level, water)).toBe((9 << 16) | PS2_SURDANA_WATER_TEXTURE);
            if (ref === 6) expect(mapTexture(ref, level, water)).toBe((9 << 16) | PS2_LAVA_TEXTURE);
        },
    );

    it('leaves a translucent overlay in place when its underlay cannot be determined', async () => {
        const level = overlayLevel();
        const ground = level.terrain[1]!;
        ground.cellTexLeft[1] = TEX_HOLE;
        ground.cellTexRight[1] = TEX_HOLE;
        const { mapTexture } = await convertTerrainTextures(level, src, base, 9, { minSize: 0 });
        expect(mapTexture.terrain).toBe(level.terrain);
    });

    it('maps liquid textures of water layers to the native water / lava entries and converts the rest', async () => {
        const t = await convertTerrainTextures(pc, src, base, 9, { minSize: 0 });
        expect(t.report.liquids).toBe(2);
        expect(t.mapTexture(5, pc, water)).toBe((9 << 16) | PS2_SURDANA_WATER_TEXTURE);
        expect(t.mapTexture(6, pc, water)).toBe((9 << 16) | PS2_LAVA_TEXTURE);
        // a non-liquid texture on a water layer and a liquid texture painted on a floor are converted pictures
        const ground = t.mapTexture(7, pc, water)!;
        const floorWater = t.mapTexture(5, pc, floor)!;
        expect(ground).toBe(t.mapTexture(7, pc, floor));
        for (const r of [ground, floorWater])
            expect([3, PS2_WATER_TEXTURE, PS2_LAVA_TEXTURE, PS2_SURDANA_WATER_TEXTURE]).not.toContain(r & 0xffff);
        expect(t.mapTexture(6, pc, floor)).toBeNull(); // lava only on the water layer: never converted
        expect(t.report.converted).toBe(2);
    });

    it('keeps the authored ripple textures in Wartok Canyons', () => {
        const mountain = 'Mountain World/Mountain World Common/Mountain World Common TD';
        expect(nativeWaterTextures(mountain, 'Mountain World/Wartok Canyons/wartok canyons.lvl')).toEqual([
            PS2_WATER_TEXTURE,
            PS2_SURDANA_WATER_TEXTURE,
        ]);
        expect(nativeWaterTextures(mountain, 'Mountain World/Ruined Village/Ruined Village.lvl')).toEqual([
            PS2_SURDANA_WATER_TEXTURE,
            PS2_WATER_TEXTURE,
        ]);
        expect(
            nativeWaterTextures(
                'Islands World/Tropical World Common/Tropical World TD',
                'Islands World/Islands/islands.lvl',
            ),
        ).toEqual([PS2_WATER_TEXTURE]);
    });

    it('keeps the picture when the template has no native liquid entry', async () => {
        const plain = buildPs2Txd([{ id: 3, body: encodePs2Texture(opaque).body }]);
        const t = await convertTerrainTextures(pc, src, plain, 9, { minSize: 0 });
        expect(t.report.liquids ?? 0).toBe(0);
        expect(t.mapTexture(5, pc, water)! & 0xffff).not.toBe(PS2_SURDANA_WATER_TEXTURE);
    });
});
