// @vitest-environment jsdom -- happy-dom rejects the quote-detection selector (:not(:empty) group)
import loudRejection from 'loud-rejection';

import type { EncryptionPreferences } from '@proton/mail-message/helpers/encryptionPreferences/encryptionPreferences';
import getSendPreferences from '@proton/mail-message/helpers/send/getSendPreferences';
import type { SendInfo } from '@proton/mail-message/models/crypto';
import { ADDRESS_FLAGS, MIME_TYPES, MIME_TYPES_MORE, PGP_SCHEMES } from '@proton/shared/lib/constants';
import type { Address, Recipient } from '@proton/shared/lib/interfaces/Address';
import { PACKAGE_TYPE } from '@proton/shared/lib/mail/mailSettings';

import { clearAll } from '../../test-helpers/helpers';
import { composerTestRenderHook } from '../../test-helpers/render';
import { useSendVerifications } from './useSendVerifications';

loudRejection();

const createDocument = (content: string): Element => {
    const newDocument = document.createElement('div');
    newDocument.innerHTML = content;
    return newDocument;
};

const mockAddresses: Pick<Address, 'ID' | 'Email' | 'Signature' | 'Flags'>[] = [
    {
        ID: 'address-123',
        Email: 'sender@test.email',
        Signature: 'Best regards, John Smith, For attached files, please email support@example.com',
    },
    {
        ID: 'address-byoe',
        Email: 'byoe@test.email',
        Signature: 'Best regards, John Smith, For attached files, please email support@example.com',
        Flags: ADDRESS_FLAGS.BYOE,
    },
];

const createMessage = (
    recipientEmailAddresses: string[],
    sender: Recipient = { Name: 'Sender', Address: mockAddresses[0].Email },
    MIMEType?: MIME_TYPES
) => ({
    data: {
        ...(MIMEType && { MIMEType }),
        Sender: sender,
        ToList: recipientEmailAddresses.map((emailAddress, i) => ({ Address: emailAddress, Name: `test-${i}` })),
        CCList: [],
        BCCList: [],
    },
});

const mockEncryptionPreferences: { [email: string]: EncryptionPreferences } = {
    'internal.pinned@test.email': {
        sign: true,
        encrypt: true,
        isSendKeyPinned: true,
        isContactSignatureVerified: true,
        contactSignatureTimestamp: new Date(),
        // irrelevant fields
        scheme: PGP_SCHEMES.PGP_MIME,
        mimeType: MIME_TYPES_MORE.AUTOMATIC,
        apiKeys: [],
        pinnedKeys: [],
        verifyingPinnedKeys: [],
        isInternal: true,
        hasApiKeys: true,
        hasPinnedKeys: true,
        isContact: true,
        isInternalWithDisabledE2EEForMail: false,
    },

    'internal.deleted@test.email': {
        sign: true,
        encrypt: true,
        isSendKeyPinned: false,
        isContactSignatureVerified: undefined,
        contactSignatureTimestamp: undefined,
        // irrelevant fields
        scheme: PGP_SCHEMES.PGP_MIME,
        mimeType: MIME_TYPES_MORE.AUTOMATIC,
        apiKeys: [],
        pinnedKeys: [],
        verifyingPinnedKeys: [],
        isInternal: true,
        hasApiKeys: true,
        hasPinnedKeys: false,
        isContact: true,
        isInternalWithDisabledE2EEForMail: false,
    },

    'internal.unpinned@test.email': {
        sign: true,
        encrypt: true,
        isSendKeyPinned: false,
        isContactSignatureVerified: true,
        contactSignatureTimestamp: new Date(),
        // irrelevant fields
        scheme: PGP_SCHEMES.PGP_MIME,
        mimeType: MIME_TYPES_MORE.AUTOMATIC,
        apiKeys: [],
        pinnedKeys: [],
        verifyingPinnedKeys: [],
        isInternal: true,
        hasApiKeys: true,
        hasPinnedKeys: false,
        isContact: true,
        isInternalWithDisabledE2EEForMail: false,
    },

    'internal.pinned.e2eedisabled@test.email': {
        sign: true,
        encrypt: true,
        isSendKeyPinned: true,
        isContactSignatureVerified: true,
        contactSignatureTimestamp: new Date(),
        // irrelevant fields
        scheme: PGP_SCHEMES.PGP_MIME,
        mimeType: MIME_TYPES_MORE.AUTOMATIC,
        apiKeys: [],
        pinnedKeys: [],
        verifyingPinnedKeys: [],
        isInternal: true,
        hasApiKeys: true,
        hasPinnedKeys: true,
        isContact: true,
        isInternalWithDisabledE2EEForMail: true,
    },

    'external.encryptsign@test.email': {
        sign: true,
        encrypt: true,
        isSendKeyPinned: true,
        isContactSignatureVerified: true,
        contactSignatureTimestamp: new Date(),
        // irrelevant fields
        scheme: PGP_SCHEMES.PGP_MIME,
        mimeType: MIME_TYPES_MORE.AUTOMATIC,
        apiKeys: [],
        pinnedKeys: [],
        verifyingPinnedKeys: [],
        isInternal: false,
        hasApiKeys: false,
        hasPinnedKeys: true,
        isContact: true,
        isInternalWithDisabledE2EEForMail: false,
    },

    'external.deleted@test.email': {
        sign: true,
        encrypt: false,
        isSendKeyPinned: false,
        isContactSignatureVerified: undefined,
        contactSignatureTimestamp: undefined,
        // irrelevant fields
        scheme: PGP_SCHEMES.PGP_MIME,
        mimeType: MIME_TYPES_MORE.AUTOMATIC,
        apiKeys: [],
        pinnedKeys: [],
        verifyingPinnedKeys: [],
        isInternal: false,
        hasApiKeys: false,
        hasPinnedKeys: false,
        isContact: true,
        isInternalWithDisabledE2EEForMail: false,
    },

    'external.signonly@test.email': {
        sign: true,
        encrypt: false,
        isSendKeyPinned: true,
        isContactSignatureVerified: true,
        contactSignatureTimestamp: new Date(),
        // irrelevant fields
        scheme: PGP_SCHEMES.PGP_MIME,
        mimeType: MIME_TYPES_MORE.AUTOMATIC,
        apiKeys: [],
        pinnedKeys: [],
        verifyingPinnedKeys: [],
        isInternal: false,
        hasApiKeys: false,
        hasPinnedKeys: true,
        isContact: true,
        isInternalWithDisabledE2EEForMail: false,
    },
};

const mockCreateModalSpy = vi.fn(({ ...props }) => {
    props.props.onSubmit();
});

vi.mock('@proton/components/hooks/useGetEncryptionPreferences', () => ({
    __esModule: true,
    default: () => {
        const getEncryptionPreferences: ({ email }: { email: string }) => EncryptionPreferences = ({ email }) =>
            mockEncryptionPreferences[email];
        return getEncryptionPreferences;
    },
}));
vi.mock('@proton/components/hooks/useModals', () => ({
    __esModule: true,
    default: () => {
        return {
            createModal: mockCreateModalSpy,
        };
    },
}));

vi.mock('@proton/account/addresses/hooks', () => ({
    __esModule: true,
    useAddresses: () => [mockAddresses, false],
}));

const mockHandleNoAttachments = vi.fn();
const mockHandleNoReplyEmail = vi.fn();
const mockHandleNoSubjects = vi.fn();
const mockHandleNoRecipients = vi.fn();

describe('useSendVerifications', () => {
    const setup = async () => {
        const view = await composerTestRenderHook(() => useSendVerifications());
        return view.result.current.extendedVerifications as any;
    };

    const setupPreliminaryVerificationsWithHandlers = async () => {
        const view = await composerTestRenderHook(() =>
            useSendVerifications(
                mockHandleNoRecipients,
                mockHandleNoSubjects,
                mockHandleNoAttachments,
                mockHandleNoReplyEmail
            )
        );
        return view.result.current.preliminaryVerifications as any;
    };

    afterEach(clearAll);

    describe('preliminary verifications', () => {
        it('should call handleNoAttachments when subject has attachment keyword but no attachments', async () => {
            const preliminaryVerifications = await setupPreliminaryVerificationsWithHandlers();

            const message = {
                localID: '1',
                data: {
                    Subject: 'see attached file',
                    Attachments: [],
                },
            };

            await preliminaryVerifications(message, {});
            expect(mockHandleNoAttachments).toHaveBeenCalledWith('see attached');
        });

        it('should call handleNoAttachments when body has attachment keyword but no attachments', async () => {
            const preliminaryVerifications = await setupPreliminaryVerificationsWithHandlers();
            const content = `
                            <div style="font-family: verdana; font-size: 20px;">
                                <div style="font-family: verdana; font-size: 20px;">see attachment<br></div>
                            </div>`;

            const message = {
                data: {
                    Subject: '',
                    Attachments: [],
                },
                messageDocument: {
                    document: createDocument(content),
                },
            };

            await preliminaryVerifications(message, {});
            expect(mockHandleNoAttachments).toHaveBeenCalledWith('see attachment');
        });

        it('should not call handleNoAttachments when signature has attachment keyword in it and message is document', async () => {
            const preliminaryVerifications = await setupPreliminaryVerificationsWithHandlers();
            const content = `
                            <div style="font-family: verdana; font-size: 20px;">
                                <div style="font-family: verdana; font-size: 20px;"><br></div>
                                <div class="protonmail_signature_block" style="font-family: verdana; font-size: 20px;">
                                    <div class="protonmail_signature_block-user">
                                        <div style="font-family: Arial, sans-serif; font-size: 14px; color: rgb(0, 0, 0); background-color: rgb(255, 255, 255);">see attachment</div>
                                    </div>
                                    <div class="protonmail_signature_block-proton protonmail_signature_block-empty"></div>
                                </div>
                            </div>`;

            const message = {
                localID: '1',
                data: {
                    Subject: '',
                    Attachments: [],
                },
                messageDocument: {
                    document: createDocument(content),
                },
            };

            await preliminaryVerifications(message, {});
            expect(mockHandleNoAttachments).not.toHaveBeenCalledWith('see attachment');
        });

        it('should not call handleNoAttachments when blockquote has attachment keyword in it and message is document', async () => {
            const preliminaryVerifications = await setupPreliminaryVerificationsWithHandlers();
            const content = `
                            <div style="font-family: verdana; font-size: 20px;">
                                <div style="font-family: verdana; font-size: 20px;"><br></div>
                                <div class="protonmail_signature_block protonmail_signature_block-empty" style="font-family: verdana; font-size: 20px;">
                                    <div class="protonmail_signature_block-user protonmail_signature_block-empty">
                                        <div style="font-family: Arial, sans-serif; font-size: 14px; color: rgb(0, 0, 0); background-color: rgb(255, 255, 255);"></div>
                                    </div>
                                    <div class="protonmail_signature_block-proton protonmail_signature_block-empty"></div>
                                </div>
                                <div style="font-family: verdana; font-size: 20px;"><br></div>
                                <div class="protonmail_quote">
                                    On Tuesday, January 4th, 2022 at 17:13, Swiip - Test account &lt;swiip.test@protonmail.com&gt; wrote:<br>
                                    <blockquote class="protonmail_quote" type="cite">
                                        <div style="font-family: verdana; font-size: 20px;">
                                            <div style="font-family: verdana; font-size: 20px;">test</div>
                                            <div class="protonmail_signature_block" style="font-family: verdana; font-size: 20px;">
                                                <div class="protonmail_signature_block-user">see attachment</div>
                                                <div class="protonmail_signature_block-proton protonmail_signature_block-empty"></div>
                                            </div>
                                        </div>
                                    </blockquote><br>
                                </div>
                            </div>`;

            const message = {
                localID: '1',
                data: {
                    Attachments: [],
                },
                messageDocument: {
                    document: createDocument(content),
                },
            };

            await preliminaryVerifications(message, {});
            expect(mockHandleNoAttachments).not.toHaveBeenCalledWith('see attached');
        });

        it('should not call handleNoAttachments when only signature has "attached" keyword in plaintext message', async () => {
            const preliminaryVerifications = await setupPreliminaryVerificationsWithHandlers();
            const signature = 'Best regards, John Smith, For attached files, please email support@example.com';
            const bodyText = 'Here is the information you requested.';
            const plainText = `${bodyText}\n\n${signature}`;

            const message = {
                localID: '1',
                data: {
                    MIMEType: MIME_TYPES.PLAINTEXT,
                    AddressID: 'address-123',
                    Subject: 'Information',
                    Attachments: [],
                },
                messageDocument: {
                    plainText,
                },
            };

            await preliminaryVerifications(message, {});
            expect(mockHandleNoAttachments).not.toHaveBeenCalled();
        });

        it('should call handleNoAttachments when body has "see attachment" keyword in plaintext message', async () => {
            const preliminaryVerifications = await setupPreliminaryVerificationsWithHandlers();
            const signature = 'Best regards,\nJohn Smith';
            const bodyText = 'Please see attachment for details.';
            const plainText = `${bodyText}\n\n${signature}`;

            const message = {
                localID: '1',
                data: {
                    MIMEType: MIME_TYPES.PLAINTEXT,
                    AddressID: 'address-123',
                    Subject: 'Document',
                    Attachments: [],
                },
                messageDocument: {
                    plainText,
                },
            };

            await preliminaryVerifications(message, {});
            expect(mockHandleNoAttachments).toHaveBeenCalledWith('see attachment');
        });
    });

    describe('extended verifications of last-minute preferences', () => {
        it('should warn user on deletion of contact with pinned keys (internal)', async () => {
            const recipient = 'internal.deleted@test.email';
            const cachedPreferences: SendInfo = {
                sendPreferences: {
                    encrypt: true,
                    sign: true,
                    isPublicKeyPinned: true,
                    hasApiKeys: true,
                    hasPinnedKeys: true,
                    pgpScheme: PACKAGE_TYPE.SEND_PM,
                    mimeType: MIME_TYPES.DEFAULT,
                    encryptionDisabled: false,
                    isInternal: true,
                },
                contactSignatureInfo: {
                    isVerified: true,
                    creationTime: new Date(),
                },
                loading: false,
                emailValidation: true,
            };
            const extendedVerifications = await setup();
            const message = createMessage([recipient]);
            const mapSendInfo = { [recipient]: cachedPreferences };
            const { mapSendPrefs } = await extendedVerifications(message, mapSendInfo);

            expect(mockCreateModalSpy).toHaveBeenCalled(); // user was warned
            const lastMinutePreferences = mockEncryptionPreferences[recipient];
            expect(mapSendPrefs[recipient]).toStrictEqual(getSendPreferences(lastMinutePreferences, message.data));
            // sanity checks
            expect(mapSendPrefs[recipient].encrypt).toBe(true);
            expect(mapSendPrefs[recipient].isPublicKeyPinned).toBe(false);
        });

        it('should warn user on deletion of contact with pinned keys (external)', async () => {
            const recipient = 'external.deleted@test.email';
            const cachedPreferences: SendInfo = {
                sendPreferences: {
                    encrypt: true,
                    sign: true,
                    isPublicKeyPinned: true,
                    hasApiKeys: true,
                    hasPinnedKeys: true,
                    pgpScheme: PACKAGE_TYPE.SEND_PM,
                    mimeType: MIME_TYPES.DEFAULT,
                    encryptionDisabled: false,
                    isInternal: false,
                },
                contactSignatureInfo: {
                    isVerified: true,
                    creationTime: new Date(),
                },
                loading: false,
                emailValidation: true,
            };
            const extendedVerifications = await setup();
            const message = createMessage([recipient]);
            const mapSendInfo = { [recipient]: cachedPreferences };
            const { mapSendPrefs } = await extendedVerifications(message, mapSendInfo);

            expect(mockCreateModalSpy).toHaveBeenCalled(); // user was warned
            const lastMinutePreferences = mockEncryptionPreferences[recipient];
            expect(mapSendPrefs[recipient]).toStrictEqual(getSendPreferences(lastMinutePreferences, message.data));
            // sanity checks
            expect(mapSendPrefs[recipient].encrypt).toBe(false);
            expect(mapSendPrefs[recipient].isPublicKeyPinned).toBe(false);
        });

        it('should warn user on encryption disabled with contact with pinned keys (internal case only)', async () => {
            const recipient = 'internal.pinned.e2eedisabled@test.email';
            const lastMinutePreferences = mockEncryptionPreferences[recipient];
            const cachedPreferences: SendInfo = {
                sendPreferences: {
                    encrypt: true,
                    sign: true,
                    isPublicKeyPinned: true,
                    hasApiKeys: true,
                    hasPinnedKeys: true,
                    pgpScheme: PACKAGE_TYPE.SEND_PM,
                    mimeType: MIME_TYPES.DEFAULT,
                    encryptionDisabled: false,
                    isInternal: true,
                },
                contactSignatureInfo: {
                    isVerified: true,
                    creationTime: new Date(+lastMinutePreferences.contactSignatureTimestamp!),
                },
                loading: false,
                emailValidation: true,
            };
            const extendedVerifications = await setup();
            const message = createMessage([recipient]);
            const mapSendInfo = { [recipient]: cachedPreferences };
            const { mapSendPrefs } = await extendedVerifications(message, mapSendInfo);

            expect(mockCreateModalSpy).toHaveBeenCalled(); // user was warned
            expect(mapSendPrefs[recipient]).toStrictEqual(getSendPreferences(lastMinutePreferences, message.data));
            // sanity checks
            expect(mapSendPrefs[recipient].encrypt).toBe(false);
            expect(mapSendPrefs[recipient].isPublicKeyPinned).toBe(true);
        });

        it('should silently send with last-minute prefs on contact deletion with encryption disabled (external)', async () => {
            const recipient = 'external.deleted@test.email';
            const cachedPreferences: SendInfo = {
                sendPreferences: {
                    sign: true,
                    encrypt: false,
                    isPublicKeyPinned: true,
                    hasApiKeys: false,
                    hasPinnedKeys: true,
                    pgpScheme: PACKAGE_TYPE.SEND_PGP_MIME,
                    mimeType: MIME_TYPES.MIME,
                    encryptionDisabled: false,
                    isInternal: false,
                },
                contactSignatureInfo: {
                    isVerified: true,
                    creationTime: new Date(),
                },
                loading: false,
                emailValidation: true,
            };
            const extendedVerifications = await setup();
            const message = createMessage([recipient]);
            const mapSendInfo = { [recipient]: cachedPreferences };
            const { mapSendPrefs } = await extendedVerifications(message, mapSendInfo);

            expect(mockCreateModalSpy).not.toHaveBeenCalled(); // user was not warned
            const lastMinutePreferences = mockEncryptionPreferences[recipient];
            expect(mapSendPrefs[recipient]).toStrictEqual(getSendPreferences(lastMinutePreferences, message.data));
            // sanity checks
            expect(mapSendPrefs[recipient].encrypt).toBe(false);
            expect(mapSendPrefs[recipient].isPublicKeyPinned).toBe(false);
        });

        it('should silently send with last-minute prefs on last-minute unpinning via new signature (internal)', async () => {
            const recipient = 'internal.unpinned@test.email';
            const lastMinutePreferences = mockEncryptionPreferences[recipient];
            const cachedPreferences: SendInfo = {
                sendPreferences: {
                    sign: true,
                    encrypt: true,
                    isPublicKeyPinned: true,
                    hasApiKeys: true,
                    hasPinnedKeys: true,
                    pgpScheme: PACKAGE_TYPE.SEND_PM,
                    mimeType: MIME_TYPES.DEFAULT,
                    encryptionDisabled: false,
                    isInternal: true,
                },
                contactSignatureInfo: {
                    isVerified: true,
                    creationTime: new Date(+lastMinutePreferences.contactSignatureTimestamp! - 1),
                },
                loading: false,
                emailValidation: true,
            };
            const extendedVerifications = await setup();
            const message = createMessage([recipient]);
            const mapSendInfo = { [recipient]: cachedPreferences };
            const { mapSendPrefs } = await extendedVerifications(message, mapSendInfo);

            expect(mockCreateModalSpy).not.toHaveBeenCalled(); // user was not warned
            expect(mapSendPrefs[recipient]).toStrictEqual(getSendPreferences(lastMinutePreferences, message.data));
            // sanity checks
            expect(mapSendPrefs[recipient].encrypt).toBe(true);
            expect(mapSendPrefs[recipient].isPublicKeyPinned).toBe(false);
        });

        it('should silently send with last-minute prefs on last-minute encryption disabling via new signature (external)', async () => {
            const recipient = 'external.signonly@test.email';
            const lastMinutePreferences = mockEncryptionPreferences[recipient];
            const cachedPreferences: SendInfo = {
                sendPreferences: {
                    sign: true,
                    encrypt: true,
                    isPublicKeyPinned: true,
                    hasApiKeys: false,
                    hasPinnedKeys: true,
                    pgpScheme: PACKAGE_TYPE.SEND_PGP_MIME,
                    mimeType: MIME_TYPES.MIME,
                    encryptionDisabled: false,
                    isInternal: false,
                },
                contactSignatureInfo: {
                    isVerified: true,
                    creationTime: new Date(+lastMinutePreferences.contactSignatureTimestamp! - 1),
                },
                loading: false,
                emailValidation: true,
            };
            const extendedVerifications = await setup();
            const message = createMessage([recipient]);
            const mapSendInfo = { [recipient]: cachedPreferences };
            const { mapSendPrefs } = await extendedVerifications(message, mapSendInfo);

            expect(mockCreateModalSpy).not.toHaveBeenCalled(); // user was not warned
            expect(mapSendPrefs[recipient]).toStrictEqual(getSendPreferences(lastMinutePreferences, message.data));
            // sanity checks
            expect(mapSendPrefs[recipient].encrypt).toBe(false);
            expect(mapSendPrefs[recipient].isPublicKeyPinned).toBe(true);
        });

        it('should silently send with cached prefs on last-minute unpinning via old signature (internal)', async () => {
            const recipient = 'internal.unpinned@test.email';
            const lastMinutePreferences = mockEncryptionPreferences[recipient];
            const cachedPreferences: SendInfo = {
                sendPreferences: {
                    sign: true,
                    encrypt: true,
                    isPublicKeyPinned: true,
                    hasApiKeys: true,
                    hasPinnedKeys: true,
                    pgpScheme: PACKAGE_TYPE.SEND_PM,
                    mimeType: MIME_TYPES.DEFAULT,
                    encryptionDisabled: false,
                    isInternal: true,
                },
                contactSignatureInfo: {
                    isVerified: true,
                    creationTime: new Date(+lastMinutePreferences.contactSignatureTimestamp! + 1),
                },
                loading: false,
                emailValidation: true,
            };
            const extendedVerifications = await setup();
            const message = createMessage([recipient]);
            const mapSendInfo = { [recipient]: cachedPreferences };
            const { mapSendPrefs } = await extendedVerifications(message, mapSendInfo);

            expect(mockCreateModalSpy).not.toHaveBeenCalled(); // user was not warned
            expect(mapSendPrefs[recipient]).toStrictEqual(cachedPreferences.sendPreferences);
            // sanity checks
            expect(mapSendPrefs[recipient].encrypt).toBe(true);
            expect(mapSendPrefs[recipient].isPublicKeyPinned).toBe(true);
        });

        it('should silently send with cached prefs on last-minute encryption disabling via old signature (external)', async () => {
            const recipient = 'external.signonly@test.email';
            const lastMinutePreferences = mockEncryptionPreferences[recipient];
            const cachedPreferences: SendInfo = {
                sendPreferences: {
                    sign: true,
                    encrypt: true,
                    isPublicKeyPinned: true,
                    hasApiKeys: false,
                    hasPinnedKeys: true,
                    pgpScheme: PACKAGE_TYPE.SEND_PGP_MIME,
                    mimeType: MIME_TYPES.DEFAULT,
                    encryptionDisabled: false,
                    isInternal: false,
                },
                contactSignatureInfo: {
                    isVerified: true,
                    creationTime: new Date(+lastMinutePreferences.contactSignatureTimestamp! + 1),
                },
                loading: false,
                emailValidation: true,
            };
            const extendedVerifications = await setup();
            const message = createMessage([recipient]);
            const mapSendInfo = { [recipient]: cachedPreferences };
            const { mapSendPrefs } = await extendedVerifications(message, mapSendInfo);

            expect(mockCreateModalSpy).not.toHaveBeenCalled(); // user was not warned
            expect(mapSendPrefs[recipient]).toStrictEqual(cachedPreferences.sendPreferences);
            // sanity checks
            expect(mapSendPrefs[recipient].encrypt).toBe(true);
            expect(mapSendPrefs[recipient].isPublicKeyPinned).toBe(true);
        });

        it('should silently send with last-minute prefs on last-minute key pinning (internal)', async () => {
            const recipient = 'internal.pinned@test.email';
            const lastMinutePreferences = mockEncryptionPreferences[recipient];
            const cachedPreferences: SendInfo = {
                sendPreferences: {
                    sign: true,
                    encrypt: true,
                    isPublicKeyPinned: false,
                    hasApiKeys: true,
                    hasPinnedKeys: false,
                    pgpScheme: PACKAGE_TYPE.SEND_PM,
                    mimeType: MIME_TYPES.DEFAULT,
                    encryptionDisabled: false,
                    isInternal: true,
                },
                contactSignatureInfo: {
                    isVerified: undefined,
                    creationTime: undefined,
                },
                loading: false,
                emailValidation: true,
            };
            const extendedVerifications = await setup();
            const message = createMessage([recipient]);
            const mapSendInfo = { [recipient]: cachedPreferences };
            const { mapSendPrefs } = await extendedVerifications(message, mapSendInfo);

            expect(mockCreateModalSpy).not.toHaveBeenCalled(); // user was not warned
            expect(mapSendPrefs[recipient]).toStrictEqual(getSendPreferences(lastMinutePreferences, message.data));
            // sanity checks
            expect(mapSendPrefs[recipient].encrypt).toBe(true);
            expect(mapSendPrefs[recipient].isPublicKeyPinned).toBe(true);
        });

        it('should silently send with last-minute prefs on encryption enabled last-minute (external)', async () => {
            const recipient = 'external.encryptsign@test.email';
            const lastMinutePreferences = mockEncryptionPreferences[recipient];
            const cachedPreferences: SendInfo = {
                sendPreferences: {
                    sign: true,
                    encrypt: false,
                    isPublicKeyPinned: true,
                    hasApiKeys: false,
                    hasPinnedKeys: true,
                    pgpScheme: PACKAGE_TYPE.SEND_PGP_MIME,
                    mimeType: MIME_TYPES.MIME,
                    encryptionDisabled: false,
                    isInternal: false,
                },
                contactSignatureInfo: {
                    isVerified: true,
                    creationTime: new Date(+lastMinutePreferences.contactSignatureTimestamp! - 1),
                },
                loading: false,
                emailValidation: true,
            };
            const extendedVerifications = await setup();
            const message = createMessage([recipient]);
            const mapSendInfo = { [recipient]: cachedPreferences };
            const { mapSendPrefs } = await extendedVerifications(message, mapSendInfo);

            expect(mockCreateModalSpy).not.toHaveBeenCalled(); // user was not warned
            expect(mapSendPrefs[recipient]).toStrictEqual(getSendPreferences(lastMinutePreferences, message.data));
            // sanity checks
            expect(mapSendPrefs[recipient].encrypt).toBe(true);
            expect(mapSendPrefs[recipient].isPublicKeyPinned).toBe(true);
        });

        it('should silently send with last-minute prefs for non-contacts (internal)', async () => {
            const recipient = 'internal.deleted@test.email';
            const lastMinutePreferences = mockEncryptionPreferences[recipient];
            const cachedPreferences: SendInfo = {
                sendPreferences: {
                    sign: true,
                    encrypt: true,
                    isPublicKeyPinned: false,
                    hasApiKeys: true,
                    hasPinnedKeys: false,
                    pgpScheme: PACKAGE_TYPE.SEND_PGP_MIME,
                    mimeType: MIME_TYPES.MIME,
                    encryptionDisabled: false,
                    isInternal: false,
                },
                contactSignatureInfo: {
                    isVerified: undefined,
                    creationTime: undefined,
                },
                loading: false,
                emailValidation: true,
            };
            const extendedVerifications = await setup();
            const message = createMessage([recipient]);
            const mapSendInfo = { [recipient]: cachedPreferences };
            const { mapSendPrefs } = await extendedVerifications(message, mapSendInfo);

            expect(mockCreateModalSpy).not.toHaveBeenCalled(); // user was not warned
            expect(mapSendPrefs[recipient]).toStrictEqual(getSendPreferences(lastMinutePreferences, message.data));
            // sanity checks
            expect(mapSendPrefs[recipient].encrypt).toBe(true);
            expect(mapSendPrefs[recipient].isPublicKeyPinned).toBe(false);
        });

        it('should silently send with last-minute prefs for non-contacts (external)', async () => {
            const recipient = 'external.deleted@test.email';
            const lastMinutePreferences = mockEncryptionPreferences[recipient];
            const cachedPreferences: SendInfo = {
                sendPreferences: {
                    sign: true,
                    encrypt: false,
                    isPublicKeyPinned: false,
                    hasApiKeys: false,
                    hasPinnedKeys: false,
                    pgpScheme: PACKAGE_TYPE.SEND_PGP_MIME,
                    mimeType: MIME_TYPES.MIME,
                    encryptionDisabled: false,
                    isInternal: false,
                },
                contactSignatureInfo: {
                    isVerified: undefined,
                    creationTime: undefined,
                },
                loading: false,
                emailValidation: true,
            };
            const extendedVerifications = await setup();
            const message = createMessage([recipient]);
            const mapSendInfo = { [recipient]: cachedPreferences };
            const { mapSendPrefs } = await extendedVerifications(message, mapSendInfo);

            expect(mockCreateModalSpy).not.toHaveBeenCalled(); // user was not warned
            expect(mapSendPrefs[recipient]).toStrictEqual(getSendPreferences(lastMinutePreferences, message.data));
            // sanity checks
            expect(mapSendPrefs[recipient].encrypt).toBe(false);
            expect(mapSendPrefs[recipient].isPublicKeyPinned).toBe(false);
        });

        it('should silently send with last-minute prefs if no trusted send prefs are given', async () => {
            const recipient = 'internal.pinned@test.email';
            const lastMinutePreferences = mockEncryptionPreferences[recipient];

            const extendedVerifications = await setup();
            const message = createMessage([recipient]);
            const { mapSendPrefs } = await extendedVerifications(message, {});

            expect(mockCreateModalSpy).not.toHaveBeenCalled(); // user was not warned
            expect(mapSendPrefs[recipient]).toStrictEqual(getSendPreferences(lastMinutePreferences, message.data));
            // sanity checks
            expect(mapSendPrefs[recipient].encrypt).toBe(true);
            expect(mapSendPrefs[recipient].isPublicKeyPinned).toBe(true);
        });

        it('should silently send with cached prefs if BYOE sender with non-internal recipients', async () => {
            const recipient1 = 'external.deleted@test.email';
            const lastMinutePreferences1 = mockEncryptionPreferences[recipient1];
            const cachedPreferences1: SendInfo = {
                sendPreferences: {
                    sign: true,
                    encrypt: false,
                    isPublicKeyPinned: false,
                    hasApiKeys: false,
                    hasPinnedKeys: false,
                    pgpScheme: PACKAGE_TYPE.SEND_PGP_MIME,
                    mimeType: MIME_TYPES.MIME,
                    encryptionDisabled: false,
                    isInternal: false,
                },
                contactSignatureInfo: {
                    isVerified: undefined,
                    creationTime: undefined,
                },
                loading: false,
                emailValidation: true,
            };
            const recipient2 = 'internal.pinned@test.email';
            const lastMinutePreferences2 = mockEncryptionPreferences[recipient2];
            const cachedPreferences2: SendInfo = {
                sendPreferences: {
                    sign: true,
                    encrypt: true,
                    isPublicKeyPinned: false,
                    hasApiKeys: false,
                    hasPinnedKeys: false,
                    pgpScheme: PACKAGE_TYPE.SEND_PM,
                    mimeType: MIME_TYPES.DEFAULT,
                    encryptionDisabled: false,
                    isInternal: true,
                },
                contactSignatureInfo: {
                    isVerified: undefined,
                    creationTime: undefined,
                },
                loading: false,
                emailValidation: true,
            };
            const extendedVerifications = await setup();
            const BYOESender = mockAddresses[1];
            const message = createMessage(
                [recipient1, recipient2],
                { Address: BYOESender.Email, Name: 'BYOESender' },
                MIME_TYPES.DEFAULT
            );
            const mapSendInfo = { [recipient1]: cachedPreferences1, [recipient2]: cachedPreferences2 };
            const { mapSendPrefs } = await extendedVerifications(message, mapSendInfo);

            expect(mockCreateModalSpy).not.toHaveBeenCalled(); // user was not warned
            expect(mapSendPrefs[recipient1]).toStrictEqual(cachedPreferences1.sendPreferences);
            expect(mapSendPrefs[recipient1]).not.toStrictEqual(
                getSendPreferences(lastMinutePreferences1, message.data)
            );
            expect(mapSendPrefs[recipient2]).toStrictEqual(cachedPreferences2.sendPreferences);
            expect(mapSendPrefs[recipient2]).not.toStrictEqual(
                getSendPreferences(lastMinutePreferences2, message.data)
            );
            // sanity checks
            expect(mapSendPrefs[recipient1].encrypt).toBe(false);
            expect(mapSendPrefs[recipient1].isPublicKeyPinned).toBe(false);
        });

        describe('BYOE sender with cached prefs', () => {
            const BYOESender = { Address: mockAddresses[1].Email, Name: 'BYOESender' };
            const getCachedSendInfo = (
                pgpScheme: PACKAGE_TYPE,
                mimeType: MIME_TYPES,
                isInternal = false
            ): SendInfo => ({
                sendPreferences: {
                    sign: isInternal,
                    encrypt: isInternal,
                    isPublicKeyPinned: false,
                    hasApiKeys: false,
                    hasPinnedKeys: false,
                    pgpScheme,
                    mimeType,
                    encryptionDisabled: false,
                    isInternal,
                },
                contactSignatureInfo: { isVerified: undefined, creationTime: undefined },
                loading: false,
                emailValidation: true,
            });

            it.each([
                { from: MIME_TYPES.DEFAULT, to: MIME_TYPES.PLAINTEXT },
                { from: MIME_TYPES.PLAINTEXT, to: MIME_TYPES.DEFAULT },
            ])('should update the MIME type if the message was switched from $from to $to', async ({ from, to }) => {
                const externalRecipient = 'external.deleted@test.email'; // PGP/MIME signing forces the MIME type
                const internalRecipient = 'internal.pinned@test.email';
                const mapSendInfo = {
                    [externalRecipient]: getCachedSendInfo(PACKAGE_TYPE.SEND_PGP_MIME, MIME_TYPES.MIME),
                    [internalRecipient]: getCachedSendInfo(PACKAGE_TYPE.SEND_PM, from, true),
                };
                const message = createMessage([externalRecipient, internalRecipient], BYOESender, to);

                const extendedVerifications = await setup();
                const { mapSendPrefs } = await extendedVerifications(message, mapSendInfo);

                expect(mapSendPrefs[externalRecipient]).toStrictEqual(mapSendInfo[externalRecipient].sendPreferences);
                expect(mapSendPrefs[internalRecipient]).toStrictEqual({
                    ...mapSendInfo[internalRecipient].sendPreferences,
                    mimeType: to,
                });
            });
        });
    });
});
