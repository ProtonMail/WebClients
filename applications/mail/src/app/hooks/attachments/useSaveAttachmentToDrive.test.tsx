import { fireEvent, render, screen } from '@testing-library/react';

import { mockUseNotifications } from '@proton/app-context/testing/mockUseNotifications';
import useAppLink from '@proton/components/components/link/useAppLink';
import type { ProtonDriveClient } from '@proton/drive/sdk';
import { ProtonDriveError } from '@proton/drive/sdk';
import { IcLockCheckFilled } from '@proton/icons/icons/IcLockCheckFilled';
import type { MessageStateWithData } from '@proton/mail-message/store/messages/messagesTypes';
import { APPS } from '@proton/shared/lib/constants';
import { SentryMailInitiatives, traceInitiativeError } from '@proton/shared/lib/helpers/sentry';
import type { Attachment } from '@proton/shared/lib/interfaces/mail/Message';

import { useMailDrive } from '../../drive/MailDriveProvider';
import type { PreparedDriveFile } from '../../helpers/attachment/prepareForDrive';
import type { DriveFile } from '../../helpers/attachment/saveToDrive';
import { SaveToDriveError, saveToDrive } from '../../helpers/attachment/saveToDrive';
import { mailTestRender } from '../../helpers/tests/render';
import type { AttachmentDriveSavesState } from '../../store/attachmentDriveSaves/attachmentDriveSavesSlice';
import type { MailStore } from '../../store/store';
import { useDownload } from './useDownload';
import { useDriveRoomCheck } from './useDriveRoomCheck';
import { useSaveAttachmentToDrive } from './useSaveAttachmentToDrive';

vi.mock('@proton/components/components/link/useAppLink');
vi.mock('../../drive/MailDriveProvider', () => ({ useMailDrive: vi.fn() }));
vi.mock('./useDownload', () => ({ useDownload: vi.fn() }));
vi.mock('./useDriveRoomCheck', () => ({ useDriveRoomCheck: vi.fn() }));
vi.mock('../../helpers/attachment/saveToDrive', async () => ({
    ...(await vi.importActual('../../helpers/attachment/saveToDrive')),
    saveToDrive: vi.fn(),
}));
vi.mock('@proton/shared/lib/helpers/sentry', async () => ({
    ...(await vi.importActual('@proton/shared/lib/helpers/sentry')),
    traceInitiativeError: vi.fn(),
}));

const genericErrorText = "Couldn't save the attachment to Proton Drive. Try again.";

const drive = { uid: 'drive' } as unknown as ProtonDriveClient;
const message = { localID: 'message' } as MessageStateWithData;
const attachment: Attachment = { ID: 'attachment', Name: 'invoice.pdf', MIMEType: 'application/pdf', Size: 3 };
const file: DriveFile = { data: new Uint8Array([1, 2, 3]), name: 'invoice.pdf', mediaType: 'application/pdf', size: 3 };

// Only the stage, reason and error class reach Sentry: never the message or the cause, which can hold user data
const expectReported = (stage: string, reason: string, errorName: string, leakedText: string) => {
    expect(traceInitiativeError).toHaveBeenCalledTimes(1);
    const [initiative, reported, context] = vi.mocked(traceInitiativeError).mock.calls[0];
    expect(initiative).toBe(SentryMailInitiatives.SAVE_TO_DRIVE);
    expect(reported).toBeInstanceOf(Error);
    expect((reported as Error).cause).toBeUndefined();
    expect((reported as Error).message).not.toContain(leakedText);
    expect(context).toEqual({ tags: { stage, reason }, extra: { errorName } });
    expect(JSON.stringify(context)).not.toContain(leakedText);
};

const createDeferred = <T,>() => {
    let resolve: (value: T) => void = () => {};
    const promise = new Promise<T>((_resolve) => {
        resolve = _resolve;
    });
    return { promise, resolve };
};

describe('useSaveAttachmentToDrive', () => {
    const createNotification = vi.fn();
    const appLink = vi.fn();
    const checkDriveRoom = vi.fn();
    const showDriveFullError = vi.fn();
    const prepareForDrive = vi.fn();
    let onSaveToDrive: ((attachment: Attachment) => Promise<void>) | undefined;

    const Harness = () => {
        const result = useSaveAttachmentToDrive(message);
        onSaveToDrive = result.onSaveToDrive;
        return <>{result.confirmSaveModal}</>;
    };

    const setup = async ({
        isDriveAvailable = true,
        fits = true,
        prepared = { status: 'ready', file },
        saves = {},
    }: {
        isDriveAvailable?: boolean;
        fits?: boolean;
        prepared?: PreparedDriveFile;
        saves?: AttachmentDriveSavesState;
    } = {}) => {
        vi.mocked(useMailDrive).mockReturnValue({ drive: isDriveAvailable ? drive : null, isDriveAvailable });
        vi.mocked(useDriveRoomCheck).mockReturnValue({ checkDriveRoom, showDriveFullError });
        vi.mocked(useDownload).mockReturnValue({ prepareForDrive } as unknown as ReturnType<typeof useDownload>);
        mockUseNotifications({ createNotification });
        vi.mocked(useAppLink).mockReturnValue(appLink);
        checkDriveRoom.mockReturnValue(fits);
        prepareForDrive.mockResolvedValue(prepared);
        return mailTestRender(<Harness />, { preloadedState: { attachmentDriveSaves: saves } });
    };

    beforeEach(() => {
        vi.clearAllMocks();
        onSaveToDrive = undefined;
    });

    const renderSavedMessage = () => {
        render(<>{createNotification.mock.lastCall![0].text}</>);
    };

    it("gives no handler while Drive isn't available", async () => {
        await setup({ isDriveAvailable: false });

        expect(onSaveToDrive).toBeUndefined();
    });

    it('saves a ready attachment with the client and prepared file, and shows a success message with the padlock icon that closes itself', async () => {
        vi.mocked(saveToDrive).mockResolvedValue({ drivePath: '/volume/file', name: 'invoice (1).pdf' });
        await setup();

        await onSaveToDrive!(attachment);

        expect(checkDriveRoom).toHaveBeenCalledWith(attachment.Size);
        expect(prepareForDrive).toHaveBeenCalledWith(message, attachment);
        expect(saveToDrive).toHaveBeenCalledWith(drive, file, expect.any(Function));
        expect(createNotification).toHaveBeenCalledTimes(1);
        expect(createNotification).toHaveBeenCalledWith({
            type: 'success',
            text: expect.anything(),
            icon: IcLockCheckFilled,
        });
    });

    it('the saved message names the file as it was saved in Drive', async () => {
        vi.mocked(saveToDrive).mockResolvedValue({ drivePath: '/volume/file', name: 'invoice (1).pdf' });
        await setup();

        await onSaveToDrive!(attachment);
        renderSavedMessage();

        screen.getByText('“invoice (1).pdf” saved securely to Proton Drive');
    });

    it("the saved message's Open in Drive opens the saved file in Drive in a new tab", async () => {
        vi.mocked(saveToDrive).mockResolvedValue({ drivePath: '/volume/file', name: 'invoice.pdf' });
        await setup();

        await onSaveToDrive!(attachment);
        renderSavedMessage();
        fireEvent.click(screen.getByRole('button', { name: 'Open in Drive' }));

        expect(appLink).toHaveBeenCalledWith('/volume/file', APPS.PROTONDRIVE, true);
    });

    it("doesn't prepare or upload when the attachment doesn't fit, and shows the storage error (not the generic one)", async () => {
        // The attachment can't be decrypted either: the room check comes first, so nothing is fetched.
        await setup({ fits: false, prepared: { status: 'cannotSave' } });

        await onSaveToDrive!(attachment);

        expect(prepareForDrive).not.toHaveBeenCalled();
        expect(saveToDrive).not.toHaveBeenCalled();
        expect(createNotification).not.toHaveBeenCalled();
    });

    it("doesn't upload an attachment that can't be decrypted, shows the generic error and reports nothing", async () => {
        await setup({ prepared: { status: 'cannotSave' } });

        await onSaveToDrive!(attachment);

        expect(saveToDrive).not.toHaveBeenCalled();
        expect(createNotification).toHaveBeenCalledWith({ text: genericErrorText, type: 'error' });
        expect(traceInitiativeError).not.toHaveBeenCalled();
    });

    it('saves an attachment with an invalid signature only after Save', async () => {
        vi.mocked(saveToDrive).mockResolvedValue({ drivePath: '/volume/file', name: 'invoice.pdf' });
        await setup({ prepared: { status: 'signatureInvalid', file } });

        const saving = onSaveToDrive!(attachment);
        fireEvent.click(await screen.findByRole('button', { name: 'Save' }));
        await saving;

        expect(saveToDrive).toHaveBeenCalledWith(drive, file, expect.any(Function));
        expect(createNotification).toHaveBeenCalledWith(expect.objectContaining({ type: 'success' }));
    });

    it('after Cancel, uploads nothing, shows nothing, reports nothing and settles', async () => {
        await setup({ prepared: { status: 'signatureInvalid', file } });

        const saving = onSaveToDrive!(attachment);
        fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));

        await expect(saving).resolves.toBeUndefined();
        expect(saveToDrive).not.toHaveBeenCalled();
        expect(createNotification).not.toHaveBeenCalled();
        expect(traceInitiativeError).not.toHaveBeenCalled();
    });

    it("shows the storage error when Drive says it's full, and reports nothing", async () => {
        vi.mocked(saveToDrive).mockRejectedValue(new SaveToDriveError('storageFull', new Error('full')));
        await setup();

        await onSaveToDrive!(attachment);

        expect(showDriveFullError).toHaveBeenCalledTimes(1);
        expect(createNotification).not.toHaveBeenCalled();
        expect(traceInitiativeError).not.toHaveBeenCalled();
    });

    it("shows Drive's own explanation for other failures, and reports them", async () => {
        const error = new SaveToDriveError('other', new ProtonDriveError('invoice.pdf could not be saved'));
        vi.mocked(saveToDrive).mockRejectedValue(error);
        await setup();

        await onSaveToDrive!(attachment);

        expect(createNotification).toHaveBeenCalledWith({ text: 'invoice.pdf could not be saved', type: 'error' });
        expect(showDriveFullError).not.toHaveBeenCalled();
        expectReported('upload', 'other', 'ProtonDriveError', 'invoice.pdf');
    });

    it('shows the generic error and reports it when Drive gives no explanation', async () => {
        const error = new SaveToDriveError('other', new TypeError('Failed to fetch'));
        vi.mocked(saveToDrive).mockRejectedValue(error);
        await setup();

        await onSaveToDrive!(attachment);

        expect(createNotification).toHaveBeenCalledWith({ text: genericErrorText, type: 'error' });
        expectReported('upload', 'other', 'TypeError', 'Failed to fetch');
    });

    it('shows the generic error and reports it when preparing fails unexpectedly', async () => {
        const error = new Error('Unexpected invoice.pdf');
        await setup();
        prepareForDrive.mockRejectedValue(error);

        await onSaveToDrive!(attachment);

        expect(saveToDrive).not.toHaveBeenCalled();
        expect(createNotification).toHaveBeenCalledWith({ text: genericErrorText, type: 'error' });
        expectReported('save', 'unexpected', 'Error', 'invoice.pdf');
    });

    it.each([
        ['a server error', Object.assign(new Error('Server error'), { status: 500 })],
        ['no connection', Object.assign(new Error('Offline'), { name: 'OfflineError' })],
    ])(
        "adds no message and reports nothing when Mail's attachment request fails with %s, and settles",
        async (_, error) => {
            await setup();
            prepareForDrive.mockRejectedValue(error);

            await expect(onSaveToDrive!(attachment)).resolves.toBeUndefined();

            expect(saveToDrive).not.toHaveBeenCalled();
            expect(createNotification).not.toHaveBeenCalled();
            expect(traceInitiativeError).not.toHaveBeenCalled();
        }
    );

    it('still shows the saved message, naming the file, when the email is left mid-save', async () => {
        const save = createDeferred<{ drivePath: string; name: string }>();
        vi.mocked(saveToDrive).mockReturnValue(save.promise);
        const { unmount } = await setup();

        const saving = onSaveToDrive!(attachment);
        await vi.waitFor(() => expect(saveToDrive).toHaveBeenCalled());
        unmount();
        save.resolve({ drivePath: '/volume/file', name: 'invoice.pdf' });
        await saving;

        expect(createNotification).toHaveBeenCalledWith(expect.objectContaining({ type: 'success' }));
        renderSavedMessage();
        screen.getByText('“invoice.pdf” saved securely to Proton Drive');
    });

    describe('save state', () => {
        const largeFile: DriveFile = { ...file, size: 1000 };
        const savedFile = { drivePath: '/volume/file', name: 'invoice.pdf' };

        const saveState = (store: MailStore) => {
            return store.getState().attachmentDriveSaves[attachment.ID!];
        };

        // The upload waits until resolved; `report` hands Drive's bytes sent to the save's progress callback
        const mockUpload = () => {
            const upload = createDeferred<{ drivePath: string; name: string }>();
            let onProgress: ((uploadedBytes: number) => void) | undefined;
            vi.mocked(saveToDrive).mockImplementation((_client, _file, progress) => {
                onProgress = progress;
                return upload.promise;
            });
            return { upload, report: (uploadedBytes: number) => onProgress!(uploadedBytes) };
        };

        const startUpload = async (saves?: AttachmentDriveSavesState) => {
            const uploading = mockUpload();
            const view = await setup({ prepared: { status: 'ready', file: largeFile }, saves });
            const saving = onSaveToDrive!(attachment);
            await vi.waitFor(() => expect(saveToDrive).toHaveBeenCalled());
            return { ...uploading, ...view, saving };
        };

        it('is saving with no percentage from the click until the upload reports', async () => {
            mockUpload();
            const { store } = await setup({ prepared: { status: 'ready', file: largeFile } });

            void onSaveToDrive!(attachment);
            expect(saveState(store)).toEqual({ status: 'saving' });

            await vi.waitFor(() => expect(saveToDrive).toHaveBeenCalled());
            expect(saveState(store)).toEqual({ status: 'saving' });
        });

        it("turns the bytes sent into a whole percentage of the file's size, held at 99 until saved", async () => {
            const { store, report } = await startUpload();

            report(255);
            expect(saveState(store)).toEqual({ status: 'saving', percentage: 25 });

            report(1000);
            expect(saveState(store)).toEqual({ status: 'saving', percentage: 99 });

            report(1300);
            expect(saveState(store)).toEqual({ status: 'saving', percentage: 99 });
        });

        it('follows a report that goes down', async () => {
            const { store, report } = await startUpload();

            report(500);
            report(300);

            expect(saveState(store)).toEqual({ status: 'saving', percentage: 30 });
        });

        it('changes the store only when the whole percentage changes', async () => {
            const { store, report } = await startUpload();
            report(250);
            const listener = vi.fn();
            store.subscribe(listener);

            report(259);
            expect(listener).not.toHaveBeenCalled();

            report(260);
            expect(listener).toHaveBeenCalledTimes(1);
        });

        it('stays busy with no percentage for an empty file until Drive confirms', async () => {
            const { report } = mockUpload();
            const { store } = await setup({ prepared: { status: 'ready', file: { ...file, size: 0 } } });
            void onSaveToDrive!(attachment);
            await vi.waitFor(() => expect(saveToDrive).toHaveBeenCalled());
            const listener = vi.fn();
            store.subscribe(listener);

            report(0);
            report(16);

            expect(listener).not.toHaveBeenCalled();
            expect(saveState(store)).toEqual({ status: 'saving' });
        });

        it('is saved once Drive confirms, even with no report in between, as for a small file', async () => {
            const { store, upload, saving } = await startUpload();

            upload.resolve(savedFile);
            await saving;

            expect(saveState(store)).toEqual({ status: 'saved', drivePath: '/volume/file' });
        });

        it('a second click while saving starts nothing and leaves the running save as it is, also from the email opened again', async () => {
            const { store, report, unmount, rerender } = await startUpload();
            report(400);

            await onSaveToDrive!(attachment);
            unmount();
            await rerender(<Harness />);
            await onSaveToDrive!(attachment);

            expect(checkDriveRoom).toHaveBeenCalledTimes(1);
            expect(saveToDrive).toHaveBeenCalledTimes(1);
            expect(saveState(store)).toEqual({ status: 'saving', percentage: 40 });
        });

        it('two quick clicks start one save', async () => {
            mockUpload();
            await setup();

            void onSaveToDrive!(attachment);
            void onSaveToDrive!(attachment);

            await vi.waitFor(() => expect(saveToDrive).toHaveBeenCalled());
            expect(checkDriveRoom).toHaveBeenCalledTimes(1);
            expect(prepareForDrive).toHaveBeenCalledTimes(1);
        });

        it.each<[string, AttachmentDriveSavesState]>([
            ['failed', { attachment: { status: 'failed' } }],
            ['saved', { attachment: { status: 'saved', drivePath: '/volume/file' } }],
        ])("leaves no save state when the attachment doesn't fit, also after an earlier %s save", async (_, saves) => {
            const { store } = await setup({ fits: false, saves });

            await onSaveToDrive!(attachment);

            expect(saveState(store)).toBeUndefined();
        });

        it("leaves no save state when the attachment can't be decrypted", async () => {
            const { store } = await setup({ prepared: { status: 'cannotSave' } });

            await onSaveToDrive!(attachment);

            expect(saveState(store)).toBeUndefined();
        });

        it('leaves no save state after Cancel on the signature warning', async () => {
            const { store } = await setup({ prepared: { status: 'signatureInvalid', file } });

            const saving = onSaveToDrive!(attachment);
            fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
            await saving;

            expect(saveState(store)).toBeUndefined();
        });

        it('leaves no save state when the email closes while the signature warning is open', async () => {
            const { store, unmount } = await setup({ prepared: { status: 'signatureInvalid', file } });

            void onSaveToDrive!(attachment);
            await screen.findByRole('button', { name: 'Cancel' });
            unmount();

            expect(saveState(store)).toBeUndefined();
            expect(saveToDrive).not.toHaveBeenCalled();
        });

        it('leaves no save state and uploads nothing when the email closes before the signature warning opens', async () => {
            const preparing = createDeferred<PreparedDriveFile>();
            const { store, unmount } = await setup();
            prepareForDrive.mockReturnValue(preparing.promise);

            const saving = onSaveToDrive!(attachment);
            unmount();
            preparing.resolve({ status: 'signatureInvalid', file });
            await saving;

            expect(saveState(store)).toBeUndefined();
            expect(saveToDrive).not.toHaveBeenCalled();
        });

        it('leaves no save state when Drive is out of storage during the upload, and still shows the storage prompt', async () => {
            vi.mocked(saveToDrive).mockRejectedValue(new SaveToDriveError('storageFull', new Error('full')));
            const { store } = await setup();

            await onSaveToDrive!(attachment);

            expect(saveState(store)).toBeUndefined();
            expect(showDriveFullError).toHaveBeenCalledTimes(1);
        });

        it.each([
            ["with Drive's explanation", new ProtonDriveError('invoice.pdf could not be saved')],
            ["without Drive's explanation", new TypeError('Failed to fetch')],
        ])('is failed when the upload fails for another reason, %s', async (_, cause) => {
            vi.mocked(saveToDrive).mockRejectedValue(new SaveToDriveError('other', cause));
            const { store } = await setup();

            await onSaveToDrive!(attachment);

            expect(saveState(store)).toEqual({ status: 'failed' });
        });

        it.each([
            ["Mail's request for the attachment fails", Object.assign(new Error('Server error'), { status: 500 })],
            ['preparing fails unexpectedly', new Error('Unexpected')],
        ])('is failed when %s', async (_, error) => {
            const { store } = await setup();
            prepareForDrive.mockRejectedValue(error);

            await onSaveToDrive!(attachment);

            expect(saveState(store)).toEqual({ status: 'failed' });
        });

        it('after failing, a new save starts busy again', async () => {
            mockUpload();
            const { store } = await setup({ saves: { attachment: { status: 'failed' } } });

            void onSaveToDrive!(attachment);

            expect(saveState(store)).toEqual({ status: 'saving' });
            await vi.waitFor(() => expect(saveToDrive).toHaveBeenCalled());
        });

        it('keeps updating after the email closes mid-upload', async () => {
            const { store, report, upload, unmount, saving } = await startUpload();

            unmount();
            report(500);
            expect(saveState(store)).toEqual({ status: 'saving', percentage: 50 });

            upload.resolve(savedFile);
            await saving;
            expect(saveState(store)).toEqual({ status: 'saved', drivePath: '/volume/file' });
        });
    });
});
