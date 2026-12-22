import { fireEvent, screen, waitFor, within } from '@testing-library/react';

import type { ProtonDriveClient } from '@proton/drive/sdk';
import { MimeImage } from '@proton/file-icons/icons/MimeImage';
import { MimePdf } from '@proton/file-icons/icons/MimePdf';
import { MimeUnknown } from '@proton/file-icons/icons/MimeUnknown';
import humanSize from '@proton/shared/lib/helpers/humanSize';
import { MAIL_VERIFICATION_STATUS } from '@proton/shared/lib/mail/constants';
import { MailFeatureFlag } from '@proton/unleash/Flags';
import { mockUseFlag } from '@proton/unleash/testing/mockUseFlag';

import { useMailDrive } from '../../../drive/MailDriveProvider';
import { assertIconComponent } from '../../../helpers/tests/assertion';
import { getCompleteAddress } from '../../../helpers/tests/cache';
import type { GeneratedKey } from '../../../helpers/tests/crypto';
import {
    generateKeys,
    getAddressKeyCache,
    releaseCryptoProxy,
    setupCryptoProxyForTesting,
} from '../../../helpers/tests/crypto';
import { clearAll } from '../../../helpers/tests/helper';
import { createEmbeddedImage, createMessageImages } from '../../../helpers/tests/message';
import { useSaveAttachmentToDrive } from '../../../hooks/attachments/useSaveAttachmentToDrive';
import { addressID, setup } from './Message.test.helpers';

vi.mock('../../../drive/MailDriveProvider', async () => {
    const actual = await vi.importActual<{ useMailDrive: typeof useMailDrive }>('../../../drive/MailDriveProvider');
    return { ...actual, useMailDrive: vi.fn(actual.useMailDrive) };
});
vi.mock('../../../hooks/attachments/useSaveAttachmentToDrive', async () => {
    const actual = await vi.importActual<{ useSaveAttachmentToDrive: typeof useSaveAttachmentToDrive }>(
        '../../../hooks/attachments/useSaveAttachmentToDrive'
    );
    return { ...actual, useSaveAttachmentToDrive: vi.fn(actual.useSaveAttachmentToDrive) };
});

const cid = 'cid';
const attachment1 = {
    ID: 'id1',
    Name: 'attachment-name-unknown',
    Size: 100,
    Headers: { 'content-id': cid },
    nameSplitStart: 'attachment-name-unkn',
    nameSplitEnd: 'own',
};
const attachment2 = {
    ID: 'id2',
    Name: 'attachment-name-pdf.pdf',
    Size: 200,
    MIMEType: 'application/pdf',
    nameSplitStart: 'attachment-name-p',
    nameSplitEnd: 'df.pdf',
};
const attachment3 = {
    ID: 'id3',
    Name: 'attachment-name-png.png',
    Size: 300,
    MIMEType: 'image/png',
    // Allow to skip actual download of the file content
    Preview: {
        data: [],
        filename: 'preview',
        signatures: [],
        verificationStatus: MAIL_VERIFICATION_STATUS.NOT_SIGNED,
    },
    nameSplitStart: 'attachment-name-p',
    nameSplitEnd: 'ng.png',
};

describe('Message attachments', () => {
    const Attachments = [attachment1, attachment2, attachment3];
    const NumAttachments = Attachments.length;
    const icons = [MimeUnknown, MimePdf, MimeImage];
    const totalSize = Attachments.map((attachment) => attachment.Size).reduce((acc, size) => acc + size, 0);
    const embeddedImage = createEmbeddedImage(attachment1);
    const messageImages = createMessageImages([embeddedImage]);
    const fromAddress = 'someone@somewhere.net';

    let fromKeys: GeneratedKey;

    beforeAll(async () => {
        await setupCryptoProxyForTesting();

        fromKeys = await generateKeys('someone', fromAddress);
    });

    afterAll(async () => {
        await releaseCryptoProxy();
        clearAll();
    });

    it('should show attachments with their correct icon', async () => {
        await setup({ data: { NumAttachments, Attachments } });

        const items = screen.getAllByTestId('attachment-item');

        expect(items.length).toBe(NumAttachments);
        for (let i = 0; i < NumAttachments; i++) {
            const { getByText, getByTestId } = within(items[i]);
            getByText(Attachments[i].nameSplitStart);
            getByText(Attachments[i].nameSplitEnd);

            const attachmentSizeText = getByTestId('attachment-item:size').textContent;
            expect(attachmentSizeText).toEqual(humanSize({ bytes: Attachments[i].Size }));

            assertIconComponent(items[i].querySelector('svg'), icons[i], undefined, 5);
        }
    });

    it('should show global size and counters', async () => {
        await setup({ data: { NumAttachments, Attachments }, messageImages });

        const header = screen.getByTestId('attachment-list:header');

        expect(header.textContent).toMatch(String(totalSize));
        expect(header.textContent).toMatch(/2\s*files/);
        expect(header.textContent).toMatch(/1\s*embedded/);
    });

    it('should open preview when clicking', async () => {
        window.URL.createObjectURL = vi.fn();

        await setup({ data: { NumAttachments, Attachments } }, undefined, {
            preloadedState: {
                addressKeys: getAddressKeyCache(getCompleteAddress({ ID: addressID }), [fromKeys]),
            },
        });

        const items = screen.getAllByTestId('attachment-item');
        const itemButton = items[2].querySelectorAll('button')[1];

        fireEvent.click(itemButton);

        const preview = screen.getByTestId('file-preview');
        expect(preview).toBeDefined();
        expect(preview?.textContent).toMatch(new RegExp(attachment3.Name));
        expect(preview?.textContent).toMatch(/3of3/);

        // wait for preview to finish loading to ensure there's no pending operations using the CryptoProxy
        await waitFor(() => expect(preview.querySelector('.file-preview-image')).toBeVisible());
    });

    describe('Save to Drive', () => {
        afterEach(() => {
            vi.mocked(useMailDrive).mockReset();
            vi.restoreAllMocks();
        });

        it('offers Save to Drive on each attachment when the flag is on and Drive is ready', async () => {
            mockUseFlag().mockImplementation((flag) => flag === MailFeatureFlag.MailSaveToDrive);
            vi.mocked(useMailDrive).mockReturnValue({
                drive: {} as ProtonDriveClient,
                isDriveAvailable: true,
            });

            await setup({ data: { NumAttachments, Attachments } });

            for (const { Name } of Attachments) {
                expect(screen.getByRole('button', { name: `Save ${Name} to Proton Drive` })).toBeInTheDocument();
            }
        });

        it('offers Save all to Drive in the attachments header when the flag is on and Drive is ready', async () => {
            mockUseFlag().mockImplementation((flag) => flag === MailFeatureFlag.MailSaveToDrive);
            vi.mocked(useMailDrive).mockReturnValue({
                drive: {} as ProtonDriveClient,
                isDriveAvailable: true,
            });

            await setup({ data: { NumAttachments, Attachments } });

            expect(
                within(screen.getByTestId('attachment-list:header')).getByRole('button', {
                    name: 'Save all to Proton Drive',
                })
            ).toBeInTheDocument();
        });

        describe('in the full-screen preview', () => {
            const stubSave = () => {
                mockUseFlag().mockImplementation((flag) => flag === MailFeatureFlag.MailSaveToDrive);
                const onSaveToDrive = vi.fn(() => Promise.resolve());
                vi.mocked(useSaveAttachmentToDrive).mockReturnValue({
                    onSaveToDrive,
                    onSaveAllToDrive: vi.fn(() => Promise.resolve()),
                    confirmSaveModal: null,
                });
                return onSaveToDrive;
            };

            const renderMessage = (attachments: typeof Attachments) => {
                return setup({ data: { NumAttachments: attachments.length, Attachments: attachments } }, undefined, {
                    preloadedState: {
                        addressKeys: getAddressKeyCache(getCompleteAddress({ ID: addressID }), [fromKeys]),
                    },
                });
            };

            afterEach(() => {
                vi.mocked(useSaveAttachmentToDrive).mockReset();
            });

            it('the viewer offers Save to Drive while the file loads, and clicking it saves the shown attachment', async () => {
                window.URL.createObjectURL = vi.fn();
                const onSaveToDrive = stubSave();
                await renderMessage(Attachments);

                fireEvent.click(screen.getByTestId(`attachment-item:${attachment3.Name}--primary-action`));

                const preview = screen.getByTestId('file-preview');
                expect(preview.querySelector('.file-preview-image')).toBeNull();
                fireEvent.click(within(preview).getByRole('button', { name: 'Save to Proton Drive' }));

                expect(onSaveToDrive).toHaveBeenCalledWith(expect.objectContaining({ ID: attachment3.ID }));

                // wait for preview to finish loading to ensure there's no pending operations using the CryptoProxy
                await waitFor(() => expect(preview.querySelector('.file-preview-image')).toBeVisible());
            });

            it('an SVG shown as no preview saves with its own file type', async () => {
                window.URL.createObjectURL = vi.fn();
                const onSaveToDrive = stubSave();
                const svg = {
                    ...attachment3,
                    ID: 'id4',
                    Name: 'drawing.svg',
                    MIMEType: 'image/svg+xml',
                    nameSplitStart: 'drawing',
                    nameSplitEnd: '.svg',
                };
                await renderMessage([attachment3, svg]);

                fireEvent.click(screen.getByTestId(`attachment-item:${attachment3.Name}--primary-action`));
                const preview = screen.getByTestId('file-preview');
                await waitFor(() => expect(preview.querySelector('.file-preview-image')).toBeVisible());

                fireEvent.click(within(preview).getByTestId('file-preview:navigation:next'));
                await within(preview).findByTestId('file-preview:unsupported-preview-text');
                fireEvent.click(within(preview).getByRole('button', { name: 'Save to Proton Drive' }));

                expect(onSaveToDrive).toHaveBeenCalledWith(
                    expect.objectContaining({ ID: svg.ID, Name: svg.Name, MIMEType: 'image/svg+xml' })
                );
            });
        });
    });
});
