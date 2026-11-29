import { inertWaterLayer, LAYER_TYPE_WATER, PC_VERTEX_WATER_LAST } from './convert.ts';
import { resampleNearest, resampleSmooth, type RgbaImage } from './ootftex.ts';
import {
    CELL_FLAG_BACKSLASH,
    CELL_SIZE,
    layerHeightAt,
    TEX_HOLE,
    TEX_INVISIBLE,
    type TerrainLayer,
} from './terrain.ts';

// Order of the Flame's ordinary terrain material. Water and lava are a separate engine class (0x72).
export const PC_GROUND_MATERIAL_CLASS = 0x4b;

export interface FloorTexture {
    key: string;
    image: RgbaImage;
}

const painted = (ref: number): boolean => ref < TEX_INVISIBLE;
const translucent = ({ rgba }: RgbaImage): boolean => rgba.some((alpha, i) => i % 4 === 3 && alpha < 255);

function blend(overlay: RgbaImage, base: RgbaImage): RgbaImage {
    const width = Math.max(overlay.width, base.width);
    const height = Math.max(overlay.height, base.height);
    const front = resampleNearest(overlay, width, height).rgba;
    const back = resampleSmooth(base, width, height).rgba;
    const rgba = new Uint8Array(front.length);
    for (let i = 0; i < rgba.length; i += 4) {
        const alpha = front[i + 3]! / 255;
        for (let c = 0; c < 3; c++) rgba[i + c] = Math.round(back[i + c]! * (1 - alpha) + front[i + c]! * alpha);
        rgba[i + 3] = 255;
    }
    return { width, height, rgba };
}

/** The closest visible floor under the painted triangle's centroid. */
function underlayAt(floors: readonly TerrainLayer[], floor: TerrainLayer, cell: number, left: boolean): number {
    const x = cell % floor.width;
    const z = (cell - x) / floor.width;
    const backslash = (floor.cellFlags[cell]! & CELL_FLAG_BACKSLASH) !== 0;
    const fx = left ? 1 / 3 : 2 / 3;
    const fz = left !== backslash ? 1 / 3 : 2 / 3;
    const gx = floor.originX + x;
    const gz = floor.originZ + z;
    const wx = (gx + fx) * CELL_SIZE;
    const wz = (gz + fz) * CELL_SIZE;
    const y = layerHeightAt(floor, wx, wz);
    let best = -Infinity;
    let ref = TEX_HOLE;
    for (const base of floors) {
        const bx = gx - base.originX;
        const bz = gz - base.originZ;
        if (bx < 0 || bx >= base.width || bz < 0 || bz >= base.height) continue;
        const c = bz * base.width + bx;
        const first = (base.cellFlags[c]! & CELL_FLAG_BACKSLASH) !== 0 ? fx < fz : 1 - fx > fz;
        const texture = (first ? base.cellTexLeft : base.cellTexRight)[c]!;
        if (!painted(texture)) continue;
        const h = layerHeightAt(base, wx, wz);
        if (h <= y && h > best) {
            best = h;
            ref = texture;
        }
    }
    return ref;
}

/** Transfer decorative paint onto its collision floor before any of the liquid geometry rules run. */
export async function prepareFloorOverlays(
    layers: TerrainLayer[],
    readTexture: (ref: number, groundOnly?: boolean) => Promise<FloorTexture | null>,
): Promise<{ terrain: TerrainLayer[]; textures: ReadonlyMap<number, FloorTexture> }> {
    const floors = layers.filter((layer) => layer.type === 0);
    const hidden = floors.filter(
        (floor) => floor.cellTexLeft.every((ref) => !painted(ref)) && floor.cellTexRight.every((ref) => !painted(ref)),
    );
    const pairs = new Map<TerrainLayer, TerrainLayer[]>();
    for (const overlay of layers) {
        if (
            overlay.type !== LAYER_TYPE_WATER ||
            !overlay.heights ||
            (!overlay.cellTexLeft.some(painted) && !overlay.cellTexRight.some(painted))
        )
            continue;
        if (overlay.vertexFlags.some((type) => type >= 1 && type <= PC_VERTEX_WATER_LAST)) continue;
        const matches = hidden.filter(
            (floor) =>
                floor.originX === overlay.originX &&
                floor.originZ === overlay.originZ &&
                floor.width === overlay.width &&
                floor.height === overlay.height &&
                floor.heights.every((height, vertex) => height === overlay.heights[vertex]),
        );
        if (matches.length !== 1) continue;
        const floor = matches[0]!;
        const overlays = pairs.get(floor) ?? [];
        overlays.push(overlay);
        pairs.set(floor, overlays);
    }

    const textures = new Map<number, FloorTexture>();
    if (!pairs.size) return { terrain: layers, textures };
    const changed = new Map<number, TerrainLayer>();
    const redirects = new Map<number, number>();
    const baked = new Map<string, number>();
    const blends = new Map<string, FloorTexture>();
    // These refs live only in the prepared PC layers and always pass through normal PS2 texture allocation.
    const used = new Set(layers.flatMap((layer) => [...layer.cellTexLeft, ...layer.cellTexRight]));
    let nextRef = 0xfffe0000;
    for (const [floor, overlays] of pairs) {
        if (overlays.length !== 1) continue;
        const overlay = overlays[0]!;
        const visible = [...new Set([...floor.visible, ...overlay.visible])];
        const underlays = floors.filter((layer) => visible.includes(layer.index));
        const tiles = new Map<number, number | FloorTexture>();
        let complete = true;
        for (let cell = 0; cell < overlay.cellTexLeft.length; cell++) {
            const left = overlay.cellTexLeft[cell]!;
            const right = overlay.cellTexRight[cell]!;
            const drawLeft = painted(left);
            const drawRight = painted(right);
            if (!drawLeft && !drawRight) continue;
            // One PS2 cell has one texture. The hidden collision floor determines which triangles are solid.
            if (
                (drawLeft && drawRight && left !== right) ||
                (drawLeft && floor.cellTexLeft[cell] !== TEX_INVISIBLE) ||
                (drawRight && floor.cellTexRight[cell] !== TEX_INVISIBLE)
            ) {
                complete = false;
                break;
            }
            const ref = drawLeft ? left : right;
            const front = await readTexture(ref, true);
            if (!front) {
                complete = false;
                break;
            }
            if (!translucent(front.image)) {
                tiles.set(cell, ref);
                continue;
            }
            const underlay = underlayAt(underlays, floor, cell, drawLeft);
            const back = painted(underlay) ? await readTexture(underlay) : null;
            if (!back || translucent(back.image)) {
                complete = false;
                break;
            }
            const key = JSON.stringify([front.key, back.key]);
            let texture = blends.get(key);
            if (!texture) {
                texture = { key, image: blend(front.image, back.image) };
                blends.set(key, texture);
            }
            tiles.set(cell, texture);
        }
        if (!complete) continue;

        const left = floor.cellTexLeft.slice();
        const right = floor.cellTexRight.slice();
        for (const [cell, texture] of tiles) {
            let ref: number;
            if (typeof texture === 'number') ref = texture;
            else {
                const saved = baked.get(texture.key);
                if (saved !== undefined) ref = saved;
                else {
                    while (used.has(nextRef)) nextRef++;
                    ref = nextRef++;
                    textures.set(ref, texture);
                    baked.set(texture.key, ref);
                }
            }
            if (painted(overlay.cellTexLeft[cell]!)) left[cell] = ref;
            if (painted(overlay.cellTexRight[cell]!)) right[cell] = ref;
        }
        changed.set(floor.index, {
            ...floor,
            cellTexLeft: left,
            cellTexRight: right,
            visible,
        });
        changed.set(overlay.index, inertWaterLayer(overlay));
        redirects.set(overlay.index, floor.index);
    }
    if (!changed.size) return { terrain: layers, textures };
    const terrain = layers.map((source) => {
        const layer = changed.get(source.index) ?? source;
        const linked = layer.visible
            .map((index) => redirects.get(index) ?? index)
            .filter((index) => !layer.visible.includes(index));
        return linked.length ? { ...layer, visible: [...new Set([...layer.visible, ...linked])] } : layer;
    });
    return { terrain, textures };
}
