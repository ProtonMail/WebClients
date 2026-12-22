import type { ReactNode } from 'react';

import { act, fireEvent, waitFor, within } from '@testing-library/react';

import useAppLink from '@proton/components/components/link/useAppLink';
import { FeatureCode } from '@proton/features/interface';
import { getFeatureFlagsState } from '@proton/features/testing/features';
import { AttachmentAction } from '@proton/mail-composer/attachments/attachmentListTypes';
import { APPS } from '@proton/shared/lib/constants';
import type { Attachment, Message } from '@proton/shared/lib/interfaces/mail/Message';
import { MailFeatureFlag } from '@proton/unleash/Flags';
import { mockUseFlag } from '@proton/unleash/testing/mockUseFlag';

import { clearAll } from '../../../../helpers/tests/helper';
import { createEmbeddedImage, createMessageImages } from '../../../../helpers/tests/message';
import { mailTestRender } from '../../../../helpers/tests/render';
import type { AttachmentDriveSavesState } from '../../../../store/attachmentDriveSaves/attachmentDriveSavesSlice';
import { attachmentDriveSavesActions } from '../../../../store/attachmentDriveSaves/attachmentDriveSavesSlice';
import AttachmentList from './AttachmentList';
import SaveToDriveSpotlight from './SaveToDriveSpotlight';

vi.mock('./SaveToDriveSpotlight', () => ({ __esModule: true, default: vi.fn() }));
vi.mock('@proton/components/components/link/useAppLink');

const mockPreview = vi.hoisted(() => vi.fn());
const mockPreviewProps = vi.hoisted(() => vi.fn());
// The real preview decrypts the attachment, which the test render can't do
vi.mock('./AttachmentPreview', async () => {
    const { forwardRef, useImperativeHandle } = await import('react');
    return {
        __esModule: true,
        default: forwardRef((props, ref) => {
            mockPreviewProps(props);
            useImperativeHandle(ref, () => ({ preview: mockPreview }));
            return null;
        }),
    };
});
const getLastPreviewProps = () => {
    return mockPreviewProps.mock.lastCall?.[0] as { onSaveToDrive?: (attachment: Attachment) => Promise<void> };
};

const mockedSaveToDriveSpotlight = vi.mocked(SaveToDriveSpotlight);
const getLastSpotlightProps = () => {
    return mockedSaveToDriveSpotlight.mock.lastCall?.[0];
};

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
        mockedSaveToDriveSpotlight.mockImplementation(({ children }: { children: ReactNode }) => {
            return <span data-testid="save-to-drive-spotlight">{children}</span>;
        });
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

        const listWithSaveHandler = (onSaveToDrive: (attachment: Attachment) => Promise<void>) => {
            return (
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

        const renderWithSaveHandler = (onSaveToDrive: (attachment: Attachment) => Promise<void>) => {
            return mailTestRender(listWithSaveHandler(onSaveToDrive));
        };

        it("hands a received attachment to the list's save handler when its Save to Drive is clicked", async () => {
            mockUseFlag().mockImplementation((flag) => flag === MailFeatureFlag.MailSaveToDrive);
            const onSaveToDrive = vi.fn(() => Promise.resolve());
            const { getByRole } = await renderWithSaveHandler(onSaveToDrive);

            fireEvent.click(getByRole('button', { name: 'Save archive.zip to Proton Drive' }));

            expect(onSaveToDrive).toHaveBeenCalledWith(archive);
        });

        it('passes the save action to the viewer only when Save to Drive is shown', async () => {
            mockUseFlag().mockImplementation((flag) => flag === MailFeatureFlag.MailSaveToDrive);
            const onSaveToDrive = vi.fn(() => Promise.resolve());
            const { rerender } = await renderWithSaveHandler(onSaveToDrive);

            await act(async () => {
                await getLastPreviewProps().onSaveToDrive?.(archive);
            });
            expect(onSaveToDrive).toHaveBeenCalledWith(archive);

            mockUseFlag(false);
            await rerender(listWithSaveHandler(onSaveToDrive));

            expect(getLastPreviewProps().onSaveToDrive).toBeUndefined();
        });

        it('shows no Save to Drive button when the flag is off, even with a save handler', async () => {
            mockUseFlag(false);
            const { getByRole, queryByRole } = await renderWithSaveHandler(vi.fn(() => Promise.resolve()));

            expect(queryByRole('button', { name: 'Save archive.zip to Proton Drive' })).toBeNull();
            expect(getByRole('button', { name: 'Download archive.zip' })).toBeInTheDocument();
        });

        describe('spotlight', () => {
            const photo: Attachment = { ID: 'ID4', Name: 'photo.png', MIMEType: 'image/png' };

            const list = (
                onSaveToDrive: (attachment: Attachment) => Promise<void>,
                messageDocument?: { initialized: boolean }
            ) => {
                return (
                    <AttachmentList
                        {...props}
                        message={{ ...props.message, messageImages: createMessageImages([]), messageDocument }}
                        attachments={[archive, photo]}
                        primaryAction={AttachmentAction.Preview}
                        secondaryAction={AttachmentAction.Download}
                        collapsable={false}
                        onSaveToDrive={onSaveToDrive}
                    />
                );
            };

            beforeEach(() => {
                mockUseFlag().mockImplementation((flag) => flag === MailFeatureFlag.MailSaveToDrive);
            });

            it('puts the spotlight on the first attachment only', async () => {
                const { getAllByTestId } = await mailTestRender(list(() => Promise.resolve()));

                const [archiveItem, photoItem] = getAllByTestId('attachment-item');
                expect(within(archiveItem).queryByTestId('save-to-drive-spotlight')).not.toBeNull();
                expect(within(photoItem).queryByTestId('save-to-drive-spotlight')).toBeNull();
            });

            it('dismisses it and still saves when Save to Drive is clicked on another attachment', async () => {
                const onSaveToDrive = vi.fn(() => Promise.resolve());
                const { getByRole } = await mailTestRender(list(onSaveToDrive));
                expect(getLastSpotlightProps()?.isDismissed).toBe(false);

                fireEvent.click(getByRole('button', { name: 'Save photo.png to Proton Drive' }));

                expect(onSaveToDrive).toHaveBeenCalledWith(photo);
                expect(getLastSpotlightProps()?.isDismissed).toBe(true);
            });

            it('dismisses it when an attachment preview opens', async () => {
                const { getByTestId } = await mailTestRender(list(() => Promise.resolve()));

                fireEvent.click(getByTestId('attachment-item:photo.png--primary-action'));

                await waitFor(() => {
                    expect(mockPreview).toHaveBeenCalledWith(photo);
                });
                expect(getLastSpotlightProps()?.isDismissed).toBe(true);
            });

            it("tells the spotlight when the email's body is ready", async () => {
                const { rerender } = await mailTestRender(list(() => Promise.resolve()));
                expect(getLastSpotlightProps()?.isBodyReady).toBe(false);

                await rerender(list(() => Promise.resolve(), { initialized: true }));
                expect(getLastSpotlightProps()?.isBodyReady).toBe(true);
            });
        });

        describe('Save all', () => {
            const photo: Attachment = { ID: 'ID4', Name: 'photo.png', MIMEType: 'image/png' };
            const saveAllButton = { name: 'Save all to Proton Drive' };

            const list = ({
                attachments = [archive, photo],
                messageImages = createMessageImages([]),
                onSaveAllToDrive = vi.fn(() => Promise.resolve()),
            }: {
                attachments?: Attachment[];
                messageImages?: typeof props.message.messageImages;
                onSaveAllToDrive?: (attachments: Attachment[]) => Promise<void>;
            } = {}) => {
                return (
                    <AttachmentList
                        {...props}
                        message={{ ...props.message, messageImages }}
                        attachments={attachments}
                        primaryAction={AttachmentAction.Preview}
                        secondaryAction={AttachmentAction.Download}
                        collapsable={false}
                        onSaveToDrive={() => Promise.resolve()}
                        onSaveAllToDrive={onSaveAllToDrive}
                    />
                );
            };

            const withoutEmbeddedImagesInTheList = {
                features: getFeatureFlagsState([[FeatureCode.NumAttachmentsWithoutEmbedded, true]]),
            };

            beforeEach(() => {
                mockUseFlag().mockImplementation((flag) => flag === MailFeatureFlag.MailSaveToDrive);
            });

            it('shows Save all to Proton Drive for two attachments', async () => {
                const { getByRole } = await mailTestRender(list());

                expect(getByRole('button', saveAllButton)).toBeEnabled();
            });

            it.each([
                ['one attachment', [archive], undefined],
                ['one file and an embedded image left out of the list', [archive, embeddedAttachment], messageImages],
            ])('shows no Save all button for %s', async (_, attachments, listMessageImages) => {
                const { queryByRole } = await mailTestRender(list({ attachments, messageImages: listMessageImages }), {
                    preloadedState: withoutEmbeddedImagesInTheList,
                });

                expect(queryByRole('button', saveAllButton)).toBeNull();
            });

            it.each([
                ['the flag is off', () => mockUseFlag(false), list()],
                [
                    "there's no Save all handler",
                    () => {},
                    <AttachmentList
                        {...props}
                        message={{ ...props.message, messageImages: createMessageImages([]) }}
                        attachments={[archive, photo]}
                        primaryAction={AttachmentAction.Preview}
                        secondaryAction={AttachmentAction.Download}
                        collapsable={false}
                        onSaveToDrive={() => Promise.resolve()}
                    />,
                ],
            ])('shows no Save all button when %s', async (_, prepare, element) => {
                prepare();
                const { queryByRole } = await mailTestRender(element);

                expect(queryByRole('button', saveAllButton)).toBeNull();
            });

            it("hands only the list's files to Save all and dismisses the spotlight", async () => {
                const onSaveAllToDrive = vi.fn(() => Promise.resolve());
                const { getByRole } = await mailTestRender(
                    list({ attachments: [archive, photo, embeddedAttachment], messageImages, onSaveAllToDrive }),
                    { preloadedState: withoutEmbeddedImagesInTheList }
                );
                expect(getLastSpotlightProps()?.isDismissed).toBe(false);

                fireEvent.click(getByRole('button', saveAllButton));

                expect(onSaveAllToDrive).toHaveBeenCalledWith([archive, photo]);
                expect(getLastSpotlightProps()?.isDismissed).toBe(true);
            });

            it('disables Save all, without pulsing, while an attachment saves from its own button', async () => {
                const { getByRole, container } = await mailTestRender(list(), {
                    preloadedState: { attachmentDriveSaves: { ID4: { status: 'saving', percentage: 10 } } },
                });

                expect(getByRole('button', saveAllButton)).toBeDisabled();
                expect(container.querySelector('.save-all-to-drive-logo--saving')).toBeNull();
            });

            it('pulses the logo and ignores clicks while the saves Save all started run', async () => {
                const onSaveAllToDrive = vi.fn(() => Promise.resolve());
                const { getByTestId, container } = await mailTestRender(list({ onSaveAllToDrive }), {
                    preloadedState: {
                        attachmentDriveSaves: { ID3: { status: 'saving', percentage: 10, isFromSaveAll: true } },
                    },
                });

                const button = getByTestId('attachment-list:save-all-to-drive');
                expect(button).toHaveAttribute('aria-busy', 'true');
                expect(button).toHaveAttribute('aria-disabled', 'true');
                expect(button).toHaveAccessibleName('Saving to Proton Drive…');
                expect(container.querySelector('.save-all-to-drive-logo--saving')).not.toBeNull();

                fireEvent.click(button);

                expect(onSaveAllToDrive).not.toHaveBeenCalled();
            });

            it('once every attachment is saved, shows the logo with a tick that opens My files in Drive', async () => {
                const appLink = vi.fn();
                vi.mocked(useAppLink).mockReturnValue(appLink);
                const { getByTestId, queryByRole, container } = await mailTestRender(list(), {
                    preloadedState: {
                        attachmentDriveSaves: {
                            ID3: { status: 'saved', drivePath: '/volume/archive' },
                            ID4: { status: 'saved', drivePath: '/volume/photo' },
                        },
                    },
                });

                const savedButton = getByTestId('attachment-list:saved-to-drive');
                expect(savedButton).toHaveAccessibleName('Saved to Drive Open in Proton Drive');
                expect(container.querySelector('.save-all-to-drive-tick')).not.toBeNull();
                expect(queryByRole('button', saveAllButton)).toBeNull();

                fireEvent.click(savedButton);

                expect(appLink).toHaveBeenCalledWith('/', APPS.PROTONDRIVE, true);
            });

            it('once every attachment is saved, the attachments show no line under them, and each keeps its open icon', async () => {
                const { getByTestId, queryAllByTestId } = await mailTestRender(list(), {
                    preloadedState: {
                        attachmentDriveSaves: {
                            ID3: { status: 'saved', drivePath: '/volume/archive' },
                            ID4: { status: 'saved', drivePath: '/volume/photo' },
                        },
                    },
                });

                expect(queryAllByTestId('attachment-drive-save-row')).toHaveLength(0);
                expect(getByTestId('attachment-item:archive.zip--open-in-drive')).toBeVisible();
                expect(getByTestId('attachment-item:photo.png--open-in-drive')).toBeVisible();
            });

            it('when one attachment failed, only that one has a line under it and the header keeps Save all', async () => {
                const { getAllByTestId, getByRole, getByTestId, queryByTestId } = await mailTestRender(list(), {
                    preloadedState: {
                        attachmentDriveSaves: {
                            ID3: { status: 'saved', drivePath: '/volume/archive' },
                            ID4: { status: 'failed' },
                        },
                    },
                });

                const [archiveItem, photoItem] = getAllByTestId('attachment-item');
                expect(within(archiveItem).queryByTestId('attachment-drive-save-row')).toBeNull();
                expect(getByTestId('attachment-item:archive.zip--open-in-drive')).toBeVisible();
                within(photoItem).getByText("Couldn't save");
                expect(getByRole('button', saveAllButton)).toBeEnabled();
                expect(queryByTestId('attachment-list:saved-to-drive')).toBeNull();
            });

            it('with one attachment, so no Save all, a saved attachment shows no line under it, only its open icon', async () => {
                const { getByTestId, queryByTestId } = await mailTestRender(list({ attachments: [archive] }), {
                    preloadedState: {
                        attachmentDriveSaves: { ID3: { status: 'saved', drivePath: '/volume/archive' } },
                    },
                });

                expect(queryByTestId('attachment-drive-save-row')).toBeNull();
                expect(getByTestId('attachment-item:archive.zip--open-in-drive')).toBeVisible();
            });
        });

        describe('while saving', () => {
            const photo: Attachment = { ID: 'ID4', Name: 'photo.png', MIMEType: 'image/png' };
            const oneFileLine = "Encrypting and saving to Drive. It'll continue even if you leave this email.";
            const twoFilesLine =
                "Encrypting and saving 2 files to Drive. They'll continue even if you leave this email.";
            const statusTestId = 'attachment-list:drive-save-status';

            const list = (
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

            const renderList = (driveSaveStates: AttachmentDriveSavesState) => {
                return mailTestRender(list, { preloadedState: { attachmentDriveSaves: driveSaveStates } });
            };

            beforeEach(() => {
                mockUseFlag().mockImplementation((flag) => flag === MailFeatureFlag.MailSaveToDrive);
            });

            it("with one attachment saving, the line reads the one-file sentence, ignoring saved and failed attachments and other emails' saves", async () => {
                const { getByText } = await renderList({
                    ID3: { status: 'saving', percentage: 25 },
                    ID4: { status: 'failed' },
                    otherEmailAttachment: { status: 'saving' },
                });

                getByText(oneFileLine);
            });

            it('with two attachments saving, the line reads the several-files sentence with 2', async () => {
                const { getByText } = await renderList({
                    ID3: { status: 'saving' },
                    ID4: { status: 'saving', percentage: 10 },
                });

                getByText(twoFilesLine);
            });

            it("with nothing saving, there's no line", async () => {
                const { queryByText } = await renderList({ ID3: { status: 'saved', drivePath: '/volume/file' } });

                expect(queryByText(/Encrypting and saving/)).toBe(null);
            });

            it('with the flag off, no row, no line and no status show', async () => {
                mockUseFlag(false);
                const { queryByTestId, queryByText } = await renderList({
                    ID3: { status: 'saving', percentage: 25 },
                    ID4: { status: 'saved', drivePath: '/volume/file' },
                });

                expect(queryByTestId('attachment-drive-save-row')).toBe(null);
                expect(queryByText(oneFileLine)).toBe(null);
                expect(queryByTestId(statusTestId)).toBe(null);
            });

            it('without a save handler, as in the composer, no row, no line and no status show', async () => {
                const { queryByTestId, queryByText } = await mailTestRender(
                    <AttachmentList
                        {...props}
                        message={{ ...props.message, messageImages: createMessageImages([]) }}
                        attachments={[archive, photo]}
                        primaryAction={AttachmentAction.Preview}
                        secondaryAction={AttachmentAction.Download}
                        collapsable={false}
                    />,
                    {
                        preloadedState: {
                            attachmentDriveSaves: {
                                ID3: { status: 'saving', percentage: 25 },
                                ID4: { status: 'saved', drivePath: '/volume/file' },
                            },
                        },
                    }
                );

                expect(queryByTestId('attachment-drive-save-row')).toBe(null);
                expect(queryByText(oneFileLine)).toBe(null);
                expect(queryByTestId(statusTestId)).toBe(null);
            });

            it('the status is present and empty before anything saves', async () => {
                const { getByTestId } = await renderList({});

                expect(getByTestId(statusTestId)).toBeEmptyDOMElement();
            });

            it('when an attachment starts saving, the status reads Uploading <name> to Drive', async () => {
                const { getByTestId, store } = await renderList({});

                act(() => {
                    store.dispatch(attachmentDriveSavesActions.start({ attachmentID: 'ID3' }));
                });

                expect(getByTestId(statusTestId)).toHaveTextContent('Uploading archive.zip to Drive');
            });

            it('after the save ends, the status is empty, and when the same file starts saving again it reads Uploading <name> to Drive again', async () => {
                const { getByTestId, store } = await renderList({});
                act(() => {
                    store.dispatch(attachmentDriveSavesActions.start({ attachmentID: 'ID3' }));
                });

                act(() => {
                    store.dispatch(
                        attachmentDriveSavesActions.saved({ attachmentID: 'ID3', drivePath: '/volume/file' })
                    );
                });
                expect(getByTestId(statusTestId)).toBeEmptyDOMElement();

                act(() => {
                    store.dispatch(attachmentDriveSavesActions.start({ attachmentID: 'ID3' }));
                });
                expect(getByTestId(statusTestId)).toHaveTextContent('Uploading archive.zip to Drive');
            });

            it("an attachment already saving on the first render isn't announced", async () => {
                const { getByTestId } = await renderList({ ID3: { status: 'saving', percentage: 40 } });

                expect(getByTestId(statusTestId)).toBeEmptyDOMElement();
            });

            it("a new percentage doesn't change the status", async () => {
                const { getByTestId, store } = await renderList({});
                act(() => {
                    store.dispatch(attachmentDriveSavesActions.start({ attachmentID: 'ID4' }));
                });
                act(() => {
                    store.dispatch(attachmentDriveSavesActions.start({ attachmentID: 'ID3' }));
                });
                expect(getByTestId(statusTestId)).toHaveTextContent('Uploading archive.zip to Drive');

                // photo.png comes after archive.zip in the list, so announcing every saving file would end on photo.png
                act(() => {
                    store.dispatch(attachmentDriveSavesActions.progress({ attachmentID: 'ID4', percentage: 30 }));
                });

                expect(getByTestId(statusTestId)).toHaveTextContent('Uploading archive.zip to Drive');
            });

            it('with the flag on, each attachment shows its own save row', async () => {
                const { getAllByTestId } = await renderList({
                    ID3: { status: 'saving', percentage: 25 },
                    ID4: { status: 'failed' },
                });

                const photoItem = getAllByTestId('attachment-item')[1];
                within(photoItem).getByText("Couldn't save");
            });
        });
    });
});
