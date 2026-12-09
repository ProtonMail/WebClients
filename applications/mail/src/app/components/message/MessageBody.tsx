import type { RefObject } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';

import { useLinkHandler } from '@proton/components/hooks/useLinkHandler';
import { useOnMailTo } from '@proton/mail-composer/containers/ComposeProvider';
import { locateBlockquote } from '@proton/mail-message/helpers/message/messageBlockquote';
import { isMessageContentEmpty } from '@proton/mail-message/helpers/message/messageContent';
import type { MessageState } from '@proton/mail-message/store/messages/messagesTypes';
import MessageBodyIframe from '@proton/mail-renderer/components/MessageBodyIframe';
import { getPlainTextToRender } from '@proton/mail-renderer/helpers/transforms/transforms';
import { useMailSettings } from '@proton/mail/store/mailSettings/hooks';
import { scrollIntoView } from '@proton/shared/lib/helpers/dom';
import { isAutoFlaggedPhishing, isDraft, isPlainText, isSuspicious } from '@proton/shared/lib/mail/messages';
import { useTheme } from '@proton/theme/ThemeProvider';
import clsx from '@proton/utils/clsx';

import { useEncryptedSearchContext } from '../../containers/EncryptedSearchProvider';
import { useMailboxContainerContext } from '../../containers/mailbox/MailboxContainerProvider';
import MessageBodyPlaceholder from './MessageBodyPlaceholder';
import MessageBodyPrint from './MessageBodyPrint';
import useMessageImagesLoadError from './hooks/useMessageImagesLoadError';

import iframeCSSStyles from '@proton/mail-renderer/helpers/MessageIframe.raw.scss';

interface Props {
    labelID: string;
    messageLoaded: boolean;
    bodyLoaded: boolean;
    sourceMode: boolean;
    message: MessageState;
    originalMessageMode: boolean;
    toggleOriginalMessage?: () => void;
    /**
     * Needed for print message
     * true: don't show button, show full content
     * false: (default) show button and collapse blockquote (if one founded)
     */
    forceBlockquote?: boolean;
    onMessageReady?: () => void;
    isPrint?: boolean;
    onIframeReady?: (iframeRef: RefObject<HTMLIFrameElement | null>) => void;
    onFocusIframe?: () => void;
}

const MessageBody = ({
    messageLoaded,
    bodyLoaded,
    sourceMode: inputSourceMode,
    message,
    forceBlockquote = false,
    originalMessageMode,
    toggleOriginalMessage,
    onMessageReady,
    isPrint = false,
    labelID,
    onIframeReady,
    onFocusIframe,
}: Props) => {
    const [isIframeContentSet, setIsIframeContentSet] = useState(false);
    const bodyRef = useRef<HTMLDivElement>(null);
    const iframeRef = useRef<HTMLIFrameElement>(null);
    const iframeRootDivRef = useRef<HTMLDivElement>(undefined);
    const theme = useTheme();
    const { highlightString, shouldHighlight } = useEncryptedSearchContext();
    const onMailTo = useOnMailTo();
    const [mailSettings] = useMailSettings();
    const highlightBody = shouldHighlight();
    const plain = isPlainText(message.data);
    const handleMessageImageLoadError = useMessageImagesLoadError({
        localID: message.localID,
        useProxy: !!mailSettings.ImageProxy,
    });
    const draft = isDraft(message.data);
    const [content, blockquote, afterBlockquote] = useMemo(
        () =>
            plain
                ? ([getPlainTextToRender(message.messageDocument?.plainText, draft), '', ''] as [
                      string,
                      string,
                      string,
                  ])
                : locateBlockquote(message.messageDocument?.document),
        // eslint-disable-next-line react-hooks/exhaustive-deps -- autofix-eslint-6B18F7
        [message.messageDocument?.document?.innerHTML, message.messageDocument?.plainText, plain, draft]
    );

    const isContentEmpty = useMemo(() => isMessageContentEmpty(content, plain), [content, plain]);

    const encryptedMode = messageLoaded && !!message.errors?.decryption?.length;
    const sourceMode = !encryptedMode && inputSourceMode;
    const decryptingMode = !encryptedMode && !sourceMode && !bodyLoaded && messageLoaded;
    const loadingMode = !messageLoaded;
    const contentMode = !encryptedMode && !sourceMode && bodyLoaded;
    const contentModeShow = contentMode && isIframeContentSet;
    const placeholderMode = (loadingMode || decryptingMode || !contentModeShow) && !sourceMode;
    const isBlockquote = blockquote !== '';
    const showButton = !forceBlockquote && isBlockquote && !isContentEmpty;
    const showBlockquote = forceBlockquote || originalMessageMode || isContentEmpty;
    const messageID = message.data?.ID;
    const highlightedContent = useMemo(
        () =>
            !!content && highlightBody && messageID
                ? highlightString({ id: messageID, field: 'body' }, content, true)
                : content,
        // eslint-disable-next-line react-hooks/exhaustive-deps -- autofix-eslint-E4F9FB
        [content, highlightBody]
    );
    const highlightedBlockquote = useMemo(
        () =>
            !!blockquote && highlightBody && messageID
                ? highlightString(
                      { id: messageID, field: 'body' },
                      blockquote,
                      !highlightedContent.includes('data-auto-scroll')
                  )
                : blockquote,
        // eslint-disable-next-line react-hooks/exhaustive-deps -- autofix-eslint-9F9647
        [blockquote, highlightBody]
    );
    const showBlockquoteResults = highlightedBlockquote !== blockquote;

    const { modal: linkModal } = useLinkHandler(iframeRootDivRef, mailSettings, {
        onMailTo,
        startListening: isIframeContentSet && iframeRootDivRef.current !== undefined,
        isOutside: false,
        isPhishingAttempt: isAutoFlaggedPhishing(message.data) || isSuspicious(message.data),
    });
    const { isResizing } = useMailboxContainerContext();

    useEffect(() => {
        if (!loadingMode && !decryptingMode && onMessageReady) {
            setTimeout(onMessageReady);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- autofix-eslint-16DDBD
    }, [loadingMode, decryptingMode, message.data?.ID]);

    const handleContentLoaded = (iframeRootDivElement: HTMLDivElement) => {
        setIsIframeContentSet(true);
        iframeRootDivRef.current = iframeRootDivElement;
    };

    useEffect(() => {
        if (contentModeShow && !!content && highlightBody) {
            const el = iframeRef.current?.contentDocument?.querySelector('[data-auto-scroll]') as HTMLElement;
            scrollIntoView(el, { block: 'center', behavior: 'smooth' });
        }
    }, [contentModeShow, content, highlightBody]);

    return (
        <div
            ref={bodyRef}
            className={clsx([
                'message-content relative bg-norm color-norm overflow-hidden',
                plain && 'plain',
                isPrint && 'message-content-print',
                isPrint || !isIframeContentSet ? '' : 'p-0 md:py-4 px-5',
                !placeholderMode && theme.information.dark && !plain && !sourceMode && 'dark-style', // Required for the iframe margin reserved for the horizontal scroll
            ])}
            data-testid="message-content:body"
        >
            {encryptedMode && <pre className="m-0 p-4">{message.data?.Body}</pre>}
            {sourceMode && <pre className="m-0 p-4">{message.decryption?.decryptedBody}</pre>}
            {placeholderMode && !encryptedMode && <MessageBodyPlaceholder margin="normal" />}
            {contentMode && (
                <div
                    className={clsx([
                        'message-iframe',
                        !contentModeShow && 'message-iframe--hidden',
                        !isPrint && isIframeContentSet && 'p-0',
                    ])}
                >
                    <MessageBodyIframe
                        iframeRef={iframeRef}
                        content={highlightedContent}
                        blockquoteContent={highlightedBlockquote}
                        afterBlockquoteContent={afterBlockquote}
                        showBlockquoteToggle={showButton}
                        showBlockquote={showBlockquote || showBlockquoteResults}
                        onBlockquoteToggle={toggleOriginalMessage}
                        onContentLoaded={handleContentLoaded}
                        isPlainText={plain}
                        isPrint={isPrint}
                        className={isResizing ? 'pointer-events-none' : undefined}
                        message={message}
                        onReady={onIframeReady}
                        onFocus={onFocusIframe}
                        onMessageImageLoadError={handleMessageImageLoadError}
                        theme={theme}
                        iframeCSSStyles={iframeCSSStyles}
                    />
                    <MessageBodyPrint isPrint={isPrint} iframeRef={iframeRef} message={message} labelID={labelID} />
                    {linkModal}
                </div>
            )}
        </div>
    );
};

export default MessageBody;
