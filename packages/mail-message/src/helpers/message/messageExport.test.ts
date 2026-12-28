import { MIME_TYPES } from '@proton/shared/lib/constants';
import type { Message } from '@proton/shared/lib/interfaces/mail/Message';

import type { MessageStateWithData } from '../../store/messages/messagesTypes';
import { updateMessage } from './messageExport';

vi.mock('@protontech/crypto', () => ({
    CryptoProxy: { encryptMessage: vi.fn().mockResolvedValue({ message: 'encrypted body' }) },
}));

describe('updateMessage', () => {
    it('should keep the MIMEType it saved when the response still has the previous one', async () => {
        const message = {
            localID: 'localID',
            data: { ID: 'messageID', AddressID: 'addressID', MIMEType: MIME_TYPES.PLAINTEXT } as Message,
            messageDocument: { plainText: 'content' },
        } as MessageStateWithData;
        const api = vi.fn().mockResolvedValue({ Message: { ID: 'messageID', MIMEType: MIME_TYPES.DEFAULT } });

        const savedMessage = await updateMessage(message, 'addressID', api, vi.fn().mockResolvedValue({}));

        expect(api).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({ Message: expect.objectContaining({ MIMEType: MIME_TYPES.PLAINTEXT }) }),
            })
        );
        expect(savedMessage.MIMEType).toBe(MIME_TYPES.PLAINTEXT);
    });
});
