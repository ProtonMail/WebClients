import { MIME_TYPES } from '@proton/shared/lib/constants';
import { PACKAGE_TYPE } from '@proton/shared/lib/mail/mailSettings';

import { getRequiredMimeTypes } from './getRequiredMimeTypes';

const plain = {
    mimeType: MIME_TYPES.PLAINTEXT,
    pgpScheme: PACKAGE_TYPE.SEND_CLEAR,
    encrypt: false,
    sign: false,
};
const pgpMime = { ...plain, mimeType: MIME_TYPES.MIME, pgpScheme: PACKAGE_TYPE.SEND_PGP_MIME };

describe('getRequiredMimeTypes', () => {
    it('ignores missing preferences', () => {
        expect(getRequiredMimeTypes({ missing: undefined })).toEqual([]);
    });

    it.each([
        { encrypt: true, sign: false, expected: MIME_TYPES.MIME },
        { encrypt: false, sign: true, expected: MIME_TYPES.MIME },
        { encrypt: true, sign: true, expected: MIME_TYPES.MIME },
        { encrypt: false, sign: false, expected: MIME_TYPES.DEFAULT },
    ])('selects $expected for PGP/MIME with encrypt=$encrypt and sign=$sign', ({ encrypt, sign, expected }) => {
        expect(getRequiredMimeTypes({ recipient: { ...pgpMime, encrypt, sign } })).toEqual([expected]);
    });

    it('keeps signed inline PGP in plain text', () => {
        const inline = { ...plain, pgpScheme: PACKAGE_TYPE.SEND_PGP_INLINE, sign: true };
        expect(getRequiredMimeTypes({ recipient: inline })).toEqual([MIME_TYPES.PLAINTEXT]);
    });

    it('returns each required package once in MIME type order across mixed recipients', () => {
        expect(
            getRequiredMimeTypes({
                html: { ...plain, mimeType: MIME_TYPES.DEFAULT },
                plain,
                inline: { ...plain, pgpScheme: PACKAGE_TYPE.SEND_PGP_INLINE, sign: true },
                signed: { ...pgpMime, sign: true },
            })
        ).toEqual([MIME_TYPES.MIME, MIME_TYPES.PLAINTEXT, MIME_TYPES.DEFAULT]);
    });

    it('keeps an explicitly requested plain text body alongside the PGP/MIME package', () => {
        expect(
            getRequiredMimeTypes({
                recipient: { ...pgpMime, mimeType: MIME_TYPES.PLAINTEXT, encrypt: true },
            })
        ).toEqual([MIME_TYPES.MIME, MIME_TYPES.PLAINTEXT]);
    });
});
