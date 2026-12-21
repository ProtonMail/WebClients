import type { CSSProperties, FocusEvent, ReactNode, RefObject } from 'react';
import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import { Portal } from '@proton/atoms/Portal/Portal';
import { useAnnounce } from '@proton/components/components/liveAnnouncer/useAnnounce';
import { IcArrowDownLine } from '@proton/icons/icons/IcArrowDownLine';
import { IcFile } from '@proton/icons/icons/IcFile';
import { IcPlay } from '@proton/icons/icons/IcPlay';
import type { ReportMeetError } from '@proton/meet/hooks/useMeetErrorReporting';
import { useMeetErrorReporting } from '@proton/meet/hooks/useMeetErrorReporting';
import { useMeetSelector } from '@proton/meet/store/hooks';
import { selectIsGuest } from '@proton/meet/store/slices/userSlice';
import downloadFile from '@proton/shared/lib/helpers/downloadFile';
import { splitExtension } from '@proton/shared/lib/helpers/file';
import humanSize from '@proton/shared/lib/helpers/humanSize';
import clsx from '@proton/utils/clsx';

import { CHAT_ATTACHMENT_MAX_SIZE } from '../../constants';
import { usePictureInPictureDocument } from '../../contexts/PictureInPictureDocumentContext';
import type { ChatAttachmentState } from '../../utils/chatAttachments/attachmentStore';
import {
    downloadAttachment,
    getAttachmentSnapshot,
    openAttachment,
    pinAttachmentDownload,
    releaseAttachmentDownload,
    retryAttachment,
    subscribeToAttachments,
} from '../../utils/chatAttachments/attachmentStore';
import { sanitizeFileName } from '../../utils/media/sanitizeFileName';
import { getInlineKind } from '../../utils/media/sniffMediaType';

// Loaded on the first preview: it bundles the PDF, spreadsheet and 3D viewers.
const FilePreview = lazy(() => import(/* webpackChunkName: "file-preview" */ '@proton/file-preview/FilePreview'));

type ReadyAttachment = Extract<ChatAttachmentState, { status: 'ready' }>;

const CARD_CLASS_NAME =
    'chat-attachment flex flex-nowrap items-center mt-2 p-3 rounded-xl border border-weak max-w-full';
const MEDIA_RADIUS_STYLE = { borderRadius: '1.25rem' };
const MEDIA_CLASS_NAME = 'block max-w-full max-h-custom';
const MEDIA_STYLE = { ...MEDIA_RADIUS_STYLE, '--max-h-custom': '11.25rem' };
const ICON_BUTTON_CLASS_NAME = 'rounded-full w-custom h-custom p-0 flex items-center justify-center shrink-0';
const ICON_BUTTON_STYLE = { '--w-custom': '2rem', '--h-custom': '2rem' };
const BACKDROP_STYLE = { backgroundColor: 'var(--backdrop-norm)' };

const useChatAttachment = (url: string) => {
    const isGuest = useMeetSelector(selectIsGuest);
    const { reportMeetError } = useMeetErrorReporting();
    const subscribe = useCallback(
        (listener: () => void) => {
            openAttachment(url, isGuest, reportMeetError);

            return subscribeToAttachments(listener);
        },
        [url, isGuest, reportMeetError]
    );

    return useSyncExternalStore(subscribe, () => getAttachmentSnapshot(url));
};

const usePinWhileOnScreen = (ref: RefObject<HTMLElement | null>, url: string, isReady: boolean) => {
    const { reportMeetError } = useMeetErrorReporting();

    useEffect(() => {
        const element = ref.current;

        if (!element || !isReady) {
            return;
        }

        let unpin: (() => void) | undefined;
        const observer = new IntersectionObserver(([entry]) => {
            if (entry.isIntersecting) {
                unpin ??= pinAttachmentDownload(url, reportMeetError);
            } else {
                unpin?.();
                unpin = undefined;
            }
        });
        observer.observe(element);

        return () => {
            observer.disconnect();
            unpin?.();
        };
    }, [ref, url, isReady, reportMeetError]);
};

type Announce = ReturnType<typeof useAnnounce>;

const getOverLimitMessage = () => {
    const limit = humanSize({ bytes: CHAT_ATTACHMENT_MAX_SIZE, fraction: 0 });

    return c('Info').t`This file is over ${limit} and can’t be downloaded in the call.`;
};

const downloadAnnouncingSize = async (url: string, report: ReportMeetError, announce: Announce) => {
    await downloadAttachment(url, report);
    const attachment = getAttachmentSnapshot(url);

    if (attachment.status === 'ready' && attachment.download.status === 'failed' && attachment.download.isTooLarge) {
        announce(getOverLimitMessage());
    }
};

const saveAttachment = async (url: string, report: ReportMeetError, announce: Announce) => {
    const pending = getAttachmentSnapshot(url);

    if (pending.status === 'ready' && pending.download.status === 'downloading') {
        return;
    }

    await downloadAnnouncingSize(url, report, announce);
    const attachment = getAttachmentSnapshot(url);

    if (attachment.status !== 'ready' || attachment.download.status !== 'done') {
        return;
    }

    const { blob, inlineKind } = attachment.download;
    downloadFile(blob, sanitizeFileName(attachment.name));

    if (!inlineKind || inlineKind !== getInlineKind(attachment.mediaType)) {
        releaseAttachmentDownload(url);
    }
};

const isTooLargeToDownload = ({ size, download }: ReadyAttachment) =>
    (size !== undefined && size > CHAT_ATTACHMENT_MAX_SIZE) || (download.status === 'failed' && !!download.isTooLarge);

const getView = (attachment: ReadyAttachment, hasVideoFailed: boolean): 'image' | 'video' | 'file' | 'tooLarge' => {
    const { mediaType, download, thumbnailUrl } = attachment;
    const claimedKind = getInlineKind(mediaType);

    if (isTooLargeToDownload(attachment)) {
        return 'tooLarge';
    }

    if (
        download.status === 'failed' ||
        (claimedKind === 'video' && hasVideoFailed) ||
        (claimedKind === 'image' && download.status === 'idle' && !thumbnailUrl)
    ) {
        return 'file';
    }

    if (download.status === 'done' && download.inlineKind !== claimedKind) {
        return 'file';
    }

    return claimedKind ?? 'file';
};

const getFileMeta = ({ name, size }: ReadyAttachment) =>
    [size === undefined ? undefined : humanSize({ bytes: size, fraction: 0 }), splitExtension(name)[1].toUpperCase()]
        .filter(Boolean)
        .join(' · ');

const DownloadProgress = ({ attachment }: { attachment: ReadyAttachment }) =>
    attachment.download.status === 'downloading' ? (
        <progress
            className="progress-bar w-full"
            value={attachment.download.progress}
            max={100}
            aria-valuenow={attachment.download.progress}
            aria-label={c('Label').t`Downloading ${attachment.name}`}
        />
    ) : null;

const DownloadButton = ({
    url,
    attachment,
    className,
    style,
}: {
    url: string;
    attachment: ReadyAttachment;
    className?: string;
    style?: CSSProperties;
}) => {
    const announce = useAnnounce();
    const { reportMeetError: report } = useMeetErrorReporting();
    const isDownloading = attachment.download.status === 'downloading';

    return (
        <Button
            className={clsx('ghost', ICON_BUTTON_CLASS_NAME, className)}
            style={{ ...ICON_BUTTON_STYLE, ...style }}
            onClick={() => saveAttachment(url, report, announce)}
            aria-busy={isDownloading}
            aria-label={c('Action').t`Download ${attachment.name}`}
        >
            {isDownloading ? <CircleLoader srLabelHidden /> : <IcArrowDownLine size={4} />}
        </Button>
    );
};

const FileDetails = ({ attachment }: { attachment: ReadyAttachment }) => {
    const meta = getFileMeta(attachment);

    return (
        <div className="flex flex-column flex-nowrap flex-1 min-w-0">
            <span className="text-ellipsis color-norm" title={attachment.name}>
                {attachment.name}
            </span>
            {meta && <span className="text-sm color-weak">{meta}</span>}
        </div>
    );
};

const FileCard = ({
    attachment,
    action,
    children,
}: {
    attachment: ReadyAttachment;
    action?: ReactNode;
    children?: ReactNode;
}) => (
    <div className="chat-attachment flex flex-column gap-3 mt-2 p-3 rounded-xl border border-weak bg-weak max-w-full">
        <div className="flex flex-nowrap items-center gap-3 min-w-0">
            <IcFile size={6} className="shrink-0 color-weak" />
            <FileDetails attachment={attachment} />
            {action}
        </div>
        {attachment.download.status === 'failed' && !attachment.download.isTooLarge && (
            <span className="text-sm color-danger">{c('Error').t`Could not download the file`}</span>
        )}
        <DownloadProgress attachment={attachment} />
        {children}
    </div>
);

const MediaPlaceholder = ({ thumbnailUrl, children }: { thumbnailUrl?: string; children?: ReactNode }) => (
    <div className="relative w-fit-content max-w-full">
        {thumbnailUrl ? (
            <img className={MEDIA_CLASS_NAME} style={MEDIA_STYLE} src={thumbnailUrl} alt="" />
        ) : (
            <div
                className="flex items-center justify-center bg-weak w-custom h-custom"
                style={{ ...MEDIA_RADIUS_STYLE, '--w-custom': '12rem', '--h-custom': '8rem' }}
            >
                {!children && <CircleLoader srLabelHidden className="color-primary" />}
            </div>
        )}
        {children && <div className="absolute inset-0 flex items-center justify-center">{children}</div>}
    </div>
);

const MediaCard = ({
    url,
    attachment,
    media,
    children,
}: {
    url: string;
    attachment: ReadyAttachment;
    media: ReactNode;
    children?: ReactNode;
}) => (
    <div className="chat-attachment group-hover-opacity-container flex flex-column gap-2 mt-2 max-w-full">
        <div className="relative w-fit-content max-w-full">
            {media}
            <DownloadButton
                url={url}
                attachment={attachment}
                className="mouse:group-hover:opacity-100 absolute top-0 right-0 m-2"
                style={BACKDROP_STYLE}
            />
        </div>
        <span className="text-sm color-weak text-ellipsis" title={attachment.name}>
            {attachment.name}
        </span>
        {children}
    </div>
);

const ImageAttachment = ({ url, attachment }: { url: string; attachment: ReadyAttachment }) => {
    const [preview, setPreview] = useState<{ mimeType: string; contents?: Uint8Array<ArrayBuffer>[] }>();
    const imageButtonRef = useRef<HTMLButtonElement>(null);
    const announce = useAnnounce();
    const isInPictureInPictureWindow = !!usePictureInPictureDocument();
    const { reportMeetError: report } = useMeetErrorReporting();
    const { download, name, size, thumbnailUrl } = attachment;

    const openPreview = async (blob: Blob) => {
        setPreview({ mimeType: blob.type });
        const contents = [new Uint8Array(await blob.arrayBuffer())];
        setPreview((current) => current && { ...current, contents });
    };

    const closePreview = () => {
        flushSync(() => setPreview(undefined));
        imageButtonRef.current?.focus();
    };

    const renderMedia = () => {
        if (download.status !== 'done') {
            return <MediaPlaceholder thumbnailUrl={thumbnailUrl} />;
        }

        const image = <img className={MEDIA_CLASS_NAME} style={MEDIA_STYLE} src={download.objectUrl} alt={name} />;

        if (isInPictureInPictureWindow) {
            return image;
        }

        return (
            <button
                ref={imageButtonRef}
                type="button"
                className="block max-w-full p-0"
                style={MEDIA_RADIUS_STYLE}
                onClick={() => openPreview(download.blob)}
                aria-label={c('Action').t`Open ${name}`}
            >
                {image}
            </button>
        );
    };

    return (
        <MediaCard url={url} attachment={attachment} media={renderMedia()}>
            {preview && (
                <Portal>
                    <div role="dialog" aria-modal="true" aria-label={name}>
                        <Suspense fallback={null}>
                            <FilePreview
                                isLoading={!preview.contents}
                                contents={preview.contents}
                                imgThumbnailUrl={thumbnailUrl}
                                fileName={name}
                                fileSize={size}
                                mimeType={preview.mimeType}
                                isPublic
                                onClose={closePreview}
                                onDownload={() => saveAttachment(url, report, announce)}
                                downloadFeedback
                            />
                        </Suspense>
                    </div>
                </Portal>
            )}
        </MediaCard>
    );
};

const focusOnMount = (element: HTMLVideoElement | null) => {
    if (!element) {
        return;
    }

    const { activeElement, body } = element.ownerDocument;
    const card = element.closest('.chat-attachment');

    if (!activeElement || activeElement === body || card?.contains(activeElement)) {
        element.focus();
    }
};

const VideoAttachment = ({
    url,
    attachment,
    onVideoError,
}: {
    url: string;
    attachment: ReadyAttachment;
    onVideoError: () => void;
}) => {
    const [isPlayRequested, setIsPlayRequested] = useState(false);
    const unpinRef = useRef<() => void>(undefined);
    const announce = useAnnounce();
    const { reportMeetError: report } = useMeetErrorReporting();
    const { download, name, thumbnailUrl } = attachment;

    const unpin = () => {
        unpinRef.current?.();
        unpinRef.current = undefined;
    };

    useEffect(() => unpin, []);

    const handlePlay = () => {
        setIsPlayRequested(true);
        void downloadAnnouncingSize(url, report, announce);
    };

    return (
        <MediaCard
            url={url}
            attachment={attachment}
            media={
                isPlayRequested && download.status === 'done' ? (
                    // eslint-disable-next-line jsx-a11y/media-has-caption
                    <video
                        className={MEDIA_CLASS_NAME}
                        style={MEDIA_STYLE}
                        src={download.objectUrl}
                        controls
                        autoPlay
                        playsInline
                        onPlay={() => {
                            unpinRef.current ??= pinAttachmentDownload(url, report);
                        }}
                        onPause={unpin}
                        onEnded={unpin}
                        onError={onVideoError}
                        ref={focusOnMount}
                    />
                ) : (
                    <MediaPlaceholder thumbnailUrl={thumbnailUrl}>
                        <Button
                            className={`ghost ${ICON_BUTTON_CLASS_NAME}`}
                            style={{ ...BACKDROP_STYLE, '--w-custom': '3rem', '--h-custom': '3rem' }}
                            onClick={handlePlay}
                            aria-busy={download.status === 'downloading'}
                            aria-label={c('Action').t`Play ${name}`}
                        >
                            {download.status === 'downloading' ? <CircleLoader srLabelHidden /> : <IcPlay size={5} />}
                        </Button>
                    </MediaPlaceholder>
                )
            }
        >
            <DownloadProgress attachment={attachment} />
        </MediaCard>
    );
};

const FailedCard = ({ isBusy, onRetry }: { isBusy: boolean; onRetry: () => void }) => (
    <div className={`${CARD_CLASS_NAME} gap-2`}>
        <IcFile size={5} className="shrink-0 color-weak" />
        <span className="text-sm color-weak flex-1">{c('Info').t`Could not load the file`}</span>
        <Button
            className="secondary shrink-0"
            size="small"
            onClick={onRetry}
            aria-busy={isBusy}
            aria-label={c('Action').t`Retry`}
        >
            {isBusy ? <CircleLoader srLabelHidden /> : c('Action').t`Retry`}
        </Button>
    </div>
);

const LoadingCard = () => (
    <div className={`${CARD_CLASS_NAME} gap-3 bg-weak`}>
        <div
            className="shrink-0 rounded bg-strong w-custom h-custom"
            style={{ '--w-custom': '2rem', '--h-custom': '2rem' }}
        />
        <div className="flex flex-column gap-2 min-w-0">
            <div
                className="rounded-full bg-strong max-w-full w-custom h-custom"
                style={{ '--w-custom': '10rem', '--h-custom': '0.75rem' }}
            />
            <div
                className="rounded-full bg-strong w-custom h-custom"
                style={{ '--w-custom': '6rem', '--h-custom': '0.625rem' }}
            />
        </div>
        <span className="sr-only">{c('Info').t`Loading attachment`}</span>
    </div>
);

export const ChatAttachment = ({ url }: { url: string }) => {
    const attachment = useChatAttachment(url);
    const isGuest = useMeetSelector(selectIsGuest);
    const { reportMeetError } = useMeetErrorReporting();
    const announce = useAnnounce();
    const [hasVideoFailed, setHasVideoFailed] = useState(false);
    const [isRetrying, setIsRetrying] = useState(false);
    const wrapperRef = useRef<HTMLDivElement>(null);
    const hasFocusRef = useRef(false);

    const readyAttachment =
        attachment.status === 'ready' ? { ...attachment, name: sanitizeFileName(attachment.name) } : undefined;
    const view = readyAttachment && getView(readyAttachment, hasVideoFailed);
    const layoutKey = `${attachment.status}:${view}:${readyAttachment?.download.status}`;

    usePinWhileOnScreen(wrapperRef, url, attachment.status === 'ready');

    useLayoutEffect(() => {
        const wrapper = wrapperRef.current;

        if (attachment.status === 'failed' && isRetrying) {
            announce(c('Info').t`Could not load the file`);
        }

        if (wrapper && hasFocusRef.current && wrapper.ownerDocument.activeElement === wrapper.ownerDocument.body) {
            (wrapper.querySelector('button') ?? wrapper).focus();
        }
    }, [layoutKey, attachment.status, isRetrying, announce]);

    const handleBlur = (event: FocusEvent<HTMLDivElement>) => {
        if (event.target.isConnected && !event.currentTarget.contains(event.relatedTarget)) {
            hasFocusRef.current = false;
        }
    };

    const handleRetry = () => {
        setIsRetrying(true);
        retryAttachment(url, isGuest, reportMeetError);
    };

    const renderCard = () => {
        if (attachment.status === 'loading' && !isRetrying) {
            return <LoadingCard />;
        }

        if (attachment.status === 'loading' || attachment.status === 'failed') {
            return <FailedCard isBusy={attachment.status === 'loading'} onRetry={handleRetry} />;
        }

        if (attachment.status === 'unavailable') {
            return (
                <div className={`${CARD_CLASS_NAME} gap-2`}>
                    <IcFile size={4} className="shrink-0 color-weak" />
                    <span className="text-sm color-weak">{c('Info').t`File no longer available`}</span>
                </div>
            );
        }

        if (!readyAttachment) {
            return null;
        }

        switch (view) {
            case 'image':
                return <ImageAttachment url={url} attachment={readyAttachment} />;
            case 'video':
                return (
                    <VideoAttachment
                        url={url}
                        attachment={readyAttachment}
                        onVideoError={() => setHasVideoFailed(true)}
                    />
                );
            case 'tooLarge':
                return (
                    <FileCard attachment={readyAttachment}>
                        <p className="m-0 text-sm color-weak">{getOverLimitMessage()}</p>
                    </FileCard>
                );
            default:
                return (
                    <FileCard
                        attachment={readyAttachment}
                        action={<DownloadButton url={url} attachment={readyAttachment} />}
                    />
                );
        }
    };

    return (
        <div
            ref={wrapperRef}
            tabIndex={-1}
            className="max-w-full"
            onFocus={() => {
                hasFocusRef.current = true;
            }}
            onBlur={handleBlur}
        >
            {renderCard()}
        </div>
    );
};
