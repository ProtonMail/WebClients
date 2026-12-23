import type * as ReactModule from 'react';
import { isValidElement } from 'react';

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { MockInstance } from 'vitest';

import { availableAppsActions } from '@proton/account/availableApps';
import { getModelState } from '@proton/account/testing/getModelState';
import { mockUseNotifications } from '@proton/app-context/testing/mockUseNotifications';
import type { PickedFile } from '@proton/drive/public/drivePickerModal';
import type { ProtonDriveClient } from '@proton/drive/sdk';
import type { APP_NAMES } from '@proton/shared/lib/constants';
import { APPS } from '@proton/shared/lib/constants';
import { SentryMailInitiatives, traceInitiativeError } from '@proton/shared/lib/helpers/sentry';
import { MailFeatureFlag } from '@proton/unleash/Flags';
import { mockUseFlag } from '@proton/unleash/testing/mockUseFlag';

import AttachFromDriveFailedNotification from '../components/notifications/AttachFromDriveFailedNotification';
import type { PickedDriveFileResult } from '../helpers/attachment/downloadPickedDriveFile';
import { fetchPickedDriveFiles } from '../helpers/attachment/fetchPickedDriveFiles';
import { getStoreWrapper } from '../helpers/tests/render';
import { MailDriveProvider, useMailDrive } from './MailDriveProvider';
import { useMailDriveFilePicker } from './useMailDriveFilePicker';

vi.mock('@proton/shared/lib/helpers/sentry', async () => ({
    ...(await vi.importActual('@proton/shared/lib/helpers/sentry')),
    traceInitiativeError: vi.fn(),
}));

const drive = {} as ProtonDriveClient;

vi.mock('./DriveStarter', async () => {
    const { useEffect } = await vi.importActual<typeof ReactModule>('react');
    const MockDriveStarter = ({ onReady }: { onReady: (drive: ProtonDriveClient) => void }) => {
        useEffect(() => {
            onReady(drive);
        }, [onReady]);
        return null;
    };
    return { __esModule: true, default: MockDriveStarter };
});

// Counts loads of the picker module, which a static import would load with this file
const pickerModuleLoads = vi.hoisted(() => {
    return { count: 0 };
});
vi.mock('./MailDriveFilePicker', async (importOriginal) => {
    pickerModuleLoads.count += 1;
    return importOriginal();
});

const showDrivePickerModal = vi.fn();
let mockPickerLoadError: Error | undefined;

// Throwing here stands in for the picker's chunk failing to load, as the lazy component then throws while rendering.
vi.mock('@proton/drive/public/drivePickerModal', () => ({
    useDrivePickerModal: vi.fn(() => {
        if (mockPickerLoadError) {
            throw mockPickerLoadError;
        }
        return { drivePickerModal: <div>Drive picker</div>, showDrivePickerModal };
    }),
}));

vi.mock('../helpers/attachment/fetchPickedDriveFiles', () => ({ fetchPickedDriveFiles: vi.fn() }));

const composer = {
    getAttachmentsUsage: vi.fn<() => { count: number; bytes: number }>(),
    addAttachments: vi.fn<(files: File[]) => void>(),
};

const emailHolds = (count: number, bytes = 0) => {
    composer.getAttachmentsUsage.mockReturnValue({ count, bytes });
};

const ComposerStandIn = () => {
    const { isDriveAvailable } = useMailDrive();
    const { openDriveFilePicker } = useMailDriveFilePicker(composer);
    return (
        <div>
            <span>{isDriveAvailable ? 'Drive started' : 'Drive not started'}</span>
            {openDriveFilePicker && <button onClick={openDriveFilePicker}>Attach from Drive</button>}
        </div>
    );
};

const renderComposer = async (availableApps: APP_NAMES[] = [APPS.PROTONMAIL, APPS.PROTONDRIVE]) => {
    const { Wrapper, store } = getStoreWrapper({ preloadedState: { userAvailableApps: getModelState(availableApps) } });
    await act(async () => {
        render(
            <Wrapper>
                <MailDriveProvider>
                    <ComposerStandIn />
                </MailDriveProvider>
            </Wrapper>
        );
    });
    return store;
};

const findDriveButton = () => {
    return screen.findByRole('button', { name: 'Attach from Drive' });
};

describe('useMailDriveFilePicker', () => {
    const createNotification = vi.fn();

    beforeEach(() => {
        vi.clearAllMocks();
        mockUseNotifications({ createNotification });
        emailHolds(0);
        mockPickerLoadError = undefined;
        mockUseFlag().mockImplementation(
            (flag) => flag === MailFeatureFlag.MailSendFromDrive || flag === MailFeatureFlag.MailSaveToDrive
        );
    });

    // These two must stay the first tests: the picker module is only loaded once per test file
    it('downloads none of the picker and offers no button with only Save to Drive on', async () => {
        mockUseFlag().mockImplementation((flag) => flag === MailFeatureFlag.MailSaveToDrive);

        await renderComposer();

        await waitFor(() => expect(screen.getByText('Drive started')).toBeInTheDocument());
        expect(pickerModuleLoads.count).toBe(0);
        expect(screen.queryByRole('button', { name: 'Attach from Drive' })).not.toBeInTheDocument();
    });

    it('downloads none of the picker and offers no button without Drive in the app list', async () => {
        await renderComposer([APPS.PROTONMAIL]);

        expect(pickerModuleLoads.count).toBe(0);
        expect(screen.queryByRole('button', { name: 'Attach from Drive' })).not.toBeInTheDocument();
    });

    it('loads the picker once Drive has started, before any click, and then offers the button', async () => {
        await renderComposer();

        expect(await findDriveButton()).toBeInTheDocument();
        expect(pickerModuleLoads.count).toBe(1);
        expect(screen.getByText('Drive picker')).toBeInTheDocument();
        expect(showDrivePickerModal).not.toHaveBeenCalled();
    });

    it("opens Drive's picker with several files allowed", async () => {
        await renderComposer();

        fireEvent.click(await findDriveButton());

        expect(showDrivePickerModal).toHaveBeenCalledTimes(1);
        expect(showDrivePickerModal.mock.calls[0][0].drive).toBe(drive);
        expect(showDrivePickerModal.mock.calls[0][0].mode).toBe('file');
        expect(showDrivePickerModal.mock.calls[0][0].multiple).not.toBe(false);
    });

    it('opens the picker again on each click', async () => {
        await renderComposer();
        const button = await findDriveButton();

        fireEvent.click(button);
        fireEvent.click(button);

        expect(showDrivePickerModal).toHaveBeenCalledTimes(2);
    });

    it("with 100 attachments the Drive button shows 'Maximum number of attachments (100) exceeded' and doesn't open the picker", async () => {
        emailHolds(100);
        await renderComposer();

        fireEvent.click(await findDriveButton());

        expect(showDrivePickerModal).not.toHaveBeenCalled();
        expect(createNotification).toHaveBeenCalledWith({
            type: 'error',
            text: 'Maximum number of attachments (100) exceeded',
        });
    });

    it('caps the picker at the slots left, read on each click', async () => {
        await renderComposer();
        const button = await findDriveButton();

        fireEvent.click(button);
        emailHolds(98);
        fireEvent.click(button);
        emailHolds(99);
        fireEvent.click(button);

        expect(showDrivePickerModal.mock.calls[0][0].maxItems).toBe(100);
        expect(showDrivePickerModal.mock.calls[1][0].maxItems).toBe(2);
        expect(showDrivePickerModal.mock.calls[2][0].maxItems).toBe(1);
    });

    it('takes the button away once Drive leaves the app list', async () => {
        const store = await renderComposer();
        await findDriveButton();

        await act(async () => {
            store.dispatch(availableAppsActions.set([APPS.PROTONMAIL]));
        });

        expect(screen.queryByRole('button', { name: 'Attach from Drive' })).not.toBeInTheDocument();
    });

    describe('when Add is clicked', () => {
        const pickedFile = (name: string): PickedFile => {
            return {
                uid: `uid-${name}`,
                name,
                mediaType: 'text/plain',
                size: 1,
                modificationTime: new Date(0),
                hasSignatureIssues: false,
            };
        };

        const fetchedResult = (name: string, status: 'fetched' | 'signatureInvalid' = 'fetched') => {
            return { status, picked: pickedFile(name), file: new File(['x'], name) } satisfies PickedDriveFileResult;
        };

        const failedResult = (name: string): PickedDriveFileResult => {
            return { status: 'failed', picked: pickedFile(name), cause: new Error(`Download of ${name} failed`) };
        };

        const pickedFiles = [pickedFile('a.txt'), pickedFile('b.txt')];

        // Opens the picker and clicks Add, as the picker does: it closes once this resolves, unless aborted first
        const clickAdd = async (controller = new AbortController()) => {
            await renderComposer();
            fireEvent.click(await findDriveButton());
            const { onPick } = showDrivePickerModal.mock.calls[0][0];
            return onPick(pickedFiles, { signal: controller.signal });
        };

        // Runs the task the hook defers the attach to
        const runDeferredAttach = async () => {
            await act(async () => {
                await new Promise((resolve) => {
                    setTimeout(resolve, 0);
                });
            });
        };

        it("fetches with the bytes in use when Add is clicked and the picker's signal", async () => {
            vi.mocked(fetchPickedDriveFiles).mockResolvedValue({ status: 'done', files: [] });
            const controller = new AbortController();
            await renderComposer();
            fireEvent.click(await findDriveButton());
            emailHolds(1, 700);

            await showDrivePickerModal.mock.calls[0][0].onPick(pickedFiles, { signal: controller.signal });

            expect(fetchPickedDriveFiles).toHaveBeenCalledWith(drive, pickedFiles, {
                usedBytes: 700,
                signal: controller.signal,
            });
        });

        it('resolves, and only then adds the fetched and signature-flagged files in one call', async () => {
            const fetched = fetchedResult('a.txt');
            const flagged = fetchedResult('b.txt', 'signatureInvalid');
            vi.mocked(fetchPickedDriveFiles).mockResolvedValue({ status: 'done', files: [fetched, flagged] });

            await expect(clickAdd()).resolves.toBeUndefined();
            expect(composer.addAttachments).not.toHaveBeenCalled();
            await runDeferredAttach();

            expect(composer.addAttachments).toHaveBeenCalledTimes(1);
            expect(composer.addAttachments).toHaveBeenCalledWith([fetched.file, flagged.file]);
        });

        it('adds nothing and shows nothing when cancelled', async () => {
            const controller = new AbortController();
            vi.mocked(fetchPickedDriveFiles).mockImplementation(async () => {
                controller.abort();
                return { status: 'cancelled' };
            });

            await clickAdd(controller);
            await runDeferredAttach();

            expect(composer.addAttachments).not.toHaveBeenCalled();
            expect(createNotification).not.toHaveBeenCalled();
        });

        it('shows nothing when the picker was closed before a too big result came back', async () => {
            const controller = new AbortController();
            vi.mocked(fetchPickedDriveFiles).mockImplementation(async () => {
                controller.abort();
                return { status: 'tooBig' };
            });

            await clickAdd(controller);

            expect(createNotification).not.toHaveBeenCalled();
        });

        it("too big: shows 'Attachments are limited to 24 MB', resolves and adds nothing", async () => {
            vi.mocked(fetchPickedDriveFiles).mockResolvedValue({ status: 'tooBig' });

            await expect(clickAdd()).resolves.toBeUndefined();
            await runDeferredAttach();

            expect(createNotification).toHaveBeenCalledWith({
                type: 'error',
                text: 'Attachments are limited to 24 MB',
            });
            expect(composer.addAttachments).not.toHaveBeenCalled();
        });

        it('adds nothing once the composer has unmounted', async () => {
            vi.mocked(fetchPickedDriveFiles).mockResolvedValue({ status: 'done', files: [fetchedResult('a.txt')] });

            await clickAdd();
            cleanup();
            await runDeferredAttach();

            expect(composer.addAttachments).not.toHaveBeenCalled();
        });

        it('a mixed result attaches the fetched files and shows one message, an AttachFromDriveFailedNotification element rather than a string, naming the failed and too big ones, and reports only the failed one to Sentry', async () => {
            const fetched = fetchedResult('a.txt');
            const tooBig: PickedDriveFileResult = { status: 'tooBig', picked: pickedFile('c.txt') };
            vi.mocked(fetchPickedDriveFiles).mockResolvedValue({
                status: 'done',
                files: [fetched, failedResult('b.txt'), tooBig],
            });

            await clickAdd();
            await runDeferredAttach();

            expect(composer.addAttachments).toHaveBeenCalledWith([fetched.file]);
            expect(createNotification).toHaveBeenCalledTimes(1);
            const { type, text } = createNotification.mock.calls[0][0];
            expect(type).toBe('error');
            expect(isValidElement(text) && text.type).toBe(AttachFromDriveFailedNotification);
            render(<>{text}</>);
            screen.getByText("Couldn't attach 2 files from Proton Drive: b.txt, c.txt");
            expect(traceInitiativeError).toHaveBeenCalledTimes(1);
        });

        it("a failure is reported to Sentry without the file name or Drive's message", async () => {
            const leakedText = 'secret-report.pdf';
            vi.mocked(fetchPickedDriveFiles).mockResolvedValue({
                status: 'done',
                files: [
                    {
                        status: 'failed',
                        picked: pickedFile(leakedText),
                        driveMessage: `Drive could not read ${leakedText}`,
                        cause: new TypeError(`Failed to fetch ${leakedText}`),
                    },
                ],
            });

            await clickAdd();

            expect(traceInitiativeError).toHaveBeenCalledTimes(1);
            const [initiative, reported, context] = vi.mocked(traceInitiativeError).mock.calls[0];
            expect(initiative).toBe(SentryMailInitiatives.SEND_FROM_DRIVE);
            expect(reported).toBeInstanceOf(Error);
            expect((reported as Error).cause).toBeUndefined();
            expect((reported as Error).message).not.toContain(leakedText);
            expect(context).toEqual({ tags: { reason: 'downloadFailed' }, extra: { errorName: 'TypeError' } });
        });

        it("one failed file: the message names it and ends with Drive's reason", async () => {
            vi.mocked(fetchPickedDriveFiles).mockResolvedValue({
                status: 'done',
                files: [
                    fetchedResult('a.txt'),
                    {
                        status: 'failed',
                        picked: pickedFile('b.txt'),
                        driveMessage: 'The file is no longer available.',
                        cause: new Error('Download failed'),
                    },
                ],
            });

            await clickAdd();

            const { container } = render(<>{createNotification.mock.lastCall?.[0].text}</>);
            expect(container).toHaveTextContent(
                "Couldn't attach b.txt from Proton Drive. Try again. The file is no longer available."
            );
        });

        it("one file too big while fetching: the message ends with the size limit, not 'Try again.'", async () => {
            const tooBig: PickedDriveFileResult = { status: 'tooBig', picked: pickedFile('video.mp4') };
            vi.mocked(fetchPickedDriveFiles).mockResolvedValue({
                status: 'done',
                files: [fetchedResult('a.txt'), tooBig],
            });

            await clickAdd();

            const { container } = render(<>{createNotification.mock.lastCall?.[0].text}</>);
            expect(container).toHaveTextContent(
                "Couldn't attach video.mp4 from Proton Drive. Attachments are limited to 24 MB."
            );
        });

        it('an unexpected error is reported to Sentry without its message and rejects, so the picker shows its error and Add can be tried again', async () => {
            const leakedText = 'secret-report.pdf';
            const unexpected = new TypeError(`Cannot read ${leakedText}`);
            vi.mocked(fetchPickedDriveFiles).mockRejectedValue(unexpected);

            await expect(clickAdd()).rejects.toBe(unexpected);

            expect(traceInitiativeError).toHaveBeenCalledTimes(1);
            const [initiative, reported, context] = vi.mocked(traceInitiativeError).mock.calls[0];
            expect(initiative).toBe(SentryMailInitiatives.SEND_FROM_DRIVE);
            expect((reported as Error).message).not.toContain(leakedText);
            expect(context).toEqual({ tags: { reason: 'attachFailed' }, extra: { errorName: 'TypeError' } });
            expect(composer.addAttachments).not.toHaveBeenCalled();
        });

        it('an unexpected error after the picker was closed is neither reported nor rethrown', async () => {
            const controller = new AbortController();
            vi.mocked(fetchPickedDriveFiles).mockImplementation(async () => {
                controller.abort();
                throw new Error('Aborted mid-download');
            });

            await expect(clickAdd(controller)).resolves.toBeUndefined();

            expect(traceInitiativeError).not.toHaveBeenCalled();
            expect(createNotification).not.toHaveBeenCalled();
        });

        it('shows no message once the composer has closed during the fetch, but still reports the failed download', async () => {
            vi.mocked(fetchPickedDriveFiles).mockImplementation(async () => {
                cleanup();
                return { status: 'done', files: [fetchedResult('a.txt'), failedResult('b.txt')] };
            });

            await clickAdd();
            await runDeferredAttach();

            expect(createNotification).not.toHaveBeenCalled();
            expect(traceInitiativeError).toHaveBeenCalledTimes(1);
            expect(composer.addAttachments).not.toHaveBeenCalled();
        });

        it("shows no 'Attachments are limited to 24 MB' once the composer has closed during the fetch", async () => {
            vi.mocked(fetchPickedDriveFiles).mockImplementation(async () => {
                cleanup();
                return { status: 'tooBig' };
            });

            await clickAdd();

            expect(createNotification).not.toHaveBeenCalled();
        });

        it('adds nothing when no file was fetched', async () => {
            vi.mocked(fetchPickedDriveFiles).mockResolvedValue({
                status: 'done',
                files: [failedResult('a.txt'), failedResult('b.txt')],
            });

            await clickAdd();
            await runDeferredAttach();

            expect(composer.addAttachments).not.toHaveBeenCalled();
        });
    });

    describe('when the picker fails to load', () => {
        let consoleError: MockInstance;

        beforeEach(() => {
            mockPickerLoadError = new Error('Loading chunk mail-drive-file-picker failed');
            // React and the error boundary both log the expected failure, so keep it out of the test output.
            consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        });

        afterEach(() => {
            consoleError.mockRestore();
        });

        it('reports it, keeps Mail and Drive working and offers no button', async () => {
            await renderComposer();

            await waitFor(() =>
                expect(traceInitiativeError).toHaveBeenCalledWith(
                    SentryMailInitiatives.SEND_FROM_DRIVE,
                    mockPickerLoadError
                )
            );
            expect(screen.getByText('Drive started')).toBeInTheDocument();
            expect(screen.queryByRole('button', { name: 'Attach from Drive' })).not.toBeInTheDocument();
        });
    });
});
