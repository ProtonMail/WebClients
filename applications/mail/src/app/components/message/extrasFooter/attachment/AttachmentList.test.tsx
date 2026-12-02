import { fireEvent, within } from '@testing-library/react';

import { AttachmentAction } from '@proton/mail-composer/attachments/attachmentListTypes';
import type { Attachment, Message } from '@proton/shared/lib/interfaces/mail/Message';
import type { SimpleMap } from '@proton/shared/lib/interfaces/utils';
import { MailFeatureFlag } from '@proton/unleash/Flags';
import { mockUseFlag } from '@proton/unleash/testing/mockUseFlag';

import { clearAll } from '../../../../helpers/tests/helper';
import { createEmbeddedImage, createMessageImages } from '../../../../helpers/tests/message';
import { mailTestRender } from '../../../../helpers/tests/render';
import type { AttachmentDriveSaveState } from '../../../../hooks/attachments/useAttachmentDriveSaveStates';
import { useAttachmentDriveSaveStates } from '../../../../hooks/attachments/useAttachmentDriveSaveStates';
import AttachmentList from './AttachmentList';

vi.mock('../../../../hooks/attachments/useAttachmentDriveSaveStates');

const localID = 'localID';
const cid = 'cid';
const normalAttachment = { ID: 'ID1' } as Attachment;
const embeddedAttachment = { ID: 'ID2', Headers: { 'content-id': cid } } as Attachment;
const image = createEmbeddedImage(embeddedAttachment);
const messageImages = createMessageImages([image]);

const props = {
    message: {
        localID,
        data: {} as Message,
        messageImages,
    },
    primaryAction: AttachmentAction.Download,
    secondaryAction: AttachmentAction.Remove,
    collapsable: true,
    onRemoveAttachment: vi.fn(),
    onRemoveUpload: vi.fn(),
};

describe('AttachmentsList', () => {
    beforeEach(() => {
        vi.mocked(useAttachmentDriveSaveStates).mockReturnValue({ states: {}, retry: vi.fn() });
    });

    afterEach(() => {
        clearAll();
        vi.restoreAllMocks();
    });

    it('should show attachments count', async () => {
        const messageImages = createMessageImages([]);
        const attachments = [normalAttachment];
        const { getByText, queryByText } = await mailTestRender(
            <AttachmentList {...props} message={{ ...props.message, messageImages }} attachments={attachments} />
        );
        getByText('file attached');
        expect(queryByText('embedded image')).toBe(null);
    });

    it('should show embedded count', async () => {
        const attachments = [embeddedAttachment];
        const { getByText, queryByText } = await mailTestRender(
            <AttachmentList {...props} attachments={attachments} />
        );
        getByText('embedded image');
        expect(queryByText('file attached')).toBe(null);
    });

    it('should show attachments count and embedded count', async () => {
        const attachments = [normalAttachment, embeddedAttachment];
        const { getByText } = await mailTestRender(<AttachmentList {...props} attachments={attachments} />);
        getByText('file attached,');
        getByText('embedded image');
    });

    it('should offer the download button for attachments that cannot be previewed', async () => {
        const archive = { ID: 'ID3', Name: 'archive.zip', MIMEType: 'application/zip' } as Attachment;
        const { getByTestId } = await mailTestRender(
            <AttachmentList
                {...props}
                message={{ ...props.message, messageImages: createMessageImages([]) }}
                attachments={[archive]}
                primaryAction={AttachmentAction.Preview}
                secondaryAction={AttachmentAction.Download}
                collapsable={false}
            />
        );

        expect(getByTestId('attachment-item:archive.zip--secondary-action')).toHaveAttribute(
            'title',
            'Download archive.zip'
        );
    });

    describe('Save to Drive', () => {
        const archive = { ID: 'ID3', Name: 'archive.zip', MIMEType: 'application/zip' } as Attachment;

        const renderWithSaveHandler = (onSaveToDrive: (attachment: Attachment) => Promise<void>) => {
            return mailTestRender(
                <AttachmentList
                    {...props}
                    message={{ ...props.message, messageImages: createMessageImages([]) }}
                    attachments={[archive]}
                    primaryAction={AttachmentAction.Preview}
                    secondaryAction={AttachmentAction.Download}
                    collapsable={false}
                    onSaveToDrive={onSaveToDrive}
                />
            );
        };

        it("hands a received attachment to the list's save handler when its Save to Drive is clicked", async () => {
            mockUseFlag().mockImplementation((flag) => flag === MailFeatureFlag.MailSaveToDrive);
            const onSaveToDrive = vi.fn(() => Promise.resolve());
            const { getByRole } = await renderWithSaveHandler(onSaveToDrive);

            fireEvent.click(getByRole('button', { name: 'Save archive.zip to Proton Drive' }));

            expect(onSaveToDrive).toHaveBeenCalledWith(archive);
        });

        it('shows no Save to Drive button when the flag is off, even with a save handler', async () => {
            mockUseFlag(false);
            const { getByRole, queryByRole } = await renderWithSaveHandler(vi.fn(() => Promise.resolve()));

            expect(queryByRole('button', { name: 'Save archive.zip to Proton Drive' })).toBeNull();
            expect(getByRole('button', { name: 'Download archive.zip' })).toBeInTheDocument();
        });

        describe('while saving', () => {
            const photo = { ID: 'ID4', Name: 'photo.png', MIMEType: 'image/png' } as Attachment;
            const oneFileLine = "Encrypting and saving to Drive. It'll continue even if you leave this email.";
            const twoFilesLine =
                "Encrypting and saving 2 files to Drive. They'll continue even if you leave this email.";
            const statusTestId = 'attachment-list:drive-save-status';

            const list = (driveSaveStates: SimpleMap<AttachmentDriveSaveState>) => {
                vi.mocked(useAttachmentDriveSaveStates).mockReturnValue({ states: driveSaveStates, retry: vi.fn() });

                return (
                    <AttachmentList
                        {...props}
                        message={{ ...props.message, messageImages: createMessageImages([]) }}
                        attachments={[archive, photo]}
                        primaryAction={AttachmentAction.Preview}
                        secondaryAction={AttachmentAction.Download}
                        collapsable={false}
                        onSaveToDrive={() => Promise.resolve()}
                    />
                );
            };

            beforeEach(() => {
                mockUseFlag().mockImplementation((flag) => flag === MailFeatureFlag.MailSaveToDrive);
            });

            it("with one attachment saving, the line reads the one-file sentence, ignoring saved and failed attachments and other emails' saves", async () => {
                const { getByText } = await mailTestRender(
                    list({
                        ID3: { status: 'saving', percentage: 25 },
                        ID4: { status: 'failed' },
                        otherEmailAttachment: { status: 'saving' },
                    })
                );

                getByText(oneFileLine);
            });

            it('with two attachments saving, the line reads the several-files sentence with 2', async () => {
                const { getByText } = await mailTestRender(
                    list({ ID3: { status: 'saving' }, ID4: { status: 'saving', percentage: 10 } })
                );

                getByText(twoFilesLine);
            });

            it("with nothing saving, there's no line", async () => {
                const { queryByText } = await mailTestRender(list({ ID3: { status: 'saved' } }));

                expect(queryByText(/Encrypting and saving/)).toBe(null);
            });

            it('with the flag off, no row, no line and no status show', async () => {
                mockUseFlag(false);
                const { queryByTestId, queryByText } = await mailTestRender(
                    list({ ID3: { status: 'saving', percentage: 25 } })
                );

                expect(queryByTestId('attachment-drive-save-row')).toBe(null);
                expect(queryByText(oneFileLine)).toBe(null);
                expect(queryByTestId(statusTestId)).toBe(null);
            });

            it('without a save handler, as in the composer, no row, no line and no status show', async () => {
                vi.mocked(useAttachmentDriveSaveStates).mockReturnValue({
                    states: { ID3: { status: 'saving', percentage: 25 } },
                    retry: vi.fn(),
                });

                const { queryByTestId, queryByText } = await mailTestRender(
                    <AttachmentList
                        {...props}
                        message={{ ...props.message, messageImages: createMessageImages([]) }}
                        attachments={[archive, photo]}
                        primaryAction={AttachmentAction.Preview}
                        secondaryAction={AttachmentAction.Download}
                        collapsable={false}
                    />
                );

                expect(queryByTestId('attachment-drive-save-row')).toBe(null);
                expect(queryByText(oneFileLine)).toBe(null);
                expect(queryByTestId(statusTestId)).toBe(null);
            });

            it('the status is present and empty before anything saves', async () => {
                const { getByTestId } = await mailTestRender(list({}));

                expect(getByTestId(statusTestId)).toBeEmptyDOMElement();
            });

            it('when an attachment starts saving, the status reads Uploading <name> to Drive', async () => {
                const { getByTestId, rerender } = await mailTestRender(list({}));

                await rerender(list({ ID3: { status: 'saving' } }));

                expect(getByTestId(statusTestId)).toHaveTextContent('Uploading archive.zip to Drive');
            });

            it('after the save ends, the status is empty, and when the same file starts saving again it reads Uploading <name> to Drive again', async () => {
                const { getByTestId, rerender } = await mailTestRender(list({}));
                await rerender(list({ ID3: { status: 'saving' } }));

                await rerender(list({ ID3: { status: 'saved' } }));
                expect(getByTestId(statusTestId)).toBeEmptyDOMElement();

                await rerender(list({ ID3: { status: 'saving' } }));
                expect(getByTestId(statusTestId)).toHaveTextContent('Uploading archive.zip to Drive');
            });

            it("an attachment already saving on the first render isn't announced", async () => {
                const { getByTestId } = await mailTestRender(list({ ID3: { status: 'saving', percentage: 40 } }));

                expect(getByTestId(statusTestId)).toBeEmptyDOMElement();
            });

            it("a new percentage doesn't change the status", async () => {
                const { getByTestId, rerender } = await mailTestRender(list({}));
                await rerender(list({ ID4: { status: 'saving' } }));
                await rerender(list({ ID3: { status: 'saving' }, ID4: { status: 'saving' } }));
                expect(getByTestId(statusTestId)).toHaveTextContent('Uploading archive.zip to Drive');

                // photo.png comes after archive.zip in the list, so announcing every saving file would end on photo.png
                await rerender(list({ ID3: { status: 'saving' }, ID4: { status: 'saving', percentage: 30 } }));

                expect(getByTestId(statusTestId)).toHaveTextContent('Uploading archive.zip to Drive');
            });

            it('with the flag on, each attachment shows its own save row', async () => {
                const { getAllByTestId } = await mailTestRender(
                    list({ ID3: { status: 'saving', percentage: 25 }, ID4: { status: 'saved' } })
                );

                const [archiveItem, photoItem] = getAllByTestId('attachment-item');
                within(archiveItem).getByText('25%');
                within(photoItem).getByText('Saved to Drive');
            });
        });
    });
});
