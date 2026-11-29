import { describe, expect, it } from 'vitest';
import type { OdbClass } from '../src/odb.ts';
import {
    BREATH_STAND_INS,
    CONVERTED_BREATH_HUD_INDEX,
    breathStandIn,
    isArenaPowerUp,
    powerUpHudIndex,
} from '../src/ootfbreath.ts';
import type { Ps2OdbIn } from '../src/ootfclass.ts';
import { REFERENCE_ENGINES } from '../src/ootfcoverage.ts';

function powerUp(id: number, name: string, weapon: number, alt: number): OdbClass {
    return {
        id,
        name,
        group: 1,
        rflClass: 57,
        runtimeClass: 0x10039,
        model: null,
        fields: [
            { name: 'Activation Sound', type: 5 },
            { name: 'Weapon', type: 0x4003 },
            { name: 'Alt. Weapon', type: 0x4003 },
            { name: 'Special Effect', type: 0x5003 },
        ],
        data: [7, weapon, alt, 0],
    };
}

const odb: Ps2OdbIn = {
    file: 'RESOURES.ODB',
    dbIndex: 3,
    classes: new Map([
        [1, powerUp(1, '#1 Fireball Power Up', 500, 501)],
        [2, powerUp(2, '#3 Ice Power Up', 600, 601)],
    ]),
};
const target = { rfl: 57, file: 'RESOURES.ODB' };

describe('OotF dragon power-up breath', () => {
    it('gives a PC-only fire breath the native fireball power-up breath of the same field', () => {
        expect(breathStandIn(target, 'Weapon', { rflClass: 48 }, [odb])).toEqual({
            ref: 500,
            powerUp: '#1 Fireball Power Up',
        });
        expect(breathStandIn(target, 'Alt. Weapon', { rflClass: 21 }, [odb])?.ref).toBe(501);
        expect(breathStandIn(target, 'Weapon', { rflClass: 108 }, [odb])?.ref).toBe(500);
        expect(breathStandIn(target, 'Weapon', { rflClass: 42 }, [odb])?.ref).toBe(600);
    });

    it('leaves other classes, fields, projectiles and other ODBs alone', () => {
        expect(breathStandIn({ rfl: 14, file: 'RESOURES.ODB' }, 'Weapon', { rflClass: 48 }, [odb])).toBeNull();
        expect(breathStandIn(target, 'Special Effect', { rflClass: 48 }, [odb])).toBeNull();
        expect(breathStandIn(target, 'Weapon', { rflClass: 70 }, [odb])).toBeNull();
        expect(breathStandIn(target, 'Weapon', undefined, [odb])).toBeNull();
        expect(breathStandIn({ rfl: 57, file: 'FX.ODB' }, 'Weapon', { rflClass: 48 }, [odb])).toBeNull();
    });

    it('only stands in for projectiles the converter cannot carry', () => {
        for (const rfl of BREATH_STAND_INS.keys()) expect(REFERENCE_ENGINES.has(rfl)).toBe(true);
    });

    it('keeps the arena power-ups out (their breath comes from the host)', () => {
        expect(isArenaPowerUp({ name: 'Multi Fire PwrUp' }, 'Common/Resources/Resources')).toBe(true);
        expect(isArenaPowerUp({ name: 'QOD Standard Weapon' }, 'Common/Resources/Resources')).toBe(true);
        expect(isArenaPowerUp({ name: 'Some Power Up' }, 'Common/Multiplayer/Multiplayer Common')).toBe(true);
        expect(isArenaPowerUp({ name: 'Fireball Power Up' }, 'Common/Resources/Resources')).toBe(false);
        expect(isArenaPowerUp({ name: 'Multiplier' }, undefined)).toBe(false);
    });
});

describe('powerUpHudIndex', () => {
    const fields = [{ name: 'Weapon' }, { name: 'Alt. Weapon' }, { name: 'HUD Bitmap Index' }];
    const natives = [
        { fields, data: [13322, 10724, 0] }, // fire
        { fields, data: [13604, 13809, 2] }, // ice
        { fields, data: [10735, 10736, 3] }, // lightning
    ];

    it('takes the icon of the disc power-up with the same breath', () => {
        expect(powerUpHudIndex(fields, [10735, 10736, 0], natives)).toBe(3);
        expect(powerUpHudIndex(fields, [13604, 18244, 0], natives)).toBe(2);
        expect(powerUpHudIndex(fields, [0, 13809, 0], natives)).toBe(2);
        expect(powerUpHudIndex(fields, [13322, 10724, 0], natives)).toBe(0);
    });

    it('gives a breath converted from the PC the green orb', () => {
        expect(powerUpHudIndex(fields, [18299, 0, 0], natives)).toBe(CONVERTED_BREATH_HUD_INDEX);
    });

    it('keeps the ice orb when both Ice attacks are converted', () => {
        expect(powerUpHudIndex(fields, [18677, 18244, 0], natives, 'Ice Quickening Powerup On')).toBe(2);
    });

    it('leaves a power-up without a breath or without the field alone', () => {
        expect(powerUpHudIndex(fields, [0, 0, 1], natives)).toBeNull();
        expect(powerUpHudIndex(fields.slice(0, 2), [18299, 0], natives)).toBeNull();
    });
});
