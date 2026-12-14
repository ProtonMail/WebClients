import type { Mock } from 'vitest';

import { reportWasmCapability, restoreWasmReports } from '@proton/pass/lib/rust/monitoring/report';

import { createSentryService } from './sentry';

vi.mock('@proton/pass/lib/rust/monitoring/report', () => ({
    reportWasmCapability: vi.fn(),
    restoreWasmReports: vi.fn(),
}));
vi.mock('@proton/shared/lib/helpers/sentry', () => ({
    default: vi.fn(),
    setSentryEnabled: vi.fn(),
}));
vi.mock('@proton/shared/lib/helpers/promise', () => ({ wait: vi.fn(() => Promise.resolve()) }));
vi.mock('../../../lib/polyfills/shim', () => ({}));
vi.mock('../../../lib/utils/runtime', () => ({ isRuntimeActive: () => true, isRuntimeStale: () => false }));
vi.mock('../../config', () => ({ default: { API_URL: 'https://pass.proton.black/api' } }));

const restoreWasmReportsMock = restoreWasmReports as Mock;
const reportWasmCapabilityMock = reportWasmCapability as Mock;

const flushPromises = () => new Promise((resolve) => setTimeout(resolve, 0));

const createStorage = (stored: string[] | null) => ({
    getItem: vi.fn().mockResolvedValue(stored),
    setItem: vi.fn().mockResolvedValue(undefined),
});

describe('`createSentryService`', () => {
    beforeEach(() => vi.clearAllMocks());

    test('should restore the persisted WASM reports before reporting the capability', async () => {
        const calls: string[] = [];
        restoreWasmReportsMock.mockImplementation(() => calls.push('restore'));
        reportWasmCapabilityMock.mockImplementation(() => calls.push('capability'));
        const storage = createStorage(['network:worker-load']);

        createSentryService(storage as any);
        await flushPromises();

        expect(storage.getItem).toHaveBeenCalledWith('wasmReported');
        expect(restoreWasmReportsMock).toHaveBeenCalledWith(['network:worker-load'], expect.any(Function));
        expect(calls).toEqual(['restore', 'capability']);
    });

    test('should restore an empty list when nothing is persisted', async () => {
        createSentryService(createStorage(null) as any);
        await flushPromises();

        expect(restoreWasmReportsMock).toHaveBeenCalledWith([], expect.any(Function));
    });

    test('should write the reported keys to `storage.session`', async () => {
        const storage = createStorage([]);

        createSentryService(storage as any);
        await flushPromises();

        const persist = restoreWasmReportsMock.mock.calls[0][1];
        persist(['network:worker-load', 'compile:worker-load']);

        expect(storage.setItem).toHaveBeenCalledWith('wasmReported', ['network:worker-load', 'compile:worker-load']);
    });
});
