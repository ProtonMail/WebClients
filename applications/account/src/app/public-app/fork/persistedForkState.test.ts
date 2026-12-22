import type { QRCodePayload } from '@proton/account/signInWithAnotherDevice/qrCodePayload';
import { type ForkDestination, getForkDestination } from '@proton/shared/lib/authentication/fork/forkDestination';
import { APPS, HOUR, MINUTE } from '@proton/shared/lib/constants';
import { setItem } from '@proton/shared/lib/helpers/sessionStorage';

import { type ForkDelivery, type OAuthForkData, type ProtonForkData, SSOType } from '../actions/forkInterface';
import { clearForkState, saveForkState, takeSavedFork } from './persistedForkState';

const readForkState = () => takeSavedFork()?.fork ?? null;

const getDestination = (redirectUrl: string | null) =>
    getForkDestination({ app: APPS.PROTONMAIL, redirectUrl, returnUrl: undefined });

const qrCodePayload = { version: 0, userCode: 'ABCD2345', childClientId: 'macos-mail' } as QRCodePayload;

const getForkData = (
    delivery: ForkDelivery = { type: 'page', destination: getDestination(null) },
    app: ProtonForkData['payload']['forkParameters']['app'] = APPS.PROTONMAIL
): ProtonForkData => ({
    type: SSOType.Proton,
    payload: {
        delivery,
        forkParameters: {
            state: 'state',
            app,
            localID: 0,
            independent: false,
            forkVersion: 1,
            prompt: undefined,
            promptType: 'default',
            promptBypass: 'sso',
            payloadType: 'default',
            forkChallenge: undefined,
            payloadVersion: 1,
            unauthenticatedReturnUrl: '',
        },
    },
});

const getPageForkData = (destination: ForkDestination) => getForkData({ type: 'page', destination });

const getDesktopForkData = (openUrl?: string) => getForkData({ type: 'device', qrCodePayload, openUrl });

const oauthForkData = {
    type: SSOType.OAuth,
    payload: {
        oauthData: {
            clientID: 'client',
            scope: 'full',
            state: 'state',
            redirectUrl: 'https://client.example/callback',
            clientInfo: { Name: 'Client', Logo: '' },
        },
    },
} as unknown as OAuthForkData;

describe('persistedForkState', () => {
    afterEach(() => {
        window.sessionStorage.clear();
    });

    it('returns null when nothing is saved', () => {
        expect(readForkState()).toBe(null);
    });

    const readDelivery = () => {
        const forkState = readForkState();
        return forkState?.type === SSOType.Proton ? forkState.payload.delivery : undefined;
    };
    const readDestination = () => {
        const delivery = readDelivery();
        return delivery?.type === 'page' ? delivery.destination : undefined;
    };

    it('restores the destination as a URL and not as a string', () => {
        saveForkState(getPageForkData(getDestination('http://localhost:8080/callback')));

        const url = readDestination()?.url;

        expect(url).toBeInstanceOf(URL);
        expect(url?.href).toBe('http://localhost:8080/callback');
        // The property that matters: consumers can read protocol and hostname off it
        expect(url?.protocol).toBe('http:');
        expect(url?.hostname).toBe('localhost');
    });

    it('validates the saved destination again', () => {
        const save = (href: string) => {
            const { forkParameters } = getForkData().payload;
            setItem(
                'fork-state',
                JSON.stringify({
                    fork: {
                        type: SSOType.Proton,
                        payload: { forkParameters, delivery: { type: 'page', destination: { url: href } } },
                    },
                    savedAt: Date.now(),
                })
            );
        };

        save('http://localhost:8080/callback');
        expect(readDestination()).toMatchObject({ consent: 'redirect' });
        // A desktop sign-in's deep link, which its result page opens
        save('protonpass://login');
        expect(readDestination()).toMatchObject({ consent: 'desktop' });
        expect(readDestination()?.url.href).toBe('protonpass://login');
        save('javascript:alert(1)');
        expect(readDestination()).toEqual(getDestination(null));

        // A fork never lands there, so it lands on the app's fork page
        save('https://evil.com/');
        expect(readDestination()).toEqual(getDestination(null));
        save(`${getDestination(null).url.origin}/api/x`);
        expect(readDestination()).toEqual(getDestination(null));
    });

    it("validates a desktop sign-in's saved deep link again", () => {
        saveForkState(getDesktopForkData('protonpass://login'));
        expect(readDelivery()).toEqual({ type: 'device', qrCodePayload, openUrl: 'protonpass://login' });

        saveForkState(getDesktopForkData('https://evil.com/'));
        expect(readDelivery()).toEqual({ type: 'device', qrCodePayload, openUrl: undefined });
    });

    it('restores the deep link of a desktop sign-in to an app without a fork page', () => {
        saveForkState(getForkData({ type: 'device', qrCodePayload, openUrl: 'protonmail://login' }, APPS.PROTONBRIDGE));
        expect(readDelivery()).toEqual({ type: 'device', qrCodePayload, openUrl: 'protonmail://login' });
    });

    it("delivers an extension's saved fork by message, whatever the save says", () => {
        saveForkState(
            getForkData({ type: 'page', destination: getDestination(null) }, APPS.PROTONPASSBROWSEREXTENSION)
        );

        expect(readDelivery()).toEqual({ type: 'extension', app: APPS.PROTONPASSBROWSEREXTENSION });
    });

    it('drops a fork saved before it had a delivery', () => {
        const { forkParameters } = getForkData().payload;
        setItem(
            'fork-state',
            JSON.stringify({
                fork: {
                    type: SSOType.Proton,
                    payload: { forkParameters: { ...forkParameters, destination: getDestination(null) } },
                },
                savedAt: Date.now(),
            })
        );

        expect(readForkState()).toBe(null);
    });

    it('keeps an OAuth fork as it was', () => {
        saveForkState(oauthForkData);

        expect(readForkState()).toEqual(oauthForkData);
    });

    it("keeps the app's fork page", () => {
        saveForkState(getForkData());

        expect(readDestination()).toEqual(getDestination(null));
    });

    it('returns null for a saved proton fork without fork parameters', () => {
        saveForkState({ type: SSOType.Proton, payload: {} } as unknown as ProtonForkData);

        expect(readForkState()).toBe(null);
    });

    // As long as the API keeps the desktop sign-in's code and the OAuth sign-in's flow; a web fork has nothing there
    it.each([
        { name: 'a web fork', forkData: getForkData(), lifetime: HOUR },
        { name: 'a desktop sign-in', forkData: getDesktopForkData(), lifetime: 10 * MINUTE },
        { name: 'an OAuth sign-in', forkData: oauthForkData, lifetime: 10 * MINUTE },
    ])('keeps $name for the page loads of its lifetime', ({ forkData, lifetime }) => {
        vi.useFakeTimers();
        saveForkState(forkData);

        vi.advanceTimersByTime(lifetime);
        expect(readForkState()).toEqual(forkData);
        expect(readForkState()).toEqual(forkData);

        vi.advanceTimersByTime(1);
        expect(readForkState()).toBe(null);
        expect(window.sessionStorage.getItem('fork-state')).toBe(null);
        vi.useRealTimers();
    });

    it('gives a saved fork its full lifetime again when saved again', () => {
        vi.useFakeTimers();
        const forkData = getForkData();
        saveForkState(forkData);
        vi.advanceTimersByTime(9 * MINUTE);
        saveForkState(forkData);

        vi.advanceTimersByTime(9 * MINUTE);
        expect(readForkState()).toEqual(forkData);
        vi.useRealTimers();
    });

    it('drops a save without its time, from before the lifetime', () => {
        setItem('fork-state', JSON.stringify({ fork: getForkData() }));

        expect(readForkState()).toBe(null);
    });

    it('drops a save of the fork on its own, from before the interruptions', () => {
        setItem('fork-state', JSON.stringify({ ...getForkData(), savedAt: Date.now() }));

        expect(readForkState()).toBe(null);
    });

    it('forgets the saved fork', () => {
        saveForkState(getForkData());
        clearForkState();

        expect(readForkState()).toBe(null);
    });

    describe('saved interruptions', () => {
        const saved = { UID: 'uid', interruptions: ['reauth' as const, 'desktop-fork-consent' as const] };

        it('keeps what the session went through with the fork, and leaves the fork as it was', () => {
            const forkData = getForkData();
            saveForkState(forkData, saved);

            expect(takeSavedFork()).toEqual({ fork: forkData, interruptions: saved });
        });

        it('gives them to the next page load only, and keeps the fork for the rest of its lifetime', () => {
            vi.useFakeTimers();
            const forkData = getDesktopForkData();
            saveForkState(forkData, saved);
            expect(takeSavedFork()).toEqual({ fork: forkData, interruptions: saved });

            // A reload asks for them again
            vi.advanceTimersByTime(5 * MINUTE);
            expect(takeSavedFork()).toEqual({ fork: forkData, interruptions: undefined });

            // Taking them doesn't give the fork a new lifetime
            vi.advanceTimersByTime(5 * MINUTE + 1);
            expect(takeSavedFork()).toBe(null);
            vi.useRealTimers();
        });

        it('gives them for 10 minutes only, even with a web fork that lives longer', () => {
            vi.useFakeTimers();
            const forkData = getForkData();
            saveForkState(forkData, saved);
            vi.advanceTimersByTime(10 * MINUTE);
            expect(takeSavedFork()).toEqual({ fork: forkData, interruptions: saved });

            saveForkState(forkData, saved);
            vi.advanceTimersByTime(10 * MINUTE + 1);
            expect(takeSavedFork()).toEqual({ fork: forkData, interruptions: undefined });
            vi.useRealTimers();
        });

        it('only restores the interruptions the upgrade carries over, as session storage can be changed', () => {
            setItem(
                'fork-state',
                JSON.stringify({
                    fork: getForkData(),
                    interruptions: { UID: 'uid', interruptions: ['reauth', 'oauth-consent', 'everything'] },
                    savedAt: Date.now(),
                })
            );

            expect(takeSavedFork()?.interruptions).toEqual({ UID: 'uid', interruptions: ['reauth'] });
        });

        it('forgets them with the fork', () => {
            vi.useFakeTimers();
            saveForkState(getForkData(), saved);
            // A fork saved again without them, such as a new fork from the URL
            saveForkState(getForkData());
            expect(takeSavedFork()?.interruptions).toBe(undefined);

            saveForkState(getDesktopForkData(), saved);
            vi.advanceTimersByTime(10 * MINUTE + 1);
            expect(takeSavedFork()).toBe(null);
            vi.useRealTimers();
        });

        it('gives none without a fork to go with them', () => {
            saveForkState({ type: SSOType.Proton, payload: {} } as unknown as ProtonForkData, saved);

            expect(takeSavedFork()).toBe(null);
        });
    });
});
