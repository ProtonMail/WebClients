import 'web-streams-polyfill/polyfill/es5';
import { featureFlagStore } from '@proton/drive/modules/flags';
import metrics from '@proton/metrics/metricsInstance';
import { MEMORY_DOWNLOAD_LIMIT } from '@proton/shared/lib/drive/constants';
import { getCookie } from '@proton/shared/lib/helpers/cookies';
import downloadFile from '@proton/shared/lib/helpers/downloadFile';
import type { UnleashClient } from '@proton/unleash/UnleashClient';

import { streamToBuffer } from '../../utils/stream';
import { initDownloadSW, isOPFSSupported, isServiceWorkersSupported, openDownloadStream } from './download';
import { FileSaver } from './fileSaver';
import { fileSaverLogDebug } from './fileSaverLogger';

vi.mock('@proton/shared/lib/helpers/cookies', () => ({
    getCookie: vi.fn(),
}));

vi.mock('@proton/shared/lib/helpers/downloadFile', () => ({
    __esModule: true,
    default: vi.fn(),
}));

// The real metrics client posts to the network, and the open request keeps the test worker from exiting
vi.mock('@proton/metrics/metricsInstance', () => ({
    default: { drive_download_mechanism_success_rate_total: { increment: vi.fn() } },
}));

vi.mock('../../utils/stream', () => ({
    streamToBuffer: vi.fn(),
}));

vi.mock('./download', () => ({
    initDownloadSW: vi.fn(),
    isServiceWorkersSupported: vi.fn(() => true),
    openDownloadStream: vi.fn(),
    isOPFSSupported: vi.fn(() => true),
}));

vi.mock('./fileSaverLogger.ts', () => ({
    fileSaverLogDebug: vi.fn(),
}));

const mockStorageEstimate = vi.fn();
const mockGetDirectory = vi.fn();
Object.defineProperty(global.navigator, 'storage', {
    value: {
        estimate: mockStorageEstimate,
        getDirectory: mockGetDirectory,
    },
    configurable: true,
});

const mockUnleashStore = {
    isEnabled: vi.fn().mockReturnValue(false),
    getVariant: vi.fn().mockReturnValue({
        enabled: false,
        name: 'base-memory',
    }),
};
featureFlagStore.getState().setClient(mockUnleashStore as unknown as UnleashClient);
const getCookieMock = vi.mocked(getCookie);
const isServiceWorkersSupportedMock = vi.mocked(isServiceWorkersSupported);
const isOPFSSupportedMock = vi.mocked(isOPFSSupported);
const openDownloadStreamMock = vi.mocked(openDownloadStream);
const initDownloadSWMock = vi.mocked(initDownloadSW);
const streamToBufferMock = vi.mocked(streamToBuffer);
const mockLog = vi.mocked(fileSaverLogDebug);
const mechanismMetricMock = vi.mocked(metrics.drive_download_mechanism_success_rate_total.increment);
const MB = 1024 * 1024;
const GB = 1024 * MB;

const quotaExceededError = () => new DOMException('Quota exceeded', 'QuotaExceededError');

// OPFS whose truncate fails above a ceiling, like Chrome incognito (Chrome 158: estimate 10 GiB, truncate up to
// 2045 MiB; writes then succeed up to the reserved size). writeCeiling models OPFS accepting less than reserved.
const mockOPFS = ({ truncateCeiling = Infinity, writeCeiling = Infinity } = {}) => {
    let written = 0;
    const writable = {
        truncate: vi.fn(async (size: number) => {
            if (size > truncateCeiling) {
                throw quotaExceededError();
            }
        }),
        write: vi.fn(async (chunk: Uint8Array<ArrayBuffer>) => {
            if (written + chunk.byteLength > writeCeiling) {
                throw quotaExceededError();
            }
            written += chunk.byteLength;
        }),
        close: vi.fn().mockResolvedValue(undefined),
        abort: vi.fn().mockResolvedValue(undefined),
    };
    const fileHandle = {
        createWritable: vi.fn().mockResolvedValue(writable),
        getFile: vi.fn().mockResolvedValue(new File([], 'archive.zip')),
    };
    const root = {
        getFileHandle: vi.fn().mockResolvedValue(fileHandle),
        removeEntry: vi.fn().mockResolvedValue(undefined),
    };
    mockGetDirectory.mockResolvedValue(root);
    return { writable, root };
};

// Stream readable by both OPFS (getReader) and SW (pipeTo), with chunks summing to the given size
const mockDownloadStream = (size: number, chunkCount = 4) => {
    const chunk = { byteLength: size / chunkCount } as Uint8Array<ArrayBuffer>;
    const read = vi.fn();
    for (let i = 0; i < chunkCount; i++) {
        read.mockResolvedValueOnce({ done: false, value: chunk });
    }
    read.mockResolvedValue({ done: true });
    const reader = { read, releaseLock: vi.fn() };
    const stream = new ReadableStream<Uint8Array<ArrayBuffer>>();
    (stream as any).getReader = vi.fn(() => reader);
    (stream as any).pipeTo = vi.fn().mockResolvedValue(undefined);
    return { stream, reader };
};

describe('FileSaver', () => {
    let fileSaver: FileSaver;

    beforeEach(() => {
        vi.useFakeTimers();
        vi.clearAllMocks();
        fileSaver = new FileSaver();
    });

    afterEach(() => {
        vi.runOnlyPendingTimers();
        vi.useRealTimers();
    });

    describe('selectMechanismForDownload', () => {
        beforeEach(() => {
            vi.clearAllMocks();
            fileSaver = new FileSaver();

            getCookieMock.mockReturnValue(undefined);
            mockUnleashStore.isEnabled.mockReturnValue(false);
            mockUnleashStore.getVariant.mockReturnValue({
                enabled: false,
                name: 'base-memory',
            });
            isServiceWorkersSupportedMock.mockReturnValue(true);
            mockStorageEstimate.mockResolvedValue({
                quota: 0,
                usage: 0,
            });
        });

        describe('E2E mechanism selection', () => {
            it('should return "memory" when E2E cookie is set to memory', async () => {
                getCookieMock.mockReturnValue('memory');
                const result = await fileSaver.selectMechanismForDownload(1000);
                expect(result).toBe('memory');
                expect(getCookieMock).toHaveBeenCalledWith('DriveE2EDownloadMechanism');
            });

            it('should return "opfs" when E2E cookie is set to opfs', async () => {
                getCookieMock.mockReturnValue('opfs');
                const result = await fileSaver.selectMechanismForDownload(1000);
                expect(result).toBe('opfs');
            });

            it('should ignore invalid E2E cookie values', async () => {
                getCookieMock.mockReturnValue('invalid_mechanism');
                const result = await fileSaver.selectMechanismForDownload(100);
                expect(result).toBe('memory');
            });
        });

        describe('memory threshold logic', () => {
            it('should return "memory" for small files', async () => {
                const smallSize = 100 * 1024 * 1024;
                const result = await fileSaver.selectMechanismForDownload(smallSize);
                expect(result).toBe('memory');
            });

            it('should not return "memory" for large files', async () => {
                const largeSize = 1000 * 1024 * 1024;
                const result = await fileSaver.selectMechanismForDownload(largeSize);
                expect(result).toBe('sw');
            });
        });

        describe('OPFS mechanism selection', () => {
            beforeEach(() => {
                mockStorageEstimate.mockResolvedValue({
                    quota: 2000 * 1024 * 1024, // 2GB
                    usage: 100 * 1024 * 1024, // 100MB
                });
            });

            it('should return "opfs" when all conditions are met', async () => {
                const size = 500 * 1024 * 1024; // 500MB
                const result = await fileSaver.selectMechanismForDownload(size);
                expect(result).toBe('opfs');
            });

            it('should not return "opfs" when useSWFallback is true', async () => {
                fileSaver.useSWFallback = true;
                const size = 500 * 1024 * 1024;
                const result = await fileSaver.selectMechanismForDownload(size);
                expect(result).toBe('sw');
            });

            it('should not return "opfs" when storage is insufficient', async () => {
                mockStorageEstimate.mockResolvedValue({
                    quota: 1000 * 1024 * 1024, // 1GB
                    usage: 900 * 1024 * 1024, // 900MB
                });
                const size = 500 * 1024 * 1024;
                const result = await fileSaver.selectMechanismForDownload(size);
                expect(result).toBe('sw');
            });
        });

        describe('memory limits selection', () => {
            it('should use memory when file size is below MEMORY_DOWNLOAD_LIMIT', async () => {
                const size = MEMORY_DOWNLOAD_LIMIT - MB;
                const result = await fileSaver.selectMechanismForDownload(size);
                expect(result).toBe('memory');
            });

            it('should not use memory when file size is at or above MEMORY_DOWNLOAD_LIMIT', async () => {
                const size = MEMORY_DOWNLOAD_LIMIT + MB;
                const result = await fileSaver.selectMechanismForDownload(size);
                expect(result).toBe('sw');
            });
        });

        describe('fallback mechanisms', () => {
            it('should return "memory_fallback" when service workers are unsupported for big files', async () => {
                isServiceWorkersSupportedMock.mockReturnValue(false);
                const result = await fileSaver.selectMechanismForDownload(MB * 1000);
                expect(result).toBe('memory_fallback');
            });

            it('should return "sw" as final fallback for big files', async () => {
                const result = await fileSaver.selectMechanismForDownload(MB * 1000);
                expect(result).toBe('sw');
            });
        });
    });

    describe('saveAsFile', () => {
        const mockStream = new ReadableStream({
            start(controller) {
                controller.enqueue(new Uint8Array([1]));
                controller.close();
            },
        });
        const mockMeta = {
            filename: 'test.txt',
            mimeType: 'text/plain',
            size: 100 * MB,
            downloadId: 'download-1',
        };

        beforeEach(() => {
            vi.clearAllMocks();
            // No OPFS unless a test grants quota, whatever an earlier test left in the mock
            mockStorageEstimate.mockResolvedValue({ quota: 0, usage: 0 });
            getCookieMock.mockReturnValue(undefined);
            streamToBufferMock.mockResolvedValue([new Uint8Array([1, 2, 3])]);
            openDownloadStreamMock.mockResolvedValue(new WritableStream());
            initDownloadSWMock.mockResolvedValue(undefined);
        });

        it('should use saveViaBuffer for memory mechanism', async () => {
            getCookieMock.mockReturnValue('memory');

            await fileSaver.saveAsFile(mockStream, mockMeta);

            expect(mockLog).toHaveBeenCalledWith(expect.stringContaining('mechanism: memory'));
            expect(streamToBufferMock).toHaveBeenCalled();
        });

        it('should use saveViaBuffer for memory_fallback mechanism', async () => {
            getCookieMock.mockReturnValue(undefined);
            isServiceWorkersSupportedMock.mockReturnValue(false);
            const largeMeta = { ...mockMeta, size: 1000 * MB };

            await fileSaver.saveAsFile(mockStream, largeMeta);

            expect(mockLog).toHaveBeenCalledWith(expect.stringContaining('mechanism: memory_fallback'));
            expect(streamToBufferMock).toHaveBeenCalled();
        });

        it('should use saveViaOPFS for opfs mechanism', async () => {
            // Mock the read stream
            const mockStreamReader = {
                read: vi
                    .fn()
                    .mockResolvedValueOnce({ done: false, value: new Uint8Array([1]) })
                    .mockResolvedValueOnce({ done: false, value: new Uint8Array([2]) })
                    .mockResolvedValueOnce({ done: true }),
                releaseLock: vi.fn(),
            };
            const mockWritable = {
                write: vi.fn().mockResolvedValue(undefined),
                close: vi.fn().mockResolvedValue(undefined),
                truncate: vi.fn().mockResolvedValue(undefined),
            };

            const mockStream = new ReadableStream({
                start(controller) {
                    controller.enqueue(new Uint8Array([1, 2, 3]));
                    controller.close();
                },
            });
            (mockStream as any).getReader = () => mockStreamReader;

            getCookieMock.mockReturnValue('opfs');
            mockStorageEstimate.mockResolvedValue({
                quota: 2000 * MB,
                usage: 100 * MB,
            });

            const mockFile = new File([], 'test.txt');
            const mockFileHandle = {
                createWritable: vi.fn().mockResolvedValue(mockWritable),
                getFile: vi.fn().mockResolvedValue(mockFile),
            };
            const mockRoot = {
                getFileHandle: vi.fn().mockResolvedValue(mockFileHandle),
                removeEntry: vi.fn().mockResolvedValue(undefined),
            };
            mockGetDirectory.mockResolvedValue(mockRoot);

            await fileSaver.saveAsFile(mockStream, mockMeta);

            expect(mockLog).toHaveBeenCalledWith('Saving via OPFS');
            expect(mockGetDirectory).toHaveBeenCalled();
            expect(mockRoot.getFileHandle).toHaveBeenCalledWith('test.txt', { create: true });
            expect(mockFileHandle.createWritable).toHaveBeenCalled();
            expect(mockStreamReader.read).toHaveBeenCalled();
            expect(mockWritable.write).toHaveBeenCalled();
            expect(mockWritable.close).toHaveBeenCalled();
            expect(mockStreamReader.releaseLock).toHaveBeenCalled();
            expect(mockFileHandle.getFile).toHaveBeenCalled();
            expect(downloadFile).toHaveBeenCalledWith(mockFile, 'test.txt');
        });

        it('should surface the write error instead of closing an errored OPFS writable', async () => {
            const writeError = new DOMException('Quota exceeded', 'QuotaExceededError');
            const mockStreamReader = {
                read: vi.fn().mockResolvedValueOnce({ done: false, value: new Uint8Array([1]) }),
                releaseLock: vi.fn(),
            };
            const mockWritable = {
                write: vi.fn().mockRejectedValue(writeError),
                close: vi.fn().mockRejectedValue(new TypeError('Cannot close a ERRORED writable stream')),
                abort: vi.fn().mockResolvedValue(undefined),
                truncate: vi.fn().mockResolvedValue(undefined),
            };

            const mockStream = new ReadableStream();
            (mockStream as any).getReader = () => mockStreamReader;

            getCookieMock.mockReturnValue('opfs');
            const mockFileHandle = {
                createWritable: vi.fn().mockResolvedValue(mockWritable),
                getFile: vi.fn(),
            };
            const mockRoot = {
                getFileHandle: vi.fn().mockResolvedValue(mockFileHandle),
                removeEntry: vi.fn().mockResolvedValue(undefined),
            };
            mockGetDirectory.mockResolvedValue(mockRoot);

            await expect(fileSaver.saveAsFile(mockStream, mockMeta)).rejects.toBe(writeError);

            expect(mockWritable.close).not.toHaveBeenCalled();
            expect(mockWritable.abort).toHaveBeenCalledWith(writeError);
            expect(mockStreamReader.releaseLock).toHaveBeenCalled();
            expect(mockRoot.removeEntry).toHaveBeenCalledWith('test.txt');
        });

        it('should fall back to SW before reading the stream when OPFS cannot reserve the size', async () => {
            const mockWritable = {
                write: vi.fn(),
                abort: vi.fn().mockResolvedValue(undefined),
                truncate: vi.fn().mockRejectedValue(new DOMException('Quota exceeded', 'QuotaExceededError')),
            };
            const mockSaveStream = new WritableStream();
            const mockStream = new ReadableStream();
            (mockStream as any).pipeTo = vi.fn().mockResolvedValue(undefined);

            getCookieMock.mockReturnValue('opfs');
            initDownloadSWMock.mockResolvedValue(undefined);
            openDownloadStreamMock.mockResolvedValue(mockSaveStream);
            const mockRoot = {
                getFileHandle: vi.fn().mockResolvedValue({ createWritable: vi.fn().mockResolvedValue(mockWritable) }),
                removeEntry: vi.fn().mockResolvedValue(undefined),
            };
            mockGetDirectory.mockResolvedValue(mockRoot);

            await fileSaver.saveAsFile(mockStream, mockMeta);

            expect(mockWritable.truncate).toHaveBeenCalledWith(mockMeta.size);
            expect(mockWritable.write).not.toHaveBeenCalled();
            expect(mockWritable.abort).toHaveBeenCalled();
            expect(mockRoot.removeEntry).toHaveBeenCalledWith('test.txt');
            expect(mockStream.pipeTo).toHaveBeenCalledWith(mockSaveStream, expect.anything());
            // Smaller downloads later in the session can still use OPFS
            expect(fileSaver.useSWFallback).toBe(false);
        });

        it('should fall back to SW when the reservation fails with a non-quota error', async () => {
            const mockWritable = {
                write: vi.fn(),
                abort: vi.fn().mockResolvedValue(undefined),
                truncate: vi.fn().mockRejectedValue(new DOMException('Invalid state', 'InvalidStateError')),
            };
            const mockSaveStream = new WritableStream();
            const mockStream = new ReadableStream();
            (mockStream as any).pipeTo = vi.fn().mockResolvedValue(undefined);

            getCookieMock.mockReturnValue('opfs');
            initDownloadSWMock.mockResolvedValue(undefined);
            openDownloadStreamMock.mockResolvedValue(mockSaveStream);
            const mockRoot = {
                getFileHandle: vi.fn().mockResolvedValue({ createWritable: vi.fn().mockResolvedValue(mockWritable) }),
                removeEntry: vi.fn().mockResolvedValue(undefined),
            };
            mockGetDirectory.mockResolvedValue(mockRoot);

            await fileSaver.saveAsFile(mockStream, mockMeta);

            expect(mockWritable.write).not.toHaveBeenCalled();
            expect(mockWritable.abort).toHaveBeenCalled();
            expect(mockRoot.removeEntry).toHaveBeenCalledWith('test.txt');
            expect(mockStream.pipeTo).toHaveBeenCalledWith(mockSaveStream, expect.anything());
        });

        it('should fall back to SW when aborting the writable fails', async () => {
            const mockWritable = {
                write: vi.fn(),
                abort: vi.fn().mockRejectedValue(new Error('abort failed')),
                truncate: vi.fn().mockRejectedValue(new DOMException('Quota exceeded', 'QuotaExceededError')),
            };
            const mockSaveStream = new WritableStream();
            const mockStream = new ReadableStream();
            (mockStream as any).pipeTo = vi.fn().mockResolvedValue(undefined);

            getCookieMock.mockReturnValue('opfs');
            initDownloadSWMock.mockResolvedValue(undefined);
            openDownloadStreamMock.mockResolvedValue(mockSaveStream);
            const mockRoot = {
                getFileHandle: vi.fn().mockResolvedValue({ createWritable: vi.fn().mockResolvedValue(mockWritable) }),
                removeEntry: vi.fn().mockResolvedValue(undefined),
            };
            mockGetDirectory.mockResolvedValue(mockRoot);

            await fileSaver.saveAsFile(mockStream, mockMeta);

            expect(mockWritable.write).not.toHaveBeenCalled();
            expect(mockRoot.removeEntry).toHaveBeenCalledWith('test.txt');
            expect(mockStream.pipeTo).toHaveBeenCalledWith(mockSaveStream, expect.anything());
        });

        it('should fall back to SW when removing the OPFS entry fails', async () => {
            const mockWritable = {
                write: vi.fn(),
                abort: vi.fn().mockResolvedValue(undefined),
                truncate: vi.fn().mockRejectedValue(new DOMException('Quota exceeded', 'QuotaExceededError')),
            };
            const mockSaveStream = new WritableStream();
            const mockStream = new ReadableStream();
            (mockStream as any).pipeTo = vi.fn().mockResolvedValue(undefined);

            getCookieMock.mockReturnValue('opfs');
            initDownloadSWMock.mockResolvedValue(undefined);
            openDownloadStreamMock.mockResolvedValue(mockSaveStream);
            const mockRoot = {
                getFileHandle: vi.fn().mockResolvedValue({ createWritable: vi.fn().mockResolvedValue(mockWritable) }),
                removeEntry: vi.fn().mockRejectedValue(new Error('remove failed')),
            };
            mockGetDirectory.mockResolvedValue(mockRoot);

            await fileSaver.saveAsFile(mockStream, mockMeta);

            expect(mockWritable.write).not.toHaveBeenCalled();
            expect(mockRoot.removeEntry).toHaveBeenCalledTimes(1);
            expect(mockStream.pipeTo).toHaveBeenCalledWith(mockSaveStream, expect.anything());
        });

        it('should use saveViaDownload for SW mechanism', async () => {
            initDownloadSWMock.mockResolvedValue(undefined);

            const mockAbortController = {
                signal: {
                    addEventListener: vi.fn(),
                },
                abort: vi.fn(),
            };
            global.AbortController = vi.fn(function () {
                return mockAbortController;
            }) as unknown as typeof AbortController;

            const mockSaveStream = new WritableStream();
            const mockStream = new ReadableStream({
                start(controller) {
                    controller.enqueue(new Uint8Array([1, 2, 3]));
                    controller.close();
                },
            });
            (mockStream as any).pipeTo = vi.fn().mockResolvedValue(undefined);

            mockUnleashStore.isEnabled.mockReturnValue(false);
            isServiceWorkersSupportedMock.mockReturnValue(true);
            openDownloadStreamMock.mockResolvedValue(mockSaveStream);
            const largeMeta = { ...mockMeta, size: 1000 * MB };

            await fileSaver.saveAsFile(mockStream, largeMeta);

            // Verify the service worker path was taken
            expect(mockLog).toHaveBeenCalledWith(expect.stringContaining('mechanism: sw'));
            expect(initDownloadSWMock).toHaveBeenCalled();
            expect(openDownloadStreamMock).toHaveBeenCalledWith(
                largeMeta,
                expect.objectContaining({ onCancel: expect.any(Function) })
            );
            expect(mockStream.pipeTo).toHaveBeenCalledWith(
                mockSaveStream,
                expect.objectContaining({ preventCancel: true })
            );
            expect(mockAbortController.signal.addEventListener).toHaveBeenCalledWith('abort', expect.any(Function));
        });

        it('should handle errors during save', async () => {
            streamToBufferMock.mockRejectedValue(new Error('Save failed'));

            await expect(fileSaver.saveAsFile(mockStream, mockMeta)).rejects.toThrow('Download failed');

            expect(mockLog).toHaveBeenCalledWith(expect.stringContaining('failed'));
        });
    });

    describe('quota truthfulness', () => {
        const regimes = {
            // OPFS holds what the estimate reports
            truthful: {},
            // Chrome incognito: the estimate reports 10 GiB, OPFS holds about 2 GiB
            inflated: { truncateCeiling: 2045 * MB },
        };
        const meta = { downloadId: 'download-1', filename: 'archive.zip', mimeType: 'application/zip' };

        beforeEach(() => {
            getCookieMock.mockReturnValue(undefined);
            isOPFSSupportedMock.mockResolvedValue(true);
            isServiceWorkersSupportedMock.mockReturnValue(true);
            initDownloadSWMock.mockResolvedValue(undefined);
            openDownloadStreamMock.mockResolvedValue(new WritableStream());
            streamToBufferMock.mockResolvedValue([new Uint8Array([1])]);
            mockStorageEstimate.mockResolvedValue({ quota: 10 * GB, usage: 0 });
        });

        it.each`
            band                               | size                          | regime        | selected    | used
            ${'memory'}                        | ${MEMORY_DOWNLOAD_LIMIT - MB} | ${'truthful'} | ${'memory'} | ${'memory'}
            ${'memory'}                        | ${MEMORY_DOWNLOAD_LIMIT - MB} | ${'inflated'} | ${'memory'} | ${'memory'}
            ${'OPFS, fits the incognito cap'}  | ${1.5 * GB}                   | ${'truthful'} | ${'opfs'}   | ${'opfs'}
            ${'OPFS, fits the incognito cap'}  | ${1.5 * GB}                   | ${'inflated'} | ${'opfs'}   | ${'opfs'}
            ${'OPFS, above the incognito cap'} | ${3 * GB}                     | ${'truthful'} | ${'opfs'}   | ${'opfs'}
            ${'OPFS, above the incognito cap'} | ${3 * GB}                     | ${'inflated'} | ${'opfs'}   | ${'sw'}
            ${'SW'}                            | ${6 * GB}                     | ${'truthful'} | ${'sw'}     | ${'sw'}
            ${'SW'}                            | ${6 * GB}                     | ${'inflated'} | ${'sw'}     | ${'sw'}
        `(
            '$band band with $regime quota: selects $selected, saves with $used',
            async ({
                size,
                regime,
                selected,
                used,
            }: {
                size: number;
                regime: keyof typeof regimes;
                selected: string;
                used: string;
            }) => {
                const { writable } = mockOPFS(regimes[regime]);
                const { stream, reader } = mockDownloadStream(size);

                await expect(fileSaver.selectMechanismForDownload(size)).resolves.toBe(selected);
                await fileSaver.saveAsFile(stream, { ...meta, size });

                expect(reader.read).toHaveBeenCalledTimes(used === 'opfs' ? 5 : 0);
                expect(stream.pipeTo).toHaveBeenCalledTimes(used === 'sw' ? 1 : 0);
                expect(streamToBufferMock).toHaveBeenCalledTimes(used === 'memory' ? 1 : 0);
                expect(writable.write).toHaveBeenCalledTimes(used === 'opfs' ? 4 : 0);
                expect(mechanismMetricMock).toHaveBeenCalledWith({
                    status: 'success',
                    retry: 'false',
                    mechanism: used,
                });
                expect(fileSaver.useSWFallback).toBe(false);
            }
        );

        it('should log the estimate next to the size OPFS refused', async () => {
            const size = 3 * GB;
            mockOPFS(regimes.inflated);
            const { stream } = mockDownloadStream(size);

            // The usage includes what is already in OPFS --> rounded like the sizes
            mockStorageEstimate.mockResolvedValue({ quota: 10 * GB, usage: 150 * MB + 123 });

            await fileSaver.saveAsFile(stream, { ...meta, size });

            expect(mockLog).toHaveBeenCalledWith('OPFS quota failure: reservation', {
                quotaMiB: 10200,
                usageMiB: 100,
                sizeMiB: 3000,
                bytesWrittenMiB: undefined,
                error: 'QuotaExceededError',
            });
        });

        it('should fall back to SW when the estimate fails while logging a refused reservation', async () => {
            const size = 3 * GB;
            mockOPFS(regimes.inflated);
            const { stream } = mockDownloadStream(size);
            mockStorageEstimate
                .mockResolvedValueOnce({ quota: 10 * GB, usage: 0 })
                .mockRejectedValueOnce(new Error('estimate failed'));

            await fileSaver.saveAsFile(stream, { ...meta, size });

            expect(stream.pipeTo).toHaveBeenCalledTimes(1);
            expect(mockLog).toHaveBeenCalledWith(
                'OPFS quota failure: reservation',
                expect.objectContaining({ quotaMiB: undefined, usageMiB: undefined })
            );
        });

        it('should not log a reservation refused for another reason as a quota failure', async () => {
            const size = GB;
            const { writable } = mockOPFS();
            writable.truncate.mockRejectedValueOnce(new DOMException('Busy', 'NoModificationAllowedError'));
            const { stream } = mockDownloadStream(size);

            await fileSaver.saveAsFile(stream, { ...meta, size });

            expect(stream.pipeTo).toHaveBeenCalledTimes(1);
            expect(mockLog).toHaveBeenCalledWith('OPFS reservation failed: NoModificationAllowedError');
            expect(mockLog).not.toHaveBeenCalledWith('OPFS quota failure: reservation', expect.anything());
        });

        it('should count a blob fallback after SW fails to start as memory_fallback', async () => {
            const size = 3 * GB;
            mockOPFS(regimes.inflated);
            initDownloadSWMock.mockRejectedValue(new Error('SW unavailable'));
            const { stream } = mockDownloadStream(size);

            await fileSaver.saveAsFile(stream, { ...meta, size });

            expect(stream.pipeTo).not.toHaveBeenCalled();
            expect(mechanismMetricMock).toHaveBeenLastCalledWith({
                status: 'success',
                retry: 'false',
                mechanism: 'memory_fallback',
            });
        });

        it('should fail once on a mid-stream QuotaExceededError and save the retry with SW', async () => {
            const size = 1.5 * GB;
            // The reservation passes, but OPFS accepts less than reserved
            const { writable, root } = mockOPFS({ writeCeiling: GB });
            const first = mockDownloadStream(size);

            const error = await fileSaver.saveAsFile(first.stream, { ...meta, size }).catch((e) => e);

            expect(error).toBeInstanceOf(DOMException);
            expect(error.name).toBe('QuotaExceededError');
            expect(writable.abort).toHaveBeenCalledWith(error);
            expect(root.removeEntry).toHaveBeenCalledWith('archive.zip');
            // No hidden restart: the consumed stream is never handed to SW
            expect(first.stream.pipeTo).not.toHaveBeenCalled();
            expect(fileSaver.useSWFallback).toBe(true);
            expect(mockLog).toHaveBeenCalledWith('OPFS quota failure: write', {
                quotaMiB: 10200,
                usageMiB: 0,
                sizeMiB: 1500,
                bytesWrittenMiB: 700,
                error: 'QuotaExceededError',
            });
            expect(mechanismMetricMock).toHaveBeenCalledWith({ status: 'failure', retry: 'false', mechanism: 'opfs' });

            const retry = mockDownloadStream(size);
            await expect(fileSaver.selectMechanismForDownload(size)).resolves.toBe('sw');
            await fileSaver.saveAsFile(retry.stream, { ...meta, size });

            expect(retry.stream.pipeTo).toHaveBeenCalledTimes(1);
            expect(retry.reader.read).not.toHaveBeenCalled();
            expect(mechanismMetricMock).toHaveBeenLastCalledWith({
                status: 'success',
                retry: 'false',
                mechanism: 'sw',
            });
        });

        it('should keep using OPFS after a mid-stream error that is not about quota', async () => {
            const size = 1.5 * GB;
            const { writable } = mockOPFS();
            writable.write.mockRejectedValueOnce(new DOMException('Invalid state', 'InvalidStateError'));
            const { stream } = mockDownloadStream(size);

            await expect(fileSaver.saveAsFile(stream, { ...meta, size })).rejects.toThrow('Invalid state');

            expect(fileSaver.useSWFallback).toBe(false);
            await expect(fileSaver.selectMechanismForDownload(size)).resolves.toBe('opfs');
        });

        it('should count a failure after the OPFS fallback under SW', async () => {
            const size = 3 * GB;
            mockOPFS(regimes.inflated);
            const { stream } = mockDownloadStream(size);
            vi.mocked(stream.pipeTo).mockRejectedValue(new Error('SW failed'));

            await expect(fileSaver.saveAsFile(stream, { ...meta, size })).rejects.toThrow('SW failed');

            expect(mechanismMetricMock).toHaveBeenCalledWith({ status: 'failure', retry: 'false', mechanism: 'sw' });
        });
    });

    describe('isFallbackLimitExceeded', () => {
        beforeEach(() => {
            isServiceWorkersSupportedMock.mockReturnValue(false);
            isOPFSSupportedMock.mockResolvedValue(false);
        });

        it('should return false when file size is within MEMORY_DOWNLOAD_LIMIT', async () => {
            await expect(fileSaver.wouldExceeedMemoryLImit(MEMORY_DOWNLOAD_LIMIT - MB)).resolves.toBe(false);
        });

        it('should return true when file exceeds MEMORY_DOWNLOAD_LIMIT with memory fallback', async () => {
            await expect(fileSaver.wouldExceeedMemoryLImit(MEMORY_DOWNLOAD_LIMIT + MB)).resolves.toBe(true);
        });

        it('should return false at exactly MEMORY_DOWNLOAD_LIMIT without memory fallback', async () => {
            await expect(fileSaver.wouldExceeedMemoryLImit(MEMORY_DOWNLOAD_LIMIT)).resolves.toBe(false);
        });
    });
});
