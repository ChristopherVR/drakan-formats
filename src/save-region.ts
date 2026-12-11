import { zipSync, zlibSync } from 'fflate';
import {
    assembleSave,
    CLASS_OFFSET,
    isRynnClass,
    parseSave,
    SaveFieldError,
    TYPE_RECORD,
    type SaveFile,
} from './save.ts';

export type SaveRegion = 'pal' | 'usa';
const cards = { pal: 'BESCES-50006', usa: 'BASCUS-97128' };
const controllers = { pal: 0x52e5a0, usa: 0x52d920 };
const word = (data: Uint8Array, at: number) =>
    new DataView(data.buffer, data.byteOffset, data.length).getUint32(at, true);

export function playerRegion(data: Uint8Array, cells: number): SaveRegion | null {
    const at = cells + 1140;
    if (at + 20 >= data.length) return null;
    const marker = word(data, at);
    return marker === controllers.pal ? 'pal' : marker === controllers.usa ? 'usa' : null;
}

/** The English save controller has an extra zero word on PAL. Preserve all unrelated payloads. */
export function convertEnglishSave(save: SaveFile, target: SaveRegion): Uint8Array {
    if (
        save.version !== 0x101 ||
        !save.entries.some(
            (e) =>
                e.type === 0x22 &&
                new TextDecoder().decode(e.data.subarray(6, 22)).toLowerCase() === 'cdrom0:/english/',
        )
    )
        throw new SaveFieldError('Only English saves can be converted.');
    const players = save.entries.filter(
        (e) =>
            e.type === TYPE_RECORD &&
            e.data.length > 4000 &&
            word(e.data, 0) === 0xa50 &&
            isRynnClass(word(e.data, CLASS_OFFSET)),
    );
    if (players.length !== 1) throw new SaveFieldError('Expected one player record.');
    const player = players[0]!;
    const src = player.data;
    const from = target === 'usa' ? 'pal' : 'usa';
    let pos = -1;
    const view = new DataView(src.buffer, src.byteOffset, src.length);
    for (let i = 0; i + 4 <= src.length; i++) {
        if (view.getUint32(i, true) !== controllers[from]) continue;
        if (pos !== -1) throw new SaveFieldError('Ambiguous player controller.');
        pos = i;
    }
    if (
        pos < 1160 ||
        pos + 20 >= src.length ||
        word(src, pos - 1160) !== 0xffffffff ||
        word(src, pos - 1144) !== 0xffffffff ||
        word(src, pos + 4) !== 0 ||
        word(src, pos + 8) > 1 ||
        word(src, pos + 12) !== 0 ||
        (from === 'pal' && word(src, pos + 16) !== 0)
    )
        throw new SaveFieldError('Save layout does not match the source disc.');
    const data = new Uint8Array(src.length + (target === 'usa' ? -4 : 4));
    data.set(src.subarray(0, pos + 16));
    new DataView(data.buffer).setUint32(pos, controllers[target], true);
    data.set(src.subarray(pos + (from === 'pal' ? 20 : 16)), pos + (target === 'pal' ? 20 : 16));
    const entries = save.entries.map((e) => (e === player ? { ...e, data, raw: zlibSync(data) } : { ...e }));
    let end = 16;
    for (const e of [...entries].sort((a, b) => a.position - b.position)) {
        e.gap = new Uint8Array(-end & 3);
        end += e.gap.length + e.raw.length;
    }
    return assembleSave({ ...save, entries, tail: new Uint8Array(-end & 3) }).bytes;
}

/** A new ZIP keeps all companion level saves and pack requirements beside the converted save. */
export function convertSlot(folder: string, files: ReadonlyMap<string, Uint8Array>) {
    const match = /^(BESCES-50006|BASCUS-97128)Slot([1-9]|[12][0-9]|3[0-3])$/i.exec(folder);
    if (!match) throw new SaveFieldError('Choose one PAL or USA slot folder.');
    const target = match[1]!.toUpperCase() === cards.pal ? 'usa' : 'pal';
    const name = cards[target] + 'Slot' + match[2];
    const out: Record<string, Uint8Array> = {};
    let main = 0;
    for (const [file, bytes] of files) {
        if (/[\\/:]/.test(file)) throw new SaveFieldError('Expected files directly inside one slot.');
        if (/\.(rsg|rlt)$/i.test(file)) {
            if (!/^level /i.test(file)) throw new SaveFieldError('Only The Ancients’ Gates saves are supported.');
            if (/\.rsg$/i.test(file)) main++;
            out[name + '/' + file] = convertEnglishSave(parseSave(bytes), target);
        } else if (/^(icon\.sys|foldericon\.ico)$|\.(rsg|rlt)\.mods$/i.test(file)) out[name + '/' + file] = bytes;
    }
    if (main !== 1) throw new SaveFieldError('Expected one .rsg file in the slot.');
    return { name, bytes: zipSync(out, { level: 0 }) };
}
