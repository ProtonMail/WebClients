import type { ReactElement } from 'react';
import { cloneElement, isValidElement } from 'react';

import { fireEvent, render, screen } from '@testing-library/react';

import type { CreateNotificationOptions } from '@proton/app-context/notifications/interfaces';
import { mockUseNotifications } from '@proton/app-context/testing/mockUseNotifications';
import useAppLink from '@proton/components/components/link/useAppLink';
import type { ProtonDriveClient } from '@proton/drive/sdk';
import { ConnectionError, ProtonDriveError } from '@proton/drive/sdk';
import { IcLockCheckFilled } from '@proton/icons/icons/IcLockCheckFilled';
import type { MessageState, MessageStateWithData } from '@proton/mail-message/store/messages/messagesTypes';
import { event, initialize } from '@proton/mail-message/store/messages/read/messagesReadActions';
import { APPS, EVENT_ACTIONS } from '@proton/shared/lib/constants';
import { SentryMailInitiatives, traceInitiativeError } from '@proton/shared/lib/helpers/sentry';
import type { Attachment } from '@proton/shared/lib/interfaces/mail/Message';

import SaveToDriveFailedNotification from '../../components/notifications/SaveToDriveFailedNotification';
import { useMailDrive } from '../../drive/MailDriveProvider';
import type { PreparedDriveFile } from '../../helpers/attachment/prepareForDrive';
import type { DriveFile } from '../../helpers/attachment/saveToDrive';
import { saveToDrive } from '../../helpers/attachment/saveToDrive';
import { SaveToDriveError } from '../../helpers/attachment/saveToDriveFailure';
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

const failedTitle = "Couldn't save “invoice.pdf” to Proton Drive";
const generalSentence = 'We hit a snag while encrypting your file.';

const drive = { uid: 'drive' } as unknown as ProtonDriveClient;
const message = { localID: 'message', data: { ID: 'message' } } as MessageStateWithData;
const attachment: Attachment = { ID: 'attachment', Name: 'invoice.pdf', MIMEType: 'application/pdf', Size: 3 };
const otherAttachment: Attachment = { ID: 'other', Name: 'budget.xlsx', MIMEType: 'application/vnd.ms-excel', Size: 3 };
const file: DriveFile = { data: new Uint8Array([1, 2, 3]), name: 'invoice.pdf', mediaType: 'application/pdf', size: 3 };

// Only the kind of failure and error class reach Sentry: never the message or the cause, which can hold user data
const expectReported = (reason: string, errorName: string, leakedText: string) => {
    expect(traceInitiativeError).toHaveBeenCalledTimes(1);
    const [initiative, reported, context] = vi.mocked(traceInitiativeError).mock.calls[0];
    expect(initiative).toBe(SentryMailInitiatives.SAVE_TO_DRIVE);
    expect(reported).toBeInstanceOf(Error);
    expect((reported as Error).cause).toBeUndefined();
    expect((reported as Error).message).not.toContain(leakedText);
    expect(context).toEqual({ tags: { reason }, extra: { errorName } });
    expect(JSON.stringify(context)).not.toContain(leakedText);
};

// What saveToDrive throws when Drive fails for something other than space
const driveFailed = (cause: Error, shouldReport = true) => {
    const driveMessage = cause instanceof ProtonDriveError ? cause.message : undefined;
    return new SaveToDriveError({ kind: 'driveFailed', driveMessage, shouldReport }, cause);
};

const driveFull = () => {
    return new SaveToDriveError({ kind: 'driveFull' }, new Error('full'));
};

const createDeferred = <T,>() => {
    let resolve: (value: T) => void = () => {};
    let reject: (reason: unknown) => void = () => {};
    const promise = new Promise<T>((_resolve, _reject) => {
        resolve = _resolve;
        reject = _reject;
    });
    return { promise, resolve, reject };
};

describe('useSaveAttachmentToDrive', () => {
    const createNotification = vi.fn();
    const hideNotification = vi.fn();
    const appLink = vi.fn();
    const hasDriveRoom = vi.fn();
    const showDriveFullError = vi.fn();
    const prepareForDrive = vi.fn<ReturnType<typeof useDownload>['prepareForDrive']>();
    let onSaveToDrive: ((attachment: Attachment) => Promise<void>) | undefined;
    let onSaveAllToDrive: ((attachments: Attachment[]) => Promise<void>) | undefined;

    let messageToSave: MessageState = message;

    const Harness = () => {
        const result = useSaveAttachmentToDrive(messageToSave);
        onSaveToDrive = result.onSaveToDrive;
        onSaveAllToDrive = result.onSaveAllToDrive;
        return <>{result.confirmSaveModal}</>;
    };

    const setup = async ({
        isDriveAvailable = true,
        fits = true,
        prepared = { status: 'ready', file },
        saves = {},
        messageState = message,
    }: {
        isDriveAvailable?: boolean;
        fits?: boolean;
        prepared?: PreparedDriveFile;
        saves?: AttachmentDriveSavesState;
        messageState?: MessageState;
    } = {}) => {
        messageToSave = messageState;
        vi.mocked(useMailDrive).mockReturnValue({ drive: isDriveAvailable ? drive : null, isDriveAvailable });
        vi.mocked(useDriveRoomCheck).mockReturnValue({ hasDriveRoom, showDriveFullError });
        vi.mocked(useDownload).mockReturnValue({ prepareForDrive } as unknown as ReturnType<typeof useDownload>);
        mockUseNotifications({ createNotification, hideNotification });
        let lastNotificationID = 0;
        createNotification.mockImplementation(() => {
            lastNotificationID += 1;
            return lastNotificationID;
        });
        vi.mocked(useAppLink).mockReturnValue(appLink);
        hasDriveRoom.mockReturnValue(fits);
        prepareForDrive.mockResolvedValue(prepared);
        const view = await mailTestRender(<Harness />, { preloadedState: { attachmentDriveSaves: saves } });
        view.store.dispatch(initialize(message));
        return view;
    };

    beforeEach(() => {
        vi.clearAllMocks();
        onSaveToDrive = undefined;
        onSaveAllToDrive = undefined;
    });

    const renderLastMessage = () => {
        render(<>{createNotification.mock.lastCall![0].text}</>);
    };

    const failedNotifications = () => {
        return createNotification.mock.calls
            .map(([options]) => options as CreateNotificationOptions)
            .filter(
                (options) =>
                    options.type === 'error' &&
                    isValidElement(options.text) &&
                    options.text.type === SaveToDriveFailedNotification
            );
    };

    // Renders the error message as the notification container does, with its close handler
    const renderFailedNotification = (index = 0) => {
        const onClose = vi.fn();
        const options = failedNotifications()[index];
        const view = render(cloneElement(options.text as ReactElement<{ onClose?: () => void }>, { onClose }));
        return { ...view, onClose };
    };

    const expectFailedNotification = (sentence: string) => {
        const notifications = failedNotifications();
        expect(notifications).toHaveLength(1);
        expect(notifications[0].expiration).toBeUndefined();
        const { unmount } = renderFailedNotification();
        expect(screen.getByText(failedTitle)).toBeInTheDocument();
        expect(screen.getByText(sentence)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
        unmount();
    };

    const failUpload = () => {
        vi.mocked(saveToDrive).mockRejectedValue(driveFailed(new TypeError('Failed to fetch')));
    };

    it("gives no handlers while Drive isn't available", async () => {
        await setup({ isDriveAvailable: false });

        expect(onSaveToDrive).toBeUndefined();
        expect(onSaveAllToDrive).toBeUndefined();
    });

    it('saves a ready attachment with the client and prepared file, and shows a success message with the padlock icon that closes itself', async () => {
        vi.mocked(saveToDrive).mockResolvedValue({ nodeUid: 'volume~file', name: 'invoice (1).pdf' });
        await setup();

        await onSaveToDrive!(attachment);

        expect(hasDriveRoom).toHaveBeenCalledWith(attachment.Size);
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
        vi.mocked(saveToDrive).mockResolvedValue({ nodeUid: 'volume~file', name: 'invoice (1).pdf' });
        await setup();

        await onSaveToDrive!(attachment);
        renderLastMessage();

        screen.getByText('“invoice (1).pdf” saved securely to Proton Drive');
    });

    it("the saved message's Open in Drive opens the saved file in Drive in a new tab", async () => {
        vi.mocked(saveToDrive).mockResolvedValue({ nodeUid: 'volume~file', name: 'invoice.pdf' });
        await setup();

        await onSaveToDrive!(attachment);
        renderLastMessage();
        fireEvent.click(screen.getByRole('button', { name: 'Open in Drive' }));

        expect(appLink).toHaveBeenCalledWith('/n/volume~file', APPS.PROTONDRIVE, true);
    });

    it("doesn't prepare or upload when the attachment doesn't fit, shows the storage error (not the generic one) and reports nothing", async () => {
        // The attachment can't be decrypted either: the room check comes first, so nothing is fetched.
        await setup({ fits: false, prepared: { status: 'cannotSave' } });

        await onSaveToDrive!(attachment);

        expect(prepareForDrive).not.toHaveBeenCalled();
        expect(saveToDrive).not.toHaveBeenCalled();
        expect(showDriveFullError).toHaveBeenCalledTimes(1);
        expect(createNotification).not.toHaveBeenCalled();
        expect(traceInitiativeError).not.toHaveBeenCalled();
    });

    it("fails with Mail's sentence, without fetching the attachment, while the email's details haven't loaded", async () => {
        await setup({ messageState: { localID: message.localID } });

        await onSaveToDrive!(attachment);

        expect(prepareForDrive).not.toHaveBeenCalled();
        expect(saveToDrive).not.toHaveBeenCalled();
        expectFailedNotification("We couldn't get the attachment from Proton Mail.");
    });

    it("doesn't upload an attachment that can't be decrypted, shows a short error with no Try again and reports nothing", async () => {
        await setup({ prepared: { status: 'cannotSave' } });

        await onSaveToDrive!(attachment);

        expect(saveToDrive).not.toHaveBeenCalled();
        expect(createNotification).toHaveBeenCalledTimes(1);
        expect(createNotification).toHaveBeenCalledWith({ text: expect.anything(), type: 'error' });
        renderLastMessage();
        expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
        expect(traceInitiativeError).not.toHaveBeenCalled();
    });

    describe('the error messages name the attachment', () => {
        const longName = 'quarterly-report-final-version-for-the-board.pdf';

        it("a long name is cut in the middle in the couldn't-save message", async () => {
            failUpload();
            await setup();

            await onSaveToDrive!({ ...attachment, Name: longName });
            renderFailedNotification();

            expect(screen.getByText("Couldn't save “quarterly-rep…he-board.pdf” to Proton Drive")).toBeInTheDocument();
        });

        it("a long name is cut in the middle in the can't-be-saved message", async () => {
            await setup({ prepared: { status: 'cannotSave' } });

            await onSaveToDrive!({ ...attachment, Name: longName });
            renderLastMessage();

            expect(
                screen.getByText("“quarterly-rep…he-board.pdf” can't be saved to Proton Drive.")
            ).toBeInTheDocument();
        });

        it.each([
            [
                "couldn't save",
                () => {
                    failUpload();
                    return setup();
                },
                "Couldn't save to Proton Drive",
            ],
            [
                "can't be saved",
                () => {
                    return setup({ prepared: { status: 'cannotSave' } });
                },
                "This attachment can't be saved to Proton Drive.",
            ],
        ])('an attachment with no name keeps the %s wording without a name', async (_, prepare, text) => {
            await prepare();

            await onSaveToDrive!({ ...attachment, Name: undefined });
            renderLastMessage();

            expect(screen.getByText(text)).toBeInTheDocument();
        });

        it('a name holding HTML shows as text', async () => {
            await setup({ prepared: { status: 'cannotSave' } });

            await onSaveToDrive!({ ...attachment, Name: '<b>x</b>.pdf' });

            // A string would be rendered as HTML by the notification container
            expect(isValidElement(createNotification.mock.lastCall![0].text)).toBe(true);
            renderLastMessage();
            expect(screen.getByText("“<b>x</b>.pdf” can't be saved to Proton Drive.")).toBeInTheDocument();
        });
    });

    it('saves an attachment with an invalid signature only after Save', async () => {
        vi.mocked(saveToDrive).mockResolvedValue({ nodeUid: 'volume~file', name: 'invoice.pdf' });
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
        vi.mocked(saveToDrive).mockRejectedValue(driveFull());
        await setup();

        await onSaveToDrive!(attachment);

        expect(showDriveFullError).toHaveBeenCalledTimes(1);
        expect(createNotification).not.toHaveBeenCalled();
        expect(traceInitiativeError).not.toHaveBeenCalled();
    });

    it("shows Drive's own explanation in the error message for other failures, and reports them", async () => {
        vi.mocked(saveToDrive).mockRejectedValue(driveFailed(new ProtonDriveError('invoice.pdf could not be saved')));
        await setup();

        await onSaveToDrive!(attachment);

        expectFailedNotification('invoice.pdf could not be saved');
        expect(showDriveFullError).not.toHaveBeenCalled();
        expectReported('driveFailed', 'ProtonDriveError', 'invoice.pdf');
    });

    it("shows Drive's own explanation in the error message, and reports nothing, when Drive fails from the connection", async () => {
        vi.mocked(saveToDrive).mockRejectedValue(driveFailed(new ConnectionError('Internet connection lost'), false));
        await setup();

        await onSaveToDrive!(attachment);

        expectFailedNotification('Internet connection lost');
        expect(traceInitiativeError).not.toHaveBeenCalled();
    });

    it('shows the error message with the general sentence for the usual time, and reports it, when Drive gives no explanation', async () => {
        failUpload();
        await setup();

        await onSaveToDrive!(attachment);

        expectFailedNotification(generalSentence);
        expectReported('driveFailed', 'TypeError', 'Failed to fetch');
    });

    it('shows the error message with the general sentence and reports it when preparing fails unexpectedly', async () => {
        const error = new Error('Unexpected invoice.pdf');
        await setup();
        prepareForDrive.mockRejectedValue(error);

        await onSaveToDrive!(attachment);

        expect(saveToDrive).not.toHaveBeenCalled();
        expectFailedNotification(generalSentence);
        expectReported('unexpected', 'Error', 'invoice.pdf');
    });

    it.each([
        [
            "the server's own explanation",
            Object.assign(new Error('Server error'), {
                status: 422,
                data: { Code: 2501, Error: 'Attachment not found' },
            }),
            'Attachment not found',
        ],
        [
            "that Mail couldn't get the attachment, for a server error with no explanation",
            Object.assign(new Error('Not found'), { status: 404 }),
            "We couldn't get the attachment from Proton Mail.",
        ],
        [
            'that the servers are unreachable, for a server failure',
            Object.assign(new Error('Server error'), { status: 500 }),
            'Servers are unreachable. Please try again in a few minutes',
        ],
        [
            'the lost connection when offline',
            Object.assign(new Error('Offline'), { name: 'OfflineError' }),
            'Internet connection lost',
        ],
    ])(
        "when Mail's attachment request fails, shows %s in the error message, reports nothing and settles",
        async (_, error, sentence) => {
            await setup();
            prepareForDrive.mockRejectedValue(error);

            await expect(onSaveToDrive!(attachment)).resolves.toBeUndefined();

            expect(saveToDrive).not.toHaveBeenCalled();
            expectFailedNotification(sentence);
            expect(traceInitiativeError).not.toHaveBeenCalled();
        }
    );

    describe("the error message's Try again", () => {
        it('closes the message and saves that attachment again, showing nothing until the result', async () => {
            failUpload();
            await setup();
            await onSaveToDrive!(attachment);
            const upload = createDeferred<{ nodeUid: string; name: string }>();
            vi.mocked(saveToDrive).mockReturnValue(upload.promise);

            const { onClose } = renderFailedNotification();
            fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

            expect(onClose).toHaveBeenCalled();
            await vi.waitFor(() => expect(saveToDrive).toHaveBeenCalledTimes(2));
            expect(prepareForDrive).toHaveBeenLastCalledWith(message, attachment);
            expect(saveToDrive).toHaveBeenLastCalledWith(drive, file, expect.any(Function));
            expect(createNotification).toHaveBeenCalledTimes(1);

            upload.resolve({ nodeUid: 'volume~file', name: 'invoice.pdf' });
            await vi.waitFor(() =>
                expect(createNotification).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'success' }))
            );
        });

        it('saves again after the email has closed', async () => {
            failUpload();
            const { unmount } = await setup();
            await onSaveToDrive!(attachment);
            vi.mocked(saveToDrive).mockResolvedValue({ nodeUid: 'volume~file', name: 'invoice.pdf' });
            unmount();

            renderFailedNotification();
            fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

            await vi.waitFor(() =>
                expect(createNotification).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'success' }))
            );
            expect(saveToDrive).toHaveBeenCalledTimes(2);
        });

        it('gives each failed attachment its own message, whose Try again saves only that attachment', async () => {
            failUpload();
            const { store } = await setup();
            await onSaveToDrive!(attachment);
            await onSaveToDrive!(otherAttachment);
            vi.mocked(saveToDrive).mockResolvedValue({ nodeUid: 'volume~file', name: 'budget.xlsx' });

            expect(failedNotifications()).toHaveLength(2);
            renderFailedNotification(1);
            fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

            await vi.waitFor(() => expect(saveToDrive).toHaveBeenCalledTimes(3));
            expect(prepareForDrive).toHaveBeenLastCalledWith(message, otherAttachment);
            expect(store.getState().attachmentDriveSaves[attachment.ID!]?.status).toBe('failed');
        });

        it("fails again with Mail's sentence, without asking Mail or reporting it, once the email is gone from Mail", async () => {
            failUpload();
            const { store } = await setup();
            await onSaveToDrive!(attachment);
            vi.mocked(traceInitiativeError).mockClear();
            store.dispatch(event({ ID: message.localID, Action: EVENT_ACTIONS.DELETE }));

            const firstMessage = renderFailedNotification();
            fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
            await vi.waitFor(() => expect(failedNotifications()).toHaveLength(2));
            firstMessage.unmount();

            renderFailedNotification(1);
            expect(screen.getByText("We couldn't get the attachment from Proton Mail.")).toBeInTheDocument();
            expect(prepareForDrive).toHaveBeenCalledTimes(1);
            expect(traceInitiativeError).not.toHaveBeenCalled();
            expect(store.getState().attachmentDriveSaves[attachment.ID!]).toEqual({
                status: 'failed',
                notificationID: 2,
            });
        });

        it('clicked twice, and on the attachment too, starts one save', async () => {
            failUpload();
            await setup();
            await onSaveToDrive!(attachment);
            vi.mocked(saveToDrive).mockReturnValue(createDeferred<{ nodeUid: string; name: string }>().promise);

            renderFailedNotification();
            const tryAgain = screen.getByRole('button', { name: 'Try again' });
            fireEvent.click(tryAgain);
            fireEvent.click(tryAgain);
            void onSaveToDrive!(attachment);

            await vi.waitFor(() => expect(saveToDrive).toHaveBeenCalledTimes(2));
            expect(prepareForDrive).toHaveBeenCalledTimes(2);
        });
    });

    describe('a retry', () => {
        it('from the attachment closes its error message, also once the email is opened again', async () => {
            failUpload();
            const { unmount, rerender } = await setup();
            await onSaveToDrive!(attachment);

            unmount();
            await rerender(<Harness />);
            await onSaveToDrive!(attachment);

            expect(hideNotification).toHaveBeenCalledWith(1);
        });

        it('that fails again shows a new error message and keeps its ID', async () => {
            failUpload();
            const { store } = await setup();

            await onSaveToDrive!(attachment);
            await onSaveToDrive!(attachment);

            expect(failedNotifications()).toHaveLength(2);
            expect(store.getState().attachmentDriveSaves[attachment.ID!]).toEqual({
                status: 'failed',
                notificationID: 2,
            });
        });
    });

    describe('a badly signed attachment', () => {
        // Save on the signature warning, then the upload fails
        const acceptAndFail = async () => {
            failUpload();
            const view = await setup({ prepared: { status: 'signatureInvalid', file } });
            const saving = onSaveToDrive!(attachment);
            fireEvent.click(await screen.findByRole('button', { name: 'Save' }));
            await saving;
            return view;
        };

        it('already accepted is saved again from the error message once the email has closed, with no question', async () => {
            const { unmount } = await acceptAndFail();
            vi.mocked(saveToDrive).mockResolvedValue({ nodeUid: 'volume~file', name: 'invoice.pdf' });
            unmount();

            renderFailedNotification();
            fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

            await vi.waitFor(() => expect(saveToDrive).toHaveBeenCalledTimes(2));
        });

        it('already accepted is saved again from the attachment with no question, also once the email is opened again and after failing twice', async () => {
            const { unmount, rerender } = await acceptAndFail();
            unmount();
            await rerender(<Harness />);

            void onSaveToDrive!(attachment);
            await vi.waitFor(() => expect(saveToDrive).toHaveBeenCalledTimes(2));
            await vi.waitFor(() => expect(failedNotifications()).toHaveLength(2));
            void onSaveToDrive!(attachment);
            await vi.waitFor(() => expect(saveToDrive).toHaveBeenCalledTimes(3));

            expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
        });

        it('never accepted still gets the question on a retry', async () => {
            await setup({
                prepared: { status: 'signatureInvalid', file },
                saves: { attachment: { status: 'failed' } },
            });

            void onSaveToDrive!(attachment);

            expect(await screen.findByRole('button', { name: 'Save' })).toBeInTheDocument();
            expect(saveToDrive).not.toHaveBeenCalled();
        });

        it('never accepted, retried once the email has closed, is failed again with no message and no upload', async () => {
            const preparing = createDeferred<PreparedDriveFile>();
            const { store, unmount } = await setup({ saves: { attachment: { status: 'failed' } } });
            prepareForDrive.mockReturnValue(preparing.promise);

            const saving = onSaveToDrive!(attachment);
            unmount();
            preparing.resolve({ status: 'signatureInvalid', file });
            await saving;

            expect(store.getState().attachmentDriveSaves[attachment.ID!]).toEqual({ status: 'failed' });
            expect(createNotification).not.toHaveBeenCalled();
            expect(saveToDrive).not.toHaveBeenCalled();
        });
    });

    describe('Save all', () => {
        type SavedFile = { nodeUid: string; name: string };
        const thirdAttachment: Attachment = {
            ID: 'third',
            Name: 'contract.docx',
            MIMEType: 'application/msword',
            Size: 3,
        };
        const savedInvoice = { nodeUid: 'volume~invoice', name: 'invoice.pdf' };
        const savedBudget = { nodeUid: 'volume~budget', name: 'budget.xlsx' };
        const savedContract = { nodeUid: 'volume~contract', name: 'contract.docx' };
        const uploadFailure = () => driveFailed(new TypeError('Failed to fetch'));
        const badlySigned = (name: string): PreparedDriveFile => ({
            status: 'signatureInvalid',
            file: { ...file, name },
        });

        // Each attachment is prepared as its own file (or as given by name), and each upload waits until settled
        const holdUploads = (prepared: Record<string, PreparedDriveFile | Promise<PreparedDriveFile>> = {}) => {
            const uploads = new Map<string, ReturnType<typeof createDeferred<SavedFile>>>();
            prepareForDrive.mockImplementation(async (_message: MessageStateWithData, { Name = '' }: Attachment) => {
                return prepared[Name] ?? { status: 'ready', file: { ...file, name: Name } };
            });
            vi.mocked(saveToDrive).mockImplementation((_client, { name }) => {
                const upload = createDeferred<SavedFile>();
                uploads.set(name, upload);
                return upload.promise;
            });
            // The latest upload of the attachment
            return (uploaded: Attachment) => uploads.get(uploaded.Name!)!;
        };

        const successMessages = () => {
            return createNotification.mock.calls.filter(([options]) => options.type === 'success');
        };

        const preparedAttachmentIDs = () => {
            return prepareForDrive.mock.calls.map(([, prepared]) => prepared.ID);
        };

        it('starts only the attachments not saving or saved, checking room for their sizes together', async () => {
            const savedAttachment: Attachment = { ID: 'saved', Name: 'saved.pdf', Size: 100 };
            const savingAttachment: Attachment = { ID: 'saving', Name: 'saving.pdf', Size: 200 };
            const failedAttachment: Attachment = { ...otherAttachment, Size: 5 };
            await setup({
                saves: {
                    saved: { status: 'saved', nodeUid: 'volume~saved' },
                    saving: { status: 'saving' },
                    [failedAttachment.ID!]: { status: 'failed' },
                },
            });
            holdUploads();

            void onSaveAllToDrive!([attachment, savedAttachment, savingAttachment, failedAttachment]);

            await vi.waitFor(() => expect(saveToDrive).toHaveBeenCalledTimes(2));
            expect(hasDriveRoom).toHaveBeenNthCalledWith(1, 3 + 5);
            expect(preparedAttachmentIDs()).toEqual([attachment.ID, failedAttachment.ID]);
        });

        it("marks the saves it starts as Save all's, while a save from the attachment's own button isn't", async () => {
            const { store } = await setup();
            holdUploads();

            void onSaveToDrive!(otherAttachment);
            void onSaveAllToDrive!([attachment, otherAttachment]);

            await vi.waitFor(() => expect(saveToDrive).toHaveBeenCalledTimes(2));
            expect(store.getState().attachmentDriveSaves[attachment.ID!]).toHaveProperty('isFromSaveAll', true);
            expect(store.getState().attachmentDriveSaves[otherAttachment.ID!]).not.toHaveProperty('isFromSaveAll');
        });

        it("starts nothing and shows Drive full once, for several attachments, when they don't fit together", async () => {
            const { store } = await setup({ fits: false });

            await onSaveAllToDrive!([attachment, otherAttachment]);

            expect(showDriveFullError).toHaveBeenCalledTimes(1);
            expect(showDriveFullError).toHaveBeenCalledWith({ hasMultipleAttachments: true });
            expect(prepareForDrive).not.toHaveBeenCalled();
            expect(store.getState().attachmentDriveSaves).toEqual({});
        });

        it("shows Drive full for one attachment when only one is left to start and it doesn't fit", async () => {
            await setup({ fits: false, saves: { other: { status: 'saved', nodeUid: 'volume~budget' } } });

            await onSaveAllToDrive!([attachment, otherAttachment]);

            expect(showDriveFullError).toHaveBeenCalledTimes(1);
            expect(showDriveFullError).toHaveBeenCalledWith({ hasMultipleAttachments: false });
        });

        it('asks the signature question once, for several attachments, and Save uploads every badly signed one', async () => {
            await setup();
            holdUploads({ 'invoice.pdf': badlySigned('invoice.pdf'), 'budget.xlsx': badlySigned('budget.xlsx') });

            void onSaveAllToDrive!([attachment, otherAttachment]);
            await vi.waitFor(() => expect(prepareForDrive).toHaveBeenCalledTimes(2));
            expect(
                await screen.findByText('Do you want to save these attachments anyway?', { exact: false })
            ).toBeInTheDocument();
            fireEvent.click(screen.getByRole('button', { name: 'Save' }));

            await vi.waitFor(() => expect(saveToDrive).toHaveBeenCalledTimes(2));
        });

        it('Cancel on the signature question skips only the badly signed attachments', async () => {
            const { store } = await setup();
            const upload = holdUploads({
                'invoice.pdf': badlySigned('invoice.pdf'),
                'contract.docx': badlySigned('contract.docx'),
            });

            const saving = onSaveAllToDrive!([attachment, otherAttachment, thirdAttachment]);
            fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
            await vi.waitFor(() => expect(saveToDrive).toHaveBeenCalledTimes(1));
            upload(otherAttachment).resolve(savedBudget);
            await saving;

            expect(saveToDrive).toHaveBeenCalledWith(drive, { ...file, name: 'budget.xlsx' }, expect.any(Function));
            expect(store.getState().attachmentDriveSaves).toEqual({
                other: { status: 'saved', nodeUid: 'volume~budget' },
            });
        });

        it('shows Drive full once, for several attachments, when Drive refuses more than one of them for space', async () => {
            await setup();
            const upload = holdUploads();

            const saving = onSaveAllToDrive!([attachment, otherAttachment]);
            await vi.waitFor(() => expect(saveToDrive).toHaveBeenCalledTimes(2));
            upload(attachment).reject(driveFull());
            upload(otherAttachment).reject(driveFull());
            await saving;

            expect(showDriveFullError).toHaveBeenCalledTimes(1);
            expect(showDriveFullError).toHaveBeenCalledWith({ hasMultipleAttachments: true });
        });

        it("gives an attachment that can't be decrypted its own named error at once, and saves the others", async () => {
            await setup();
            const upload = holdUploads({ 'budget.xlsx': { status: 'cannotSave' } });

            const saving = onSaveAllToDrive!([attachment, otherAttachment]);
            await vi.waitFor(() => expect(saveToDrive).toHaveBeenCalledTimes(1));
            expect(createNotification).toHaveBeenCalledTimes(1);
            renderLastMessage();
            expect(screen.getByText("“budget.xlsx” can't be saved to Proton Drive.")).toBeInTheDocument();

            upload(attachment).resolve(savedInvoice);
            await saving;
            expect(successMessages()).toHaveLength(1);
        });

        it('ends with one message counting the saved files, shown once the last save ends, whose Open Drive opens My files', async () => {
            const { store } = await setup();
            const upload = holdUploads();

            const saving = onSaveAllToDrive!([attachment, otherAttachment]);
            await vi.waitFor(() => expect(saveToDrive).toHaveBeenCalledTimes(2));
            upload(otherAttachment).resolve(savedBudget);
            await vi.waitFor(() =>
                expect(store.getState().attachmentDriveSaves[otherAttachment.ID!]?.status).toBe('saved')
            );
            expect(successMessages()).toHaveLength(0);
            upload(attachment).resolve(savedInvoice);
            await saving;

            expect(store.getState().attachmentDriveSaves).toEqual({
                [attachment.ID!]: { status: 'saved', nodeUid: 'volume~invoice' },
                [otherAttachment.ID!]: { status: 'saved', nodeUid: 'volume~budget' },
            });
            expect(createNotification).toHaveBeenCalledTimes(1);
            expect(createNotification).toHaveBeenCalledWith({
                type: 'success',
                text: expect.anything(),
                icon: IcLockCheckFilled,
            });
            renderLastMessage();
            expect(screen.getByText('2 files saved securely to Proton Drive')).toBeInTheDocument();
            fireEvent.click(screen.getByRole('button', { name: 'Open Drive' }));
            expect(appLink).toHaveBeenCalledWith('/', APPS.PROTONDRIVE, true);
        });

        it("ends with the file's own saved message when only one of them saved", async () => {
            await setup();
            const upload = holdUploads();

            const saving = onSaveAllToDrive!([attachment, otherAttachment]);
            await vi.waitFor(() => expect(saveToDrive).toHaveBeenCalledTimes(2));
            upload(attachment).reject(uploadFailure());
            upload(otherAttachment).resolve(savedBudget);
            await saving;

            expect(successMessages()).toHaveLength(1);
            renderLastMessage();
            expect(screen.getByText('“budget.xlsx” saved securely to Proton Drive')).toBeInTheDocument();
            fireEvent.click(screen.getByRole('button', { name: 'Open in Drive' }));
            expect(appLink).toHaveBeenCalledWith('/n/volume~budget', APPS.PROTONDRIVE, true);
        });

        it('ends with no saved message when none of them saved', async () => {
            await setup();
            const upload = holdUploads();

            const saving = onSaveAllToDrive!([attachment, otherAttachment]);
            await vi.waitFor(() => expect(saveToDrive).toHaveBeenCalledTimes(2));
            upload(attachment).reject(uploadFailure());
            upload(otherAttachment).reject(uploadFailure());
            await saving;

            expect(failedNotifications()).toHaveLength(2);
            expect(successMessages()).toHaveLength(0);
        });

        it("an attachment's own click during a Save all keeps its own message and isn't counted", async () => {
            await setup();
            const upload = holdUploads();

            const savingAll = onSaveAllToDrive!([attachment, otherAttachment]);
            const savingOne = onSaveToDrive!(thirdAttachment);
            await vi.waitFor(() => expect(saveToDrive).toHaveBeenCalledTimes(3));
            upload(thirdAttachment).resolve(savedContract);
            await savingOne;
            expect(successMessages()).toHaveLength(1);
            renderLastMessage();
            expect(screen.getByText('“contract.docx” saved securely to Proton Drive')).toBeInTheDocument();

            upload(attachment).resolve(savedInvoice);
            upload(otherAttachment).resolve(savedBudget);
            await savingAll;
            expect(successMessages()).toHaveLength(2);
            renderLastMessage();
            expect(screen.getByText('2 files saved securely to Proton Drive')).toBeInTheDocument();
        });

        it("Try again on a file during a Save all keeps that file's own message and isn't counted", async () => {
            await setup();
            const upload = holdUploads();

            const savingAll = onSaveAllToDrive!([attachment, otherAttachment]);
            await vi.waitFor(() => expect(saveToDrive).toHaveBeenCalledTimes(2));
            upload(otherAttachment).reject(uploadFailure());
            await vi.waitFor(() => expect(failedNotifications()).toHaveLength(1));
            renderFailedNotification();
            fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
            await vi.waitFor(() => expect(saveToDrive).toHaveBeenCalledTimes(3));
            upload(otherAttachment).resolve(savedBudget);
            await vi.waitFor(() => expect(successMessages()).toHaveLength(1));
            renderLastMessage();
            expect(screen.getByText('“budget.xlsx” saved securely to Proton Drive')).toBeInTheDocument();

            upload(attachment).resolve(savedInvoice);
            await savingAll;
            expect(successMessages()).toHaveLength(2);
            renderLastMessage();
            expect(screen.getByText('“invoice.pdf” saved securely to Proton Drive')).toBeInTheDocument();
        });

        it('leaving the email while the signature question is open skips the files waiting on it and ends with the message for the rest', async () => {
            const { store, unmount } = await setup();
            const upload = holdUploads({ 'budget.xlsx': badlySigned('budget.xlsx') });

            void onSaveAllToDrive!([attachment, otherAttachment, thirdAttachment]);
            await screen.findByRole('button', { name: 'Cancel' });
            await vi.waitFor(() => expect(saveToDrive).toHaveBeenCalledTimes(2));
            upload(attachment).resolve(savedInvoice);
            upload(thirdAttachment).resolve(savedContract);
            unmount();

            await vi.waitFor(() => expect(successMessages()).toHaveLength(1));
            renderLastMessage();
            expect(screen.getByText('2 files saved securely to Proton Drive')).toBeInTheDocument();
            expect(saveToDrive).toHaveBeenCalledTimes(2);
            expect(store.getState().attachmentDriveSaves[otherAttachment.ID!]).toBeUndefined();
        });

        it('skips, without asking, a badly signed file that finishes preparing after the email closed with no answer yet', async () => {
            const preparing = createDeferred<PreparedDriveFile>();
            const { store, unmount } = await setup();
            const upload = holdUploads({ 'budget.xlsx': preparing.promise });

            const saving = onSaveAllToDrive!([attachment, otherAttachment]);
            await vi.waitFor(() => expect(saveToDrive).toHaveBeenCalledTimes(1));
            upload(attachment).resolve(savedInvoice);
            unmount();
            preparing.resolve(badlySigned('budget.xlsx'));
            await saving;

            expect(saveToDrive).toHaveBeenCalledTimes(1);
            expect(store.getState().attachmentDriveSaves[otherAttachment.ID!]).toBeUndefined();
            expect(successMessages()).toHaveLength(1);
        });

        it('uploads a badly signed file that finishes preparing after the email closed, once Save was chosen for an earlier one', async () => {
            const preparing = createDeferred<PreparedDriveFile>();
            const { unmount } = await setup();
            holdUploads({ 'invoice.pdf': badlySigned('invoice.pdf'), 'budget.xlsx': preparing.promise });

            void onSaveAllToDrive!([attachment, otherAttachment]);
            fireEvent.click(await screen.findByRole('button', { name: 'Save' }));
            await vi.waitFor(() => expect(saveToDrive).toHaveBeenCalledTimes(1));
            unmount();
            preparing.resolve(badlySigned('budget.xlsx'));

            await vi.waitFor(() => expect(saveToDrive).toHaveBeenCalledTimes(2));
        });
    });

    it('still shows the saved message, naming the file, when the email is left mid-save', async () => {
        const save = createDeferred<{ nodeUid: string; name: string }>();
        vi.mocked(saveToDrive).mockReturnValue(save.promise);
        const { unmount } = await setup();

        const saving = onSaveToDrive!(attachment);
        await vi.waitFor(() => expect(saveToDrive).toHaveBeenCalled());
        unmount();
        save.resolve({ nodeUid: 'volume~file', name: 'invoice.pdf' });
        await saving;

        expect(createNotification).toHaveBeenCalledWith(expect.objectContaining({ type: 'success' }));
        renderLastMessage();
        screen.getByText('“invoice.pdf” saved securely to Proton Drive');
    });

    describe('save state', () => {
        const largeFile: DriveFile = { ...file, size: 1000 };
        const savedFile = { nodeUid: 'volume~file', name: 'invoice.pdf' };

        const saveState = (store: MailStore) => {
            return store.getState().attachmentDriveSaves[attachment.ID!];
        };

        // The upload waits until resolved; `report` hands Drive's bytes sent to the save's progress callback
        const mockUpload = () => {
            const upload = createDeferred<{ nodeUid: string; name: string }>();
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

            expect(saveState(store)).toEqual({ status: 'saved', nodeUid: 'volume~file' });
        });

        it("keeps the new copy's file ID when a saved attachment is saved again", async () => {
            const { store, upload, saving } = await startUpload({
                attachment: { status: 'saved', nodeUid: 'volume~first-copy' },
            });

            upload.resolve({ nodeUid: 'volume~second-copy', name: 'invoice (1).pdf' });
            await saving;

            expect(saveState(store)).toEqual({ status: 'saved', nodeUid: 'volume~second-copy' });
        });

        it('a second click while saving starts nothing and leaves the running save as it is, also from the email opened again', async () => {
            const { store, report, unmount, rerender } = await startUpload();
            report(400);

            await onSaveToDrive!(attachment);
            unmount();
            await rerender(<Harness />);
            await onSaveToDrive!(attachment);

            expect(hasDriveRoom).toHaveBeenCalledTimes(1);
            expect(saveToDrive).toHaveBeenCalledTimes(1);
            expect(saveState(store)).toEqual({ status: 'saving', percentage: 40 });
        });

        it('two quick clicks start one save', async () => {
            mockUpload();
            await setup();

            void onSaveToDrive!(attachment);
            void onSaveToDrive!(attachment);

            await vi.waitFor(() => expect(saveToDrive).toHaveBeenCalled());
            expect(hasDriveRoom).toHaveBeenCalledTimes(1);
            expect(prepareForDrive).toHaveBeenCalledTimes(1);
        });

        it.each<[string, AttachmentDriveSavesState]>([
            ['failed', { attachment: { status: 'failed' } }],
            ['saved', { attachment: { status: 'saved', nodeUid: 'volume~file' } }],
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

            await vi.waitFor(() => expect(saveState(store)).toBeUndefined());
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
            vi.mocked(saveToDrive).mockRejectedValue(driveFull());
            const { store } = await setup();

            await onSaveToDrive!(attachment);

            expect(saveState(store)).toBeUndefined();
            expect(showDriveFullError).toHaveBeenCalledTimes(1);
        });

        it.each([
            ["with Drive's explanation", new ProtonDriveError('invoice.pdf could not be saved')],
            ["without Drive's explanation", new TypeError('Failed to fetch')],
        ])('is failed with its error message when the upload fails for another reason, %s', async (_, cause) => {
            vi.mocked(saveToDrive).mockRejectedValue(driveFailed(cause));
            const { store } = await setup();

            await onSaveToDrive!(attachment);

            expect(saveState(store)).toEqual({ status: 'failed', notificationID: 1 });
        });

        it.each([
            ["Mail's request for the attachment fails", Object.assign(new Error('Server error'), { status: 500 })],
            ['preparing fails unexpectedly', new Error('Unexpected')],
        ])('is failed with its error message when %s', async (_, error) => {
            const { store } = await setup();
            prepareForDrive.mockRejectedValue(error);

            await onSaveToDrive!(attachment);

            expect(saveState(store)).toEqual({ status: 'failed', notificationID: 1 });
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
            expect(saveState(store)).toEqual({ status: 'saved', nodeUid: 'volume~file' });
        });
    });
});
