import 'core-js/actual/typed-array/from-base64';
import 'core-js/actual/typed-array/from-hex';
import 'core-js/actual/typed-array/to-base64';
import 'core-js/actual/typed-array/to-hex';

/** Do not start crypto worker pool, let the single tests setup/mock the CryptoProxy as needed */
vi.mock('@proton/shared/lib/helpers/setupCryptoWorker', () => ({
    __esModule: true,
    loadCryptoWorker: vi.fn(),
}));

vi.mock('@proton/pass/lib/rust/ui/proxy');
vi.mock('@proton/pass/lib/rust/worker/proxy');
vi.mock('loglevel', async () => ({ default: (await import('@proton/pass/testing/loglevel.mock')).default }));
vi.mock('webextension-polyfill', async () => ({
    default: (await import('./src/__mocks__/webextension-polyfill')).default,
}));

(globalThis as any).VERSION = '0.0.1';
