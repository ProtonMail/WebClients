import type { FocusEvent, ReactNode, RefObject } from 'react';
import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import { Portal } from '@proton/atoms/Portal/Portal';
import { useAnnounce } from '@proton/components/components/liveAnnouncer/useAnnounce';
import { IcArrowDownLine } from '@proton/icons/icons/IcArrowDownLine';
import { IcArrowOutSquare } from '@proton/icons/icons/IcArrowOutSquare';
import { IcFile } from '@proton/icons/icons/IcFile';
import { IcPlay } from '@proton/icons/icons/IcPlay';
import type { ReportMeetError } from '@proton/meet/hooks/useMeetErrorReporting';
import { useMeetErrorReporting } from '@proton/meet/hooks/useMeetErrorReporting';
import { useMeetSelector } from '@proton/meet/store/hooks';
import { selectIsGuest } from '@proton/meet/store/slices/userSlice';
import { DRIVE_APP_NAME } from '@proton/shared/lib/constants';
import downloadFile from '@proton/shared/lib/helpers/downloadFile';
import humanSize from '@proton/shared/lib/helpers/humanSize';

import { CHAT_ATTACHMENT_MAX_SIZE } from '../../constants';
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
import { OpenLinkModal } from '../OpenLinkModal/OpenLinkModal';

// Loaded on the first preview: it bundles the PDF, spreadsheet and 3D viewers.
const FilePreview = lazy(() => import(/* webpackChunkName: "file-preview" */ '@proton/file-preview/FilePreview'));

type ReadyAttachment = Extract<ChatAttachmentState, { status: 'ready' }>;

const CARD_CLASS_NAME =
    'chat-attachment flex flex-nowrap items-center gap-2 mt-1 p-2 rounded-lg border border-weak max-w-full';
const MEDIA_CLASS_NAME = 'block max-w-full max-h-custom rounded-lg';
const MEDIA_STYLE = { '--max-h-custom': '15rem' };
const ICON_BUTTON_STYLE = { '--w-custom': '2rem', '--h-custom': '2rem' };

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

const downloadAnnouncingSize = async (url: string, report: ReportMeetError, announce: Announce) => {
    await downloadAttachment(url, report);
    const attachment = getAttachmentSnapshot(url);

    if (attachment.status === 'ready' && attachment.download.status === 'failed' && attachment.download.isTooLarge) {
        announce(c('Info').t`This file is too large to download here. Open it in ${DRIVE_APP_NAME}.`);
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

const getView = (attachment: ReadyAttachment, hasVideoFailed: boolean): 'image' | 'video' | 'file' => {
    const { mediaType, download, thumbnailUrl } = attachment;
    const claimedKind = getInlineKind(mediaType);

    if (
        isTooLargeToDownload(attachment) ||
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

const DetailsLine = ({ attachment: { size, download } }: { attachment: ReadyAttachment }) => {
    if (download.status === 'failed' && download.isTooLarge) {
        return (
            <span className="color-weak">{c('Info')
                .t`This file is too large to download here. Open it in ${DRIVE_APP_NAME}.`}</span>
        );
    }

    if (download.status === 'failed') {
        return <span className="color-danger">{c('Error').t`Could not download the file`}</span>;
    }

    return size !== undefined ? <span className="color-weak">{humanSize({ bytes: size })}</span> : null;
};

const AttachmentDetails = ({ url, attachment }: { url: string; attachment: ReadyAttachment }) => {
    const [isDriveLinkOpen, setIsDriveLinkOpen] = useState(false);
    const announce = useAnnounce();
    const { reportMeetError: report } = useMeetErrorReporting();
    const isTooLarge = isTooLargeToDownload(attachment);

    return (
        <div className="flex flex-nowrap items-center gap-2 min-w-0 w-full">
            <div className="flex flex-column flex-nowrap flex-1 min-w-0 text-sm">
                <span className="text-ellipsis color-norm" title={attachment.name}>
                    {attachment.name}
                </span>
                <DetailsLine attachment={attachment} />
            </div>
            {isTooLarge ? (
                <Button
                    className="ghost rounded-full w-custom h-custom p-0 flex items-center justify-center shrink-0"
                    style={ICON_BUTTON_STYLE}
                    onClick={() => setIsDriveLinkOpen(true)}
                    aria-label={c('Action').t`Open ${attachment.name} in ${DRIVE_APP_NAME}`}
                >
                    <IcArrowOutSquare size={4} />
                </Button>
            ) : (
                <Button
                    className="ghost rounded-full w-custom h-custom p-0 flex items-center justify-center shrink-0"
                    style={ICON_BUTTON_STYLE}
                    onClick={() => saveAttachment(url, report, announce)}
                    aria-busy={attachment.download.status === 'downloading'}
                    aria-label={c('Action').t`Download ${attachment.name}`}
                >
                    {attachment.download.status === 'downloading' ? (
                        <CircleLoader srLabelHidden />
                    ) : (
                        <IcArrowDownLine size={4} />
                    )}
                </Button>
            )}
            {isDriveLinkOpen && <OpenLinkModal link={url} onClose={() => setIsDriveLinkOpen(false)} />}
        </div>
    );
};

const MediaPlaceholder = ({ thumbnailUrl, children }: { thumbnailUrl?: string; children?: ReactNode }) => (
    <div className="relative w-fit-content max-w-full">
        {thumbnailUrl ? (
            <img className={MEDIA_CLASS_NAME} style={MEDIA_STYLE} src={thumbnailUrl} alt="" />
        ) : (
            <div
                className="flex items-center justify-center rounded-lg bg-weak w-custom h-custom"
                style={{ '--w-custom': '12rem', '--h-custom': '8rem' }}
            >
                {!children && <CircleLoader srLabelHidden />}
            </div>
        )}
        {children && <div className="absolute inset-0 flex items-center justify-center">{children}</div>}
    </div>
);

const ImageAttachment = ({ url, attachment }: { url: string; attachment: ReadyAttachment }) => {
    const [preview, setPreview] = useState<{ mimeType: string; contents?: Uint8Array<ArrayBuffer>[] }>();
    const announce = useAnnounce();
    const { reportMeetError: report } = useMeetErrorReporting();
    const { download, name, size, thumbnailUrl } = attachment;

    const openPreview = async (blob: Blob) => {
        setPreview({ mimeType: blob.type });
        const contents = [new Uint8Array(await blob.arrayBuffer())];
        setPreview((current) => current && { ...current, contents });
    };

    return (
        <div className="chat-attachment flex flex-column gap-1 mt-1 max-w-full">
            {download.status === 'done' ? (
                <button
                    type="button"
                    className="w-fit-content max-w-full p-0 rounded-lg"
                    onClick={() => openPreview(download.blob)}
                    aria-label={c('Action').t`Open ${name}`}
                >
                    <img
                        className={`chat-attachment-image ${MEDIA_CLASS_NAME}`}
                        style={MEDIA_STYLE}
                        src={download.objectUrl}
                        alt={name}
                    />
                </button>
            ) : (
                <MediaPlaceholder thumbnailUrl={thumbnailUrl} />
            )}
            <AttachmentDetails url={url} attachment={attachment} />
            <DownloadProgress attachment={attachment} />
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
                                onClose={() => setPreview(undefined)}
                                onDownload={() => saveAttachment(url, report, announce)}
                            />
                        </Suspense>
                    </div>
                </Portal>
            )}
        </div>
    );
};

const focusOnMount = (element: HTMLVideoElement | null) => {
    const { activeElement } = document;
    const card = element?.closest('.chat-attachment');

    if (element && (!activeElement || activeElement === document.body || card?.contains(activeElement))) {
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
        <div className="chat-attachment flex flex-column gap-1 mt-1 max-w-full">
            {isPlayRequested && download.status === 'done' ? (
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
                        className="secondary rounded-full w-custom h-custom p-0 flex items-center justify-center"
                        style={{ '--w-custom': '3rem', '--h-custom': '3rem' }}
                        onClick={handlePlay}
                        aria-busy={download.status === 'downloading'}
                        aria-label={c('Action').t`Play ${name}`}
                    >
                        {download.status === 'downloading' ? <CircleLoader srLabelHidden /> : <IcPlay size={5} />}
                    </Button>
                </MediaPlaceholder>
            )}
            <AttachmentDetails url={url} attachment={attachment} />
            <DownloadProgress attachment={attachment} />
        </div>
    );
};

const FileAttachment = ({ url, attachment }: { url: string; attachment: ReadyAttachment }) => (
    <div className="chat-attachment flex flex-column gap-1 mt-1 p-2 rounded-lg border border-weak max-w-full">
        <div className="flex flex-nowrap items-center gap-2 min-w-0">
            <IcFile size={5} className="shrink-0 color-weak" />
            <AttachmentDetails url={url} attachment={attachment} />
        </div>
        <DownloadProgress attachment={attachment} />
    </div>
);

const FailedCard = ({ isBusy, onRetry }: { isBusy: boolean; onRetry: () => void }) => (
    <div className={CARD_CLASS_NAME}>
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

        if (wrapper && hasFocusRef.current && document.activeElement === document.body) {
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
            return (
                <div className={CARD_CLASS_NAME}>
                    <CircleLoader srLabelHidden />
                    <span className="sr-only">{c('Info').t`Loading attachment`}</span>
                </div>
            );
        }

        if (attachment.status === 'loading' || attachment.status === 'failed') {
            return <FailedCard isBusy={attachment.status === 'loading'} onRetry={handleRetry} />;
        }

        if (attachment.status === 'unavailable') {
            return (
                <div className={CARD_CLASS_NAME}>
                    <IcFile size={5} className="shrink-0 color-weak" />
                    <span className="text-sm color-weak">{c('Info').t`File no longer available`}</span>
                </div>
            );
        }

        if (!readyAttachment) {
            return null;
        }

        if (view === 'image') {
            return <ImageAttachment url={url} attachment={readyAttachment} />;
        }

        if (view === 'video') {
            return (
                <VideoAttachment url={url} attachment={readyAttachment} onVideoError={() => setHasVideoFailed(true)} />
            );
        }

        return <FileAttachment url={url} attachment={readyAttachment} />;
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
