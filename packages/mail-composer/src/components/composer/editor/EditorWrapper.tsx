import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import type { GetContentMode, InsertOption } from 'roosterjs-editor-types';
import { ContentPosition } from 'roosterjs-editor-types';

import { useHandler } from '@proton/hooks/useHandler';
import useIsMounted from '@proton/hooks/useIsMounted';
import { locateBlockquote } from '@proton/mail-message/helpers/message/messageBlockquote';
import { getContent } from '@proton/mail-message/helpers/message/messageContent';
import {
    createBlob,
    findCIDsInContent,
    readContentIDandLocation,
    removeEmbeddedHTML,
} from '@proton/mail-message/helpers/message/messageEmbeddeds';
import { getEmbeddedImages } from '@proton/mail-message/helpers/message/messageImages';
import type { DecryptedAttachment } from '@proton/mail-message/store/attachments/attachmentsTypes';
import type { MessageState } from '@proton/mail-message/store/messages/messagesTypes';
import { sanitizeComposerBlockquoteHtml } from '@proton/sanitize/purify';
import { parseStringToDOM } from '@proton/shared/lib/helpers/dom';
import type { MailSettings } from '@proton/shared/lib/interfaces/MailSettings';
import type { UserSettings } from '@proton/shared/lib/interfaces/UserSettings';
import type { Attachment } from '@proton/shared/lib/interfaces/mail/Message';
import { ATTACHMENT_DISPOSITION } from '@proton/shared/lib/mail/constants';
import { DIRECTION } from '@proton/shared/lib/mail/mailSettings';
import { isPlainText as testIsPlainText } from '@proton/shared/lib/mail/messages';
import clsx from '@proton/utils/clsx';
import diff from '@proton/utils/diff';

import type { AddAttachmentsParams } from '../../../attachments/uploadTypes';
import type { ComposerStoreState } from '../../../store/hooks';
import Editor from '../../editor/Editor';
import type { EditorProps } from '../../editor/Editor';
import { useToolbar } from '../../editor/hooks/useToolbar';
import type { EditorActions, EditorMetadata } from '../../editor/interface';
import type { MessageChange } from '../Composer';
import {
    getAttachedCIDs,
    getInlineImagesToRestore,
    getRemovedInlineImageData,
    isPastedImageAvailable,
} from './editorWrapperHelpers';

export interface ExternalEditorActions extends Pick<
    EditorActions,
    'getSelectionContent' | 'setSelectionContent' | 'getContent'
> {
    setContent: (message: MessageState) => void;
    focus: () => void;
    insertEmbedded: (attachment: Attachment, data: string | Uint8Array<ArrayBuffer>) => void;
    removeEmbedded: (attachment: Attachment) => void;
    /** Is editor unmounted */
    isDisposed: () => boolean | undefined;
    showLinkModal: () => void;
    openEmojiPicker: () => void;
    insertContent: (content: string, options?: InsertOption) => void;
}
interface Props extends Pick<EditorProps, 'onMouseUp' | 'onKeyUp' | 'onFocus' | 'toolbarCustomRender'> {
    message: MessageState;
    disabled: boolean;
    onReady: (editorActions: ExternalEditorActions) => void;
    onChange: MessageChange;
    onChangeContent: (content: string, refreshEditor?: boolean, silent?: boolean) => void;
    onAddAttachments: (files: File[]) => void;
    onRemoveAttachment: (attachment: Attachment) => Promise<void>;
    mailSettings?: MailSettings;
    userSettings?: UserSettings;
    editorMetadata: EditorMetadata;
    hasAttachments?: boolean;
    onExpandBlockquotes?: () => void;
    onUploadAttachments?: (data: AddAttachmentsParams) => void;
    getStoreState?: () => ComposerStoreState;
    // Kill switch to prevent the re-upload of inline images on undo
    isInlineImageReuploadDisabled: boolean;
}

const EditorWrapper = ({
    message,
    disabled,
    onReady,
    onChange,
    onMouseUp,
    onKeyUp,
    onChangeContent,
    onAddAttachments,
    onUploadAttachments,
    getStoreState,
    onRemoveAttachment,
    onFocus,
    mailSettings,
    userSettings,
    editorMetadata,
    toolbarCustomRender,
    hasAttachments,
    onExpandBlockquotes,
    isInlineImageReuploadDisabled,
}: Props) => {
    const isMounted = useIsMounted();
    const skipNextInputRef = useRef(false); // Had trouble by using a state here

    // Re-upload of inline images on undo is only possible when the composer exposes
    // onUploadAttachments (not in EO), and can be turned off via kill switch. When disabled,
    // the missed CIDs are ignored and we fall back to the pre-re-upload behaviour.
    const canReuploadInlineImages = !!onUploadAttachments && !isInlineImageReuploadDisabled;

    const [editorReady, setEditorReady] = useState(false);
    const [documentReady, setDocumentReady] = useState(false);
    const [blockquoteSaved, setBlockquoteSaved] = useState<string>();

    /** Mirrors of `blockquoteSaved` and `editorMetadata.blockquoteExpanded` for the handlers.
     *  `useHandler` only picks up a new closure in a passive effect, so right after the initial
     *  `handleSetContent` there is a window where `getContent` still sees no saved blockquote
     *  and an expanded one, and returns the editor content without the blockquote. EOComposer
     *  can export the reply in that window and drop the quoted original. Refs are updated
     *  synchronously, so every handler version reads the current values.
     */
    const blockquoteSavedRef = useRef<string>(undefined);
    const blockquoteExpandedRef = useRef(editorMetadata.blockquoteExpanded);
    useLayoutEffect(() => {
        blockquoteExpandedRef.current = editorMetadata.blockquoteExpanded;
    }, [editorMetadata.blockquoteExpanded]);

    // Keep track of the containing CIDs to detect deletion
    const [cids, setCIDs] = useState<string[]>([]);
    const reuploadingCIDsRef = useRef<Set<string>>(new Set());
    // Inline images removed by this composer, by CID, so that undo can restore them
    const removedInlineImagesRef = useRef<Map<string, DecryptedAttachment>>(new Map());

    const editorActionsRef = useRef<EditorActions>(undefined);
    const handleEditorReady = useCallback((editorActions: EditorActions) => {
        setEditorReady(true);
        editorActionsRef.current = editorActions;
    }, []);

    useEffect(() => {
        return () => {
            editorActionsRef.current = undefined;
        };
    }, []);

    const canRenderEditor = !!message.data?.MIMEType;
    const isPlainText = testIsPlainText(message.data);
    const rightToLeft = message.data?.RightToLeft ? DIRECTION.RIGHT_TO_LEFT : DIRECTION.LEFT_TO_RIGHT;

    // Detect document ready
    useEffect(() => {
        if (isPlainText && message.messageDocument?.plainText !== undefined) {
            setDocumentReady(true);
        }
        if (!isPlainText && message.messageDocument?.document?.innerHTML) {
            setDocumentReady(true);
        }
    }, [isPlainText, message.messageDocument?.plainText, message.messageDocument?.document?.innerHTML]);

    const handleGetContent = useHandler((format?: GetContentMode) => {
        if (!editorActionsRef.current) {
            return '';
        }
        const editorContent = editorActionsRef.current?.getContent(format) || '';
        const savedBlockquote = blockquoteSavedRef.current;

        if (!blockquoteExpandedRef.current && savedBlockquote) {
            return editorContent + savedBlockquote;
        }

        return editorContent;
    });

    // Watch for image deletion
    // Angular/src/app/squire/services/removeInlineWatcher.js
    const checkImageDeletion = useHandler(
        () => {
            // Debounce event can be triggered after composer is closed
            if (!isMounted() || !editorActionsRef.current) {
                return;
            }
            const newCIDs = findCIDsInContent(handleGetContent());
            const removedCIDs = diff(cids, newCIDs);
            const missedCIDs = diff(newCIDs, cids);

            if (removedCIDs.length) {
                let hasDeletedCid = false;
                removedCIDs.forEach((cid) => {
                    const embeddedImages = getEmbeddedImages(message);
                    const attachment = embeddedImages.find((image) => image.cid === cid)?.attachment;
                    if (attachment) {
                        hasDeletedCid = true;

                        if (canReuploadInlineImages && getStoreState) {
                            const data = getRemovedInlineImageData(getStoreState(), message, attachment, cid);
                            if (data) {
                                removedInlineImagesRef.current.set(cid, data);
                            }
                        }

                        void onRemoveAttachment(attachment);
                    }
                });

                // We keep the old behavior of clearing the undo history where re-upload is not available
                // (EO, or when the kill switch disables it)
                if (hasDeletedCid && !canReuploadInlineImages) {
                    editorActionsRef.current?.clearUndoHistory?.();
                }
            }

            // Re-upload inline images removed by this composer that are back in the content (e.g. undo)
            if (canReuploadInlineImages && missedCIDs.length && onUploadAttachments) {
                const imagesToRestore = getInlineImagesToRestore({
                    missedCIDs,
                    attachedCIDs: getAttachedCIDs(message),
                    reuploadingCIDs: reuploadingCIDsRef.current,
                    removedInlineImages: removedInlineImagesRef.current,
                });

                for (const { cid, attachment } of imagesToRestore) {
                    removedInlineImagesRef.current.delete(cid);
                    reuploadingCIDsRef.current.add(cid);
                    const blob = new Blob([attachment.data], { type: attachment.type || 'application/octet-stream' });
                    const file = new File([blob], attachment.filename, { type: attachment.type });

                    // TODO what do we do with the remove image metadata.
                    void Promise.resolve(
                        onUploadAttachments({
                            action: ATTACHMENT_DISPOSITION.INLINE,
                            files: [file],
                            removeImageMetadata: false,
                            cid,
                        })
                    ).finally(() => {
                        reuploadingCIDsRef.current.delete(cid);
                    });
                }
            }

            if (canReuploadInlineImages) {
                const attachedCIDSet = new Set(getAttachedCIDs(message));

                setCIDs(
                    newCIDs.filter(
                        (cid) => cids.includes(cid) || attachedCIDSet.has(cid) || reuploadingCIDsRef.current.has(cid)
                    )
                );
            } else {
                // Re-upload not available (EO or kill switch): unchanged pre-re-upload behaviour.
                setCIDs(newCIDs);
            }
        },
        { debounce: 500 }
    );

    const handleIsPastedImageAllowed = useHandler((image: HTMLImageElement) =>
        isPastedImageAvailable(image, {
            message,
            restorableCIDs: canReuploadInlineImages
                ? new Set([...removedInlineImagesRef.current.keys(), ...reuploadingCIDsRef.current])
                : new Set(),
        })
    );

    const handleSetContent = (message: MessageState) => {
        let content;

        if (isPlainText) {
            content = getContent(message);
        } else {
            const [contentBeforeBlockquote, blockquote] = locateBlockquote(message.messageDocument?.document);
            const sanitizedBlockquote = blockquote ? sanitizeComposerBlockquoteHtml(blockquote) : blockquote;

            if (blockquoteSaved === undefined) {
                // Means it's the first content initialization
                content = contentBeforeBlockquote;
                blockquoteSavedRef.current = sanitizedBlockquote;
                setBlockquoteSaved(sanitizedBlockquote);
                if (editorMetadata.setBlockquoteExpanded) {
                    blockquoteExpandedRef.current = sanitizedBlockquote === '';
                    editorMetadata.setBlockquoteExpanded(sanitizedBlockquote === '');
                }
            } else {
                content = blockquoteExpandedRef.current
                    ? contentBeforeBlockquote + sanitizedBlockquote
                    : contentBeforeBlockquote;
            }
        }

        skipNextInputRef.current = true;
        if (editorActionsRef.current) {
            editorActionsRef.current.setContent(content);
        }

        checkImageDeletion();
    };

    // Editors actions ref to add and remove embedded image
    const handleInsertEmbedded = useCallback((attachment: Attachment, data: string | Uint8Array<ArrayBuffer>) => {
        const { cid } = readContentIDandLocation(attachment);
        const url = createBlob(attachment, data);

        editorActionsRef.current?.insertImage?.(url, {
            'data-embedded-img': `cid:${cid}`,
            ...(attachment.Name ? { alt: attachment.Name } : {}),
        });

        setCIDs([...cids, cid]);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- autofix-eslint-77AEFC
    }, []);

    const handleRemoveEmbedded = useCallback(async (attachment: Attachment) => {
        if (!editorActionsRef.current) {
            return;
        }
        const content = editorActionsRef.current.getContent();
        const contentDocument = parseStringToDOM(content).body;

        // Deleting the image in the editor also removes its attachment, which calls this with the image already gone.
        // Setting the same content again would then add an undo step, which roosterjs 9 does not skip
        if (contentDocument && removeEmbeddedHTML(contentDocument, attachment)) {
            editorActionsRef.current.setContent(contentDocument.innerHTML);
        }
    }, []);

    /**
     * Initialize Rooster (or textarea) content at (and only) startup
     * Set content and RTL behavior
     */
    useEffect(() => {
        if (isPlainText) {
            setEditorReady(false);
        }
        if (documentReady && (isPlainText || editorReady)) {
            handleSetContent(message);

            if (rightToLeft === DIRECTION.RIGHT_TO_LEFT) {
                // The default direction is part of opening the draft, so its content change must not autosave it.
                // Rooster reports the change synchronously, and the flag must not swallow the user's first edit.
                skipNextInputRef.current = true;
                editorActionsRef.current?.setTextDirection?.(DIRECTION.RIGHT_TO_LEFT);
                skipNextInputRef.current = false;
            }

            const isInitialContentSetInEditor = editorReady && !isPlainText;

            // We keep the old behavior of clearing the undo history where re-upload is not available
            // (EO, or when the kill switch disables it)
            if (isInitialContentSetInEditor && !canReuploadInlineImages) {
                editorActionsRef.current?.clearUndoHistory?.();
            }

            const externalActions: ExternalEditorActions = {
                getContent: handleGetContent,
                setContent: handleSetContent,
                focus: () => {
                    editorActionsRef.current?.focus();
                },
                insertEmbedded: handleInsertEmbedded,
                removeEmbedded: handleRemoveEmbedded,
                isDisposed: () => editorActionsRef.current?.isDisposed(),
                showLinkModal: () => editorActionsRef.current?.showModalLink?.(),
                openEmojiPicker: () => editorActionsRef.current?.openEmojiPicker?.(),
                getSelectionContent: () => editorActionsRef.current?.getSelectionContent?.(),
                setSelectionContent: (content) => editorActionsRef.current?.setSelectionContent?.(content),
                insertContent: (content, options) => editorActionsRef.current?.insertContent?.(content, options),
            };
            onReady(externalActions);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- autofix-eslint-72691C
    }, [editorReady, documentReady, isPlainText]);

    // Once the editor initialized, we do an initial change to align the model with the editor
    useEffect(() => {
        if (documentReady && (isPlainText || (editorReady && blockquoteSaved !== undefined))) {
            onChangeContent(handleGetContent(), false, true);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- autofix-eslint-A5C052
    }, [documentReady, isPlainText, editorReady, blockquoteSaved !== undefined]);

    // Handle input considering blockquote
    const onChangeContentCallback = useHandler((content: string) => {
        // Rooster (but not plaintext) triggers an onContentChange event when the initial content is inserted
        if (!isPlainText) {
            if (skipNextInputRef.current) {
                skipNextInputRef.current = false;
                return;
            }

            checkImageDeletion();
        }

        const savedBlockquote = blockquoteSavedRef.current;
        const nextContent =
            blockquoteExpandedRef.current || !savedBlockquote ? content : `${content}${savedBlockquote}`;

        onChangeContent(nextContent);
    });

    const handleChangeMetadata = useCallback(
        (change: Partial<EditorMetadata>) => {
            if (change.rightToLeft !== undefined) {
                onChange({ data: { RightToLeft: change.rightToLeft } });
            }
        },
        // eslint-disable-next-line react-hooks/exhaustive-deps -- autofix-eslint-944D0C
        [onChange, message]
    );

    const handleBlockquoteToggleClick = useCallback(() => {
        if (editorMetadata.setBlockquoteExpanded) {
            blockquoteExpandedRef.current = true;
            editorMetadata.setBlockquoteExpanded(true);
        }

        skipNextInputRef.current = true;
        if (editorActionsRef.current && blockquoteSaved) {
            editorActionsRef.current.insertContent(blockquoteSaved, {
                // After the signature, not in its last block: roosterjs 9 empties that block, which then takes the quote
                position: ContentPosition.DomEnd,
                updateCursor: false,
            });
        }

        onExpandBlockquotes?.();
        // eslint-disable-next-line react-hooks/exhaustive-deps -- autofix-eslint-863A3F
    }, [blockquoteSaved]);

    useEffect(() => {
        // Warning: disabled is not in useEffects deps and should not be
        if (!disabled) {
            editorActionsRef.current?.focus();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- autofix-eslint-63B1A1
    }, [editorMetadata.blockquoteExpanded, blockquoteSaved, isPlainText]);

    const { openEmojiPickerRef, toolbarConfig, setToolbarConfig, modalLink, modalImage, modalDefaultFont } = useToolbar(
        { onAddAttachments, onChangeMetadata: handleChangeMetadata }
    );

    return canRenderEditor ? (
        <Editor
            editorToolbarClassname={clsx(['mx-6', !hasAttachments && 'mb-4'])}
            editorClassname="px-6"
            metadata={editorMetadata}
            disabled={disabled}
            onChange={onChangeContentCallback}
            onFocus={onFocus}
            onMouseUp={onMouseUp}
            onKeyUp={onKeyUp}
            showBlockquoteToggle={!editorMetadata.blockquoteExpanded}
            onBlockquoteToggleClick={handleBlockquoteToggleClick}
            onReady={handleEditorReady}
            mailSettings={mailSettings}
            onAddAttachments={onAddAttachments}
            isPastedImageAllowed={handleIsPastedImageAllowed}
            isPlainText={isPlainText}
            openEmojiPickerRef={openEmojiPickerRef}
            toolbarConfig={toolbarConfig}
            setToolbarConfig={setToolbarConfig}
            modalLink={modalLink}
            modalImage={modalImage}
            modalDefaultFont={modalDefaultFont}
            userSettings={userSettings}
            toolbarCustomRender={toolbarCustomRender}
        />
    ) : null;
};

export default memo(EditorWrapper);
