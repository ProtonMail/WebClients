// @vitest-environment jsdom
// jsdom kept: locateBlockquote searches quotes with XPath (XPathResult), which happy-dom lacks
import { MIME_TYPES } from '@proton/shared/lib/constants';
import type { Attachment, Message } from '@proton/shared/lib/interfaces/mail/Message';

import { addApiMock } from '../../../helpers/tests/api';
import { getCompleteAddress } from '../../../helpers/tests/cache';
import type { GeneratedKey } from '../../../helpers/tests/crypto';
import {
    addApiKeys,
    generateKeys,
    getAddressKeyCache,
    releaseCryptoProxy,
    setupCryptoProxyForTesting,
} from '../../../helpers/tests/crypto';
import { encryptMessage } from '../../../helpers/tests/message';
import { addressID, body, messageID, setup, subject } from './Message.test.helpers';

const attachment1 = {
    ID: 'id1',
    Name: 'attachment-name-unknown',
    Size: 100,
    Headers: { 'content-id': 'cid' },
};

describe('NumAttachments from message initialization', () => {
    const toAddress = 'me@home.net';
    const fromName = 'someone';
    const fromAddress = 'someone@somewhere.net';

    let toKeys: GeneratedKey;
    let fromKeys: GeneratedKey;

    beforeAll(async () => {
        await setupCryptoProxyForTesting();

        toKeys = await generateKeys('me', toAddress);
        fromKeys = await generateKeys('someone', fromAddress);
    });

    afterAll(async () => {
        await releaseCryptoProxy();
    });

    it('should have the correct NumAttachments', async () => {
        const receivedNumAttachment = 1;

        addApiKeys(false, fromAddress, []);

        const encryptedBody = await encryptMessage(body, fromKeys, toKeys);

        addApiMock(`mail/v4/messages/${messageID}`, () => ({
            Message: {
                ID: messageID,
                AddressID: addressID,
                Subject: subject,
                Sender: { Name: fromName, Address: fromAddress },
                Body: encryptedBody,
                MIMEType: MIME_TYPES.DEFAULT,
                Attachments: [attachment1] as Attachment[],
                NumAttachments: receivedNumAttachment,
            } as Message,
        }));

        const { store, open } = await setup(
            undefined,
            { conversationMode: true },
            {
                preloadedState: {
                    addressKeys: getAddressKeyCache(getCompleteAddress({ ID: addressID }), [fromKeys]),
                },
            }
        );
        await open();

        const messageFromCache = store.getState().messages[messageID];

        expect(messageFromCache?.data?.NumAttachments).toEqual(receivedNumAttachment);
    });

    it('should update NumAttachments', async () => {
        const receivedNumAttachment = 0;
        const expectedNumAttachments = 1;

        addApiKeys(false, fromAddress, []);

        const encryptedBody = await encryptMessage(body, fromKeys, toKeys);

        addApiMock(`mail/v4/messages/${messageID}`, () => ({
            Message: {
                ID: messageID,
                AddressID: addressID,
                Subject: subject,
                Sender: { Name: fromName, Address: fromAddress },
                Body: encryptedBody,
                MIMEType: MIME_TYPES.DEFAULT,
                Attachments: [attachment1] as Attachment[],
                NumAttachments: receivedNumAttachment,
            } as Message,
        }));

        const { store, open } = await setup(
            undefined,
            { conversationMode: true },
            {
                preloadedState: {
                    addressKeys: getAddressKeyCache(getCompleteAddress({ ID: addressID }), [fromKeys]),
                },
            }
        );
        await open();

        const messageFromCache = store.getState().messages[messageID];

        expect(messageFromCache?.data?.NumAttachments).not.toEqual(receivedNumAttachment);
        expect(messageFromCache?.data?.NumAttachments).toEqual(expectedNumAttachments);
    });
});
