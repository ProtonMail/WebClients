import type { Download } from '@proton/mail-message/helpers/attachment/attachmentDownloader';
import { formatDownload, generateDownload } from '@proton/mail-message/helpers/attachment/attachmentDownloader';
import type { MessageKeys, MessageStateWithData } from '@proton/mail-message/store/messages/messagesTypes';
import { getAttachment } from '@proton/shared/lib/api/attachments';
import { createApiError } from '@proton/shared/lib/fetch/ApiError';
import type { Attachment } from '@proton/shared/lib/interfaces/mail/Message';
import { MAIL_VERIFICATION_STATUS } from '@proton/shared/lib/mail/constants';

import { getDriveFileFromDownload } from '../../helpers/attachment/prepareForDrive';
import { addApiMock, api } from '../../helpers/tests/api';
import { renderHook } from '../../helpers/tests/render';
import { useDownload } from './useDownload';

vi.mock('@proton/mail-message/helpers/attachment/attachmentDownloader', async () => ({
    ...(await vi.importActual('@proton/mail-message/helpers/attachment/attachmentDownloader')),
    formatDownload: vi.fn(),
    generateDownload: vi.fn(),
}));

vi.mock('../../helpers/attachment/prepareForDrive', () => ({
    getDriveFileFromDownload: vi.fn(),
}));

const attachment: Attachment = { ID: 'attachment', Name: 'invoice.pdf', MIMEType: 'application/pdf' };
const message = {
    localID: 'message',
    data: { ID: 'message', Flags: 0 },
    verification: { verificationStatus: MAIL_VERIFICATION_STATUS.SIGNED_AND_VALID },
} as unknown as MessageStateWithData;
const outsideKey = { type: 'outside' } as unknown as MessageKeys;
const download: Download = {
    attachment,
    data: new Uint8Array([1, 2, 3]),
    verificationStatus: MAIL_VERIFICATION_STATUS.SIGNED_AND_VALID,
};

describe('useDownload', () => {
    it('prepares an attachment for Drive without starting a browser download', async () => {
        const prepared = { status: 'cannotSave' } as const;
        vi.mocked(formatDownload).mockResolvedValue(download);
        vi.mocked(getDriveFileFromDownload).mockReturnValue(prepared);

        const { result } = await renderHook({ useCallback: () => useDownload() });

        await expect(result.current.prepareForDrive(message, attachment, outsideKey)).resolves.toBe(prepared);

        // The same arguments download passes, so a normal message reuses the copy already in memory.
        expect(formatDownload).toHaveBeenCalledWith(
            attachment,
            message.verification,
            outsideKey,
            expect.any(Function),
            expect.any(Function),
            expect.any(Function),
            0
        );
        expect(getDriveFileFromDownload).toHaveBeenCalledWith(download);
        expect(generateDownload).not.toHaveBeenCalled();
    });

    it('asks Mail for the attachment silently when preparing it for Drive, as the save shows its own error message', async () => {
        vi.mocked(formatDownload).mockResolvedValue(download);
        vi.mocked(getDriveFileFromDownload).mockReturnValue({ status: 'cannotSave' });
        addApiMock(`mail/v4/attachments/${attachment.ID}`, () => new ArrayBuffer(0));
        const { result } = await renderHook({ useCallback: () => useDownload() });

        await result.current.prepareForDrive(message, attachment, outsideKey);
        const downloadApi = vi.mocked(formatDownload).mock.lastCall![4];
        await downloadApi(getAttachment(attachment.ID!));

        expect(api).toHaveBeenCalledWith(
            expect.objectContaining({ url: `mail/v4/attachments/${attachment.ID}`, silence: true })
        );
    });

    describe('with the real download formatting', () => {
        beforeEach(async () => {
            const actual = await vi.importActual<{ formatDownload: typeof formatDownload }>(
                '@proton/mail-message/helpers/attachment/attachmentDownloader'
            );
            vi.mocked(formatDownload).mockImplementation(actual.formatDownload);
        });

        it("fails with Mail's own error when its attachment request answers with an error body, rather than taking it for an attachment that can't be decrypted", async () => {
            const mailError = createApiError(
                'StatusCodeError',
                { status: 500, statusText: 'Internal Server Error' } as Response,
                {},
                { Code: 2500, Error: 'Something went wrong on our side' }
            );
            addApiMock(`mail/v4/eo/attachment/${attachment.ID}`, () => {
                throw mailError;
            });
            const { result } = await renderHook({ useCallback: () => useDownload() });

            await expect(result.current.prepareForDrive(message, attachment, outsideKey)).rejects.toBe(mailError);
            expect(getDriveFileFromDownload).not.toHaveBeenCalled();
        });

        it("still sorts an attachment Mail sent but that can't be decrypted as one that can't be saved", async () => {
            const prepared = { status: 'cannotSave' } as const;
            vi.mocked(getDriveFileFromDownload).mockReturnValue(prepared);
            addApiMock(`mail/v4/eo/attachment/${attachment.ID}`, () => new ArrayBuffer(3));
            const { result } = await renderHook({ useCallback: () => useDownload() });

            await expect(result.current.prepareForDrive(message, attachment, outsideKey)).resolves.toBe(prepared);
            expect(getDriveFileFromDownload).toHaveBeenCalledWith(expect.objectContaining({ isError: true }));
        });
    });

    it('keeps the error from Mail for the attachment request of a normal download', async () => {
        vi.mocked(formatDownload).mockResolvedValue(download);
        addApiMock(`mail/v4/attachments/${attachment.ID}`, () => new ArrayBuffer(0));
        const { result } = await renderHook({ useCallback: () => useDownload() });

        await result.current.handleDownload(message, attachment, outsideKey);
        const downloadApi = vi.mocked(formatDownload).mock.lastCall![4];
        await downloadApi(getAttachment(attachment.ID!));

        expect(api).toHaveBeenLastCalledWith(expect.objectContaining({ url: `mail/v4/attachments/${attachment.ID}` }));
        expect(api).toHaveBeenLastCalledWith(expect.not.objectContaining({ silence: true }));
    });
});
