// Order of the Flame "Quickening Effect" (PC engine 80) in the power-up scenes.
//
// When Arokh takes a Quickening crystal (Wartok, Grotto, Alwarren, Volcano), a scene of 30 to 43 s holds him hovering
// and sends a message to the level's Quickening Effect: sparks, orbiting flares and lightning around him (class fields:
// spark model and density, two flare rings of 1500 / 3000 units, a "Lightning Object"). The PC engine draws it around
// the dragon, not where the effect object stands: the four objects stand 5000 to 26000 units from the scene's Arokh
// (Wartok 20000 under him in the canyon, Grotto 25700 above him). The PS2 has no engine 80 and the Particle Spawner that
// stands in draws nothing in game, so the 41 s scene showed Arokh hovering with nothing round him (journal
// 2026-11-28/arokh-powerup-scene.md). Each effect gets a lightning generator (ootfgenerators.ts
// `addQuickeningGenerators`); the scene moves it onto Arokh, starts it with the effect's message and stops it at the
// scene's end.

import { view } from './bytes.ts';
import type { PcAction, PcSequence } from './ootfseq.ts';

const TRANSFORM_ACTION = 0;
const ANIMATION_ACTION = 1;
const MESSAGE_ACTION = 7;
const ON = 4097;
const OFF = 4098;
const TAKEOFF_KEY_WINDOW = 1 / 30;

/** Position words of a PC transform key (quat xyzw, then x y z). */
const keyPosition = (x: PcAction): [number, number, number] => {
    const dv = view(x.payload);
    return [dv.getFloat32(16, true), dv.getFloat32(20, true), dv.getFloat32(24, true)];
};

function transformAt(time: number, pos: readonly number[]): PcAction {
    const payload = new Uint8Array(36);
    const dv = view(payload);
    dv.setFloat32(12, 1, true); // identity rotation
    pos.forEach((v, i) => dv.setFloat32(16 + 4 * i, v, true));
    return { type: TRANSFORM_ACTION, time, payload };
}

function messageAt(time: number, code: number): PcAction {
    const payload = new Uint8Array(8);
    view(payload).setUint32(0, code, true);
    return { type: MESSAGE_ACTION, time, payload };
}

/**
 * For each Quickening Effect the scene messages (keys of `generatorOf`, PC object ids) one more actor, its generator:
 * moved to the scene dragon's transform, sent On, then sent Off at the scene's last action. A transform immediately
 * after the message can be the takeoff cut, as in Volcanic. Start the effect at that airborne key.
 */
export function quickeningAtDragon(
    seq: PcSequence,
    generatorOf: ReadonlyMap<number, number>,
    dragons: ReadonlySet<number>,
    magmaPickup?: number,
): PcSequence {
    if (!generatorOf.size || !dragons.size) return seq;
    const arokh = seq.actors.find((a) => a.actorType === 1 && dragons.has(a.objectId));
    const keys = (arokh?.actions ?? []).filter((x) => x.type === TRANSFORM_ACTION).sort((p, q) => p.time - q.time);
    if (!keys.length) return seq;
    const end = Math.max(0, ...seq.actors.flatMap((a) => a.actions.map((x) => x.time)));
    let next = seq.actors.reduce((m, a) => Math.max(m, a.id), 0) + 1;
    const add = [];
    let actors = seq.actors;
    for (const a of seq.actors) {
        const generator = a.actorType === 1 ? generatorOf.get(a.objectId) : undefined;
        if (generator === undefined || seq.actors.some((b) => b.actorType === 1 && b.objectId === generator)) continue;
        const start = a.actions.filter((x) => x.type === MESSAGE_ACTION).sort((p, q) => p.time - q.time)[0];
        if (!start) continue;
        const cut = keys.find((k) => k.time >= start.time && k.time - start.time <= TAKEOFF_KEY_WINDOW);
        const key = cut ?? [...keys].reverse().find((k) => k.time <= start.time) ?? keys[0]!;
        const at = cut?.time ?? start.time;
        const actions = [transformAt(at, keyPosition(key)), messageAt(at, ON)];
        if (end > at) actions.push(messageAt(end, OFF));
        add.push({ ...a, name: `${a.name} Bolts`, id: next++, objectId: generator, actions });
        if (seq.name !== '9.6b' || magmaPickup === undefined || !arokh || !cut) continue;

        // Volcanic briefly gives Arokh back to the controller before the aerial cut. Restart the authored hover
        // after that handoff, which can replace it with a ground animation. The scene can reach the cut through
        // its own detector without the dragon first crossing the detector that reveals the crystal.
        const hover = arokh.actions
            .filter((x) => x.type === ANIMATION_ACTION && x.time < at && view(x.payload).getUint32(0, true) === 0)
            .sort((p, q) => q.time - p.time)[0];
        if (hover)
            actors = actors.map((b) => (b === arokh ? { ...b, actions: [...b.actions, { ...hover, time: at }] } : b));
        add.push({
            ...a,
            name: 'Magma crystal release',
            id: next++,
            objectId: magmaPickup,
            actions: [messageAt(0, ON)],
        });
    }
    return add.length ? { ...seq, actors: [...actors, ...add] } : seq;
}
