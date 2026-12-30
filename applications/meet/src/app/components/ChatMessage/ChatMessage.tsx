import type { ChangeEvent, ClipboardEvent, DragEvent, SyntheticEvent } from 'react';
import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import { Button } from '@proton/atoms/Button/Button';
import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import { useFocusTrap } from '@proton/atoms/FocusTrap/useFocusTrap';
import { Popper } from '@proton/atoms/Popper/Popper';
import { usePopper } from '@proton/atoms/Popper/usePopper';
import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import { useAnnounce } from '@proton/components/components/liveAnnouncer/useAnnounce';
import { getCharacterCountText } from '@proton/components/helpers/getCharacterCountText';
import { getDrive } from '@proton/drive/sdk';
import useCombinedRefs from '@proton/hooks/useCombinedRefs';
import useLoading from '@proton/hooks/useLoading';
import { IcCross } from '@proton/icons/icons/IcCross';
import { IcEmoji } from '@proton/icons/icons/IcEmoji';
import { IcMeetSend } from '@proton/icons/icons/IcMeetSend';
import { IcPaperClip } from '@proton/icons/icons/IcPaperClip';
import { useMeetDispatch, useMeetSelector } from '@proton/meet/store/hooks';
import {
    selectChatThreadReplyDraft,
    selectDraftMessage,
    setChatThreadReplyDraft,
    setDraftMessage,
} from '@proton/meet/store/slices/chatAndReactionsSlice';
import {
    selectLocalParticipantIdentity,
    selectParticipantName,
} from '@proton/meet/store/slices/participants/participantsSlice';
import { selectIsGuest } from '@proton/meet/store/slices/userSlice';
import { TelemetryMeetActionsEvents, sendMeetActionsEvent } from '@proton/meet/telemetry/meetTelemetry';
import type { MeetChatAttachment } from '@proton/meet/types/types';
import { splitMessageIntoMentionSegments } from '@proton/meet/utils/mentions/mentionToken';
import { isMobile } from '@proton/shared/lib/helpers/browser';
import { useFlag } from '@proton/unleash/useFlag';
import clsx from '@proton/utils/clsx';

import { CHAT_MESSAGE_MAX_LENGTH } from '../../constants';
import { usePictureInPictureDocument } from '../../contexts/PictureInPictureDocumentContext';
import { useChatAttachmentUpload } from '../../hooks/useChatAttachmentUpload';
import { useParticipantDisplayColors } from '../../hooks/useParticipantDisplayColors';
import { useStableCallback } from '../../hooks/useStableCallback';
import { useUpdateOnResizeInOtherWindow } from '../../hooks/useUpdateOnResizeInOtherWindow';
import { getParticipantInitials } from '../../utils/getParticipantInitials';
import { trimMessage } from '../../utils/trim-message';
import { EmojiPicker } from '../EmojiPicker/EmojiPicker';
import {
    EMOJI_MART_DEFAULT_EMOJI_BUTTON_SIZE,
    EMOJI_PER_LINE,
    getEmojiButtonSize,
} from '../EmojiPicker/getEmojiButtonSize';
import type { MentionInputHandle } from '../MentionInput/MentionInput';
import { MentionInput } from '../MentionInput/MentionInput';
import { ComposerAttachment, ComposerAttachmentError } from './ComposerAttachment';
import { useMobileEmojiPickerStyle } from './useMobileEmojiPickerPosition';

import './ChatMessage.scss';

// Avatar shown next to the thread reply field. Kept as a dedicated component so the default
// composer never subscribes to participant state it doesn't render.
const LocalParticipantAvatar = () => {
    const localParticipantIdentity = useMeetSelector(selectLocalParticipantIdentity);
    const participantName = useMeetSelector((state) => selectParticipantName(state, localParticipantIdentity));
    const { participantColors } = useParticipantDisplayColors(localParticipantIdentity);

    return (
        <div
            className={clsx(
                participantColors.backgroundColor,
                participantColors.profileTextColor,
                'color-invert rounded-full flex items-center justify-center shrink-0 text-sm w-custom h-custom'
            )}
            style={{ '--w-custom': '2rem', '--h-custom': '2rem' }}
        >
            <div>{getParticipantInitials(participantName)}</div>
        </div>
    );
};

type ChatMessageVariant = 'default' | 'thread';

interface ChatMessageProps {
    onMessageSend: (message: string, attachment?: MeetChatAttachment) => Promise<boolean>;
    /**
     * 'default' renders the full-width chat composer (with persisted draft).
     * 'thread' renders a compact reply field meant to be nested inside a thread.
     */
    variant?: ChatMessageVariant;
    autoFocus?: boolean;
    placeholder?: string;
    /**
     * Id of the thread root message whose reply draft this field is bound to. When provided (thread
     * variant), the draft is persisted on the root message and cleared once the reply is sent.
     */
    rootMessageId?: string;
    showThreadCloseButton?: boolean;
    onThreadClose?: () => void;
}

// Per-variant sizing of the composer (in rem) and the action buttons.
const VARIANT_CONFIG: Record<ChatMessageVariant, { minHeight: number; maxHeight: number; buttonSize: string }> = {
    default: { minHeight: 2.25, maxHeight: 6, buttonSize: '2.25rem' },
    thread: { minHeight: 1.5, maxHeight: 5, buttonSize: '2.25rem' },
};

const CHAT_MESSAGE_COUNTER_THRESHOLD = CHAT_MESSAGE_MAX_LENGTH * 0.9;

const EMOJI_PICKER_OFFSET = 8;
const EMOJI_PICKER_VIEWPORT_MARGIN = 8;

// The live region stays mounted while the count is hidden: content that arrives together with its
// region is not announced, so it has to already exist by the time the count first appears.
const CharacterCount = ({ length }: { length: number }) => (
    <span
        className={clsx('text-sm', length >= CHAT_MESSAGE_MAX_LENGTH ? 'color-danger' : 'color-warning')}
        aria-live="polite"
    >
        {length >= CHAT_MESSAGE_COUNTER_THRESHOLD ? getCharacterCountText(length, CHAT_MESSAGE_MAX_LENGTH) : null}
    </span>
);

export const ChatMessage = ({
    onMessageSend,
    variant = 'default',
    autoFocus,
    placeholder,
    rootMessageId,
    showThreadCloseButton = false,
    onThreadClose,
}: ChatMessageProps) => {
    const isThread = variant === 'thread';
    const { minHeight, maxHeight, buttonSize } = VARIANT_CONFIG[variant];

    // The thread reply field focuses itself on demand, the main composer always focuses on mount.
    const resolvedAutoFocus = autoFocus ?? !isThread;

    const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);

    const emojiPickerId = useId();

    const [chatMessageLoading, withChatMessageLoading] = useLoading();

    const composerRef = useRef<MentionInputHandle | null>(null);
    const emojiAnchorRef = useRef<HTMLButtonElement>(null);
    const emojiPopperRef = useRef<HTMLDivElement>(null);
    const [emojiPopperElement, setEmojiPopperElement] = useState<HTMLDivElement | null>(null);
    const pictureInPictureDocument = usePictureInPictureDocument();

    const [composerRowEl, setComposerRowEl] = useState<HTMLDivElement | null>(null);

    const dispatch = useMeetDispatch();
    const { createNotification } = useNotifications();

    const isGuest = useMeetSelector(selectIsGuest);
    const isNewChatHandling = useFlag('MeetNewChatHandling');
    const isChatFileSharingEnabled = useFlag('MeetChatFileSharing');
    const isPictureInPicture = !!pictureInPictureDocument;
    const isFileSharingOffered = isNewChatHandling && isChatFileSharingEnabled;
    const canAttach = isFileSharingOffered && !isGuest && !!getDrive();
    const canAttachNewFile = canAttach && !isPictureInPicture;
    const attachmentUpload = useChatAttachmentUpload(isThread ? `thread:${rootMessageId}` : 'main');
    const attachmentState = attachmentUpload.state;
    const announce = useAnnounce();
    const attachedFile =
        canAttach &&
        (attachmentState.status === 'uploading' ||
            attachmentState.status === 'uploaded' ||
            attachmentState.status === 'failed')
            ? attachmentState
            : undefined;
    const attachmentToSend = attachedFile?.status === 'uploaded' ? attachedFile.attachment : undefined;
    const isAttachmentPending = attachedFile?.status === 'uploading' || attachedFile?.status === 'failed';
    const uploadError = attachedFile?.status === 'failed' ? attachedFile.error : undefined;
    const isAttachmentTooBig = canAttach && attachmentState.status === 'rejected';
    const fileInputRef = useRef<HTMLInputElement>(null);
    const guestAttachHintId = useId();

    const isMobileDevice = isMobile();

    const emojiButtonSize = useMemo(
        () =>
            emojiPickerOpen && emojiAnchorRef.current
                ? getEmojiButtonSize(emojiAnchorRef.current, EMOJI_MART_DEFAULT_EMOJI_BUTTON_SIZE)
                : EMOJI_MART_DEFAULT_EMOJI_BUTTON_SIZE,
        [emojiPickerOpen]
    );

    const {
        floating: desktopEmojiPopperFloating,
        position: desktopEmojiPopperPosition,
        update: updateDesktopEmojiPopper,
    } = usePopper({
        reference: {
            mode: 'element',
            value: emojiAnchorRef.current,
        },
        isOpen: emojiPickerOpen && !isMobileDevice,
        originalPlacement: 'top-end',
        availablePlacements: ['top-end', 'top', 'bottom-end', 'bottom'],
        offset: EMOJI_PICKER_OFFSET,
    });

    useUpdateOnResizeInOtherWindow({ floatingElement: emojiPopperElement, update: updateDesktopEmojiPopper });

    const mobileEmojiPopperStyle = useMobileEmojiPickerStyle(
        emojiAnchorRef,
        emojiPopperRef,
        emojiPickerOpen && isMobileDevice,
        EMOJI_PICKER_OFFSET,
        EMOJI_PICKER_VIEWPORT_MARGIN
    );

    // The picker is portaled outside the side bar, so it needs its own trap to keep Tab inside it while open.
    const emojiFocusTrapProps = useFocusTrap({
        rootRef: emojiPopperRef,
        active: emojiPickerOpen,
        enableInitialFocus: false,
        ownerDocument: pictureInPictureDocument,
    });

    const setEmojiPopperRef = useCombinedRefs<HTMLDivElement>(
        emojiPopperRef,
        desktopEmojiPopperFloating,
        setEmojiPopperElement
    );

    // Thread replies persist their draft on the root message; the main composer uses the shared draft.
    const persistThreadDraft = isThread && rootMessageId !== undefined;
    const defaultDraftMessage = useMeetSelector(selectDraftMessage);
    const threadDraftMessage = useMeetSelector((state) =>
        persistThreadDraft ? selectChatThreadReplyDraft(state, rootMessageId) : ''
    );
    const [initialDraft] = useState(() => (isThread ? threadDraftMessage : defaultDraftMessage));

    const [message, setMessage] = useState(initialDraft);
    const currentMessage = useRef(message);

    const trimmedMessageLength = trimMessage(message).length;

    const handleComposerChange = useStableCallback((value: string) => {
        if (value !== currentMessage.current) {
            attachmentUpload.dismissTooBig();
        }

        setMessage(value);
        currentMessage.current = value;

        if (persistThreadDraft) {
            dispatch(setChatThreadReplyDraft({ messageId: rootMessageId, draft: value }));
        }
    });

    const handleMentionTooLong = useStableCallback(() => {
        createNotification({
            key: 'chat-mention-too-long',
            type: 'error',
            text: c('Error').t`Character limit reached. Remove some text to add a mention.`,
        });
    });

    useLayoutEffect(() => {
        if (isThread) {
            return;
        }

        return () => {
            // Preserve last message when component is unmounted
            dispatch(setDraftMessage(currentMessage.current));
        };
    }, [dispatch, isThread]);

    const canSend = (text: string) => !isAttachmentPending && (!!trimMessage(text) || !!attachmentToSend);

    const handleChatMessageSubmit = useStableCallback(async () => {
        const messageToSend = currentMessage.current;
        const attachment = attachmentToSend && attachmentUpload.startSending();
        composerRef.current?.setValue('');

        const result = await onMessageSend(messageToSend, attachment);

        if (attachment) {
            attachmentUpload.finishSending(result);
        }

        if (result && splitMessageIntoMentionSegments(messageToSend).some(({ type }) => type === 'mention')) {
            sendMeetActionsEvent(TelemetryMeetActionsEvents.chat_mention_used);
        }

        if (!result && currentMessage.current === '') {
            composerRef.current?.setValue(messageToSend);
        }

        return result;
    });

    const handleSubmit = useStableCallback(() => {
        if (chatMessageLoading || !canSend(currentMessage.current)) {
            return;
        }

        void withChatMessageLoading(handleChatMessageSubmit).then((result) => {
            if (result) {
                composerRef.current?.focus();
            }
        });
    });

    const handleEmojiSelect = useStableCallback((text: string) => {
        if (currentMessage.current.length + text.length > CHAT_MESSAGE_MAX_LENGTH) {
            createNotification({
                key: 'chat-emoji-too-long',
                type: 'error',
                text: c('Error').t`Character limit reached. Remove some text to add an emoji.`,
            });
        } else {
            composerRef.current?.insertText(text);
        }

        // The picker's focus trap would take focus back while it is mounted, so it unmounts before the field is focused.
        flushSync(() => setEmojiPickerOpen(false));
        composerRef.current?.focus();
    });

    const attachFile = (file: File) => {
        if (attachmentUpload.attach(file)) {
            announce(c('Accessibility announcement').t`${file.name} attached`);
            composerRef.current?.focus();
        }
    };

    const handleAttachmentRemove = () => {
        attachmentUpload.remove();
        composerRef.current?.focus();
    };

    const handleAttachmentRetry = () => {
        attachmentUpload.retry();
        composerRef.current?.focus();
    };

    const handleFileInputChange = (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        // Cleared so picking the same file again after removing it still fires a change.
        event.target.value = '';

        if (file) {
            attachFile(file);
        }
    };

    const attachDataTransferFile = (event: SyntheticEvent, files: FileList) => {
        const file = files[0];

        if (canAttachNewFile && file) {
            event.preventDefault();
            attachFile(file);
        }
    };

    const handleComposerDragOver = (event: DragEvent<HTMLDivElement>) => {
        if (canAttachNewFile && event.dataTransfer.types.includes('Files')) {
            event.preventDefault();
        }
    };

    const composerRowAttachmentProps = {
        onPaste: (event: ClipboardEvent<HTMLDivElement>) => attachDataTransferFile(event, event.clipboardData.files),
        onDragOver: handleComposerDragOver,
        onDrop: (event: DragEvent<HTMLDivElement>) => attachDataTransferFile(event, event.dataTransfer.files),
    };

    useEffect(() => {
        if (!emojiPickerOpen) {
            return;
        }

        const handleClickOutside = ({ target }: MouseEvent) => {
            const node = target as Node | null;
            if (!node || emojiPopperRef.current?.contains(node) || emojiAnchorRef.current?.contains(node)) {
                return;
            }
            setEmojiPickerOpen(false);
        };

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.stopPropagation();
                setEmojiPickerOpen(false);
                emojiAnchorRef.current?.focus();
            }
        };

        const ownerDocument = emojiAnchorRef.current?.ownerDocument ?? document;

        // Defer so the opening click doesn't immediately close the picker.
        const timeoutId = window.setTimeout(() => {
            ownerDocument.addEventListener('click', handleClickOutside, { capture: true });
        }, 0);

        ownerDocument.addEventListener('keydown', handleKeyDown, { capture: true });

        return () => {
            window.clearTimeout(timeoutId);
            ownerDocument.removeEventListener('click', handleClickOutside, { capture: true });
            ownerDocument.removeEventListener('keydown', handleKeyDown, { capture: true });
        };
    }, [emojiPickerOpen]);

    const isStacked = !isThread && !!attachedFile;

    const getDefaultPlaceholder = () => {
        if (attachedFile) {
            return c('Placeholder').t`Add a caption...`;
        }

        return isThread ? c('Placeholder').t`Reply...` : c('Placeholder').t`Type an encrypted message...`;
    };

    const composer = (
        <MentionInput
            handleRef={composerRef}
            initialValue={initialDraft}
            onChange={handleComposerChange}
            onSubmit={handleSubmit}
            maxLength={CHAT_MESSAGE_MAX_LENGTH}
            onMentionTooLong={handleMentionTooLong}
            placeholder={placeholder ?? getDefaultPlaceholder()}
            ariaLabel={isThread ? c('Label').t`Reply` : c('Label').t`Message`}
            className={clsx('chat-message-composer min-w-0', isStacked ? 'w-full' : 'my-auto flex-1')}
            minHeight={minHeight}
            maxHeight={maxHeight}
            autoFocus={resolvedAutoFocus}
            suggestionAnchorEl={composerRowEl}
        />
    );

    const emojiButton = (
        <Button
            ref={emojiAnchorRef}
            className={clsx(
                'emoji-picker-button rounded-full w-custom h-custom p-0 flex items-center justify-center color-weak shrink-0 border'
            )}
            onClick={() => setEmojiPickerOpen((open) => !open)}
            style={{
                '--w-custom': buttonSize,
                '--h-custom': buttonSize,
            }}
            aria-label={c('Action').t`Insert emoji`}
            aria-haspopup="dialog"
            aria-expanded={emojiPickerOpen}
            aria-controls={emojiPickerOpen ? emojiPickerId : undefined}
        >
            <IcEmoji size={isThread ? 4 : 5} className="block ml-px" />
        </Button>
    );

    const attachButtonClassName =
        'emoji-picker-button rounded-full w-custom h-custom p-0 flex items-center justify-center color-weak shrink-0 border';
    const attachButtonStyle = { '--w-custom': buttonSize, '--h-custom': buttonSize };
    const attachIcon = <IcPaperClip size={isThread ? 4 : 5} className="block" />;

    const guestAttachHint = c('Info').t`Sign in and rejoin the call to share files`;

    const getAttachButton = () => {
        if (canAttachNewFile) {
            return (
                <>
                    <Button
                        className={attachButtonClassName}
                        style={attachButtonStyle}
                        onClick={() => fileInputRef.current?.click()}
                        aria-label={c('Action').t`Attach a file`}
                        disabled={
                            attachmentState.status === 'uploading' ||
                            attachmentState.status === 'uploaded' ||
                            attachmentState.status === 'sending'
                        }
                    >
                        {attachIcon}
                    </Button>
                    <input
                        ref={fileInputRef}
                        type="file"
                        hidden
                        data-testid="chat-attachment-input"
                        onChange={handleFileInputChange}
                    />
                </>
            );
        }

        if (isFileSharingOffered && isGuest && !isPictureInPicture) {
            // aria-disabled instead of disabled keeps the button focusable, so the tooltip shows on focus too.
            return (
                <>
                    <Tooltip
                        title={guestAttachHint}
                        tooltipClassName="meet-tooltip"
                        originalPlacement="top"
                        describeChild={false}
                    >
                        <Button
                            className={clsx(attachButtonClassName, 'opacity-50')}
                            style={attachButtonStyle}
                            aria-label={c('Action').t`Attach a file`}
                            aria-disabled="true"
                            aria-describedby={guestAttachHintId}
                        >
                            {attachIcon}
                        </Button>
                    </Tooltip>
                    <span id={guestAttachHintId} hidden>
                        {guestAttachHint}
                    </span>
                </>
            );
        }

        return null;
    };

    const attachButton = getAttachButton();

    const attachmentPreview = attachedFile && (
        <ComposerAttachment state={attachedFile} onRemove={handleAttachmentRemove} />
    );

    const uploadErrorLine = uploadError && (
        <ComposerAttachmentError error={uploadError} onRetry={handleAttachmentRetry} />
    );

    const sendButton = (
        <Button
            className="send-message-button rounded-full border-none w-custom h-custom p-0 flex items-center justify-center color-norm shrink-0"
            onClick={() => withChatMessageLoading(handleChatMessageSubmit)}
            style={{
                '--w-custom': buttonSize,
                '--h-custom': buttonSize,
            }}
            aria-label={isThread ? c('Action').t`Send reply` : c('Action').t`Send an encrypted message`}
            aria-busy={chatMessageLoading}
            disabled={!canSend(message)}
        >
            {chatMessageLoading ? (
                <CircleLoader aria-hidden="true" style={{ fontSize: '1rem' }} />
            ) : (
                <IcMeetSend size={isThread ? 4 : 5} className="ml-0.5 color-norm" />
            )}
        </Button>
    );

    const emojiPickerPopper = (
        // eslint-disable-next-line jsx-a11y/prefer-tag-over-role
        <Popper
            id={emojiPickerId}
            className="fixed w-fit-content h-fit-content z-up"
            divRef={setEmojiPopperRef}
            isOpen={emojiPickerOpen}
            ownerDocument={pictureInPictureDocument}
            style={isMobileDevice ? mobileEmojiPopperStyle : desktopEmojiPopperPosition}
            role="dialog"
            aria-label={c('Label').t`Emoji picker`}
            {...emojiFocusTrapProps}
        >
            <EmojiPicker
                autoFocus={true}
                onEmojiSelect={handleEmojiSelect}
                set="native"
                skinTonePosition="none"
                previewPosition="none"
                perLine={EMOJI_PER_LINE}
                emojiButtonSize={emojiButtonSize}
            />
        </Popper>
    );

    if (isThread) {
        return (
            <div
                className={clsx(
                    'chat-message-field chat-message-field--thread relative flex flex-nowrap items-center w-full',
                    showThreadCloseButton && onThreadClose && 'pt-6'
                )}
            >
                {showThreadCloseButton && onThreadClose && (
                    <Button
                        className="chat-message-thread-close-button absolute rounded-full flex items-center justify-center color-weak p-0 w-custom h-custom z-up"
                        shape="ghost"
                        onClick={onThreadClose}
                        aria-label={c('Action').t`Close reply composer`}
                        style={{
                            '--w-custom': '1.5rem',
                            '--h-custom': '1.5rem',
                        }}
                    >
                        <IcCross size={4} />
                    </Button>
                )}
                <div className="flex flex-column gap-1 flex-1 min-w-0">
                    {isAttachmentTooBig && <ComposerAttachmentError error="tooBig" />}
                    {attachmentPreview}
                    {uploadErrorLine}
                    <div
                        ref={setComposerRowEl}
                        className="chat-message-thread-pill flex flex-nowrap items-center gap-2 min-w-0 rounded-full pl-2 pr-1"
                        {...composerRowAttachmentProps}
                    >
                        <LocalParticipantAvatar />
                        {composer}
                        <div className="flex flex-nowrap items-center gap-1 shrink-0">
                            {attachButton}
                            {emojiButton}
                            {sendButton}
                        </div>
                    </div>
                    <CharacterCount length={trimmedMessageLength} />
                </div>

                {emojiPickerPopper}
            </div>
        );
    }

    return (
        <div className="chat-message-field w-full relative pl-4 pr-2">
            <div
                className="w-custom border-top border-top-strong absolute top-0 left-custom"
                style={{ '--left-custom': '0', '--w-custom': isPictureInPicture ? '100%' : 'calc(100% + 2rem)' }}
            />
            <div className="flex flex-column gap-1 w-full px-1 pt-4">
                {isAttachmentTooBig && <ComposerAttachmentError error="tooBig" className="mb-1" />}
                <div
                    ref={setComposerRowEl}
                    className={clsx('flex flex-nowrap w-full', isStacked ? 'flex-column gap-2' : 'items-start gap-4')}
                    {...composerRowAttachmentProps}
                >
                    {composer}
                    {attachmentPreview}
                    {uploadErrorLine}
                    <div
                        className={clsx('flex flex-nowrap items-start gap-1 shrink-0', isStacked ? 'self-end' : 'ml-1')}
                    >
                        {attachButton}
                        {emojiButton}
                        {sendButton}
                    </div>
                </div>
                <CharacterCount length={trimmedMessageLength} />
            </div>
            {emojiPickerPopper}
        </div>
    );
};
