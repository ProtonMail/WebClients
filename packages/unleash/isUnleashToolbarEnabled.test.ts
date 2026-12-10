import { vi } from 'vitest';

import { isDevOrBlackHost } from '@proton/shared/lib/env';

import { ENABLE_UNLEASH_TOOLBAR_KEY, isUnleashToolbarEnabled } from './isUnleashToolbarEnabled';

vi.mock('@proton/shared/lib/env', () => ({
    isDevOrBlackHost: vi.fn(),
}));

const mockIsDevOrBlackHost = vi.mocked(isDevOrBlackHost);

const setWebDriver = (value: boolean) => {
    Object.defineProperty(window.navigator, 'webdriver', { value, configurable: true });
};

const setNodeEnv = (value: string) => {
    process.env.NODE_ENV = value;
};

const setLocation = (url: string) => {
    vi.stubGlobal('location', new URL(url));
};

describe('isUnleashToolbarEnabled', () => {
    const originalNodeEnv = process.env.NODE_ENV;

    beforeEach(() => {
        setWebDriver(false);
        setNodeEnv('production');
        setLocation('https://example.com');
        mockIsDevOrBlackHost.mockReturnValue(false);
    });

    afterEach(() => {
        setNodeEnv(originalNodeEnv as string);
        window.localStorage.clear();
        vi.unstubAllGlobals();
        vi.clearAllMocks();
    });

    it('returns false in a development build without opting in', () => {
        setNodeEnv('development');

        expect(isUnleashToolbarEnabled()).toBe(false);
    });

    it('returns false in a development build on a dev or black host without opting in', () => {
        setNodeEnv('development');
        mockIsDevOrBlackHost.mockReturnValue(true);

        expect(isUnleashToolbarEnabled()).toBe(false);
    });

    it('returns false on a dev or black host by default', () => {
        mockIsDevOrBlackHost.mockReturnValue(true);

        expect(isUnleashToolbarEnabled()).toBe(false);
    });

    it('returns true in a development build on a dev or black host when the opt-in key is set', () => {
        setNodeEnv('development');
        mockIsDevOrBlackHost.mockReturnValue(true);
        window.localStorage.setItem(ENABLE_UNLEASH_TOOLBAR_KEY, 'true');

        expect(isUnleashToolbarEnabled()).toBe(true);
        expect(mockIsDevOrBlackHost).toHaveBeenCalledWith(window.location.host);
    });

    it('returns true in a development build on localhost when the opt-in key is set', () => {
        setNodeEnv('development');
        setLocation('http://localhost:8080');
        window.localStorage.setItem(ENABLE_UNLEASH_TOOLBAR_KEY, 'true');

        expect(isUnleashToolbarEnabled()).toBe(true);
    });

    it('returns false in a production build on a dev or black host even when the opt-in key is set', () => {
        mockIsDevOrBlackHost.mockReturnValue(true);
        window.localStorage.setItem(ENABLE_UNLEASH_TOOLBAR_KEY, 'true');

        expect(isUnleashToolbarEnabled()).toBe(false);
    });

    it.each(['false', '1', 'yes', ''])('ignores the opt-in key set to %p', (value) => {
        setNodeEnv('development');
        mockIsDevOrBlackHost.mockReturnValue(true);
        window.localStorage.setItem(ENABLE_UNLEASH_TOOLBAR_KEY, value);

        expect(isUnleashToolbarEnabled()).toBe(false);
    });

    it('stays disabled on any other host even when the opt-in key is set', () => {
        setNodeEnv('development');
        window.localStorage.setItem(ENABLE_UNLEASH_TOOLBAR_KEY, 'true');

        expect(isUnleashToolbarEnabled()).toBe(false);
    });

    it('returns false under WebDriver in an opted-in development build', () => {
        setNodeEnv('development');
        mockIsDevOrBlackHost.mockReturnValue(true);
        window.localStorage.setItem(ENABLE_UNLEASH_TOOLBAR_KEY, 'true');
        setWebDriver(true);

        expect(isUnleashToolbarEnabled()).toBe(false);
    });
});
