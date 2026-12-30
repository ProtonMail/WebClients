import type { PublicKeyReference } from '@protontech/crypto';
import { CryptoProxy } from '@protontech/crypto';

import { MIME_TYPES } from '@proton/shared/lib/constants';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import { PACKAGE_TYPE } from '@proton/shared/lib/mail/mailSettings';

import type { MessageStateWithDataFull, PublicPrivateKey } from '../../../store/messages/messagesTypes';
import type { SendPreferences } from '../interface';
import { generateDraftPackages } from './generateDraftPackages';

vi.mock('@protontech/crypto', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    CryptoProxy: {
        generateSessionKey: vi.fn(async () => ({ algorithm: 'aes256', data: new Uint8Array([1]) })),
        encryptMessage: vi.fn(async () => ({ message: new Uint8Array([2]) })),
        encryptSessionKey: vi.fn(async () => new Uint8Array([3])),
    },
}));

it('encrypts one plain text body and attaches a key packet only for the Proton recipient', async () => {
    const recipientKey = {} as PublicKeyReference;
    const clearPrefs: SendPreferences = {
        mimeType: MIME_TYPES.PLAINTEXT,
        pgpScheme: PACKAGE_TYPE.SEND_CLEAR,
        encrypt: false,
        sign: false,
        hasApiKeys: false,
        hasPinnedKeys: false,
        encryptionDisabled: false,
        isInternal: false,
    };
    const packages = await generateDraftPackages({
        message: {
            data: { MIMEType: MIME_TYPES.PLAINTEXT },
            messageDocument: { plainText: 'Hello' },
        } as MessageStateWithDataFull,
        messageKeys: { encryptionKey: {} } as PublicPrivateKey,
        emails: ['external@example.test', 'internal@example.test'],
        mapSendPrefs: {
            'external@example.test': clearPrefs,
            'internal@example.test': {
                ...clearPrefs,
                pgpScheme: PACKAGE_TYPE.SEND_PM,
                encrypt: true,
                isInternal: true,
                hasApiKeys: true,
                publicKeys: [recipientKey],
            },
        },
        getAttachment: vi.fn(),
        onUpdateAttachment: vi.fn(),
        api: vi.fn() as Api,
    });

    expect(CryptoProxy.encryptMessage).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ textData: 'Hello' }));
    expect(CryptoProxy.encryptSessionKey).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ encryptionKeys: recipientKey })
    );
    const pack = packages[MIME_TYPES.PLAINTEXT];
    expect(pack?.Body).toEqual(new Uint8Array([2]));
    expect(pack?.BodyKey).toEqual({ Algorithm: 'aes256', Key: 'AQ==' });
    expect(pack?.Addresses?.['external@example.test']).not.toHaveProperty('BodyKeyPacket');
    expect(pack?.Addresses?.['internal@example.test']).toMatchObject({ BodyKeyPacket: 'Aw==' });
    expect(pack?.Addresses?.['internal@example.test']).not.toHaveProperty('PublicKey');
});
