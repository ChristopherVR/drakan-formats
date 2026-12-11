import { describe, expect, it } from 'vitest';
import { unzipSync } from 'fflate';
import { convertEnglishSave, convertSlot, parseSave } from '../src/index.ts';
import { buildSave } from './savefixture.ts';

function fixture(language = 'English') {
    const data = new Uint8Array(5000);
    const dv = new DataView(data.buffer);
    for (const [at, value] of [
        [0, 0xa50],
        [8, 0x1b081069],
        [840, 0xffffffff],
        [856, 0xffffffff],
        [2000, 0x52e5a0],
        [2008, 1],
        [2020, 1234],
    ] as const)
        dv.setUint32(at, value, true);
    return buildSave([
        { type: 0x102, id: 53, data },
        { type: 0x22, id: 0, data: new TextEncoder().encode('......cdrom0:/' + language + '/Common') },
    ]);
}
describe('English slot conversion', () => {
    it('round trips player and companion records without mutating the original', () => {
        const file = 'Level 1A - Surdana.rsg';
        const level = 'Level 2 - Shadowmire.rlt';
        const src = fixture();
        const files = new Map([
            [file, src],
            [level, src],
            [file + '.mods', new Uint8Array([1, 2])],
        ]);
        const usa = convertSlot('BESCES-50006Slot33', files);
        expect(usa.name).toBe('BASCUS-97128Slot33');
        const unpacked = unzipSync(usa.bytes);
        const read = (path: string) => unpacked[usa.name + '/' + path]!;
        expect(read(file + '.mods')).toEqual(files.get(file + '.mods'));
        for (const path of [file, level]) {
            const input = parseSave(read(path));
            expect(input.entries[0]!.data.length).toBe(4996);
            const output = parseSave(convertEnglishSave(input, 'pal'));
            expect(output.entries.map((e) => e.data)).toEqual(parseSave(src).entries.map((e) => e.data));
        }
        expect(src).toEqual(fixture());
    });
    it('rejects other languages and incorrect source layouts', () => {
        expect(() => convertEnglishSave(parseSave(fixture('French')), 'usa')).toThrow(/English/);
        expect(() => convertEnglishSave(parseSave(fixture()), 'pal')).toThrow(/layout/);
    });
});
