import { act, fireEvent, waitFor, within } from '@testing-library/react';
import type { Mock } from 'vitest';

import useAppLink from '@proton/components/components/link/useAppLink';
import { IcFolderArrowIn } from '@proton/icons/icons/IcFolderArrowIn';
import { AttachmentAction } from '@proton/mail-composer/attachments/attachmentListTypes';
import type { PendingUpload } from '@proton/mail-composer/attachments/uploadTypes';
import { APPS } from '@proton/shared/lib/constants';
import type { Attachment } from '@proton/shared/lib/interfaces/mail/Message';

import { useShowDriveMoveModal } from '../../../../drive/MailDriveProvider';
import { assertIconComponent } from '../../../../helpers/tests/assertion';
import { clearAll } from '../../../../helpers/tests/helper';
import { mailTestRender } from '../../../../helpers/tests/render';
import type { AttachmentDriveSavesState } from '../../../../store/attachmentDriveSaves/attachmentDriveSavesSlice';
import AttachmentItem from './AttachmentItem';
import { useSaveToDriveSpotlight } from './useSaveToDriveSpotlight';

vi.mock('./useSaveToDriveSpotlight', () => ({ useSaveToDriveSpotlight: vi.fn() }));
vi.mock('@proton/components/components/link/useAppLink');
// Without a provider, Drive's Move dialog isn't available, as the mock's default undefined says
vi.mock('../../../../drive/MailDriveProvider', async (importOriginal) => ({
    ...(await importOriginal()),
    useShowDriveMoveModal: vi.fn(),
}));

const archive = { ID: 'ID1', Name: 'archive.zip', MIMEType: 'application/zip', Size: 10 } as Attachment;

describe('AttachmentItem', () => {
    afterEach(() => clearAll());

    it('should download only once when every control of the chip is clicked during a download', async () => {
        let resolveDownload: () => void = () => {};
        const download = vi.fn(
            () =>
                new Promise<void>((resolve) => {
                    resolveDownload = resolve;
                })
        );

        const { getByTestId } = await mailTestRender(
            <AttachmentItem
                attachment={archive}
                primaryAction={AttachmentAction.Download}
                secondaryAction={AttachmentAction.Download}
                onPrimary={download}
                onSecondary={download}
            />
        );

        const primary = getByTestId('attachment-item:archive.zip--primary-action');
        const secondary = getByTestId('attachment-item:archive.zip--secondary-action');

        fireEvent.click(secondary);
        expect(secondary).toBeDisabled();
        fireEvent.click(primary);
        fireEvent.click(secondary);

        expect(download).toHaveBeenCalledTimes(1);

        await act(async () => resolveDownload());
        await waitFor(() => expect(secondary).toBeEnabled());

        fireEvent.click(primary);
        expect(download).toHaveBeenCalledTimes(2);
    });

    it('should keep the download loader visible for fast downloads', async () => {
        const download = vi.fn(() => Promise.resolve());

        const { getByTestId } = await mailTestRender(
            <AttachmentItem
                attachment={archive}
                primaryAction={AttachmentAction.Download}
                secondaryAction={AttachmentAction.Download}
                onPrimary={download}
                onSecondary={download}
            />
        );

        const secondary = getByTestId('attachment-item:archive.zip--secondary-action');
        fireEvent.click(secondary);

        // The download itself resolved immediately, the loader is still shown
        await act(async () => {});
        expect(secondary).toHaveAttribute('aria-busy', 'true');

        await waitFor(() => expect(secondary).toBeEnabled());
    });

    describe('Save to Drive', () => {
        const saveToDriveName = 'Save archive.zip to Proton Drive';
        const noop = () => Promise.resolve();

        it('shows no Save to Drive button without a save handler', async () => {
            const { queryByRole } = await mailTestRender(
                <AttachmentItem
                    attachment={archive}
                    primaryAction={AttachmentAction.Preview}
                    secondaryAction={AttachmentAction.Download}
                    onPrimary={noop}
                    onSecondary={noop}
                />
            );

            expect(queryByRole('button', { name: saveToDriveName })).toBe(null);
        });

        it('shows a Save to Drive button named after the file, before the download button', async () => {
            const { getByRole, getByTestId } = await mailTestRender(
                <AttachmentItem
                    attachment={archive}
                    primaryAction={AttachmentAction.Preview}
                    secondaryAction={AttachmentAction.Download}
                    onPrimary={noop}
                    onSecondary={noop}
                    onSaveToDrive={noop}
                />
            );

            const saveToDrive = getByRole('button', { name: saveToDriveName });
            const download = getByTestId('attachment-item:archive.zip--secondary-action');

            expect(saveToDrive.compareDocumentPosition(download)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
        });

        it("keeps the attachment's buttons revealed while the spotlight shows, and only then", async () => {
            const spotlightZoneClass = 'message-attachmentSecondaryAction--spotlight';
            const mockSpotlight = (shouldShowSpotlight: boolean) => {
                vi.mocked(useSaveToDriveSpotlight).mockReturnValue({
                    shouldShowSpotlight,
                    onDisplayed: vi.fn(),
                    onClose: vi.fn(),
                });
            };
            const item = () => {
                return (
                    <AttachmentItem
                        attachment={archive}
                        primaryAction={AttachmentAction.Preview}
                        secondaryAction={AttachmentAction.Download}
                        onPrimary={noop}
                        onSecondary={noop}
                        onSaveToDrive={noop}
                        saveToDriveSpotlight={{ isBodyReady: true, isDismissed: false }}
                    />
                );
            };

            mockSpotlight(false);
            const { getByRole, rerender } = await mailTestRender(item());
            const saveZone = getByRole('button', { name: saveToDriveName }).closest(
                '.message-attachmentSecondaryAction'
            );
            expect(saveZone).not.toHaveClass(spotlightZoneClass);

            mockSpotlight(true);
            await rerender(item());
            expect(saveZone).toHaveClass(spotlightZoneClass);

            mockSpotlight(false);
            await rerender(item());
            expect(saveZone).not.toHaveClass(spotlightZoneClass);
        });

        it('shows the Save to Proton Drive tooltip when the Save to Drive button has focus', async () => {
            const { getByRole, findByText } = await mailTestRender(
                <AttachmentItem
                    attachment={archive}
                    primaryAction={AttachmentAction.Preview}
                    secondaryAction={AttachmentAction.Download}
                    onPrimary={noop}
                    onSecondary={noop}
                    onSaveToDrive={noop}
                />
            );

            act(() => getByRole('button', { name: saveToDriveName }).focus());

            await findByText('Save to Proton Drive');
        });

        it("shows Drive's coloured logo on the Save to Drive button, with no name of its own", async () => {
            const { getByRole } = await mailTestRender(
                <AttachmentItem
                    attachment={archive}
                    primaryAction={AttachmentAction.Preview}
                    secondaryAction={AttachmentAction.Download}
                    onPrimary={noop}
                    onSecondary={noop}
                    onSaveToDrive={noop}
                />
            );

            const saveToDrive = getByRole('button', { name: saveToDriveName });
            const logo = saveToDrive.querySelector('svg.logo.glyph-only');

            expect(logo).toHaveClass('icon-size-5');
            expect(logo).toHaveAttribute('viewBox', '0 0 36 36');
            expect(within(saveToDrive).queryByRole('img')).toBe(null);
        });

        it('shows no Save to Drive button on a file that is still uploading', async () => {
            const pendingUpload = { file: new File(['x'], 'archive.zip'), isDummy: true } as PendingUpload;

            const { getByTestId, queryByRole } = await mailTestRender(
                <AttachmentItem
                    pendingUpload={pendingUpload}
                    primaryAction={AttachmentAction.Preview}
                    secondaryAction={AttachmentAction.Remove}
                    onPrimary={noop}
                    onSecondary={noop}
                    onSaveToDrive={noop}
                />
            );

            getByTestId('attachment-item:archive.zip--secondary-action');
            expect(queryByRole('button', { name: saveToDriveName })).toBe(null);
        });

        const deferred = () => {
            let resolve: () => void = () => {};
            const promise = new Promise<void>((resolvePromise) => {
                resolve = resolvePromise;
            });
            return { promise, resolve: () => resolve() };
        };

        // A preloaded saving entry also stands for coming back to the email mid-save
        const savingArchive = { ID1: { status: 'saving' as const, percentage: 40 } };

        const renderWithSave = async ({
            onPrimary = vi.fn(noop),
            onSecondary = vi.fn(noop),
            onSaveToDrive = vi.fn(noop),
            saves = {},
        }: {
            onPrimary?: Mock;
            onSecondary?: Mock;
            onSaveToDrive?: Mock;
            saves?: AttachmentDriveSavesState;
        }) => {
            const view = await mailTestRender(
                <AttachmentItem
                    attachment={archive}
                    primaryAction={AttachmentAction.Preview}
                    secondaryAction={AttachmentAction.Download}
                    onPrimary={onPrimary}
                    onSecondary={onSecondary}
                    onSaveToDrive={onSaveToDrive}
                />,
                { preloadedState: { attachmentDriveSaves: saves } }
            );

            // The open icon has its own test id, as specs must never find it as the Save to Drive button
            const driveButtonTestId = saves.ID1?.status === 'saved' ? 'open-in-drive' : 'save-to-drive';
            const driveButton = view.getByTestId(`attachment-item:archive.zip--${driveButtonTestId}`);

            return {
                ...view,
                driveButton,
                download: view.getByTestId('attachment-item:archive.zip--secondary-action'),
                primary: view.getByTestId('attachment-item:archive.zip--primary-action'),
                zone: driveButton.closest('.message-attachmentSecondaryAction'),
                chip: view.getByTestId('attachment-item').firstElementChild,
            };
        };

        it('shows the loader in place of the Drive logo and disables Save to Drive and download while the attachment is saving', async () => {
            const { driveButton, download, primary, zone, chip } = await renderWithSave({
                saves: { ID1: { status: 'saving' } },
            });

            expect(within(driveButton).getByTestId('circle-loader')).toBeInTheDocument();
            expect(driveButton.querySelector('svg.logo')).not.toBeInTheDocument();
            expect(driveButton).toHaveAttribute('aria-disabled', 'true');
            within(download).getByText('Download archive.zip');
            expect(download).toBeDisabled();
            expect(primary).toHaveAttribute('aria-disabled', 'true');
            expect(zone).toHaveAttribute('aria-busy', 'true');
            expect(chip).toHaveClass('message-attachmentList-item--loading');
        });

        it("shows the ring with the save's percentage", async () => {
            const { driveButton } = await renderWithSave({ saves: savingArchive });

            expect(driveButton.querySelector('.progress-ring-arc')).toHaveAttribute('stroke-dasharray', '40, 100');
        });

        it('shows the saving tooltip with the percentage on focus', async () => {
            const { driveButton, findByText } = await renderWithSave({ saves: savingArchive });

            act(() => driveButton.focus());

            await findByText('Saving to Proton Drive… 40%');
        });

        it('names the saving button Saving archive.zip to Proton Drive, without the percentage', async () => {
            const { driveButton, getByRole } = await renderWithSave({ saves: savingArchive });

            expect(getByRole('button', { name: 'Saving archive.zip to Proton Drive' })).toBe(driveButton);
        });

        it('ignores clicks on Save to Drive while it saves', async () => {
            const onSaveToDrive = vi.fn(noop);
            const { driveButton } = await renderWithSave({ onSaveToDrive, saves: savingArchive });

            fireEvent.click(driveButton);

            expect(onSaveToDrive).not.toHaveBeenCalled();
        });

        it('shows the Drive logo again once the save has failed', async () => {
            const { driveButton } = await renderWithSave({ saves: { ID1: { status: 'failed' } } });

            expect(driveButton.querySelector('svg.logo')).toBeInTheDocument();
            expect(within(driveButton).queryByTestId('circle-loader')).toBe(null);
            expect(driveButton).toBeEnabled();
        });

        const savedArchive = { ID1: { status: 'saved' as const, nodeUid: 'volume~file' } };

        it('shows the open icon with its tooltip once saved', async () => {
            const { driveButton, getByRole, findByText } = await renderWithSave({ saves: savedArchive });

            expect(getByRole('button', { name: 'Open archive.zip in Proton Drive' })).toBe(driveButton);
            expect(driveButton.querySelector('svg.logo')).toBe(null);

            act(() => driveButton.focus());

            await findByText('Open in Proton Drive');
        });

        it("opens the saved file in Drive in a new tab and doesn't save again", async () => {
            const appLink = vi.fn();
            vi.mocked(useAppLink).mockReturnValue(appLink);
            const onSaveToDrive = vi.fn(noop);
            const { driveButton } = await renderWithSave({ onSaveToDrive, saves: savedArchive });

            fireEvent.click(driveButton);

            expect(appLink).toHaveBeenCalledWith('/n/volume~file', APPS.PROTONDRIVE, true);
            expect(onSaveToDrive).not.toHaveBeenCalled();
        });

        it('disables the open icon while a download runs', async () => {
            const downloading = deferred();
            const appLink = vi.fn();
            vi.mocked(useAppLink).mockReturnValue(appLink);
            const { driveButton, download } = await renderWithSave({
                onSecondary: vi.fn(() => downloading.promise),
                saves: savedArchive,
            });

            fireEvent.click(download);

            expect(driveButton).toBeDisabled();

            await act(async () => downloading.resolve());
            await waitFor(() => expect(driveButton).toBeEnabled());

            fireEvent.click(driveButton);
            expect(appLink).toHaveBeenCalledTimes(1);
        });

        it('keeps the buttons showing once saved', async () => {
            const { zone } = await renderWithSave({ saves: savedArchive });

            expect(zone).toHaveClass('message-attachmentSecondaryAction--saved');
        });

        describe('Move to folder', () => {
            const moveToFolderTestId = 'attachment-item:archive.zip--move-to-folder';
            const showDriveMoveModal = vi.fn();

            beforeEach(() => {
                vi.mocked(useShowDriveMoveModal).mockReturnValue(showDriveMoveModal);
            });

            afterEach(() => {
                vi.mocked(useShowDriveMoveModal).mockReset();
            });

            it('once saved, shows Move to folder between the open icon and download, named Move to a folder in Proton Drive, with that tooltip on focus', async () => {
                const { driveButton, download, getByRole, getByTestId, findByText } = await renderWithSave({
                    saves: savedArchive,
                });

                const moveToFolder = getByRole('button', { name: 'Move to a folder in Proton Drive' });
                expect(moveToFolder).toBe(getByTestId(moveToFolderTestId));
                expect(driveButton.compareDocumentPosition(moveToFolder)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
                expect(moveToFolder.compareDocumentPosition(download)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
                assertIconComponent(moveToFolder.querySelector('svg'), IcFolderArrowIn);

                act(() => moveToFolder.focus());

                await findByText('Move to a folder in Proton Drive');
            });

            it("Move to folder opens Drive's Move dialog for the saved file", async () => {
                const { getByTestId } = await renderWithSave({ saves: savedArchive });

                fireEvent.click(getByTestId(moveToFolderTestId));

                expect(showDriveMoveModal).toHaveBeenCalledTimes(1);
                expect(showDriveMoveModal).toHaveBeenCalledWith('volume~file');
            });

            it("shows no Move to folder on an attachment that isn't saved", async () => {
                const { queryByTestId } = await renderWithSave({ saves: savingArchive });

                expect(queryByTestId(moveToFolderTestId)).toBe(null);
            });

            it("a saved attachment shows only its open icon when Drive's Move dialog isn't available", async () => {
                vi.mocked(useShowDriveMoveModal).mockReturnValue(undefined);

                const { queryByTestId } = await renderWithSave({ saves: savedArchive });

                expect(queryByTestId(moveToFolderTestId)).toBe(null);
            });

            it('disables Move to folder while a download runs', async () => {
                const downloading = deferred();
                const { download, getByTestId } = await renderWithSave({
                    onSecondary: vi.fn(() => downloading.promise),
                    saves: savedArchive,
                });
                const moveToFolder = getByTestId(moveToFolderTestId);

                fireEvent.click(download);

                expect(moveToFolder).toBeDisabled();

                await act(async () => downloading.resolve());
                await waitFor(() => expect(moveToFolder).toBeEnabled());

                fireEvent.click(moveToFolder);
                expect(showDriveMoveModal).toHaveBeenCalledTimes(1);
            });

            it('widens the button zone only when Move to folder shows', async () => {
                const withMoveZoneClass = 'message-attachmentSecondaryAction--with-move';
                const withMove = await renderWithSave({ saves: savedArchive });
                expect(withMove.zone).toHaveClass(withMoveZoneClass);
                withMove.unmount();

                vi.mocked(useShowDriveMoveModal).mockReturnValue(undefined);
                const withoutMove = await renderWithSave({ saves: savedArchive });
                expect(withoutMove.zone).not.toHaveClass(withMoveZoneClass);
            });
        });

        it('ignores download and preview clicks while the attachment is saving', async () => {
            const onPrimary = vi.fn(noop);
            const onSecondary = vi.fn(noop);
            const { download, primary } = await renderWithSave({ onPrimary, onSecondary, saves: savingArchive });

            fireEvent.click(download);
            fireEvent.click(primary);

            expect(onSecondary).not.toHaveBeenCalled();
            expect(onPrimary).not.toHaveBeenCalled();
        });

        it('an attachment without Save to Drive, as in the composer or with the flag off, ignores a saving entry with its ID', async () => {
            const onPrimary = vi.fn(noop);
            const onSecondary = vi.fn(noop);
            const { getByTestId } = await mailTestRender(
                <AttachmentItem
                    attachment={archive}
                    primaryAction={AttachmentAction.Preview}
                    secondaryAction={AttachmentAction.Download}
                    onPrimary={onPrimary}
                    onSecondary={onSecondary}
                />,
                { preloadedState: { attachmentDriveSaves: savingArchive } }
            );

            fireEvent.click(getByTestId('attachment-item:archive.zip--primary-action'));
            expect(onPrimary).toHaveBeenCalledTimes(1);

            await waitFor(() => expect(getByTestId('attachment-item:archive.zip--secondary-action')).toBeEnabled());
            fireEvent.click(getByTestId('attachment-item:archive.zip--secondary-action'));
            expect(onSecondary).toHaveBeenCalledTimes(1);
        });

        it('ignores Save to Drive while a download runs', async () => {
            const downloading = deferred();
            const onSaveToDrive = vi.fn(noop);
            const { driveButton, download, zone } = await renderWithSave({
                onSecondary: vi.fn(() => downloading.promise),
                onSaveToDrive,
            });

            fireEvent.click(download);
            fireEvent.click(driveButton);

            expect(onSaveToDrive).not.toHaveBeenCalled();
            expect(zone).toHaveAttribute('aria-busy', 'true');

            await act(async () => downloading.resolve());
            await waitFor(() => expect(driveButton).toBeEnabled());

            fireEvent.click(driveButton);
            expect(onSaveToDrive).toHaveBeenCalledTimes(1);
        });

        it('shows the save row after the attachment once a save failed', async () => {
            const { getByTestId } = await mailTestRender(
                <AttachmentItem
                    attachment={archive}
                    primaryAction={AttachmentAction.Preview}
                    secondaryAction={AttachmentAction.Download}
                    onPrimary={noop}
                    onSecondary={noop}
                    onSaveToDrive={() => Promise.resolve()}
                />,
                { preloadedState: { attachmentDriveSaves: { ID1: { status: 'failed' } } } }
            );

            const container = getByTestId('attachment-item');
            expect(container.lastElementChild).toBe(getByTestId('attachment-drive-save-row'));
        });

        it('once saved, shows no line under the attachment, only its open icon', async () => {
            const { getByTestId, queryByTestId } = await mailTestRender(
                <AttachmentItem
                    attachment={archive}
                    primaryAction={AttachmentAction.Preview}
                    secondaryAction={AttachmentAction.Download}
                    onPrimary={noop}
                    onSecondary={noop}
                    onSaveToDrive={() => Promise.resolve()}
                />,
                { preloadedState: { attachmentDriveSaves: { ID1: { status: 'saved', nodeUid: 'volume~file' } } } }
            );

            expect(queryByTestId('attachment-drive-save-row')).toBe(null);
            expect(getByTestId('attachment-item:archive.zip--open-in-drive')).toBeVisible();
        });

        it('Try again on a failed attachment calls onSaveToDrive with that attachment', async () => {
            const onSaveToDrive = vi.fn(noop);
            const { getByRole } = await mailTestRender(
                <AttachmentItem
                    attachment={archive}
                    primaryAction={AttachmentAction.Preview}
                    secondaryAction={AttachmentAction.Download}
                    onPrimary={noop}
                    onSecondary={noop}
                    onSaveToDrive={onSaveToDrive}
                />,
                { preloadedState: { attachmentDriveSaves: { ID1: { status: 'failed' } } } }
            );

            fireEvent.click(getByRole('button', { name: 'Try again' }));

            expect(onSaveToDrive).toHaveBeenCalledWith(archive);
        });

        it('shows no save row without a Save to Drive handler, as in the composer', async () => {
            const { queryByTestId } = await mailTestRender(
                <AttachmentItem
                    attachment={archive}
                    primaryAction={AttachmentAction.Preview}
                    secondaryAction={AttachmentAction.Download}
                    onPrimary={noop}
                    onSecondary={noop}
                />,
                { preloadedState: { attachmentDriveSaves: { ID1: { status: 'failed' } } } }
            );

            expect(queryByTestId('attachment-drive-save-row')).toBe(null);
        });

        it('shows no save row for a file being uploaded in the composer', async () => {
            const pendingUpload = { file: new File(['x'], 'archive.zip'), isDummy: true } as PendingUpload;

            const { queryByTestId } = await mailTestRender(
                <AttachmentItem
                    pendingUpload={pendingUpload}
                    primaryAction={AttachmentAction.Preview}
                    secondaryAction={AttachmentAction.Remove}
                    onPrimary={noop}
                    onSecondary={noop}
                    onSaveToDrive={() => Promise.resolve()}
                />
            );

            expect(queryByTestId('attachment-drive-save-row')).toBe(null);
        });
    });
});
