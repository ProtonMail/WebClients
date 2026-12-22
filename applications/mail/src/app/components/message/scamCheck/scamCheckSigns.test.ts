import { HTTP_ERROR_CODES } from '@proton/shared/lib/errors';

import { getScamCheckFailure } from './scamCheckSigns';
import { ScamCheckFailure, ScamCheckReplyError } from './scamCheckTypes';

describe('getScamCheckFailure', () => {
    it('reads a 429 as busy', () => {
        expect(getScamCheckFailure({ status: HTTP_ERROR_CODES.TOO_MANY_REQUESTS })).toBe(ScamCheckFailure.BUSY);
    });

    it.each([
        ['another HTTP error', { status: HTTP_ERROR_CODES.UNPROCESSABLE_ENTITY }],
        ['a reply that is not a verdict', new ScamCheckReplyError('bad reply')],
        ['a network error', new TypeError('Failed to fetch')],
        ['a thrown value that is not an object', undefined],
    ])('reads %s as a general failure', (_, error) => {
        expect(getScamCheckFailure(error)).toBe(ScamCheckFailure.GENERAL);
    });
});
