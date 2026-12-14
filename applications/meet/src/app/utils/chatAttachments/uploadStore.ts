import type { MeetChatAttachment } from '@proton/meet/types/types';

export type ChatAttachmentUploadError = 'uploadFailed' | 'notEnoughStorage' | 'rateLimited';

export type ChatAttachmentUploadState =
    | { status: 'idle' }
    | { status: 'uploading'; file: File; controller: AbortController }
    /**
     * `discard` trashes the uploaded file, for when it is dropped without being sent. `showLocalCopy` shows the
     * sender's own message card from the file's details, without waiting for the link.
     */
    | { status: 'uploaded'; file: File; attachment: MeetChatAttachment; discard: () => void; showLocalCopy: () => void }
    /** A message points to the file, so it is never trashed in this state. */
    | { status: 'sending'; file: File; attachment: MeetChatAttachment; discard: () => void; showLocalCopy: () => void }
    | { status: 'failed'; file: File; error: ChatAttachmentUploadError }
    | { status: 'rejected' };

const IDLE_STATE: ChatAttachmentUploadState = { status: 'idle' };

const states = new Map<string, ChatAttachmentUploadState>();
const listeners = new Set<() => void>();

const notifyListeners = () => listeners.forEach((listener) => listener());

export const subscribeChatUploads = (listener: () => void) => {
    listeners.add(listener);

    return () => {
        listeners.delete(listener);
    };
};

export const getChatUploadState = (composerKey: string): ChatAttachmentUploadState =>
    states.get(composerKey) ?? IDLE_STATE;

export const setChatUploadState = (
    composerKey: string,
    update: (current: ChatAttachmentUploadState) => ChatAttachmentUploadState
) => {
    const current = getChatUploadState(composerKey);
    const next = update(current);

    if (next === current) {
        return;
    }

    if (next.status === 'idle') {
        states.delete(composerKey);
    } else {
        states.set(composerKey, next);
    }

    notifyListeners();
};

const releaseChatUpload = (state: ChatAttachmentUploadState) => {
    if (state.status === 'uploading') {
        state.controller.abort();
    } else if (state.status === 'uploaded') {
        state.discard();
    }
};

/** Aborts a running upload or trashes an unsent uploaded file, leaving nothing in Drive. */
export const removeChatUpload = (composerKey: string) => {
    releaseChatUpload(getChatUploadState(composerKey));
    setChatUploadState(composerKey, () => IDLE_STATE);
};

/** Aborts every running upload, trashes every unsent uploaded file and forgets the rest, for when the user leaves the meeting. */
export const clearChatUploads = () => {
    states.forEach(releaseChatUpload);
    states.clear();
    notifyListeners();
};
