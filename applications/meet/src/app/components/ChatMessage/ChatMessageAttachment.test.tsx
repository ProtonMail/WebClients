import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { NotificationsManager } from '@proton/app-context/notifications/manager';
import { NotificationsContext } from '@proton/app-context/notifications/notificationsContext';
import { ValidationError } from '@proton/drive/sdk';
import { chatAndReactionsReducer, setDraftMessage } from '@proton/meet/store/slices/chatAndReactionsSlice';
import { participantsReducer } from '@proton/meet/store/slices/participants/participantsSlice';
import { sortedParticipantsReducer } from '@proton/meet/store/slices/participants/sortedParticipantsSlice';
import { meetUserReducer } from '@proton/meet/store/slices/userSlice';
import type { MeetChatAttachment } from '@proton/meet/types/types';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';

import { CHAT_ATTACHMENT_MAX_SIZE, CHAT_MESSAGE_MAX_LENGTH } from '../../constants';
import type { UploadedChatAttachment } from '../../utils/chatAttachments/uploadChatAttachment';
import { clearChatUploads } from '../../utils/chatAttachments/uploadStore';
import { ChatMessage } from './ChatMessage';

const flags = vi.hoisted(() => ({ isNewChatHandling: true, isChatFileSharing: true }));
vi.mock('@proton/unleash/useFlag', () => ({
    useFlag: (name: string) => {
        if (name === 'MeetNewChatHandling') {
            return flags.isNewChatHandling;
        }
        return name !== 'MeetChatFileSharing' || flags.isChatFileSharing;
    },
}));
vi.mock('emoji-mart', () => ({ Picker: class {} }));
vi.mock('@proton/drive/sdk', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    getDrive: () => ({}),
}));

const uploadMocks = vi.hoisted(() => ({ uploadChatAttachment: vi.fn(), trashChatAttachment: vi.fn(async () => {}) }));
vi.mock('../../utils/chatAttachments/uploadChatAttachment', () => uploadMocks);

const reportMeetError = vi.hoisted(() => vi.fn());
vi.mock('@proton/meet/hooks/useMeetErrorReporting', () => ({ useMeetErrorReporting: () => ({ reportMeetError }) }));

const ATTACHMENT: MeetChatAttachment = {
    url: 'https://drive.proton.me/urls/ABC123#Gen3ratedPw',
    expires: 1_800_000_000,
};
const UPLOADED: UploadedChatAttachment = { attachment: ATTACHMENT, nodeUid: 'node-1' };

type OnMessageSend = (message: string, attachment?: MeetChatAttachment) => Promise<boolean>;

const createNotification = vi.fn();
const notificationsManager = { createNotification } as unknown as NotificationsManager;

const announce = vi.hoisted(() => vi.fn());
vi.mock('@proton/components/components/liveAnnouncer/useAnnounce', () => ({ useAnnounce: () => announce }));

const renderComposer = ({
    isGuest = false,
    draft = '',
    onMessageSend = vi.fn<OnMessageSend>(async () => true),
}: { isGuest?: boolean; draft?: string; onMessageSend?: OnMessageSend } = {}) => {
    const store = configureStore({
        reducer: {
            ...chatAndReactionsReducer,
            ...participantsReducer,
            ...sortedParticipantsReducer,
            ...meetUserReducer,
        },
        preloadedState: { meetUser: { isGuest, guestBackgroundId: null } },
    });
    store.dispatch(setDraftMessage(draft));

    render(
        <Provider context={ProtonStoreContext} store={store}>
            <NotificationsContext.Provider value={notificationsManager}>
                <ChatMessage onMessageSend={onMessageSend} autoFocus={false} />
            </NotificationsContext.Provider>
        </Provider>
    );

    return { onMessageSend };
};

const attachFile = async (file: File) => {
    await userEvent.upload(screen.getByTestId('chat-attachment-input'), file);
};

const getComposer = () => screen.getByRole('combobox', { name: 'Message' });

// jsdom does not move document.activeElement when Lexical focuses its root, so the focus call is observed.
const spyOnComposerFocus = () => {
    const composer = screen.getByRole('combobox', { name: 'Message' }) as unknown as {
        __lexicalEditor: { focus: () => void };
    };
    return vi.spyOn(composer.__lexicalEditor, 'focus');
};

const getSendButton = () => screen.getByRole('button', { name: 'Send an encrypted message' });

describe('ChatMessage attachments', () => {
    afterEach(() => {
        flags.isNewChatHandling = true;
        flags.isChatFileSharing = true;
        cleanup();
        clearChatUploads();
        createNotification.mockClear();
        announce.mockClear();
        uploadMocks.uploadChatAttachment.mockReset();
    });

    it('offers no attach button to a guest', () => {
        renderComposer({ isGuest: true });

        expect(screen.queryByRole('button', { name: 'Attach a file' })).not.toBeInTheDocument();
        expect(screen.queryByTestId('chat-attachment-input')).not.toBeInTheDocument();
    });

    it('offers no attach button when the chat protocol has no attachment field', () => {
        flags.isNewChatHandling = false;
        renderComposer();

        expect(screen.queryByRole('button', { name: 'Attach a file' })).not.toBeInTheDocument();
        expect(screen.queryByTestId('chat-attachment-input')).not.toBeInTheDocument();
    });

    it('offers no attach button and ignores a pasted file while chat file sharing is off', () => {
        flags.isChatFileSharing = false;
        renderComposer();

        expect(screen.queryByRole('button', { name: 'Attach a file' })).not.toBeInTheDocument();
        expect(screen.queryByTestId('chat-attachment-input')).not.toBeInTheDocument();

        fireEvent.paste(screen.getByRole('combobox', { name: 'Message' }), {
            clipboardData: { files: [new File(['x'], 'notes.txt', { type: 'text/plain' })], types: ['Files'] },
        });

        expect(screen.queryByRole('button', { name: 'Remove attachment' })).not.toBeInTheDocument();
        expect(announce).not.toHaveBeenCalled();
    });

    it('hides a file attached before chat file sharing turned off and sends only the text', async () => {
        uploadMocks.uploadChatAttachment.mockReturnValue(new Promise(() => {}));
        renderComposer();
        await attachFile(new File(['hello'], 'notes.txt', { type: 'text/plain' }));
        expect(screen.getByText('notes.txt')).toBeInTheDocument();

        cleanup();
        flags.isChatFileSharing = false;
        const { onMessageSend } = renderComposer({ draft: 'Hi' });

        expect(screen.queryByText('notes.txt')).not.toBeInTheDocument();

        await userEvent.click(getSendButton());

        await waitFor(() => expect(onMessageSend).toHaveBeenCalledWith('Hi', undefined));
    });

    it('uploads a picked file right away and enables Send once it is uploaded', async () => {
        let finishUpload: (value: UploadedChatAttachment) => void = () => {};
        uploadMocks.uploadChatAttachment.mockImplementation(
            () =>
                new Promise((resolve) => {
                    finishUpload = resolve;
                })
        );
        const { onMessageSend } = renderComposer();

        expect(screen.getByRole('button', { name: 'Attach a file' })).toBeInTheDocument();
        expect(getSendButton()).toBeDisabled();

        await attachFile(new File(['hello'], 'notes.txt', { type: 'text/plain' }));

        expect(screen.getByText('notes.txt')).toBeInTheDocument();
        expect(screen.getByText('5 bytes')).toBeInTheDocument();
        expect(screen.getByRole('progressbar', { name: 'Uploading notes.txt' })).toBeInTheDocument();
        expect(getSendButton()).toBeDisabled();

        await act(async () => finishUpload(UPLOADED));

        expect(screen.getByText('Ready to send')).toBeInTheDocument();
        expect(getSendButton()).toBeEnabled();

        await userEvent.click(getSendButton());

        await waitFor(() => expect(onMessageSend).toHaveBeenCalledWith('', ATTACHMENT));
        await waitFor(() => expect(screen.queryByText('notes.txt')).not.toBeInTheDocument());
        expect(uploadMocks.trashChatAttachment).not.toHaveBeenCalled();
    });

    it('keeps Send disabled, even with text and Enter, while the file uploads or after it failed', async () => {
        let failUpload: (error: unknown) => void = () => {};
        uploadMocks.uploadChatAttachment.mockImplementation(
            () =>
                new Promise((_, reject) => {
                    failUpload = reject;
                })
        );
        const { onMessageSend } = renderComposer({ draft: 'Hi' });
        const pressEnter = async () => {
            act(() => getComposer().focus());
            await userEvent.keyboard('{Enter}');
        };

        await attachFile(new File(['hello'], 'notes.txt'));

        expect(getSendButton()).toBeDisabled();
        await pressEnter();

        await act(async () => failUpload(new ValidationError('Your Drive storage is full')));

        expect(screen.getByRole('alert')).toHaveTextContent('Your Drive storage is full');
        expect(getSendButton()).toBeDisabled();
        await pressEnter();

        expect(onMessageSend).not.toHaveBeenCalled();
    });

    it('rejects an empty file and a file over the cap', async () => {
        renderComposer();

        await attachFile(new File([], 'empty.txt'));

        const largeFile = new File(['x'], 'huge.mov');
        Object.defineProperty(largeFile, 'size', { value: CHAT_ATTACHMENT_MAX_SIZE + 1 });
        await attachFile(largeFile);

        expect(createNotification).toHaveBeenCalledTimes(2);
        expect(createNotification).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }));
        expect(screen.queryByText('empty.txt')).not.toBeInTheDocument();
        expect(screen.queryByText('huge.mov')).not.toBeInTheDocument();
        expect(uploadMocks.uploadChatAttachment).not.toHaveBeenCalled();
    });

    it('shows the upload progress', async () => {
        uploadMocks.uploadChatAttachment.mockImplementation(
            ({ file, onProgress }: { file: File; onProgress: (bytes: number) => void }) => {
                onProgress(file.size / 2);
                return new Promise(() => {});
            }
        );
        renderComposer();

        await attachFile(new File(['abcd'], 'photo.png', { type: 'image/png' }));

        expect(await screen.findByRole('progressbar', { name: 'Uploading photo.png' })).toHaveAttribute(
            'aria-valuenow',
            '50'
        );
    });

    it('removes the file when the upload is cancelled', async () => {
        uploadMocks.uploadChatAttachment.mockImplementation(
            ({ signal }: { signal: AbortSignal }) =>
                new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))))
        );
        const { onMessageSend } = renderComposer();
        const focusComposer = spyOnComposerFocus();

        await attachFile(new File(['hello'], 'notes.txt'));
        await userEvent.click(screen.getByRole('button', { name: 'Cancel upload' }));

        expect(screen.queryByText('notes.txt')).not.toBeInTheDocument();
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Attach a file' })).toBeEnabled();
        expect(getSendButton()).toBeDisabled();
        expect(focusComposer).toHaveBeenCalled();
        expect(onMessageSend).not.toHaveBeenCalled();
    });

    it('shows the Drive error and enables Send once a retry uploads the file', async () => {
        uploadMocks.uploadChatAttachment
            .mockRejectedValueOnce(new ValidationError('Your Drive storage is full'))
            .mockResolvedValueOnce(UPLOADED);
        const { onMessageSend } = renderComposer();

        await attachFile(new File(['hello'], 'notes.txt'));

        expect(await screen.findByRole('alert')).toHaveTextContent('Your Drive storage is full');

        await userEvent.click(screen.getByRole('button', { name: 'Retry' }));

        expect(await screen.findByText('Ready to send')).toBeInTheDocument();
        expect(uploadMocks.uploadChatAttachment).toHaveBeenCalledTimes(2);
        expect(uploadMocks.uploadChatAttachment).toHaveBeenLastCalledWith(
            expect.objectContaining({ file: expect.objectContaining({ name: 'notes.txt' }) })
        );
        expect(onMessageSend).not.toHaveBeenCalled();

        await userEvent.click(getSendButton());

        await waitFor(() => expect(onMessageSend).toHaveBeenCalledWith('', ATTACHMENT));
    });

    it('reuses the uploaded link when the send fails and is tried again', async () => {
        uploadMocks.uploadChatAttachment.mockResolvedValue(UPLOADED);
        const onMessageSend = vi.fn<OnMessageSend>().mockResolvedValueOnce(false);
        onMessageSend.mockResolvedValueOnce(true);
        renderComposer({ onMessageSend });

        await attachFile(new File(['hello'], 'notes.txt'));
        await screen.findByText('Ready to send');
        await userEvent.click(getSendButton());
        await waitFor(() => expect(onMessageSend).toHaveBeenCalledTimes(1));
        expect(await screen.findByText('Ready to send')).toBeInTheDocument();

        await userEvent.click(getSendButton());

        await waitFor(() => expect(onMessageSend).toHaveBeenCalledTimes(2));
        expect(onMessageSend).toHaveBeenLastCalledWith('', ATTACHMENT);
        expect(uploadMocks.uploadChatAttachment).toHaveBeenCalledTimes(1);
    });

    it('hides the file while its message is sending so it cannot be removed mid-send, and shows it again if the send fails', async () => {
        uploadMocks.uploadChatAttachment.mockResolvedValue(UPLOADED);
        const { promise, resolve } = Promise.withResolvers<boolean>();
        renderComposer({ onMessageSend: vi.fn<OnMessageSend>(() => promise) });

        await attachFile(new File(['hello'], 'notes.txt'));
        await screen.findByText('Ready to send');
        await userEvent.click(getSendButton());

        expect(screen.queryByText('notes.txt')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Remove attachment' })).not.toBeInTheDocument();
        expect(getSendButton()).toBeDisabled();

        resolve(false);

        expect(await screen.findByText('Ready to send')).toBeInTheDocument();
        expect(uploadMocks.trashChatAttachment).not.toHaveBeenCalled();
    });

    it('keeps a sending file out of a chat reopened mid-send, and does not trash it when the meeting ends', async () => {
        uploadMocks.uploadChatAttachment.mockResolvedValue(UPLOADED);
        const { promise, resolve } = Promise.withResolvers<boolean>();
        const { onMessageSend } = renderComposer({ onMessageSend: vi.fn<OnMessageSend>(() => promise) });

        await attachFile(new File(['hello'], 'notes.txt'));
        await screen.findByText('Ready to send');
        await userEvent.click(getSendButton());
        cleanup();
        renderComposer({ onMessageSend });

        expect(screen.queryByText('notes.txt')).not.toBeInTheDocument();
        expect(getSendButton()).toBeDisabled();

        act(() => clearChatUploads());
        await act(async () => resolve(true));

        expect(onMessageSend).toHaveBeenCalledTimes(1);
        expect(uploadMocks.trashChatAttachment).not.toHaveBeenCalled();
    });

    it('announces the file once it is uploaded', async () => {
        uploadMocks.uploadChatAttachment.mockResolvedValue(UPLOADED);
        renderComposer();

        await attachFile(new File(['hello'], 'notes.txt'));

        await waitFor(() => expect(announce).toHaveBeenCalledWith('notes.txt ready to send'));
    });

    it('sends the caption as typed next to the attachment, even at the message cap', async () => {
        uploadMocks.uploadChatAttachment.mockResolvedValue(UPLOADED);
        const caption = 'a'.repeat(CHAT_MESSAGE_MAX_LENGTH);
        const { onMessageSend } = renderComposer({ draft: caption });

        await attachFile(new File(['hello'], 'notes.txt'));
        await screen.findByText('Ready to send');
        await userEvent.click(getSendButton());

        await waitFor(() => expect(onMessageSend).toHaveBeenCalledWith(caption, ATTACHMENT));
    });

    it('moves focus to the composer when the uploaded file is removed', async () => {
        uploadMocks.uploadChatAttachment.mockResolvedValue(UPLOADED);
        renderComposer();
        const focusComposer = spyOnComposerFocus();

        await attachFile(new File(['hello'], 'notes.txt'));
        await screen.findByText('Ready to send');
        await userEvent.click(screen.getByRole('button', { name: 'Remove attachment' }));

        expect(focusComposer).toHaveBeenCalled();
        expect(screen.queryByText('notes.txt')).not.toBeInTheDocument();
        expect(getSendButton()).toBeDisabled();
        expect(uploadMocks.trashChatAttachment).toHaveBeenCalledWith('node-1', reportMeetError);
    });

    it('moves focus to the composer when a failed upload is retried', async () => {
        uploadMocks.uploadChatAttachment
            .mockRejectedValueOnce(new ValidationError('Your Drive storage is full'))
            .mockImplementationOnce(() => new Promise(() => {}));
        renderComposer();
        const focusComposer = spyOnComposerFocus();

        await attachFile(new File(['hello'], 'notes.txt'));
        await userEvent.click(await screen.findByRole('button', { name: 'Retry' }));

        expect(focusComposer).toHaveBeenCalled();
        expect(screen.getByRole('progressbar', { name: 'Uploading notes.txt' })).toBeInTheDocument();
    });

    it('announces an attached file for the picker, a paste and a drop', async () => {
        uploadMocks.uploadChatAttachment.mockResolvedValue(UPLOADED);
        renderComposer();
        const composer = screen.getByRole('combobox', { name: 'Message' });

        await attachFile(new File(['hello'], 'picked.txt'));
        expect(announce).toHaveBeenCalledWith('picked.txt attached');

        await screen.findByText('Ready to send');

        await userEvent.click(screen.getByRole('button', { name: 'Remove attachment' }));
        fireEvent.paste(composer, { clipboardData: { files: [new File(['hello'], 'pasted.txt')] } });
        expect(announce).toHaveBeenLastCalledWith('pasted.txt attached');
        await screen.findByText('Ready to send');

        await userEvent.click(screen.getByRole('button', { name: 'Remove attachment' }));
        fireEvent.drop(composer, { dataTransfer: { files: [new File(['hello'], 'dropped.txt')], types: ['Files'] } });
        expect(announce).toHaveBeenLastCalledWith('dropped.txt attached');
        await screen.findByText('Ready to send');
    });

    it('shows a generic error for a failure that is not from Drive', async () => {
        uploadMocks.uploadChatAttachment.mockRejectedValue(new TypeError('Failed to fetch'));
        renderComposer();

        await attachFile(new File(['hello'], 'notes.txt'));

        expect(await screen.findByRole('alert')).toHaveTextContent('Could not upload the file');
    });
});
