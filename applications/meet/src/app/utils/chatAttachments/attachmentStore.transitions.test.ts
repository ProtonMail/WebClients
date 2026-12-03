import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ConnectionError, NodeType, ValidationError } from '@proton/drive/sdk';

import {
    clearAttachmentStore,
    downloadAttachment,
    getAttachmentSnapshot,
    openAttachment,
    retryAttachment,
} from './attachmentStore';

const driveMocks = vi.hoisted(() => ({ authURLAccess: vi.fn(), downloadToStream: vi.fn() }));

vi.mock('../../constants', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    CHAT_ATTACHMENT_MAX_SIZE: 1024,
    CHAT_ATTACHMENT_INLINE_MAX_SIZE: 512,
}));

vi.mock('@proton/drive/sdk', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    getDrive: () => ({ experimental: { authURLAccess: driveMocks.authURLAccess } }),
}));

const LINK = 'https://drive.proton.me/urls/FILE1234#abcdefghijkl';

type OpenResult =
    | { kind: 'file'; mediaType: string; size: number }
    | { kind: 'folder' }
    | { kind: 'error'; error: Error };

interface DownloadBehavior {
    chunks: Uint8Array<ArrayBuffer>[];
    error?: Error;
}

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

const createScenario = () => {
    const report = vi.fn();
    const created: string[] = [];
    const revoked: string[] = [];
    let openResult: OpenResult = { kind: 'file', mediaType: 'application/pdf', size: 100 };
    let openGate: PromiseWithResolvers<void> | undefined;
    let downloadGate: PromiseWithResolvers<void> | undefined;
    let downloadBehavior: DownloadBehavior = { chunks: [new Uint8Array(4)] };

    Object.assign(URL, {
        createObjectURL: () => {
            const objectUrl = `blob:${created.length}`;
            created.push(objectUrl);
            return objectUrl;
        },
        revokeObjectURL: (objectUrl: string) => revoked.push(objectUrl),
    });

    driveMocks.authURLAccess.mockImplementation(async () => {
        const result = openResult;
        await openGate?.promise;

        if (result.kind === 'error') {
            throw result.error;
        }

        return {
            getRootNode: async () =>
                result.kind === 'folder'
                    ? { type: NodeType.Folder, uid: 'node', name: { ok: true, value: 'folder' } }
                    : {
                          type: NodeType.File,
                          uid: 'node',
                          name: { ok: true, value: 'file' },
                          mediaType: result.mediaType,
                          activeRevision: { claimedSize: result.size },
                      },
            iterateThumbnails: () => [],
            getFileDownloader: async () => ({
                downloadToStream: (stream: WritableStream<Uint8Array<ArrayBuffer>>) => {
                    driveMocks.downloadToStream();
                    const behavior = downloadBehavior;
                    const gate = downloadGate;

                    return {
                        completion: async () => {
                            await gate?.promise;

                            if (behavior.error) {
                                throw behavior.error;
                            }

                            const writer = stream.getWriter();

                            for (const chunk of behavior.chunks) {
                                await writer.write(chunk);
                            }

                            await writer.close();
                        },
                    };
                },
            }),
        };
    });

    const scenario = {
        report,
        created,
        revoked,
        file: (mediaType: string, size: number) => {
            openResult = { kind: 'file', mediaType, size };
        },
        folder: () => {
            openResult = { kind: 'folder' };
        },
        openError: (error: Error) => {
            openResult = { kind: 'error', error };
        },
        holdOpen: () => {
            openGate = Promise.withResolvers<void>();
        },
        releaseOpen: async () => {
            openGate?.resolve();
            await flush();
        },
        holdDownload: () => {
            downloadGate = Promise.withResolvers<void>();
        },
        releaseDownload: async () => {
            downloadGate?.resolve();
            await flush();
        },
        downloadWith: (behavior: DownloadBehavior) => {
            downloadBehavior = behavior;
        },
        card: async () => {
            openAttachment(LINK, true, report);
            await flush();
        },
        click: async () => {
            void downloadAttachment(LINK, report);
            await flush();
        },
        retry: async () => {
            retryAttachment(LINK, true, report);
            await flush();
        },
        clear: async () => {
            clearAttachmentStore();
            await flush();
        },
        resetCounts: () => {
            driveMocks.authURLAccess.mockClear();
            driveMocks.downloadToStream.mockClear();
            report.mockClear();
            created.length = 0;
            revoked.length = 0;
        },
    };

    return scenario;
};

type Scenario = ReturnType<typeof createScenario>;

const downloadCapExceeded: DownloadBehavior = { chunks: [new Uint8Array(600), new Uint8Array(600)] };
const autoDownloadCapExceeded: DownloadBehavior = { chunks: [new Uint8Array(300), new Uint8Array(300)] };
const transientDownloadError: DownloadBehavior = { chunks: [], error: new ConnectionError('offline') };
const otherDownloadError: DownloadBehavior = { chunks: [], error: new Error('boom') };

const toLoading = async (s: Scenario) => {
    s.holdOpen();
    await s.card();
};
const toReady = async (s: Scenario) => {
    await s.card();
};
const toDownloading = async (s: Scenario) => {
    s.holdDownload();
    await s.card();
    await s.click();
};
const toDone = async (s: Scenario) => {
    s.file('image/png', 100);
    await s.card();
};
const toUnavailable = async (s: Scenario) => {
    s.openError(new ValidationError('Share not found', 2501));
    await s.card();
};
const toFailed = async (s: Scenario) => {
    s.openError(new ConnectionError('offline'));
    await s.card();
    s.file('application/pdf', 100);
};
const toDownloadFailed = async (s: Scenario, behavior: DownloadBehavior) => {
    await s.card();
    s.downloadWith(behavior);
    await s.click();
};

interface Expected {
    state: object;
    auth?: number;
    stream?: number;
    reports?: number;
    created?: number;
    revoked?: string[];
    download?: object;
}

interface Row {
    name: string;
    arrange?: (s: Scenario) => Promise<void> | void;
    event: (s: Scenario) => Promise<void> | void;
    expected: Expected;
}

const ABSENT = { status: 'loading' };
const READY_IDLE = { status: 'ready', download: { status: 'idle' } };
const READY_DONE = { status: 'ready', download: { status: 'done' } };
const TOO_LARGE = { status: 'ready', download: { status: 'failed', isTooLarge: true } };
const READY_DOWNLOADING = { status: 'ready', download: { status: 'downloading' } };

const rows: Row[] = [
    // absent
    {
        name: 'absent + open, small image: ready, auto-downloaded',
        event: (s) => {
            s.file('image/png', 100);
            return s.card();
        },
        expected: { state: READY_DONE, auth: 1, stream: 1, created: 1 },
    },
    {
        name: 'absent + open, small image whose bytes exceed the inline cap: auto-download fails, not too large, no report, no object URL',
        arrange: (s) => s.downloadWith(autoDownloadCapExceeded),
        event: (s) => {
            s.file('image/png', 100);
            return s.card();
        },
        expected: {
            state: { status: 'ready', download: { status: 'failed' } },
            download: { status: 'failed' },
            auth: 1,
            stream: 1,
        },
    },
    {
        name: 'absent + open, image above inline size: ready, not downloaded',
        event: (s) => {
            s.file('image/png', 600);
            return s.card();
        },
        expected: { state: READY_IDLE, auth: 1 },
    },
    {
        name: 'absent + open, small video: ready, not downloaded',
        event: (s) => {
            s.file('video/mp4', 100);
            return s.card();
        },
        expected: { state: READY_IDLE, auth: 1 },
    },
    {
        name: 'absent + open, other file: ready, not downloaded',
        event: (s) => s.card(),
        expected: { state: READY_IDLE, auth: 1 },
    },
    {
        name: 'absent + open, folder: unavailable',
        event: (s) => {
            s.folder();
            return s.card();
        },
        expected: { state: { status: 'unavailable' }, auth: 1 },
    },
    {
        name: 'absent + open fails not found: unavailable, no report',
        event: (s) => {
            s.openError(new ValidationError('Share not found', 2501));
            return s.card();
        },
        expected: { state: { status: 'unavailable' }, auth: 1 },
    },
    {
        name: 'absent + open fails transiently: failed, no report',
        event: (s) => {
            s.openError(new ConnectionError('offline'));
            return s.card();
        },
        expected: { state: { status: 'failed' }, auth: 1 },
    },
    {
        name: 'absent + open fails otherwise: unavailable, report',
        event: (s) => {
            s.openError(new Error('boom'));
            return s.card();
        },
        expected: { state: { status: 'unavailable' }, auth: 1, reports: 1 },
    },
    { name: 'absent + download click: nothing', event: (s) => s.click(), expected: { state: ABSENT } },

    // loading
    {
        name: 'loading + second card: no second call',
        arrange: toLoading,
        event: (s) => s.card(),
        expected: { state: { status: 'loading' } },
    },
    {
        name: 'loading + clear + open resolves to an image: entry not written back, no download, no object URL',
        arrange: async (s) => {
            s.file('image/png', 100);
            await toLoading(s);
        },
        event: async (s) => {
            await s.clear();
            await s.releaseOpen();
        },
        expected: { state: ABSENT },
    },
    {
        name: 'loading + clear + open fails otherwise: not written back, no report',
        arrange: async (s) => {
            s.openError(new Error('boom'));
            await toLoading(s);
        },
        event: async (s) => {
            await s.clear();
            await s.releaseOpen();
        },
        expected: { state: ABSENT },
    },

    // ready, idle
    {
        name: 'ready + download click: downloaded',
        arrange: toReady,
        event: (s) => s.click(),
        expected: { state: READY_DONE, stream: 1, created: 1 },
    },
    {
        name: 'ready + download fails transiently: failed, no report',
        arrange: toReady,
        event: async (s) => {
            s.downloadWith(transientDownloadError);
            await s.click();
        },
        expected: { state: { status: 'ready', download: { status: 'failed' } }, stream: 1 },
    },
    {
        name: 'ready + download fails otherwise: failed, report',
        arrange: toReady,
        event: async (s) => {
            s.downloadWith(otherDownloadError);
            await s.click();
        },
        expected: { state: { status: 'ready', download: { status: 'failed' } }, stream: 1, reports: 1 },
    },

    // ready, downloading
    {
        name: 'downloading + second click: same download, no second stream',
        arrange: toDownloading,
        event: (s) => s.click(),
        expected: { state: READY_DOWNLOADING },
    },
    {
        name: 'downloading + clear + download resolves: not written back, no object URL',
        arrange: toDownloading,
        event: async (s) => {
            await s.clear();
            await s.releaseDownload();
        },
        expected: { state: ABSENT },
    },
    {
        name: 'downloading + clear + download fails otherwise: not written back, no report',
        arrange: async (s) => {
            s.downloadWith(otherDownloadError);
            await toDownloading(s);
        },
        event: async (s) => {
            await s.clear();
            await s.releaseDownload();
        },
        expected: { state: ABSENT },
    },
    {
        name: 'downloading + release: done',
        arrange: toDownloading,
        event: (s) => s.releaseDownload(),
        expected: { state: READY_DONE, created: 1 },
    },

    // ready, done
    {
        name: 'done + clear: object URL revoked',
        arrange: toDone,
        event: (s) => s.clear(),
        expected: { state: ABSENT, revoked: ['blob:0'] },
    },

    // ready, failed download
    {
        name: 'download failed transiently + click: downloads again',
        arrange: (s) => toDownloadFailed(s, transientDownloadError),
        event: async (s) => {
            s.downloadWith({ chunks: [new Uint8Array(4)] });
            await s.click();
        },
        expected: { state: READY_DONE, stream: 1, created: 1 },
    },
    {
        name: 'auto-download over the inline cap + click: downloads again up to the max',
        arrange: async (s) => {
            s.downloadWith(autoDownloadCapExceeded);
            s.file('image/png', 100);
            await s.card();
        },
        event: (s) => s.click(),
        expected: { state: READY_DONE, download: { status: 'done' }, stream: 1, created: 1 },
    },
    {
        name: 'download too large + click: no network call',
        arrange: (s) => toDownloadFailed(s, downloadCapExceeded),
        event: (s) => s.click(),
        expected: { state: TOO_LARGE },
    },

    // unavailable
    {
        name: 'unavailable + retry: no call',
        arrange: toUnavailable,
        event: (s) => s.retry(),
        expected: { state: { status: 'unavailable' } },
    },

    // failed (transient)
    {
        name: 'failed + download click: no call',
        arrange: toFailed,
        event: (s) => s.click(),
        expected: { state: { status: 'failed' } },
    },
    {
        name: 'failed + retry: reopened, ready',
        arrange: toFailed,
        event: (s) => s.retry(),
        expected: { state: READY_IDLE, auth: 1 },
    },
];

describe('attachmentStore transitions', () => {
    let scenario: Scenario;

    beforeEach(() => {
        scenario = createScenario();
    });

    afterEach(() => {
        clearAttachmentStore();
        driveMocks.authURLAccess.mockReset();
        driveMocks.downloadToStream.mockReset();
    });

    it.each(rows)('$name', async ({ arrange, event, expected }) => {
        await arrange?.(scenario);
        scenario.resetCounts();

        await event(scenario);

        expect(getAttachmentSnapshot(LINK)).toMatchObject(expected.state);
        expect(driveMocks.authURLAccess).toHaveBeenCalledTimes(expected.auth ?? 0);
        expect(driveMocks.downloadToStream).toHaveBeenCalledTimes(expected.stream ?? 0);
        expect(scenario.report).toHaveBeenCalledTimes(expected.reports ?? 0);

        if (expected.download) {
            const snapshot = getAttachmentSnapshot(LINK);
            expect(snapshot.status === 'ready' && snapshot.download).toMatchObject(expected.download);
            expect(snapshot.status === 'ready' && 'isTooLarge' in snapshot.download).toBe(false);
        }

        expect(scenario.created).toHaveLength(expected.created ?? 0);
        expect(scenario.revoked).toEqual(expected.revoked ?? []);
    });
});
