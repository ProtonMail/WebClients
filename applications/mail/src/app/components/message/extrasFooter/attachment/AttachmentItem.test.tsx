import { act, fireEvent, waitFor, within } from '@testing-library/react';
import type { Mock } from 'vitest';

import { AttachmentAction } from '@proton/mail-composer/attachments/attachmentListTypes';
import type { PendingUpload } from '@proton/mail-composer/attachments/uploadTypes';
import type { Attachment } from '@proton/shared/lib/interfaces/mail/Message';

import { clearAll } from '../../../../helpers/tests/helper';
import { mailTestRender } from '../../../../helpers/tests/render';
import type { AttachmentDriveSavesState } from '../../../../store/attachmentDriveSaves/attachmentDriveSavesSlice';
import AttachmentItem from './AttachmentItem';
import { useSaveToDriveSpotlight } from './useSaveToDriveSpotlight';

vi.mock('./useSaveToDriveSpotlight', () => ({ useSaveToDriveSpotlight: vi.fn() }));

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

            const saveToDrive = view.getByRole('button', { name: saveToDriveName });

            return {
                ...view,
                saveToDrive,
                download: view.getByTestId('attachment-item:archive.zip--secondary-action'),
                primary: view.getByTestId('attachment-item:archive.zip--primary-action'),
                zone: saveToDrive.closest('.message-attachmentSecondaryAction'),
                chip: view.getByTestId('attachment-item').firstElementChild,
            };
        };

        it('shows the loader in place of the Drive logo and disables Save to Drive and download while the attachment is saving', async () => {
            const { saveToDrive, download, primary, zone, chip } = await renderWithSave({ saves: savingArchive });

            expect(within(saveToDrive).getByTestId('circle-loader')).toBeInTheDocument();
            expect(saveToDrive.querySelector('svg.logo')).not.toBeInTheDocument();
            expect(saveToDrive).toBeDisabled();
            within(download).getByText('Download archive.zip');
            expect(download).toBeDisabled();
            expect(primary).toHaveAttribute('aria-disabled', 'true');
            expect(zone).toHaveAttribute('aria-busy', 'true');
            expect(chip).toHaveClass('message-attachmentList-item--loading');
        });

        it.each([
            { saves: { ID1: { status: 'saved' as const, drivePath: '/volume/file' } }, end: 'saved' },
            { saves: { ID1: { status: 'failed' as const } }, end: 'failed' },
        ])('shows the Drive logo again once the save has $end', async ({ saves }) => {
            const { saveToDrive } = await renderWithSave({ saves });

            expect(saveToDrive.querySelector('svg.logo')).toBeInTheDocument();
            expect(within(saveToDrive).queryByTestId('circle-loader')).toBe(null);
            expect(saveToDrive).toBeEnabled();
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
            const { saveToDrive, download, zone } = await renderWithSave({
                onSecondary: vi.fn(() => downloading.promise),
                onSaveToDrive,
            });

            fireEvent.click(download);
            fireEvent.click(saveToDrive);

            expect(onSaveToDrive).not.toHaveBeenCalled();
            expect(zone).toHaveAttribute('aria-busy', 'true');

            await act(async () => downloading.resolve());
            await waitFor(() => expect(saveToDrive).toBeEnabled());

            fireEvent.click(saveToDrive);
            expect(onSaveToDrive).toHaveBeenCalledTimes(1);
        });

        it('shows the save row after the attachment while it saves', async () => {
            const { getByTestId } = await mailTestRender(
                <AttachmentItem
                    attachment={archive}
                    primaryAction={AttachmentAction.Preview}
                    secondaryAction={AttachmentAction.Download}
                    onPrimary={noop}
                    onSecondary={noop}
                    onSaveToDrive={() => Promise.resolve()}
                />,
                { preloadedState: { attachmentDriveSaves: { ID1: { status: 'saving' } } } }
            );

            const container = getByTestId('attachment-item');
            expect(container.lastElementChild).toBe(getByTestId('attachment-drive-save-row'));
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
                { preloadedState: { attachmentDriveSaves: { ID1: { status: 'saving' } } } }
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
