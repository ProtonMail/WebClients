import { describe, expect, it } from 'vitest';

import { getKindLimitMessage, getLimitReason } from './LimitNotice';

describe('getKindLimitMessage', () => {
    it('gives a free account its monthly allowance of documents and images', () => {
        expect(getKindLimitMessage('registered', 'documents')).toBe(
            'Free accounts can translate 3 documents per month. Upgrade to unlock more private translations.'
        );
        expect(getKindLimitMessage('registered', 'images')).toBe(
            'Free accounts can translate 3 images per month. Upgrade to unlock more private translations.'
        );
    });

    it('offers a paid plan the Lumo translation API', () => {
        expect(getKindLimitMessage('paid', 'documents')).toBe(
            'You have hit the monthly document translation limit. Upgrade to a plan with Lumo translation API to translate even more documents.'
        );
        expect(getKindLimitMessage('paid', 'images')).toBe(
            'You have hit the monthly image translation limit. Upgrade to a plan with Lumo translation API to translate even more images.'
        );
    });

    it('leaves visitors, API plans and text to the general limit message', () => {
        expect(getKindLimitMessage('free', 'documents')).toBeUndefined();
        expect(getKindLimitMessage('api', 'images')).toBeUndefined();
        expect(getKindLimitMessage('paid', undefined)).toBeUndefined();
    });
});

describe('getLimitReason', () => {
    it('names the allowance that was reached', () => {
        expect(getLimitReason('documents')).toBe('documentLimit');
        expect(getLimitReason('images')).toBe('imageLimit');
        expect(getLimitReason(undefined)).toBe('limit');
    });
});
