import type { NodeEntity, ProtonDrivePublicLinkClient } from '@proton/drive/sdk';
import { NodeType, ThumbnailType, getDrive } from '@proton/drive/sdk';
import type { ReportMeetError } from '@proton/meet/hooks/useMeetErrorReporting';

import {
    CHAT_ATTACHMENT_INLINE_MAX_SIZE,
    CHAT_ATTACHMENT_KEPT_MAX_SIZE,
    CHAT_ATTACHMENT_MAX_SIZE,
} from '../../constants';
import { isTransientDriveError, reportUnexpectedDriveError } from '../drive/driveErrors';
import type { InlineKind } from '../media/sniffMediaType';
import { MEDIA_SIGNATURE_BYTES, getInlineKind, sniffMediaType } from '../media/sniffMediaType';
import { isShareUrl } from './attachmentLink';

type ChatAttachmentDownload =
    | { status: 'idle' }
    | { status: 'downloading'; progress: number }
    | { status: 'done'; blob: Blob; objectUrl: string; inlineKind?: InlineKind }
    | { status: 'failed'; isTooLarge?: boolean };

export type ChatAttachmentState =
    | { status: 'loading' }
    | { status: 'failed' }
    | { status: 'unavailable' }
    | {
          status: 'ready';
          name: string;
          size?: number;
          mediaType?: string;
          thumbnailUrl?: string;
          download: ChatAttachmentDownload;
      };

type ReadyAttachmentState = Extract<ChatAttachmentState, { status: 'ready' }>;

interface OpenedLink {
    client: ProtonDrivePublicLinkClient;
    nodeUid: string;
    size?: number;
}

interface AttachmentEntry {
    state: ChatAttachmentState;
    link?: OpenedLink;
    /** The sender's own link while it opens in the background, resolving undefined when it could not open. */
    opening?: Promise<OpenedLink | undefined>;
    download?: Promise<void>;
}

class AttachmentTooLargeError extends Error {}

const LOADING: ChatAttachmentState = { status: 'loading' };
const UNAVAILABLE: ChatAttachmentState = { status: 'unavailable' };

let entries = new Map<string, AttachmentEntry>();
let objectUrls = new Set<string>();
/** Bytes of each downloaded file, by link, oldest first. */
let keptDownloads = new Map<string, number>();
/** How many cards on screen or playing videos use each download, by link. */
const pins = new Map<string, number>();
let session = new AbortController();
const listeners = new Set<() => void>();

const notify = () => listeners.forEach((listener) => listener());

const setEntry = (url: string, entry: AttachmentEntry) => {
    entries.set(url, entry);
    notify();
};

const updateReadyState = (url: string, update: (state: ReadyAttachmentState) => ReadyAttachmentState | undefined) => {
    const entry = entries.get(url);

    if (entry?.state.status !== 'ready') {
        return;
    }

    const next = update(entry.state);

    if (next) {
        setEntry(url, { ...entry, state: next });
    }
};

const createObjectUrl = (blob: Blob) => {
    const objectUrl = URL.createObjectURL(blob);
    objectUrls.add(objectUrl);

    return objectUrl;
};

const revokeObjectUrl = (objectUrl: string) => {
    URL.revokeObjectURL(objectUrl);
    objectUrls.delete(objectUrl);
};

const releaseDownload = (url: string) => {
    keptDownloads.delete(url);
    const entry = entries.get(url);

    if (entry?.state.status !== 'ready' || entry.state.download.status !== 'done') {
        return;
    }

    revokeObjectUrl(entry.state.download.objectUrl);
    setEntry(url, { ...entry, download: undefined, state: { ...entry.state, download: { status: 'idle' } } });
};

const trimKeptDownloads = () => {
    let keptBytes = [...keptDownloads.values()].reduce((total, bytes) => total + bytes, 0);
    // The newest is always kept, so a single file above the cap still downloads.
    const releasable = [...keptDownloads].slice(0, -1).filter(([url]) => !pins.has(url));

    for (const [url, bytes] of releasable) {
        if (keptBytes <= CHAT_ATTACHMENT_KEPT_MAX_SIZE) {
            return;
        }

        keptBytes -= bytes;
        releaseDownload(url);
    }
};

const keepDownload = (url: string, bytes: number) => {
    keptDownloads.set(url, bytes);
    trimKeptDownloads();
};

const isInlineImage = (mediaType: string | undefined, size: number | undefined) =>
    getInlineKind(mediaType) === 'image' && size !== undefined && size <= CHAT_ATTACHMENT_INLINE_MAX_SIZE;

const getNodeName = (node: NodeEntity) => {
    if (node.name.ok) {
        return node.name.value;
    }

    return 'name' in node.name.error ? node.name.error.name : 'file';
};

const toPercent = (bytes: number, total: number | undefined) =>
    total ? Math.min(100, Math.round((bytes / total) * 100)) : 0;

const createThumbnailUrl = (thumbnail: Uint8Array<ArrayBuffer>) => {
    const mediaType = sniffMediaType(thumbnail);

    return getInlineKind(mediaType) === 'image'
        ? createObjectUrl(new Blob([thumbnail], { type: mediaType }))
        : undefined;
};

const loadThumbnail = async (url: string, { client, nodeUid }: OpenedLink, signal: AbortSignal) => {
    for await (const result of client.iterateThumbnails([nodeUid], ThumbnailType.Type1, signal)) {
        const thumbnailUrl = result.ok && !signal.aborted ? createThumbnailUrl(result.thumbnail) : undefined;

        if (thumbnailUrl) {
            updateReadyState(url, (state) => ({ ...state, thumbnailUrl }));
        }
    }
};

/** The sender controls the bytes, so an object URL on the Meet origin must never be renderable as HTML or SVG. */
const typeBySignature = async (content: Blob) => {
    const sniffedType = sniffMediaType(new Uint8Array(await content.slice(0, MEDIA_SIGNATURE_BYTES).arrayBuffer()));

    return {
        blob: content.slice(0, content.size, sniffedType ?? 'application/octet-stream'),
        inlineKind: getInlineKind(sniffedType),
    };
};

const openLink = async (url: string, isAnonymousContext: boolean) => {
    const client = await getDrive().experimental.authURLAccess(url, undefined, isAnonymousContext);
    const node = await client.getRootNode();
    const link: OpenedLink = { client, nodeUid: node.uid, size: node.activeRevision?.claimedSize };

    return { node, link };
};

const openSenderLink = (url: string, report: ReportMeetError): Promise<OpenedLink | undefined> => {
    const { signal } = session;

    // Only a signed-in user attaches a file.
    return openLink(url, false).then(
        ({ link }) => link,
        (error) => {
            if (!signal.aborted) {
                reportUnexpectedDriveError(report, 'Failed to open a chat attachment', error);
            }

            return undefined;
        }
    );
};

/** Sets the sender's link on their entry once it opens, or clears a failed opening so the next download retries. */
const waitForLink = async (url: string, opening: Promise<OpenedLink | undefined>) => {
    const link = await opening;
    const entry = entries.get(url);

    if (entry?.opening === opening) {
        entries.set(url, { ...entry, link, opening: undefined });
    }

    return link;
};

const runDownload = async (
    url: string,
    { client, nodeUid, size }: OpenedLink,
    signal: AbortSignal,
    report: ReportMeetError,
    maxBytes: number
) => {
    const setDownload = (download: ChatAttachmentDownload) => {
        if (!signal.aborted) {
            updateReadyState(url, (state) => ({ ...state, download }));
        }
    };

    setDownload({ status: 'downloading', progress: 0 });

    const downloadController = new AbortController();
    const abortDownload = () => downloadController.abort();
    // The session signal outlives the download, so a listener left on it would keep the downloaded chunks in memory.
    signal.addEventListener('abort', abortDownload, { once: true });
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    let receivedBytes = 0;

    try {
        if (size !== undefined && size > maxBytes) {
            throw new AttachmentTooLargeError();
        }

        const downloader = await client.getFileDownloader(nodeUid, downloadController.signal);

        const controller = downloader.downloadToStream(
            new WritableStream<Uint8Array<ArrayBuffer>>({
                write(chunk) {
                    receivedBytes += chunk.byteLength;

                    // The claimed size is chosen by the sender, so what actually arrives is what is capped.
                    if (receivedBytes > maxBytes) {
                        chunks.length = 0;
                        downloadController.abort();
                        throw new AttachmentTooLargeError();
                    }

                    chunks.push(chunk);
                },
            }),
            (downloadedBytes) => {
                const progress = toPercent(downloadedBytes, size);

                if (signal.aborted) {
                    return;
                }

                updateReadyState(url, (state) =>
                    state.download.status === 'downloading' && state.download.progress !== progress
                        ? { ...state, download: { status: 'downloading', progress } }
                        : undefined
                );
            }
        );

        // Content whose signature does not verify throws here, and is never shown or offered.
        await controller.completion();

        const { blob, inlineKind } = await typeBySignature(new Blob(chunks));

        if (signal.aborted) {
            return;
        }

        const objectUrl = createObjectUrl(blob);
        setDownload({ status: 'done', blob, objectUrl, inlineKind });
        keepDownload(url, blob.size);
    } catch (error) {
        const isOverCap = error instanceof AttachmentTooLargeError || receivedBytes > maxBytes;
        const isTooLarge = isOverCap && maxBytes === CHAT_ATTACHMENT_MAX_SIZE;

        if (!signal.aborted && !isOverCap) {
            reportUnexpectedDriveError(report, 'Failed to download a chat attachment', error);
        }

        setDownload(isTooLarge ? { status: 'failed', isTooLarge } : { status: 'failed' });
    } finally {
        signal.removeEventListener('abort', abortDownload);
    }
};

const downloadWhenLinkOpens = async (
    url: string,
    entry: AttachmentEntry,
    signal: AbortSignal,
    report: ReportMeetError,
    maxBytes: number
) => {
    const opening = entry.opening ?? openSenderLink(url, report);
    entries.set(url, { ...entry, opening });
    updateReadyState(url, (state) => ({ ...state, download: { status: 'downloading', progress: 0 } }));
    const link = await waitForLink(url, opening);

    if (signal.aborted) {
        return;
    }

    if (!link) {
        updateReadyState(url, (state) => ({ ...state, download: { status: 'failed' } }));
        return;
    }

    await runDownload(url, link, signal, report, maxBytes);
};

const startDownload = (url: string, report: ReportMeetError, maxBytes: number): Promise<void> => {
    const entry = entries.get(url);

    if (entry?.state.status !== 'ready') {
        return Promise.resolve();
    }

    if (entry.download && entry.state.download.status !== 'failed') {
        return entry.download;
    }

    if (entry.state.download.status === 'failed' && entry.state.download.isTooLarge) {
        return Promise.resolve();
    }

    const download = entry.link
        ? runDownload(url, entry.link, session.signal, report, maxBytes)
        : downloadWhenLinkOpens(url, entry, session.signal, report, maxBytes);
    const current = entries.get(url);

    if (current) {
        entries.set(url, { ...current, download });
    }

    return download;
};

export const downloadAttachment = (url: string, report: ReportMeetError): Promise<void> =>
    startDownload(url, report, CHAT_ATTACHMENT_MAX_SIZE);

/** Frees a downloaded file the card no longer shows, e.g. once it is saved; it downloads again when needed. */
export const releaseAttachmentDownload = (url: string) => {
    releaseDownload(url);
};

/**
 * Keeps a download in memory while a card on screen or a playing video uses it, and downloads a released
 * inline image again. Returns the function that ends the pin.
 */
export const pinAttachmentDownload = (url: string, report: ReportMeetError) => {
    pins.set(url, (pins.get(url) ?? 0) + 1);
    const state = entries.get(url)?.state;

    if (state?.status === 'ready' && state.download.status === 'idle' && isInlineImage(state.mediaType, state.size)) {
        void startDownload(url, report, CHAT_ATTACHMENT_INLINE_MAX_SIZE);
    }

    let isPinned = true;
    const pinSession = session;

    return () => {
        if (!isPinned || pinSession !== session) {
            return;
        }

        isPinned = false;
        const count = (pins.get(url) ?? 1) - 1;

        if (count > 0) {
            pins.set(url, count);
            return;
        }

        pins.delete(url);
        trimKeptDownloads();
    };
};

const loadAttachment = async (
    url: string,
    isAnonymousContext: boolean,
    signal: AbortSignal,
    report: ReportMeetError
) => {
    let link: OpenedLink;
    let mediaType: string | undefined;

    try {
        const opened = await openLink(url, isAnonymousContext);
        const { node } = opened;

        if (signal.aborted) {
            return;
        }

        if (node.type !== NodeType.File) {
            setEntry(url, { state: UNAVAILABLE });
            return;
        }

        mediaType = node.mediaType;
        link = opened.link;
        setEntry(url, {
            link,
            state: {
                status: 'ready',
                name: getNodeName(node),
                size: link.size,
                mediaType,
                download: { status: 'idle' },
            },
        });
    } catch (error) {
        if (!signal.aborted) {
            reportUnexpectedDriveError(report, 'Failed to open a chat attachment', error);
            setEntry(url, { state: isTransientDriveError(error) ? { status: 'failed' } : UNAVAILABLE });
        }
        return;
    }

    if (isInlineImage(mediaType, link.size)) {
        void startDownload(url, report, CHAT_ATTACHMENT_INLINE_MAX_SIZE);
    }

    loadThumbnail(url, link, signal).catch((error) => {
        if (!signal.aborted) {
            reportUnexpectedDriveError(report, 'Failed to load a chat attachment thumbnail', error);
        }
    });
};

export const openAttachment = (url: string, isAnonymousContext: boolean, report: ReportMeetError) => {
    if (!isShareUrl(url) || entries.has(url)) {
        return;
    }

    setEntry(url, { state: LOADING });
    void loadAttachment(url, isAnonymousContext, session.signal, report);
};

/**
 * Opens the sender's link in the background and returns the function that shows their message card at Send from
 * the file's details, so the card never waits on the link. An inline image is read into memory now, so nothing
 * reads the file after Send; anything else downloads from the link, as for receivers, once it opens.
 */
export const prepareLocalAttachment = async (
    url: string,
    file: File,
    thumbnail: Uint8Array<ArrayBuffer> | undefined,
    report: ReportMeetError
) => {
    const opening = openSenderLink(url, report);
    const image = isInlineImage(file.type, file.size)
        ? await file.arrayBuffer().then(
              (bytes) => typeBySignature(new Blob([bytes])),
              () => undefined
          )
        : undefined;

    return () => {
        if (entries.has(url)) {
            return;
        }

        setEntry(url, {
            opening,
            download: image && Promise.resolve(),
            state: {
                status: 'ready',
                name: file.name,
                size: file.size,
                mediaType: file.type,
                thumbnailUrl: thumbnail && createThumbnailUrl(thumbnail),
                download: image
                    ? { status: 'done', ...image, objectUrl: createObjectUrl(image.blob) }
                    : { status: 'idle' },
            },
        });

        if (image) {
            keepDownload(url, image.blob.size);
        }

        void waitForLink(url, opening);
    };
};

export const retryAttachment = (url: string, isAnonymousContext: boolean, report: ReportMeetError) => {
    if (entries.get(url)?.state.status !== 'failed') {
        return;
    }

    entries.delete(url);
    openAttachment(url, isAnonymousContext, report);
};

export const getAttachmentSnapshot = (url: string): ChatAttachmentState => {
    if (!isShareUrl(url)) {
        return UNAVAILABLE;
    }

    return entries.get(url)?.state ?? LOADING;
};

export const subscribeToAttachments = (listener: () => void) => {
    listeners.add(listener);

    return () => {
        listeners.delete(listener);
    };
};

export const clearAttachmentStore = () => {
    session.abort();
    session = new AbortController();
    objectUrls.forEach((objectUrl) => URL.revokeObjectURL(objectUrl));
    objectUrls = new Set();
    keptDownloads = new Map();
    pins.clear();
    entries = new Map();
    notify();
};
