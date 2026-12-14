import type { Mock } from 'vitest';

import { isEdgeChromium, isSafari } from '@proton/shared/lib/helpers/browser';
import { captureMessage, setSentryTags } from '@proton/shared/lib/helpers/sentry';

import { hasWASMSupport } from '../../../utils/dom/wasm';
import type * as ReportModule from './report';
import { deriveWasmCapability, reportWasmCapability, reportWasmFailure, reportWasmPanic } from './report';

vi.mock('@proton/shared/lib/helpers/sentry', () => ({ captureMessage: vi.fn(), setSentryTags: vi.fn() }));
vi.mock('@proton/shared/lib/helpers/browser', () => ({ isEdgeChromium: vi.fn(), isSafari: vi.fn() }));
vi.mock('../../../utils/dom/wasm', () => ({ hasWASMSupport: vi.fn() }));

const captureMessageMock = captureMessage as Mock;
const setSentryTagsMock = setSentryTags as Mock;
const hasWASMSupportMock = hasWASMSupport as Mock;
const isEdgeChromiumMock = isEdgeChromium as Mock;
const isSafariMock = isSafari as Mock;

/* The dedupe set lives as long as the module: each test
 * uses a distinct category/entrypoint pair */
beforeEach(() => vi.clearAllMocks());

describe('`reportWasmFailure`', () => {
    test('should report a load failure as an info message with categorized tags', () => {
        reportWasmFailure({
            error: new Error('Loading chunk rust.main failed'),
            entrypoint: 'worker-load',
            actor: 'background',
        });

        expect(captureMessageMock).toHaveBeenCalledTimes(1);
        expect(captureMessageMock).toHaveBeenCalledWith('Rust WASM failure: network', {
            level: 'info',
            fingerprint: ['wasm', 'network', 'worker-load'],
            tags: {
                'wasm.category': 'network',
                'wasm.entrypoint': 'worker-load',
                'wasm.build': BUILD_TARGET,
                'wasm.online': 'true',
                'wasm.actor': 'background',
            },
            extra: { error: { name: 'Error', message: 'Loading chunk rust.main failed' } },
        });
    });

    test('should use the category override', () => {
        reportWasmFailure({ error: new Error('opaque'), entrypoint: 'worker-load', category: 'chrome-bfe' });
        expect(captureMessageMock.mock.calls[0][0]).toBe('Rust WASM failure: chrome-bfe');
    });

    test('should report the same category and entrypoint only once', () => {
        const report = () => reportWasmFailure({ error: new Error('ChromeMethodBFE'), entrypoint: 'ui-load' });

        report();
        report();

        expect(captureMessageMock).toHaveBeenCalledTimes(1);
        expect(captureMessageMock.mock.calls[0][0]).toBe('Rust WASM failure: chrome-bfe');
    });
});

describe('`reportWasmPanic`', () => {
    test('should report a panic without its message to avoid leaking the call argument', () => {
        reportWasmPanic(new WebAssembly.RuntimeError('unreachable: user@secret.example'), 'is_email_valid', 'web');

        const [message, context] = captureMessageMock.mock.calls[0];
        expect(message).toBe('Rust WASM failure: panic');
        expect(context.fingerprint).toEqual(['wasm', 'panic', 'is_email_valid']);
        expect(context.extra).toEqual({ error: { name: 'RuntimeError' } });
        expect(JSON.stringify(context)).not.toContain('secret.example');
    });

    test('should ignore errors returned by rust', () => {
        reportWasmPanic(new Error('PrefixEmpty'), 'validate_alias_prefix');
        expect(captureMessageMock).not.toHaveBeenCalled();
    });
});

describe('`deriveWasmCapability`', () => {
    test('should be `supported` when the probe passes', () => {
        hasWASMSupportMock.mockReturnValue(true);
        expect(deriveWasmCapability()).toBe('supported');
    });

    test('should be `edge-enhanced-security` when blocked on Edge', () => {
        hasWASMSupportMock.mockReturnValue(false);
        isEdgeChromiumMock.mockReturnValue(true);
        expect(deriveWasmCapability()).toBe('edge-enhanced-security');
    });

    test('should be `safari-lockdown` when blocked on Safari', () => {
        hasWASMSupportMock.mockReturnValue(false);
        isEdgeChromiumMock.mockReturnValue(false);
        isSafariMock.mockReturnValue(true);
        expect(deriveWasmCapability()).toBe('safari-lockdown');
    });

    test('should be `blocked-unknown` when blocked for no recognized reason', () => {
        hasWASMSupportMock.mockReturnValue(false);
        isEdgeChromiumMock.mockReturnValue(false);
        isSafariMock.mockReturnValue(false);
        expect(deriveWasmCapability()).toBe('blocked-unknown');
    });
});

describe('`restoreWasmReports`', () => {
    /** Fresh module registry: the dedupe set is module state */
    const loadFreshReporter = async () => {
        vi.resetModules();
        const reporter: typeof ReportModule = await import('./report');
        const sentry = (await import('@proton/shared/lib/helpers/sentry')) as unknown as Record<string, Mock>;

        return { reporter, captureMessage: sentry.captureMessage, setSentryTags: sentry.setSentryTags };
    };

    const networkFailure = (entrypoint: 'worker-load' | 'ui-load') => ({
        error: new Error('Failed to fetch'),
        entrypoint,
    });

    test('should not report a key restored from a previous context', async () => {
        const { reporter, captureMessage } = await loadFreshReporter();
        reporter.restoreWasmReports(['network:worker-load'], vi.fn());

        reporter.reportWasmFailure(networkFailure('worker-load'));
        expect(captureMessage).not.toHaveBeenCalled();

        reporter.reportWasmFailure(networkFailure('ui-load'));
        expect(captureMessage).toHaveBeenCalledTimes(1);
        expect(captureMessage.mock.calls[0][0]).toBe('Rust WASM failure: network');
        expect(captureMessage.mock.calls[0][1].fingerprint).toEqual(['wasm', 'network', 'ui-load']);
    });

    test('should persist the full key list on every new key only', async () => {
        const { reporter } = await loadFreshReporter();
        const persist = vi.fn();
        reporter.restoreWasmReports([], persist);

        reporter.reportWasmFailure(networkFailure('worker-load'));
        reporter.reportWasmFailure(networkFailure('worker-load'));
        reporter.reportWasmFailure({ error: new WebAssembly.CompileError('bad module'), entrypoint: 'worker-load' });

        expect(persist).toHaveBeenCalledTimes(2);
        expect(persist).toHaveBeenNthCalledWith(1, ['network:worker-load']);
        expect(persist).toHaveBeenNthCalledWith(2, ['network:worker-load', 'compile:worker-load']);
    });

    test('should persist the keys reported before the restore', async () => {
        const { reporter } = await loadFreshReporter();
        const persist = vi.fn();

        reporter.reportWasmFailure({ error: new RangeError('Out of memory'), entrypoint: 'ui-load' });
        reporter.restoreWasmReports(['network:worker-load'], persist);

        expect(persist).toHaveBeenCalledTimes(1);
        expect(persist).toHaveBeenCalledWith(['oom:ui-load', 'network:worker-load']);
    });

    test('should report a degraded capability once across restarts but keep the global tag', async () => {
        const { reporter, captureMessage, setSentryTags } = await loadFreshReporter();
        const persist = vi.fn();
        reporter.restoreWasmReports(['capability:safari-lockdown'], persist);

        reporter.reportWasmCapability('safari-lockdown');
        expect(setSentryTags).toHaveBeenCalledWith({ 'wasm.capability': 'safari-lockdown' });
        expect(captureMessage).not.toHaveBeenCalled();

        reporter.reportWasmCapability('blocked-unknown');
        expect(captureMessage).toHaveBeenCalledTimes(1);
        expect(captureMessage.mock.calls[0][0]).toBe('Rust WASM capability: blocked-unknown');
        expect(persist).toHaveBeenCalledWith(['capability:safari-lockdown', 'capability:blocked-unknown']);
    });
});

describe('`reportWasmCapability`', () => {
    test('should set the global tag and stay silent when supported', () => {
        expect(reportWasmCapability('supported')).toBe('supported');
        expect(setSentryTagsMock).toHaveBeenCalledWith({ 'wasm.capability': 'supported' });
        expect(captureMessageMock).not.toHaveBeenCalled();
    });

    test('should emit one info message when degraded', () => {
        reportWasmCapability('safari-lockdown');

        expect(setSentryTagsMock).toHaveBeenCalledWith({ 'wasm.capability': 'safari-lockdown' });
        expect(captureMessageMock).toHaveBeenCalledWith('Rust WASM capability: safari-lockdown', {
            level: 'info',
            fingerprint: ['wasm', 'capability', 'safari-lockdown'],
            tags: { 'wasm.capability': 'safari-lockdown' },
        });
    });
});
