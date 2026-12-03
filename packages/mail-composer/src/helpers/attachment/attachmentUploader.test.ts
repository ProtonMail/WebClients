import type { MessageStateWithData, PublicPrivateKey } from '@proton/mail-message/store/messages/messagesTypes';
import type { Packets } from '@proton/shared/lib/interfaces/mail/crypto';
import { ATTACHMENT_DISPOSITION } from '@proton/shared/lib/mail/constants';
import { encryptAttachment } from '@proton/shared/lib/mail/send/attachments';

import { upload as uploadHelper } from '../upload';
import { upload } from './attachmentUploader';

vi.mock('@proton/shared/lib/mail/send/attachments', () => ({ encryptAttachment: vi.fn() }));
vi.mock('../upload', () => ({ upload: vi.fn() }));

const message = { localID: 'local', data: { ID: 'message-id', AddressID: 'address-id' } } as MessageStateWithData;
const messageKeys = { encryptionKey: {}, signingKeys: [] } as unknown as PublicPrivateKey;
const config = { API_URL: 'https://mail.proton.me/api', APP_NAME: 'proton-mail', APP_VERSION: '5.0.0.0' } as const;

const uploadInlineImageAnswering = (response: object) => {
    vi.mocked(uploadHelper).mockImplementation((_uid, paramsPromise) => ({
        xhr: {} as XMLHttpRequest,
        addProgressListener: vi.fn(),
        abort: vi.fn(),
        resultPromise: Promise.resolve(paramsPromise).then(() => response),
    }));

    const [uploadInfo] = upload(
        [new File(['hello'], 'image.png', { type: 'image/png' })],
        message,
        messageKeys,
        ATTACHMENT_DISPOSITION.INLINE,
        'uid',
        config,
        'cid'
    );

    return uploadInfo.resultPromise;
};

describe('attachmentUploader upload', () => {
    const packets = {
        Filename: 'image.png',
        MIMEType: 'image/png',
        keys: new Uint8Array([1]),
        data: new Uint8Array([2]),
    } as unknown as Packets;

    beforeEach(() => {
        vi.mocked(encryptAttachment).mockResolvedValue(packets);
    });

    it('rejects with the API error and response when the API answers with an error instead of an attachment', async () => {
        const response = { Code: 2001, Error: 'Invalid input' };

        await expect(uploadInlineImageAnswering(response)).rejects.toMatchObject({
            message: 'Invalid input',
            data: response,
        });
    });

    it('rejects with the response code when the API answers with neither an attachment nor an error', async () => {
        const response = { Code: 500 };

        await expect(uploadInlineImageAnswering(response)).rejects.toMatchObject({
            message: 'Attachment upload failed with code 500',
            data: response,
        });
    });

    it('resolves with the uploaded attachment when the API returns one', async () => {
        const attachment = { ID: 'attachment-id' };

        await expect(uploadInlineImageAnswering({ Code: 1000, Attachment: attachment })).resolves.toEqual({
            attachment,
            packets,
            addressID: 'address-id',
        });
    });
});
