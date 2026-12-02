import type { NeutralPoly } from './ootfmodel.ts';

/**
 * Seal patches for the Drakan 2 dungeon kit drawn in place of OotF tiles (`OotfAssetBuilder.useDiscModel`, rows with
 * `seal`). The remade pieces have rough stone edges that do not close in the Order of the Flame layouts: an archway whose
 * side opens onto empty rock, a ceiling edge against a corner piece. Through those slits the game showed the clear colour
 * (journal 2026-11-29/grimstone-tunnel-see-through.md). The PC tile is closed, and the engine collides with it.
 *
 * Every OotF polygon that lies on a plane of the OotF model's box (the faces that close a tile against its neighbours or
 * the rock) is cut into a grid of cells. A cell is open when no remade triangle within `depth` of the plane covers its
 * middle, looking along the plane's axis. Open cells (grown by one cell so the patch tucks under the stone edge) are
 * drawn on the plane, clipped to the OotF polygon, with the texture of the nearest remade triangle and its UV mapping
 * carried on, so a patch continues the remade stone. Cells the remake covers get nothing: a patch never sits in front of
 * remade stone that lies behind the plane. Interior OotF faces are left alone (the remake's arch opening, alcoves).
 */

export interface SealInput {
    /** The OotF model the engine collides with (model units). */
    ootf: { positions: Float32Array; polygons: readonly { indices: readonly number[] }[] };
    /** The remade model as it is drawn (positions after any fit), same units. */
    disc: { positions: Float32Array; polygons: readonly NeutralPoly[] };
}

export interface SealOptions {
    /** Grid cell edge, model units (one tile = 1). */
    cell?: number;
    /** How far in front of or behind the plane a remade triangle still counts as covering it. */
    depth?: number;
    /** Back the solid side walls of a straight corridor tile. */
    wallBackstop?: boolean;
    /** Faces whose stone reaches farther behind them than this get no backstop. */
    backstopLimit?: number;
    /** Cells an open cell is grown by, so a patch reaches under the stone edge beside it. */
    grow?: number;
    /** How far behind the face the patches are drawn (stone just behind the face stays in front of them). */
    back?: number;
}

export interface SealPatches {
    /** New vertices (x, y, z), numbered from 0. */
    positions: number[];
    /** Signed-byte normals per new vertex. */
    normals: number[];
    /** Polygons over the new vertices, textures and flags of the remade triangles they continue. */
    polygons: NeutralPoly[];
    /** Open cells found (before growing), for reports and tests. */
    openCells: number;
}

export const SEAL_CELL = 1 / 64;
export const SEAL_DEPTH = 0.3;
export const SEAL_BACK = 0.004;
export const SEAL_BACKSTOP_LIMIT = 0.05;
/** Stone this far in front of the face (model units, 1 / 2048 is one world unit) still counts as on it. */
const SEAL_FRONT = 0.005;
const PLANE_TOLERANCE = 0.0002;
const MIN_PROJECTED_AREA = 1e-7;

type P2 = [number, number];

interface BandTri {
    p: [P2, P2, P2];
    /** UV per corner. */
    uv: [P2, P2, P2];
    texture: number;
    flags: number;
    min: P2;
    max: P2;
    centre: P2;
}

const cross2 = (o: P2, a: P2, b: P2): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

function inside(t: readonly [P2, P2, P2], q: P2): boolean {
    const a = cross2(t[0], t[1], q);
    const b = cross2(t[1], t[2], q);
    const c = cross2(t[2], t[0], q);
    const eps = 1e-12;
    return (a >= -eps && b >= -eps && c >= -eps) || (a <= eps && b <= eps && c <= eps);
}

/** Sutherland-Hodgman: `poly` clipped to the convex triangle `t`. */
function clipToTriangle(poly: P2[], t: readonly [P2, P2, P2]): P2[] {
    const sign = Math.sign(cross2(t[0], t[1], t[2]));
    let out = poly;
    for (let e = 0; e < 3 && out.length; e++) {
        const a = t[e]!;
        const b = t[(e + 1) % 3]!;
        const side = (q: P2) => sign * cross2(a, b, q);
        const input = out;
        out = [];
        for (let i = 0; i < input.length; i++) {
            const cur = input[i]!;
            const prev = input[(i + input.length - 1) % input.length]!;
            const sc = side(cur);
            const sp = side(prev);
            if (sc >= 0) {
                if (sp < 0) out.push(lerpAt(prev, cur, sp, sc));
                out.push(cur);
            } else if (sp >= 0) out.push(lerpAt(prev, cur, sp, sc));
        }
    }
    return out;
}

const lerpAt = (a: P2, b: P2, sa: number, sb: number): P2 => {
    const t = sa / (sa - sb);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
};

/** Drop repeated corners and corners on a straight line (clipping leaves them; they make empty triangles). */
function tidy(poly: P2[], eps: number): P2[] {
    let out = poly.filter((q, i) => {
        const p = poly[(i + poly.length - 1) % poly.length]!;
        return Math.abs(q[0] - p[0]) > eps || Math.abs(q[1] - p[1]) > eps;
    });
    let changed = true;
    while (changed && out.length >= 3) {
        changed = false;
        for (let i = 0; i < out.length; i++) {
            const a = out[(i + out.length - 1) % out.length]!;
            const b = out[i]!;
            const c = out[(i + 1) % out.length]!;
            if (Math.abs(cross2(a, b, c)) <= eps * eps) {
                out = out.filter((_, k) => k !== i);
                changed = true;
                break;
            }
        }
    }
    return out;
}

/** The projected triangle `p` cut to where its signed distance `d` is at most `limit`, as triangles. */
function behind(p: [P2, P2, P2], d: number[], limit: number): [P2, P2, P2][] {
    if (Math.max(...d) <= limit) return [p];
    const out: P2[] = [];
    for (let i = 0; i < 3; i++) {
        const a = p[i]!;
        const b = p[(i + 1) % 3]!;
        const da = d[i]! - limit;
        const db = d[(i + 1) % 3]! - limit;
        if (da <= 0) out.push(a);
        if ((da < 0 && db > 0) || (da > 0 && db < 0)) out.push(lerpAt(a, b, -da, -db));
    }
    const tris: [P2, P2, P2][] = [];
    for (let k = 1; k + 1 < out.length; k++)
        if (Math.abs(cross2(out[0]!, out[k]!, out[k + 1]!)) > MIN_PROJECTED_AREA)
            tris.push([out[0]!, out[k]!, out[k + 1]!]);
    return tris;
}

function area2(poly: readonly P2[]): number {
    let s = 0;
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i]!;
        const b = poly[(i + 1) % poly.length]!;
        s += a[0] * b[1] - a[1] * b[0];
    }
    return s / 2;
}

/** UV at `q` from the affine map the projected triangle defines (extrapolated outside it). */
function uvAt(t: BandTri, q: P2): P2 {
    const [a, b, c] = t.p;
    const d = cross2(a, b, c);
    const l1 = cross2(q, b, c) / d;
    const l2 = cross2(a, q, c) / d;
    const l3 = 1 - l1 - l2;
    return [l1 * t.uv[0][0] + l2 * t.uv[1][0] + l3 * t.uv[2][0], l1 * t.uv[0][1] + l2 * t.uv[1][1] + l3 * t.uv[2][1]];
}

function ootfBox(ootf: SealInput['ootf']): { min: number[]; max: number[] } {
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (const q of ootf.polygons)
        for (const v of q.indices)
            for (let k = 0; k < 3; k++) {
                const x = ootf.positions[v * 3 + k]!;
                min[k] = Math.min(min[k]!, x);
                max[k] = Math.max(max[k]!, x);
            }
    return { min, max };
}

/** Seal patches for the open parts of the OotF box faces of one tile (see the file comment). */
export function sealPatches(input: SealInput, opt: SealOptions = {}): SealPatches {
    const cell = opt.cell ?? SEAL_CELL;
    const depth = opt.depth ?? SEAL_DEPTH;
    const back = opt.back ?? SEAL_BACK;
    const grow = opt.grow ?? 1;
    const backstopLimit = opt.backstopLimit ?? SEAL_BACKSTOP_LIMIT;
    const { ootf, disc } = input;
    const out: SealPatches = { positions: [], normals: [], polygons: [], openCells: 0 };
    const box = ootfBox(ootf);
    if (!Number.isFinite(box.min[0]!)) return out;
    const P = (pos: Float32Array, i: number, k: number) => pos[i * 3 + k]!;

    for (const poly of ootf.polygons) {
        if (poly.indices.length < 3) continue;
        // The box plane the polygon lies on, if any.
        let axis = -1;
        let plane = 0;
        for (let a = 0; a < 3 && axis < 0; a++)
            for (const c of [box.min[a]!, box.max[a]!])
                if (poly.indices.every((v) => Math.abs(P(ootf.positions, v, a) - c) <= PLANE_TOLERANCE)) {
                    axis = a;
                    plane = c;
                    break;
                }
        if (axis < 0) continue;
        const ua = (axis + 1) % 3;
        const va = (axis + 2) % 3;
        const to2 = (pos: Float32Array, i: number): P2 => [P(pos, i, ua), P(pos, i, va)];
        const corners = poly.indices.map((v) => to2(ootf.positions, v));
        const fan: [P2, P2, P2][] = [];
        for (let k = 1; k + 1 < corners.length; k++) {
            const t: [P2, P2, P2] = [corners[0]!, corners[k]!, corners[k + 1]!];
            if (Math.abs(cross2(...t)) > MIN_PROJECTED_AREA) fan.push(t);
        }
        if (!fan.length) continue;
        // The OotF polygon's winding along the axis, and the side its front shows: converted polygons keep the PC winding,
        // whose front is the reverse of the right-hand normal (the vertex normals do not always agree).
        const facing = Math.sign(area2(corners)) || 1;
        const normalSign = -facing;

        // Remade triangles near the plane, projected onto it: `paint` (either side, within `depth`) gives patches their
        // texture, `band` (the part of them at or behind the face) is what covers it. Signed distance is measured in front
        // of the face, the side its normal shows. Only stone at or behind the face stands in for it: stone in front hides
        // nothing from a glancing view past its edge, and a patch on the face can only ever show through stone behind it.
        const paint: BandTri[] = [];
        const band: BandTri[] = [];
        // How far behind the face the remade stone over it reaches (its deepest point inside the face's bounds).
        const lo: P2 = [Math.min(...corners.map((c) => c[0])), Math.min(...corners.map((c) => c[1]))];
        const hi: P2 = [Math.max(...corners.map((c) => c[0])), Math.max(...corners.map((c) => c[1]))];
        let deepest = 0;
        for (const q of disc.polygons) {
            for (let k = 1; k + 1 < q.indices.length; k++) {
                const ids = [q.indices[0]!, q.indices[k]!, q.indices[k + 1]!];
                const d = ids.map((v) => (P(disc.positions, v, axis) - plane) * normalSign);
                if (Math.min(...d) > depth || Math.max(...d) < -depth) continue;
                const p = ids.map((v) => to2(disc.positions, v)) as [P2, P2, P2];
                if (Math.abs(cross2(...p)) <= MIN_PROJECTED_AREA) continue;
                const cs = [0, k, k + 1];
                const uv = cs.map((c) => [q.uvs[c * 2] ?? 0, q.uvs[c * 2 + 1] ?? 0]) as [P2, P2, P2];
                const t: BandTri = {
                    p,
                    uv,
                    texture: q.texture,
                    flags: q.flags,
                    min: [Math.min(p[0][0], p[1][0], p[2][0]), Math.min(p[0][1], p[1][1], p[2][1])],
                    max: [Math.max(p[0][0], p[1][0], p[2][0]), Math.max(p[0][1], p[1][1], p[2][1])],
                    centre: [(p[0][0] + p[1][0] + p[2][0]) / 3, (p[0][1] + p[1][1] + p[2][1]) / 3],
                };
                paint.push(t);
                if (t.max[0] > lo[0] && t.min[0] < hi[0] && t.max[1] > lo[1] && t.min[1] < hi[1])
                    deepest = Math.max(deepest, -Math.min(...d));
                // Cover is the part of the triangle at or behind the face (a bevel that only touches it is not cover).
                for (const part of behind(p, d, SEAL_FRONT)) {
                    const [a, b, c] = part;
                    band.push({
                        ...t,
                        p: part,
                        min: [Math.min(a[0], b[0], c[0]), Math.min(a[1], b[1], c[1])],
                        max: [Math.max(a[0], b[0], c[0]), Math.max(a[1], b[1], c[1])],
                    });
                }
            }
        }
        if (!paint.length) continue; // nothing remade near this face: not a seam of this piece

        // Cell grid over the polygon (aligned to the model origin so neighbouring faces share cell edges).
        const i0 = Math.floor(lo[0] / cell);
        const j0 = Math.floor(lo[1] / cell);
        const ni = Math.ceil(hi[0] / cell) - i0;
        const nj = Math.ceil(hi[1] / cell) - j0;
        if (ni <= 0 || nj <= 0 || ni * nj > 4_000_000) continue;
        const bins = new Map<number, BandTri[]>();
        for (const t of band) {
            const a0 = Math.max(0, Math.floor(t.min[0] / cell) - i0);
            const a1 = Math.min(ni - 1, Math.floor(t.max[0] / cell) - i0);
            const b0 = Math.max(0, Math.floor(t.min[1] / cell) - j0);
            const b1 = Math.min(nj - 1, Math.floor(t.max[1] / cell) - j0);
            for (let i = a0; i <= a1; i++)
                for (let j = b0; j <= b1; j++) {
                    const key = j * ni + i;
                    const l = bins.get(key);
                    if (l) l.push(t);
                    else bins.set(key, [t]);
                }
        }
        const square = (i: number, j: number): P2[] => {
            const x0 = (i0 + i) * cell;
            const y0 = (j0 + j) * cell;
            return [
                [x0, y0],
                [x0 + cell, y0],
                [x0 + cell, y0 + cell],
                [x0, y0 + cell],
            ];
        };
        // 0 = outside the polygon, 1 = covered, 2 = open.
        const state = new Uint8Array(ni * nj);
        for (let j = 0; j < nj; j++)
            for (let i = 0; i < ni; i++) {
                let best: P2[] | null = null;
                let bestArea = 0;
                for (const t of fan) {
                    const piece = clipToTriangle(square(i, j), t);
                    const a = piece.length >= 3 ? Math.abs(area2(piece)) : 0;
                    if (a > bestArea) {
                        bestArea = a;
                        best = piece;
                    }
                }
                if (!best || bestArea < cell * cell * 1e-3) continue;
                const c: P2 = [
                    best.reduce((s, q) => s + q[0], 0) / best.length,
                    best.reduce((s, q) => s + q[1], 0) / best.length,
                ];
                const covered = (bins.get(j * ni + i) ?? []).some((t) => inside(t.p, c));
                state[j * ni + i] = covered ? 1 : 2;
            }
        const open = new Uint8Array(ni * nj);
        for (let k = 0; k < state.length; k++)
            if (state[k] === 2) {
                out.openCells++;
                const i = k % ni;
                const j = (k - i) / ni;
                for (let dj = -grow; dj <= grow; dj++)
                    for (let di = -grow; di <= grow; di++) {
                        const x = i + di;
                        const y = j + dj;
                        if (x >= 0 && y >= 0 && x < ni && y < nj && state[y * ni + x] !== 0) open[y * ni + x] = 1;
                    }
            }

        const nearestPaint = (mid: P2): BandTri => {
            let src = paint[0]!;
            let dist = Infinity;
            for (const t of paint) {
                const d = Math.hypot(t.centre[0] - mid[0], t.centre[1] - mid[1]);
                if (d < dist) {
                    dist = d;
                    src = t;
                }
            }
            return src;
        };
        // A patch: `shape` clipped to each fan triangle, painted like the remade triangle nearest to `mid`.
        const emit = (
            shape: P2[],
            mid: P2,
            offset = back,
            edges: { floor?: number; roofOverlap?: number } = {},
        ): void => {
            const { floor, roofOverlap } = edges;
            const src = nearestPaint(mid);
            for (const t of fan) {
                const piece = tidy(clipToTriangle(shape, t), cell * 1e-4);
                if (piece.length < 3 || Math.abs(area2(piece)) < cell * cell * 1e-4) continue;
                if (Math.sign(area2(piece)) !== facing) piece.reverse();
                const base = out.positions.length / 3;
                for (const q of piece) {
                    const v = [0, 0, 0];
                    v[axis] = plane - normalSign * offset;
                    v[ua] = q[0];
                    v[va] = q[1];
                    if (roofOverlap !== undefined && Math.abs(v[1]! - box.max[1]!) <= PLANE_TOLERANCE)
                        v[1] = v[1]! + roofOverlap;
                    if (floor !== undefined) {
                        if (Math.abs(v[1]! - floor) <= PLANE_TOLERANCE) {
                            v[axis] = plane + normalSign * back;
                            v[1] = floor - back;
                        }
                        // Carry the narrow wall foot past the end of the tile so it overlaps the next
                        // module's foot where two perpendicular walls meet the floor.
                        const horizontal = ua === 1 ? va : ua;
                        if (Math.abs(v[horizontal]! - box.min[horizontal]!) <= PLANE_TOLERANCE)
                            v[horizontal] = v[horizontal]! - back;
                        else if (Math.abs(v[horizontal]! - box.max[horizontal]!) <= PLANE_TOLERANCE)
                            v[horizontal] = v[horizontal]! + back;
                    }
                    out.positions.push(v[0]!, v[1]!, v[2]!);
                    const n = [0, 0, 0];
                    n[axis] = normalSign * 127;
                    out.normals.push(n[0]!, n[1]!, n[2]!);
                }
                for (let k = 1; k + 1 < piece.length; k++) {
                    const ids = [0, k, k + 1];
                    out.polygons.push({
                        flags: src.flags & ~4,
                        texture: src.texture,
                        indices: ids.map((x) => base + x),
                        uvs: ids.flatMap((x) => uvAt(src, piece[x]!)),
                    });
                }
            }
        };

        // A face open everywhere is drawn whole. Otherwise open cells merged greedily into rectangles become patches.
        let cells = 0;
        let opened = 0;
        for (let k = 0; k < state.length; k++) {
            if (state[k]) cells++;
            if (open[k]) opened++;
        }
        const n = corners.length;
        const middle: P2 = [corners.reduce((t, q) => t + q[0], 0) / n, corners.reduce((t, q) => t + q[1], 0) / n];
        // A ceiling or floor face also gets the whole face as a backstop just past its deepest stone: it closes the pin
        // holes between the remade triangles (cracks the cover test cannot see). Back the solid walls of the straight
        // corridor kit the same way, behind the stone and within the original wall outline.
        if (axis !== 1 && opt.wallBackstop && deepest <= backstopLimit) {
            // The wall lining is farther behind the stone than the regular wall patch. Carry it past the
            // authored ceiling edge so an upward view cannot pass between the two recessed surfaces.
            emit(corners.slice(), middle, Math.max(back, deepest + back / 2), {
                roofOverlap: backstopLimit + back / 2,
            });
        }
        if (axis === 1 && deepest <= backstopLimit) {
            const offset = Math.max(back, deepest + back / 2);
            emit(corners.slice(), middle, offset);
            const edgeRows: ([number, number][] | undefined)[] = [];
            // Join the recessed ceiling/floor backstop to wall patches at shared edges. Both are shifted away
            // from the room, so a view through the corner can otherwise miss both faces.
            for (let i = 0; i < n; i++) {
                const a = corners[i]!;
                const b = corners[(i + 1) % n]!;
                const fixed = a.findIndex((p, k) => Math.abs(p - b[k]!) <= PLANE_TOLERANCE);
                if (fixed < 0 || Math.abs(a[1 - fixed]! - b[1 - fixed]!) <= PLANE_TOLERANCE) continue;
                const sideAxis = fixed === 0 ? ua : va;
                const side = a[fixed]!;
                const wall = ootf.polygons.find(
                    (wall) =>
                        wall !== poly &&
                        wall.indices.every((v) => Math.abs(P(ootf.positions, v, sideAxis) - side) <= PLANE_TOLERANCE) &&
                        [a, b].every((q) =>
                            wall.indices.some(
                                (v) =>
                                    Math.abs(P(ootf.positions, v, axis) - plane) <= PLANE_TOLERANCE &&
                                    to2(ootf.positions, v).every((p, k) => Math.abs(p - q[k]!) <= PLANE_TOLERANCE),
                            ),
                        ),
                );
                if (!wall || offset <= 0) continue;
                const wallCorners: P2[] = wall.indices.map((v) => [
                    P(ootf.positions, v, (sideAxis + 1) % 3),
                    P(ootf.positions, v, (sideAxis + 2) % 3),
                ]);
                const direction = -Math.sign(area2(wallCorners));
                if (!direction) continue;
                const base = out.positions.length / 3;
                const src = nearestPaint([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
                const wallHeight = Math.max(
                    ...wall.indices.map((v) => normalSign * (P(ootf.positions, v, axis) - plane)),
                );
                const overlap = Math.min(cell, wallHeight);
                // Inner arch faces have no recessed wall patch. Join them at the authored edge so the return
                // still covers the end of the arch when viewed along its side.
                const wallOffset =
                    Math.abs(side - box.min[sideAxis]!) <= PLANE_TOLERANCE ||
                    Math.abs(side - box.max[sideAxis]!) <= PLANE_TOLERANCE
                        ? back
                        : 0;
                const rows = [
                    { y: plane, sideOffset: wallOffset, uvOffset: offset },
                    { y: plane - normalSign * offset, sideOffset: 0, uvOffset: 0 },
                ];
                // Extend one cell behind the wall patch so raster rounding along its small triangles cannot uncover
                // the join. Bias the end farther back to keep the overlapping faces from fighting for depth.
                if (overlap > PLANE_TOLERANCE)
                    rows.unshift({
                        y: plane + normalSign * overlap,
                        sideOffset: wallOffset + back / 4,
                        uvOffset: offset + overlap,
                    });
                const uvs = rows.flatMap(({ y, sideOffset, uvOffset }) =>
                    [a, b].flatMap((q) => {
                        const v = [0, 0, 0];
                        v[axis] = y;
                        v[ua] = q[0];
                        v[va] = q[1];
                        v[sideAxis] = side - direction * sideOffset;
                        out.positions.push(...v);
                        const normal = [0, 0, 0];
                        normal[sideAxis] = direction * 127;
                        out.normals.push(...normal);
                        const uvPoint: P2 = [q[0], q[1]];
                        uvPoint[fixed] = side - direction * uvOffset;
                        return uvAt(src, uvPoint);
                    }),
                );
                edgeRows[i] = rows.map((_, j) => [base + j * 2, base + j * 2 + 1]);
                for (let j = 0; j < rows.length - 1; j++) {
                    const k = j * 2;
                    for (const indices of [
                        [k, k + 1, k + 3],
                        [k, k + 3, k + 2],
                    ])
                        out.polygons.push({
                            flags: src.flags & ~4,
                            texture: src.texture,
                            indices: indices.map((v) => base + v),
                            uvs: indices.flatMap((v) => uvs.slice(v * 2, v * 2 + 2)),
                        });
                }
            }
            // A recessed return ends away from the adjoining return at a three-way corner. Join their
            // end profiles using the same vertices so the rasterizer has no open edge between them.
            const point = (v: number): P2 => [out.positions[v * 3 + ua]!, out.positions[v * 3 + va]!];
            const same = (a: number, b: number): boolean =>
                out.positions
                    .slice(a * 3, a * 3 + 3)
                    .every((p, k) => Math.abs(p - out.positions[b * 3 + k]!) <= PLANE_TOLERANCE);
            for (let i = 0; i < n; i++) {
                const prev = edgeRows[(i + n - 1) % n];
                const next = edgeRows[i];
                if (!prev || !next || prev.length !== next.length) continue;
                const src = nearestPaint(corners[i]!);
                for (let j = 0; j < prev.length - 1; j++) {
                    const a = prev[j]![1];
                    const b = next[j]![0];
                    const c = next[j + 1]![0];
                    const d = prev[j + 1]![1];
                    const triangles = [...(same(a, b) ? [] : [[a, b, c]]), ...(same(c, d) ? [] : [[a, c, d]])];
                    for (const indices of triangles)
                        out.polygons.push({
                            flags: src.flags & ~4,
                            texture: src.texture,
                            indices,
                            uvs: indices.flatMap((v) => uvAt(src, point(v))),
                        });
                }
            }
        }
        if (axis !== 1 && back > 0) {
            const vertical = ua === 1 ? 0 : 1;
            const floor = lo[vertical]!;
            const roof = box.max[1]!;
            // A roofed tile's wall meets the separate terrain floor at the grid plane. Carry the wall patch
            // across that contact so the backward offset cannot expose the ground behind the wall.
            if (
                Math.abs(floor - box.min[1]!) <= PLANE_TOLERANCE &&
                Math.abs(hi[vertical]! - roof) <= PLANE_TOLERANCE &&
                ootf.polygons.some((q) =>
                    q.indices.every((v) => Math.abs(P(ootf.positions, v, 1) - roof) <= PLANE_TOLERANCE),
                )
            ) {
                const top: P2 = [...hi];
                top[vertical] = Math.min(floor + cell, top[vertical]!);
                const [x0, y0] = lo;
                const [x1, y1] = top;
                emit(
                    [
                        [x0, y0],
                        [x1, y0],
                        [x1, y1],
                        [x0, y1],
                    ],
                    [(x0 + x1) / 2, (y0 + y1) / 2],
                    back * 1.25,
                    { floor },
                );
            }
        }
        if (cells && opened === cells) {
            emit(corners.slice(), middle);
            continue;
        }
        const taken = new Uint8Array(ni * nj);
        const free = (i: number, j: number) => open[j * ni + i] === 1 && !taken[j * ni + i];
        for (let j = 0; j < nj; j++) {
            for (let start = 0; start < ni; start++) {
                if (!free(start, j)) continue;
                let i = start;
                while (i < ni && free(i, j)) i++;
                let rows = 1;
                for (;;) {
                    const y = j + rows;
                    if (y >= nj) break;
                    let all = true;
                    for (let x = start; x < i && all; x++) all = free(x, y);
                    if (!all) break;
                    rows++;
                }
                for (let y = j; y < j + rows; y++) for (let x = start; x < i; x++) taken[y * ni + x] = 1;
                const x0 = (i0 + start) * cell;
                const x1 = (i0 + i) * cell;
                const y0 = (j0 + j) * cell;
                const y1 = (j0 + j + rows) * cell;
                const rect: P2[] = [
                    [x0, y0],
                    [x1, y0],
                    [x1, y1],
                    [x0, y1],
                ];
                emit(rect, [(x0 + x1) / 2, (y0 + y1) / 2]);
            }
        }
    }
    return out;
}
