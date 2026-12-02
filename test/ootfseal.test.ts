import { describe, expect, it } from 'vitest';
import type { NeutralPoly } from '../src/ootfmodel.ts';
import { sealPatches } from '../src/ootfseal.ts';

// An OotF tile: a wall on the box plane z = 0 (x, y in 0..1) whose front shows -z (PC winding: the reverse of the
// right-hand normal), and a cross wall inside the box (x = 0.5).
const ootf = {
    positions: Float32Array.from([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0.5, 0, 0, 0.5, 0, 1, 0.5, 1, 1, 0.5, 1, 0]),
    polygons: [{ indices: [0, 1, 2, 3] }, { indices: [4, 5, 6, 7] }],
};

/** A remade wall: a slab slightly behind the face (z > 0) covering x from 0 to `right`, textured 3, UV = (x, y). */
function remake(right: number, z = 0.05): { positions: Float32Array; polygons: NeutralPoly[] } {
    return {
        positions: Float32Array.from([0, 0, z, right, 0, z, right, 1, z, 0, 1, z]),
        polygons: [{ flags: 6, texture: 3, indices: [0, 1, 2, 3], uvs: [0, 0, right, 0, right, 1, 0, 1] }],
    };
}

const cell = 1 / 16;
const area = (s: ReturnType<typeof sealPatches>, pick: (x: number) => boolean) => {
    let a = 0;
    for (const q of s.polygons) {
        const p = q.indices.map((v) => [s.positions[v * 3]!, s.positions[v * 3 + 1]!]);
        const c = p.reduce((m, v) => m + v[0]!, 0) / p.length;
        if (!pick(c)) continue;
        a +=
            Math.abs(
                (p[1]![0]! - p[0]![0]!) * (p[2]![1]! - p[0]![1]!) - (p[1]![1]! - p[0]![1]!) * (p[2]![0]! - p[0]![0]!),
            ) / 2;
    }
    return a;
};

describe('sealPatches', () => {
    it('closes the part of a box face the remake leaves open, on the plane, with the remake texture continued', () => {
        const s = sealPatches({ ootf, disc: remake(0.5) }, { cell, back: 0 });
        expect(s.openCells).toBe(8 * 16);
        expect(s.polygons.length).toBeGreaterThan(0);
        for (let i = 2; i < s.positions.length; i += 3) expect(s.positions[i]).toBe(0);
        // Grown by one cell under the stone edge, no further.
        expect(area(s, () => true)).toBeCloseTo(0.5 + cell, 5);
        for (const q of s.polygons) {
            expect(q.texture).toBe(3);
            expect(q.flags & 4).toBe(0);
            q.indices.forEach((v, k) => {
                expect(q.uvs[k * 2]).toBeCloseTo(s.positions[v * 3]!, 5);
                expect(q.uvs[k * 2 + 1]).toBeCloseTo(s.positions[v * 3 + 1]!, 5);
            });
        }
    });

    it('leaves a box face the remake covers, and faces inside the box, alone', () => {
        expect(sealPatches({ ootf, disc: remake(1) }, { cell }).polygons).toEqual([]);
        // The cross wall at x = 0.5 is not on the box: nothing there although no remade triangle faces it.
        const s = sealPatches({ ootf, disc: remake(1) }, { cell });
        expect(s.openCells).toBe(0);
    });

    it('does not count remade stone further from the plane than the depth as cover', () => {
        expect(sealPatches({ ootf, disc: remake(1, 0.5) }, { cell, depth: 0.3 }).polygons).toEqual([]);
        const far = { positions: Float32Array.from([...remake(1, 0.05).positions, ...remake(1, 0.6).positions]) };
        const disc = {
            positions: far.positions,
            polygons: [{ flags: 2, texture: 1, indices: [4, 5, 6, 7], uvs: [0, 0, 1, 0, 1, 1, 0, 1] }],
        };
        // Only a far slab: no band triangle, so the face is not a seam of this piece and stays unsealed.
        expect(sealPatches({ ootf, disc }, { cell, depth: 0.3 }).polygons).toEqual([]);
    });

    it('does not count stone in front of the face as cover', () => {
        // The slab stands 0.05 in front of the face: a glancing view passes behind it, so the whole face is sealed.
        const s = sealPatches({ ootf, disc: remake(1, -0.05) }, { cell });
        expect(s.openCells).toBe(16 * 16);
        expect(area(s, () => true)).toBeCloseTo(1, 5);
    });

    it('draws the patches a little behind the face', () => {
        const s = sealPatches({ ootf, disc: remake(0.5) }, { cell, back: 0.004 });
        for (let i = 2; i < s.positions.length; i += 3) expect(s.positions[i]).toBeCloseTo(0.004, 6);
        // Merged into a few rectangles, not one patch per cell.
        expect(s.polygons.length).toBeLessThanOrEqual(4);
    });

    it('backs a ceiling with the whole face just past its deepest stone (pin holes), not a wall', () => {
        // A ceiling on the box top y = 1 (front shows -y) over a floor point, and a remade vault 0.02 above it.
        const ceiling = {
            positions: Float32Array.from([0, 1, 0, 0, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0]),
            polygons: [{ indices: [0, 1, 2, 3] }],
        };
        const vault = {
            positions: Float32Array.from([0, 1.02, 0, 0, 1.02, 1, 1, 1.02, 1, 1, 1.02, 0]),
            polygons: [{ flags: 2, texture: 5, indices: [0, 1, 2, 3], uvs: [0, 0, 0, 1, 1, 1, 1, 0] }],
        };
        const s = sealPatches({ ootf: ceiling, disc: vault }, { cell, back: 0.004 });
        expect(s.openCells).toBe(0);
        expect(s.polygons.length).toBe(2);
        for (let i = 1; i < s.positions.length; i += 3) expect(s.positions[i]).toBeCloseTo(1.022, 6);
        // The same stone behind a wall: no backstop.
        expect(sealPatches({ ootf, disc: remake(1, 0.02) }, { cell, back: 0.004 }).polygons).toEqual([]);
    });

    it('backs an opted-in corridor wall continuously behind its stone', () => {
        const s = sealPatches({ ootf, disc: remake(1, 0.02) }, { cell, back: 0.004, wallBackstop: true });
        expect(s.openCells).toBe(0);
        expect(area(s, () => true)).toBeCloseTo(1.052);
        for (let i = 2; i < s.positions.length; i += 3) expect(s.positions[i]).toBeCloseTo(0.022, 6);
    });

    it('joins a recessed ceiling backstop to the wall patch at their shared edge', () => {
        const tile = {
            positions: Float32Array.from([0, 1, 0, 0, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 1, 0, 0]),
            polygons: [{ indices: [0, 1, 2, 3] }, { indices: [5, 4, 0, 3] }],
        };
        const wall = remake(0.5, -0.02);
        const disc = {
            positions: Float32Array.from([0, 1.02, 0, 0, 1.02, 1, 1, 1.02, 1, 1, 1.02, 0, ...wall.positions]),
            polygons: [
                { flags: 2, texture: 5, indices: [0, 1, 2, 3], uvs: [0, 0, 0, 1, 1, 1, 1, 0] },
                ...wall.polygons.map((p) => ({ ...p, indices: p.indices.map((v) => v + 4) })),
            ],
        };
        const s = sealPatches({ ootf: tile, disc }, { cell, back: 0.004 });
        const join = s.polygons.filter((p) => p.texture === 5 && p.indices.every((v) => s.normals[v * 3 + 2] === 127));
        expect(join).toHaveLength(4);
        const edge = join.flatMap((p) => p.indices.map((v) => s.positions.slice(v * 3, v * 3 + 3)));
        expect(edge.filter(([, y, z]) => y === 1 - cell && z === -0.005)).not.toHaveLength(0);
        expect(
            edge.every(
                ([, y, z]) =>
                    (y === 1 && z === -0.004) ||
                    (y === 1 - cell && z === -0.005) ||
                    (Math.abs(y! - 1.022) < 1e-6 && z === 0),
            ),
        ).toBe(true);
        expect(Math.min(...edge.map(([x]) => x!))).toBe(0);
        expect(Math.max(...edge.map(([x]) => x!))).toBe(1);
        const foot = s.polygons
            .filter((p) => p.texture === 3)
            .flatMap((p) => p.indices.map((v) => s.positions.slice(v * 3, v * 3 + 3)));
        expect(foot.some(([, y, z]) => y === -0.004 && z === 0.004)).toBe(true);
        expect(foot.some(([, y, z]) => y === cell && z === -0.005)).toBe(true);
        expect(foot.some(([x, y]) => x === -0.004 && y === -0.004)).toBe(true);

        const corner = {
            positions: Float32Array.from([...tile.positions, 0, 0, 1]),
            polygons: [...tile.polygons, { indices: [4, 6, 1, 0] }],
        };
        const joined = sealPatches({ ootf: corner, disc }, { cell, back: 0.004 });
        expect(
            joined.polygons.some(
                (p) =>
                    p.indices.some((v) => joined.normals[v * 3] === 127) &&
                    p.indices.some((v) => joined.normals[v * 3 + 2] === 127),
            ),
        ).toBe(true);
        const interior = {
            positions: Float32Array.from([...tile.positions, 0, 0, -1, 1, 0, -1, 1, 1, -1]),
            polygons: [...tile.polygons, { indices: [6, 7, 8] }],
        };
        const recessed = sealPatches({ ootf: interior, disc }, { cell, back: 0.004 });
        expect(
            recessed.polygons.some(
                (p) => p.texture === 5 && p.indices.some((v) => recessed.positions[v * 3 + 2] === -0.001),
            ),
        ).toBe(true);
    });

    it('keeps the OotF winding', () => {
        const s = sealPatches({ ootf, disc: remake(0.5) }, { cell, back: 0 });
        for (const q of s.polygons) {
            const [a, b, c] = q.indices.map((v) => [s.positions[v * 3]!, s.positions[v * 3 + 1]!]);
            const turn = (b![0]! - a![0]!) * (c![1]! - a![1]!) - (b![1]! - a![1]!) * (c![0]! - a![0]!);
            expect(turn).toBeGreaterThan(0); // the OotF wall 0,1,2,3 turns counter-clockwise in x, y
        }
    });
});
