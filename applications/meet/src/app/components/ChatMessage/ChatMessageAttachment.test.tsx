import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { LexicalEditor } from 'lexical';
import { $getRoot, $getSelection, $isRangeSelection } from 'lexical';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { NotificationsManager } from '@proton/app-context/notifications/manager';
import { NotificationsContext } from '@proton/app-context/notifications/notificationsContext';
import { LiveAnnouncerProvider } from '@proton/components/components/liveAnnouncer/LiveAnnouncerProvider';
import type { AnnounceFn } from '@proton/components/components/liveAnnouncer/types';
import { NodeType, RateLimitedError, ValidationError } from '@proton/drive/sdk';
import { chatAndReactionsReducer, setDraftMessage } from '@proton/meet/store/slices/chatAndReactionsSlice';
import { participantsReducer } from '@proton/meet/store/slices/participants/participantsSlice';
import { sortedParticipantsReducer } from '@proton/meet/store/slices/participants/sortedParticipantsSlice';
import { meetUserReducer } from '@proton/meet/store/slices/userSlice';
import type { MeetChatAttachment } from '@proton/meet/types/types';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';
import humanSize from '@proton/shared/lib/helpers/humanSize';

import { CHAT_ATTACHMENT_MAX_SIZE, CHAT_MESSAGE_MAX_LENGTH } from '../../constants';
import { PictureInPictureDocumentContext } from '../../contexts/PictureInPictureDocumentContext';
import { clearAttachmentStore } from '../../utils/chatAttachments/attachmentStore';
import type { UploadedChatAttachment } from '../../utils/chatAttachments/uploadChatAttachment';
import { clearChatUploads } from '../../utils/chatAttachments/uploadStore';
import { ChatMessageContent } from '../ChatMessageContent';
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
const authURLAccess = vi.hoisted(() => vi.fn(() => new Promise(() => {})));
vi.mock('@proton/drive/sdk', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    getDrive: () => ({ experimental: { authURLAccess } }),
}));

const uploadMocks = vi.hoisted(() => ({ uploadChatAttachment: vi.fn(), trashChatAttachment: vi.fn(async () => {}) }));
vi.mock('../../utils/chatAttachments/uploadChatAttachment', () => uploadMocks);

const downloadFile = vi.hoisted(() => vi.fn());
vi.mock('@proton/shared/lib/helpers/downloadFile', () => ({ default: downloadFile }));

const reportMeetError = vi.hoisted(() => vi.fn());
vi.mock('@proton/meet/hooks/useMeetErrorReporting', () => ({ useMeetErrorReporting: () => ({ reportMeetError }) }));

const ATTACHMENT: MeetChatAttachment = {
    url: 'https://drive.proton.me/urls/ABC123#Gen3ratedPw',
    expires: 1_800_000_000,
};
const UPLOADED: UploadedChatAttachment = { attachment: ATTACHMENT, nodeUid: 'node-1' };

const GUEST_HINT = 'Sign in and rejoin the call to share files';
const UPLOAD_FAILED = 'Couldn’t upload the file.';
const RATE_LIMITED = 'You’re sending files too fast. Wait a moment and try again.';
const TOO_BIG = `This file is too big. Files can be up to ${humanSize({ bytes: CHAT_ATTACHMENT_MAX_SIZE, fraction: 0 })}.`;

type OnMessageSend = (message: string, attachment?: MeetChatAttachment) => Promise<boolean>;

const createNotification = vi.fn();
const notificationsManager = { createNotification } as unknown as NotificationsManager;

const announce = vi.hoisted(() => vi.fn());
vi.mock('@proton/components/components/liveAnnouncer/useAnnounce', async (importOriginal) => {
    const actual = await importOriginal<{ useAnnounce: () => AnnounceFn }>();

    return {
        useAnnounce: () => {
            const announceInLiveRegion = actual.useAnnounce();

            return (...args: Parameters<AnnounceFn>) => {
                announce(...args);
                announceInLiveRegion(...args);
            };
        },
    };
});

const renderComposer = ({
    isGuest = false,
    draft = '',
    onMessageSend = vi.fn<OnMessageSend>(async () => true),
    withLiveAnnouncer = false,
    pictureInPictureDocument,
}: {
    isGuest?: boolean;
    draft?: string;
    onMessageSend?: OnMessageSend;
    withLiveAnnouncer?: boolean;
    pictureInPictureDocument?: Document;
} = {}) => {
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
                <PictureInPictureDocumentContext.Provider value={pictureInPictureDocument}>
                    <ChatMessage onMessageSend={onMessageSend} autoFocus={false} />
                </PictureInPictureDocumentContext.Provider>
            </NotificationsContext.Provider>
        </Provider>,
        { wrapper: withLiveAnnouncer ? LiveAnnouncerProvider : undefined }
    );

    return { onMessageSend };
};

const attachFile = async (file: File) => {
    await userEvent.upload(screen.getByTestId('chat-attachment-input'), file);
};

const textFile = (name = 'notes.txt') => new File(['hello'], name, { type: 'text/plain' });

const largeFile = () => {
    const file = new File(['x'], 'huge.mov');
    Object.defineProperty(file, 'size', { value: CHAT_ATTACHMENT_MAX_SIZE + 1 });
    return file;
};

const getComposer = () => screen.getByRole('combobox', { name: 'Message' });

// Lexical has no `beforeinput` in happy-dom, so text goes in through the editor API.
const type = async (text: string) => {
    const editor = (getComposer() as unknown as { __lexicalEditor: LexicalEditor }).__lexicalEditor;

    await act(async () => {
        editor.update(() => {
            $getRoot().selectEnd();
            const selection = $getSelection();

            if ($isRangeSelection(selection)) {
                selection.insertText(text);
            }
        });
    });
};

const spyOnComposerFocus = () => {
    const composer = getComposer() as unknown as { __lexicalEditor: { focus: () => void } };
    return vi.spyOn(composer.__lexicalEditor, 'focus');
};

/**
 * Returns a reader of every text written to a live region so far, in order. Read it often, as `waitFor` does:
 * a message stays in its region for seconds, and happy-dom's MutationObserver does not report these writes.
 */
const recordLiveRegionWrites = () => {
    const writes: string[] = [];
    const shownTexts = new Map<Element, string>();

    return () => {
        document.querySelectorAll('[aria-live]').forEach((region) => {
            const text = region.textContent ?? '';

            if (text !== (shownTexts.get(region) ?? '')) {
                shownTexts.set(region, text);
                if (text) {
                    writes.push(text);
                }
            }
        });

        return writes;
    };
};

const getSendButton = () => screen.getByRole('button', { name: 'Send an encrypted message' });
const queryAttachButton = () => screen.queryByRole('button', { name: 'Attach a file' });
const findRemoveButton = () => screen.findByRole('button', { name: 'Remove attachment' });

describe('ChatMessage attachments', () => {
    afterEach(() => {
        flags.isNewChatHandling = true;
        flags.isChatFileSharing = true;
        cleanup();
        clearChatUploads();
        clearAttachmentStore();
        createNotification.mockClear();
        downloadFile.mockClear();
        announce.mockClear();
        uploadMocks.uploadChatAttachment.mockReset();
        authURLAccess.mockClear();
    });

    describe('who can attach', () => {
        it('shows a guest a disabled attach button that explains why, and ignores a pasted file', async () => {
            renderComposer({ isGuest: true });

            const attachButton = screen.getByRole('button', { name: 'Attach a file', description: GUEST_HINT });

            expect(attachButton).toHaveAttribute('aria-disabled', 'true');
            expect(screen.queryByTestId('chat-attachment-input')).not.toBeInTheDocument();

            act(() => attachButton.focus());

            expect(await screen.findByRole('tooltip')).toHaveTextContent(GUEST_HINT);

            fireEvent.paste(getComposer(), { clipboardData: { files: [textFile()], types: ['Files'] } });

            expect(uploadMocks.uploadChatAttachment).not.toHaveBeenCalled();
            expect(announce).not.toHaveBeenCalled();
        });

        it('offers no attach button when the chat protocol has no attachment field', () => {
            flags.isNewChatHandling = false;
            renderComposer();

            expect(queryAttachButton()).not.toBeInTheDocument();
            expect(screen.queryByTestId('chat-attachment-input')).not.toBeInTheDocument();
        });

        it.each([
            { who: 'a signed-in person', isGuest: false },
            { who: 'a guest', isGuest: true },
        ])(
            'offers $who the attach button in the call but not in the picture-in-picture window, which ignores a pasted file',
            ({ isGuest }) => {
                renderComposer({ isGuest });

                expect(queryAttachButton()).toBeInTheDocument();

                cleanup();
                renderComposer({
                    isGuest,
                    pictureInPictureDocument: document.implementation.createHTMLDocument('Picture-in-picture'),
                });

                expect(queryAttachButton()).not.toBeInTheDocument();
                expect(screen.queryByTestId('chat-attachment-input')).not.toBeInTheDocument();

                fireEvent.paste(getComposer(), { clipboardData: { files: [textFile()], types: ['Files'] } });

                expect(uploadMocks.uploadChatAttachment).not.toHaveBeenCalled();
                expect(announce).not.toHaveBeenCalled();
            }
        );

        it('offers no attach button and ignores a pasted file while chat file sharing is off', () => {
            flags.isChatFileSharing = false;
            renderComposer();

            expect(queryAttachButton()).not.toBeInTheDocument();

            fireEvent.paste(getComposer(), { clipboardData: { files: [textFile()], types: ['Files'] } });

            expect(uploadMocks.uploadChatAttachment).not.toHaveBeenCalled();
            expect(announce).not.toHaveBeenCalled();
        });
    });

    it('hides a file attached before chat file sharing turned off and sends only the text', async () => {
        uploadMocks.uploadChatAttachment.mockReturnValue(new Promise(() => {}));
        renderComposer();
        await attachFile(textFile());
        expect(screen.getByText('notes.txt')).toBeInTheDocument();

        cleanup();
        flags.isChatFileSharing = false;
        const { onMessageSend } = renderComposer({ draft: 'Hi' });

        expect(screen.queryByText('notes.txt')).not.toBeInTheDocument();

        await userEvent.click(getSendButton());

        await waitFor(() => expect(onMessageSend).toHaveBeenCalledWith('Hi', undefined));
    });

    it('shows a file attached in the call in the picture-in-picture window, without an attach button, and sends it from there', async () => {
        uploadMocks.uploadChatAttachment.mockResolvedValue(UPLOADED);
        renderComposer();
        await attachFile(textFile());
        await findRemoveButton();

        cleanup();
        const { onMessageSend } = renderComposer({
            draft: 'Hi',
            pictureInPictureDocument: document.implementation.createHTMLDocument('Picture-in-picture'),
        });

        expect(screen.getByText('notes.txt')).toBeInTheDocument();
        expect(queryAttachButton()).not.toBeInTheDocument();

        await userEvent.click(getSendButton());

        await waitFor(() => expect(onMessageSend).toHaveBeenCalledWith('Hi', ATTACHMENT));
    });

    it('uploads a picked file right away, asks for a caption, and enables Send once it is uploaded', async () => {
        let finishUpload: (value: UploadedChatAttachment) => void = () => {};
        uploadMocks.uploadChatAttachment.mockImplementation(
            () =>
                new Promise((resolve) => {
                    finishUpload = resolve;
                })
        );
        const { onMessageSend } = renderComposer();

        expect(screen.getByText('Type an encrypted message...')).toBeInTheDocument();
        expect(getSendButton()).toBeDisabled();

        await attachFile(textFile());

        expect(screen.getByText('Add a caption...')).toBeInTheDocument();
        expect(screen.queryByText('Type an encrypted message...')).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Cancel upload', description: 'Uploading notes.txt' })).toBeVisible();
        expect(getSendButton()).toBeDisabled();

        await act(async () => finishUpload(UPLOADED));

        expect(screen.queryByRole('button', { name: 'Cancel upload' })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Remove attachment' })).toBeInTheDocument();
        expect(getSendButton()).toBeEnabled();

        await userEvent.click(getSendButton());

        await waitFor(() => expect(onMessageSend).toHaveBeenCalledWith('', ATTACHMENT));
        await waitFor(() => expect(screen.queryByText('notes.txt')).not.toBeInTheDocument());
        expect(screen.getByText('Type an encrypted message...')).toBeInTheDocument();
        expect(uploadMocks.trashChatAttachment).not.toHaveBeenCalled();
    });

    it('shows an image as a thumbnail named after the file, and a document as its name and type', async () => {
        uploadMocks.uploadChatAttachment.mockResolvedValue(UPLOADED);
        renderComposer();

        await attachFile(new File(['png'], 'site-visit.png', { type: 'image/png' }));

        expect(screen.getByRole('img', { name: 'site-visit.png' })).toBeInTheDocument();

        await userEvent.click(await findRemoveButton());
        await attachFile(new File(['pdf'], 'Q4-roadmap.pdf', { type: 'application/pdf' }));

        expect(screen.queryByRole('img', { name: 'Q4-roadmap.pdf' })).not.toBeInTheDocument();
        expect(screen.getByText('Q4-roadmap.pdf')).toBeInTheDocument();
        expect(screen.getByText('PDF')).toBeInTheDocument();
    });

    it('shows a video as a frame named after the file, and as its name and type when the browser cannot decode it', async () => {
        uploadMocks.uploadChatAttachment.mockResolvedValue(UPLOADED);
        renderComposer();

        await attachFile(new File(['mov'], 'clip.mov', { type: 'video/quicktime' }));

        const preview = screen.getByRole('img', { name: 'clip.mov' });
        const video = preview.querySelector('video');

        expect(video).toHaveProperty('muted', true);

        fireEvent.error(video!);

        expect(screen.queryByRole('img', { name: 'clip.mov' })).not.toBeInTheDocument();
        expect(screen.getByText('clip.mov')).toBeInTheDocument();
        expect(screen.getByText('MOV')).toBeInTheDocument();
    });

    it('shows the frame of a new video attached after an undecodable one failed to upload', async () => {
        uploadMocks.uploadChatAttachment.mockRejectedValueOnce(new Error('upload failed'));
        renderComposer();

        await attachFile(new File(['mov'], 'first.mov', { type: 'video/quicktime' }));
        fireEvent.error(screen.getByRole('img', { name: 'first.mov' }).querySelector('video')!);
        await screen.findByText('Couldn’t upload the file.');

        uploadMocks.uploadChatAttachment.mockResolvedValue(UPLOADED);
        await attachFile(new File(['mp4'], 'second.mp4', { type: 'video/mp4' }));

        expect(await screen.findByRole('img', { name: 'second.mp4' })).toBeInTheDocument();
    });

    describe("the sender's own message", () => {
        const PNG_BYTES = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
        const MP4_BYTES = Uint8Array.from([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0, 0, 0, 0]);

        const sendAndShow = async (file: File, pictureInPictureDocument?: Document) => {
            uploadMocks.uploadChatAttachment.mockResolvedValue(UPLOADED);
            const { onMessageSend } = renderComposer();

            await attachFile(file);
            await findRemoveButton();
            await userEvent.click(getSendButton());
            await waitFor(() => expect(onMessageSend).toHaveBeenCalledWith('', ATTACHMENT));

            const store = configureStore({
                reducer: { ...participantsReducer, ...meetUserReducer },
                preloadedState: { meetUser: { isGuest: false, guestBackgroundId: null } },
            });
            render(
                <Provider context={ProtonStoreContext} store={store}>
                    <PictureInPictureDocumentContext.Provider value={pictureInPictureDocument}>
                        <ChatMessageContent message="" attachment={ATTACHMENT} />
                    </PictureInPictureDocumentContext.Provider>
                </Provider>
            );
        };

        it.each([
            {
                kind: 'an image inline',
                file: new File([PNG_BYTES], 'photo.png', { type: 'image/png' }),
                ready: 'Open photo.png',
            },
            {
                kind: 'a video card',
                file: new File([MP4_BYTES], 'clip.mp4', { type: 'video/mp4' }),
                ready: 'Play clip.mp4',
            },
            { kind: 'a document card', file: textFile(), ready: 'Download notes.txt' },
        ])('shows $kind at once from the local file, never the loading card', async ({ file, ready }) => {
            await sendAndShow(file);

            expect(screen.getByRole('button', { name: ready })).toBeInTheDocument();
            expect(screen.queryByText('Loading attachment')).not.toBeInTheDocument();
        });

        it('shows an image in the picture-in-picture window with its Download button but no full-size preview', async () => {
            const windowDocument = document.implementation.createHTMLDocument('Picture-in-picture');

            await sendAndShow(new File([PNG_BYTES], 'photo.png', { type: 'image/png' }), windowDocument);

            expect(screen.getByRole('img', { name: 'photo.png' })).toBeInTheDocument();
            expect(screen.getByRole('button', { name: 'Download photo.png' })).toBeInTheDocument();
            expect(screen.queryByRole('button', { name: 'Open photo.png' })).not.toBeInTheDocument();
        });

        it('saves the sent document from its link every time it is asked', async () => {
            const getFileDownloader = vi.fn(async () => ({
                downloadToStream: (stream: WritableStream<Uint8Array<ArrayBuffer>>) => ({
                    completion: async () => {
                        const writer = stream.getWriter();
                        await writer.write(new Uint8Array(new TextEncoder().encode('hello')));
                        await writer.close();
                    },
                }),
            }));
            authURLAccess.mockResolvedValueOnce({
                getRootNode: async () => ({ type: NodeType.File, uid: 'node-1', activeRevision: { claimedSize: 5 } }),
                getFileDownloader,
            });
            await sendAndShow(textFile());
            const download = screen.getByRole('button', { name: 'Download notes.txt' });

            await userEvent.click(download);
            await userEvent.click(download);

            await waitFor(() => expect(downloadFile).toHaveBeenCalledTimes(2));
            expect(downloadFile).toHaveBeenLastCalledWith(expect.any(Blob), 'notes.txt');
            expect(getFileDownloader).toHaveBeenCalledTimes(2);
            expect(authURLAccess).toHaveBeenCalledTimes(1);
        });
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

        await attachFile(textFile());

        expect(getSendButton()).toBeDisabled();
        await pressEnter();

        await act(async () => failUpload(new TypeError('Failed to fetch')));

        expect(screen.getByText(UPLOAD_FAILED)).toBeInTheDocument();
        expect(getSendButton()).toBeDisabled();
        await pressEnter();

        expect(onMessageSend).not.toHaveBeenCalled();
    });

    it('rejects an empty file with a notification', async () => {
        renderComposer();

        await attachFile(new File([], 'empty.txt'));

        expect(createNotification).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }));
        expect(screen.queryByText('empty.txt')).not.toBeInTheDocument();
        expect(uploadMocks.uploadChatAttachment).not.toHaveBeenCalled();
    });

    it('says and announces once that a file over the cap is too big, with the cap, and does not add or upload it', async () => {
        renderComposer();

        await attachFile(largeFile());

        expect(screen.getByText(TOO_BIG)).toBeInTheDocument();
        expect(announce).toHaveBeenCalledTimes(1);
        expect(announce).toHaveBeenCalledWith(TOO_BIG, expect.anything());
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        expect(screen.queryByText('huge.mov')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
        expect(screen.getByText('Type an encrypted message...')).toBeInTheDocument();
        expect(uploadMocks.uploadChatAttachment).not.toHaveBeenCalled();
        expect(createNotification).not.toHaveBeenCalled();
    });

    it('clears the too-big line once the person types', async () => {
        renderComposer();

        await attachFile(largeFile());
        expect(screen.getByText(TOO_BIG)).toBeInTheDocument();

        await type('Hi');

        expect(screen.queryByText(TOO_BIG)).not.toBeInTheDocument();
    });

    it('clears the too-big line once the person picks another file', async () => {
        uploadMocks.uploadChatAttachment.mockReturnValue(new Promise(() => {}));
        renderComposer();

        await attachFile(largeFile());
        await attachFile(textFile());

        expect(screen.queryByText(TOO_BIG)).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Cancel upload' })).toBeInTheDocument();
    });

    it('keeps the file with Retry and says and announces once to slow down when Drive rate limits the upload', async () => {
        uploadMocks.uploadChatAttachment.mockRejectedValue(new RateLimitedError('Too many requests'));
        renderComposer({ draft: 'Hi' });

        await attachFile(textFile());

        expect(await screen.findByText(RATE_LIMITED)).toBeInTheDocument();
        expect(announce.mock.calls.filter(([message]) => message === RATE_LIMITED)).toHaveLength(1);
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
        expect(screen.getByText('notes.txt')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
        expect(getSendButton()).toBeDisabled();

        await userEvent.click(screen.getByRole('button', { name: 'Remove attachment' }));

        expect(screen.queryByText('notes.txt')).not.toBeInTheDocument();
        expect(screen.queryByText(RATE_LIMITED)).not.toBeInTheDocument();
        expect(getSendButton()).toBeEnabled();
    });

    it('uploads the same file again when Retry is pressed after a rate limit, and announces the rate limit once', async () => {
        uploadMocks.uploadChatAttachment
            .mockRejectedValueOnce(new RateLimitedError('Too many requests'))
            .mockResolvedValueOnce(UPLOADED);
        const { onMessageSend } = renderComposer();
        const file = textFile();

        await attachFile(file);
        await userEvent.click(await screen.findByRole('button', { name: 'Retry' }));

        await findRemoveButton();
        expect(screen.queryByText(RATE_LIMITED)).not.toBeInTheDocument();
        expect(uploadMocks.uploadChatAttachment).toHaveBeenCalledTimes(2);
        expect(uploadMocks.uploadChatAttachment.mock.calls[1][0].file).toBe(file);
        expect(announce.mock.calls.filter(([message]) => message === RATE_LIMITED)).toHaveLength(1);

        await userEvent.click(getSendButton());

        await waitFor(() => expect(onMessageSend).toHaveBeenCalledWith('', ATTACHMENT));
    });

    it('keeps the rate-limit line while the person types a caption', async () => {
        uploadMocks.uploadChatAttachment.mockRejectedValue(new RateLimitedError('Too many requests'));
        renderComposer();

        await attachFile(textFile());
        await screen.findByText(RATE_LIMITED);

        await type('Hi');

        expect(screen.getByText(RATE_LIMITED)).toBeInTheDocument();
    });

    it.each([
        {
            repeat: 'Retry fails again',
            error: new TypeError('Failed to fetch'),
            message: UPLOAD_FAILED,
            tryAgain: () => userEvent.click(screen.getByRole('button', { name: 'Retry' })),
        },
        {
            repeat: 'another file is rate limited too',
            error: new RateLimitedError('Too many requests'),
            message: RATE_LIMITED,
            tryAgain: () => attachFile(textFile('other.txt')),
        },
    ])(
        'announces the error again in the live region when $repeat within 3 seconds',
        async ({ error, message, tryAgain }) => {
            uploadMocks.uploadChatAttachment.mockRejectedValue(error);
            renderComposer({ withLiveAnnouncer: true });
            const readLiveRegionWrites = recordLiveRegionWrites();

            await attachFile(textFile());
            await waitFor(() => expect(readLiveRegionWrites()).toContain(message));
            await tryAgain();

            await waitFor(() => expect(readLiveRegionWrites().filter((text) => text === message)).toHaveLength(2), {
                timeout: 2000,
            });
        }
    );

    it('keeps the file without Retry when the Drive is full, and lets it be removed', async () => {
        uploadMocks.uploadChatAttachment.mockRejectedValue(
            new ValidationError('Not enough space', API_CUSTOM_ERROR_CODES.INSUFFICIENT_STORAGE)
        );
        renderComposer();

        await attachFile(textFile());

        expect(await screen.findByText('Not enough storage in your Proton Drive.')).toBeInTheDocument();
        expect(announce).toHaveBeenCalledWith('Not enough storage in your Proton Drive.', expect.anything());
        expect(screen.getByText('notes.txt')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
        expect(getSendButton()).toBeDisabled();

        await userEvent.click(screen.getByRole('button', { name: 'Remove attachment' }));

        expect(screen.queryByText('notes.txt')).not.toBeInTheDocument();
        expect(screen.queryByText('Not enough storage in your Proton Drive.')).not.toBeInTheDocument();
    });

    it('removes the file when the upload is cancelled', async () => {
        uploadMocks.uploadChatAttachment.mockImplementation(
            ({ signal }: { signal: AbortSignal }) =>
                new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))))
        );
        const { onMessageSend } = renderComposer();
        const focusComposer = spyOnComposerFocus();

        await attachFile(textFile());
        await userEvent.click(screen.getByRole('button', { name: 'Cancel upload' }));

        expect(uploadMocks.uploadChatAttachment.mock.calls[0][0].signal.aborted).toBe(true);
        expect(screen.queryByText('notes.txt')).not.toBeInTheDocument();
        expect(screen.queryByText(UPLOAD_FAILED)).not.toBeInTheDocument();
        expect(queryAttachButton()).toBeEnabled();
        expect(getSendButton()).toBeDisabled();
        expect(focusComposer).toHaveBeenCalled();
        expect(onMessageSend).not.toHaveBeenCalled();
    });

    it('offers Retry after a failed upload and enables Send once the retry uploads the file', async () => {
        uploadMocks.uploadChatAttachment
            .mockRejectedValueOnce(new TypeError('Failed to fetch'))
            .mockResolvedValueOnce(UPLOADED);
        const { onMessageSend } = renderComposer();

        await attachFile(textFile());

        expect(await screen.findByText(UPLOAD_FAILED)).toBeInTheDocument();
        expect(announce).toHaveBeenCalledWith(UPLOAD_FAILED, expect.anything());

        await userEvent.click(screen.getByRole('button', { name: 'Retry' }));

        await findRemoveButton();
        expect(screen.queryByText(UPLOAD_FAILED)).not.toBeInTheDocument();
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

        await attachFile(textFile());
        await findRemoveButton();
        await userEvent.click(getSendButton());
        await waitFor(() => expect(onMessageSend).toHaveBeenCalledTimes(1));
        await findRemoveButton();

        await userEvent.click(getSendButton());

        await waitFor(() => expect(onMessageSend).toHaveBeenCalledTimes(2));
        expect(onMessageSend).toHaveBeenLastCalledWith('', ATTACHMENT);
        expect(uploadMocks.uploadChatAttachment).toHaveBeenCalledTimes(1);
    });

    it('hides the file while its message is sending so it cannot be removed mid-send, and shows it again if the send fails', async () => {
        uploadMocks.uploadChatAttachment.mockResolvedValue(UPLOADED);
        const { promise, resolve } = Promise.withResolvers<boolean>();
        renderComposer({ onMessageSend: vi.fn<OnMessageSend>(() => promise) });

        await attachFile(textFile());
        await findRemoveButton();
        await userEvent.click(getSendButton());

        expect(screen.queryByText('notes.txt')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Remove attachment' })).not.toBeInTheDocument();
        expect(getSendButton()).toBeDisabled();

        resolve(false);

        expect(await findRemoveButton()).toBeInTheDocument();
        expect(uploadMocks.trashChatAttachment).not.toHaveBeenCalled();
    });

    it('keeps a sending file out of a chat reopened mid-send, and does not trash it when the meeting ends', async () => {
        uploadMocks.uploadChatAttachment.mockResolvedValue(UPLOADED);
        const { promise, resolve } = Promise.withResolvers<boolean>();
        const { onMessageSend } = renderComposer({ onMessageSend: vi.fn<OnMessageSend>(() => promise) });

        await attachFile(textFile());
        await findRemoveButton();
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

        await attachFile(textFile());

        await waitFor(() => expect(announce).toHaveBeenCalledWith('notes.txt ready to send'));
    });

    it('sends the caption as typed next to the attachment, even at the message cap', async () => {
        uploadMocks.uploadChatAttachment.mockResolvedValue(UPLOADED);
        const caption = 'a'.repeat(CHAT_MESSAGE_MAX_LENGTH);
        const { onMessageSend } = renderComposer({ draft: caption });

        await attachFile(textFile());
        await findRemoveButton();
        await userEvent.click(getSendButton());

        await waitFor(() => expect(onMessageSend).toHaveBeenCalledWith(caption, ATTACHMENT));
    });

    it('moves focus to the composer when the uploaded file is removed', async () => {
        uploadMocks.uploadChatAttachment.mockResolvedValue(UPLOADED);
        renderComposer();
        const focusComposer = spyOnComposerFocus();

        await attachFile(textFile());
        await userEvent.click(await findRemoveButton());

        expect(focusComposer).toHaveBeenCalled();
        expect(screen.queryByText('notes.txt')).not.toBeInTheDocument();
        expect(getSendButton()).toBeDisabled();
        expect(uploadMocks.trashChatAttachment).toHaveBeenCalledWith('node-1', reportMeetError);
    });

    it('moves focus to the composer when a failed upload is retried', async () => {
        uploadMocks.uploadChatAttachment
            .mockRejectedValueOnce(new TypeError('Failed to fetch'))
            .mockImplementationOnce(() => new Promise(() => {}));
        renderComposer();
        const focusComposer = spyOnComposerFocus();

        await attachFile(textFile());
        await userEvent.click(await screen.findByRole('button', { name: 'Retry' }));

        expect(focusComposer).toHaveBeenCalled();
        expect(screen.getByRole('button', { name: 'Cancel upload' })).toBeInTheDocument();
    });

    it('announces an attached file for the picker, a paste and a drop', async () => {
        uploadMocks.uploadChatAttachment.mockResolvedValue(UPLOADED);
        renderComposer();
        const composer = getComposer();

        await attachFile(textFile('picked.txt'));
        expect(announce).toHaveBeenCalledWith('picked.txt attached');

        await userEvent.click(await findRemoveButton());
        fireEvent.paste(composer, { clipboardData: { files: [textFile('pasted.txt')] } });
        expect(announce).toHaveBeenLastCalledWith('pasted.txt attached');

        await userEvent.click(await findRemoveButton());
        fireEvent.drop(composer, { dataTransfer: { files: [textFile('dropped.txt')], types: ['Files'] } });
        expect(announce).toHaveBeenLastCalledWith('dropped.txt attached');
        await findRemoveButton();
    });

    it('moves focus to the caption field once a file is attached by the picker, a paste or a drop', async () => {
        uploadMocks.uploadChatAttachment.mockResolvedValue(UPLOADED);
        renderComposer();
        const composer = getComposer();
        const focusComposer = spyOnComposerFocus();

        await attachFile(textFile('picked.txt'));
        expect(focusComposer).toHaveBeenCalledTimes(1);

        await userEvent.click(await findRemoveButton());
        focusComposer.mockClear();
        fireEvent.paste(composer, { clipboardData: { files: [textFile('pasted.txt')] } });
        expect(focusComposer).toHaveBeenCalledTimes(1);

        await userEvent.click(await findRemoveButton());
        focusComposer.mockClear();
        fireEvent.drop(composer, { dataTransfer: { files: [textFile('dropped.txt')], types: ['Files'] } });
        expect(focusComposer).toHaveBeenCalledTimes(1);
        await findRemoveButton();
    });

    it('keeps focus on the attachment control when a rate limit fails the upload under it', async () => {
        let failUpload: (error: unknown) => void = () => {};
        uploadMocks.uploadChatAttachment.mockImplementation(
            () =>
                new Promise((_, reject) => {
                    failUpload = reject;
                })
        );
        renderComposer();
        await attachFile(textFile());
        act(() => screen.getByRole('button', { name: 'Cancel upload' }).focus());

        await act(async () => failUpload(new RateLimitedError('Too many requests')));

        expect(screen.getByRole('button', { name: 'Remove attachment' })).toHaveFocus();
    });
});
