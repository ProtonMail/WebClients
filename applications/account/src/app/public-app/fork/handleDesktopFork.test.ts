import type { MockedFunction } from 'vitest';

import { DesktopOnlyForkableApps } from '@proton/shared/lib/authentication/fork/constants';
import { getProduceForkParameters } from '@proton/shared/lib/authentication/fork/produce';
import { getActiveSessions } from '@proton/shared/lib/authentication/persistedSessionHelper';
import { APPS } from '@proton/shared/lib/constants';
import type { Api } from '@proton/shared/lib/interfaces/Api';

import { handleDesktopFork } from './handleDesktopFork';

vi.mock('@proton/shared/lib/authentication/persistedSessionHelper', async () => ({
    ...(await vi.importActual<any>('@proton/shared/lib/authentication/persistedSessionHelper')),
    getActiveSessions: vi.fn(),
}));
const mockGetActiveSessions = getActiveSessions as MockedFunction<typeof getActiveSessions>;

const setup = (search: string, childClientId: string) => {
    window.history.replaceState(null, '', `/desktop/login?${search}#payload=0:ABCD2345::${childClientId}`);
    return handleDesktopFork({ api: vi.fn() as unknown as Api });
};

const getForkParameters = async (search: string, childClientId: string) => {
    const result = await setup(search, childClientId);
    return result.payload.fork.payload.forkParameters;
};

const getPrompt = async (search: string, childClientId: string) =>
    (await getForkParameters(search, childClientId)).prompt;

describe('handleDesktopFork', () => {
    beforeEach(() => {
        mockGetActiveSessions.mockResolvedValue({ sessions: [] } as unknown as Awaited<
            ReturnType<typeof getActiveSessions>
        >);
    });

    it.each(['cli-pass', 'macos-pass', 'windows-pass', 'linux-pass', 'web-pass'])(
        'asks %s to reauth',
        async (childClientId) => {
            expect(await getPrompt('app=pass', childClientId)).toBe('login');
            expect(await getPrompt('app=proton-pass', childClientId)).toBe('login');
        }
    );

    it.each(['cli-pass', 'macos-pass'])('asks %s for the offline key in reauth', async (childClientId) => {
        expect((await getForkParameters('app=pass', childClientId)).promptType).toBe('offline');
        expect((await getForkParameters('app=pass&promptType=default', childClientId)).promptType).toBe('offline');
    });

    it('does not ask other apps to reauth', async () => {
        expect(await getPrompt('app=mail', 'macos-mail')).toBeUndefined();
        expect((await getForkParameters('app=mail', 'macos-mail')).promptType).toBe('default');
    });

    it('keeps the prompt the url asks for in other apps', async () => {
        expect(await getPrompt('app=mail&prompt=login', 'macos-mail')).toBe('login');
    });

    describe('an app that only signs in through a desktop fork', () => {
        beforeEach(() => {
            DesktopOnlyForkableApps.add(APPS.PROTONACCOUNT);
        });
        afterEach(() => {
            DesktopOnlyForkableApps.delete(APPS.PROTONACCOUNT);
        });

        it('signs in through the desktop fork', async () => {
            expect((await getForkParameters('app=account', 'macos-account')).app).toBe(APPS.PROTONACCOUNT);
        });

        it('is not forked to on the web', () => {
            expect(getProduceForkParameters(new URLSearchParams({ app: APPS.PROTONACCOUNT })).app).toBeUndefined();
        });
    });

    it('rejects an app that is not forkable', async () => {
        await expect(setup('app=account', 'macos-account')).rejects.toThrow('Invalid app specified');
    });

    it.each([
        ['app=pass-extension', 'browser-pass'],
        ['app=proton-pass-extension', 'browser-pass'],
        ['app=extension', 'browser-pass'],
        ['app=vpn-browser-extension', 'browser-vpn'],
    ])('rejects the extension %s', async (search, childClientId) => {
        await expect(setup(search, childClientId)).rejects.toThrow('Invalid app specified');
    });

    it.each(['linux-bridge', 'macos-bridge', 'windows-bridge'])('signs %s in to Bridge', async (childClientId) => {
        expect((await getForkParameters('app=bridge', childClientId)).app).toBe(APPS.PROTONBRIDGE);
    });

    it.each([
        ['app=mail', 'cli-pass'],
        ['app=mail', 'macos-pass'],
        ['app=pass', 'macos-mail'],
        ['app=pass', 'browser-pass'],
        ['app=pass', 'web-pass-windows'],
        ['app=pass', 'ios-passport'],
        ['app=pass', 'evilpass'],
    ])('rejects %s with %s', async (search, childClientId) => {
        await expect(setup(search, childClientId)).rejects.toThrow('ClientID and app mismatch');
    });

    it.each(['protonpass://login', 'proton-pass://login'])(
        'opens the deep link %s once signed in',
        async (redirectUrl) => {
            const { destination } = await getForkParameters(`app=pass&redirectUrl=${redirectUrl}`, 'macos-pass');
            expect(destination).toMatchObject({ consent: 'desktop', url: new URL(redirectUrl) });
        }
    );

    it('opens no deep link without a redirectUrl', async () => {
        expect((await getForkParameters('app=pass', 'macos-pass')).destination.consent).toBeUndefined();
    });

    it.each(['https://evil.com/', 'http://localhost:8080/', 'javascript:alert(1)', 'not a url'])(
        'rejects the redirectUrl %s',
        async (redirectUrl) => {
            await expect(
                setup(`app=pass&redirectUrl=${encodeURIComponent(redirectUrl)}`, 'macos-pass')
            ).rejects.toThrow('Invalid redirectUrl specified');
        }
    );
});
