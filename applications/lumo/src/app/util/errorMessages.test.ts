import { LUMO_USER_TYPE } from '../types';
import { getExceedTierErrorMessage, getExceededTierErrorTitle, getPaidLimitMessage } from './errorMessages';

describe('getExceededTierErrorTitle', () => {
    it('names Lite when only the Lite pool is exhausted', () => {
        const title = getExceededTierErrorTitle({ lite: 0, max: 20 }, 'lumo-lite');

        expect(title).toContain('Lumo 2.0 Lite');
        expect(title).not.toContain('Lumo 2.0 Max');
    });

    it('names Max when only the Max pool is exhausted', () => {
        const title = getExceededTierErrorTitle({ lite: 100, max: 0 }, 'lumo-max');

        expect(title).toContain('Lumo 2.0 Max');
        expect(title).not.toContain('Lumo 2.0 Lite');
    });

    it('names Apertus when its shared Lite pool is exhausted', () => {
        const title = getExceededTierErrorTitle({ lite: 0, max: 20 }, 'apertus-15');

        expect(title).toContain('Apertus 1.5');
    });
});

describe('getExceedTierErrorMessage', () => {
    it('promises higher chat limits, not unlimited chats, with the Lumo 2026 plans', () => {
        expect(getExceedTierErrorMessage(LUMO_USER_TYPE.FREE, { isLumoPlans2026: true })).toContain(
            'higher chat limits'
        );
        expect(getExceedTierErrorMessage(LUMO_USER_TYPE.FREE)).toContain('unlimited chats');
    });

    it('answers paid users instead of throwing', () => {
        expect(getExceedTierErrorMessage(LUMO_USER_TYPE.PAID)).toBe(
            "You've reached your limit for now. Try again later."
        );
    });
});

describe('getPaidLimitMessage', () => {
    it('suggests the other model or waiting', () => {
        expect(getPaidLimitMessage({ askAdmin: false, canSwitchTo: 'Lumo 2.0 Max' })).toBe(
            'Switch to Lumo 2.0 Max or try again later.'
        );
        expect(getPaidLimitMessage({ askAdmin: true, canSwitchTo: 'Lumo 2.0 Max' })).toBe(
            'Switch to Lumo 2.0 Max, try again later, or talk to your admin about a higher plan.'
        );
    });

    it('drops the switch when both models are used up', () => {
        expect(getPaidLimitMessage({ askAdmin: false })).toBe('Try again later.');
        expect(getPaidLimitMessage({ askAdmin: true })).toBe(
            'Try again later, or talk to your admin about a higher plan.'
        );
    });

    it('says which model the composer moved to', () => {
        expect(getPaidLimitMessage({ askAdmin: false, switchedTo: 'Lumo 2.0 Lite' })).toBe(
            "We've switched you to Lumo 2.0 Lite, which is still available."
        );
        expect(getPaidLimitMessage({ askAdmin: true, switchedTo: 'Lumo 2.0 Lite' })).toBe(
            "We've switched you to Lumo 2.0 Lite, which is still available. Talk to your admin about a higher plan."
        );
    });

    it('never mentions numbers or reset times', () => {
        const messages = [
            getPaidLimitMessage({ askAdmin: false }),
            getPaidLimitMessage({ askAdmin: true, canSwitchTo: 'Lumo 2.0 Max' }),
            getPaidLimitMessage({ askAdmin: true, switchedTo: 'Lumo 2.0 Lite' }),
        ];
        for (const message of messages) {
            expect(message.replace(/Lumo 2\.0/g, '')).not.toMatch(/\d|today|tomorrow|week|hour/i);
        }
    });
});
