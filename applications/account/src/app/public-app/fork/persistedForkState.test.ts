import type { ValidatedRedirectUrl } from '@proton/shared/lib/authentication/fork/getValidatedRedirectUrl';
import { getForkRedirectUrl } from '@proton/shared/lib/authentication/fork/produce';
import { APPS, HOUR, MINUTE } from '@proton/shared/lib/constants';
import { setItem } from '@proton/shared/lib/helpers/sessionStorage';

import type { ProduceDesktopForkParameters } from '../actions/desktopForkInterface';
import { type OAuthForkData, type ProtonForkData, SSOType } from '../actions/forkInterface';
import { clearForkState, saveForkState, takeSavedFork } from './persistedForkState';

const readForkState = () => takeSavedFork()?.fork ?? null;

const getForkData = (redirectUrl: ValidatedRedirectUrl | null): ProtonForkData => ({
    type: SSOType.Proton,
    payload: {
        forkParameters: {
            state: 'state',
            app: APPS.PROTONMAIL,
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
            returnUrl: undefined,
            redirectUrl,
        },
    },
});

const getDesktopForkData = (redirectUrl?: string): ProtonForkData => {
    const forkData = getForkData(null);
    return {
        ...forkData,
        payload: {
            ...forkData.payload,
            desktopForkParameters: {
                app: APPS.PROTONPASS,
                redirectUrl,
                qrCodePayload: {} as ProduceDesktopForkParameters['qrCodePayload'],
            },
        },
    };
};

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

    const readRedirectUrl = () => {
        const forkState = readForkState();
        return forkState?.type === SSOType.Proton ? forkState.payload.forkParameters.redirectUrl : undefined;
    };

    it('restores redirectUrl as a URL and not as a string', () => {
        saveForkState(getForkData(getForkRedirectUrl('http://localhost:8080/callback', APPS.PROTONMAIL)));

        const redirectUrl = readRedirectUrl()?.url;

        expect(redirectUrl).toBeInstanceOf(URL);
        expect(redirectUrl?.href).toBe('http://localhost:8080/callback');
        // The property that matters: consumers can read protocol and hostname off it
        expect(redirectUrl?.protocol).toBe('http:');
        expect(redirectUrl?.hostname).toBe('localhost');
    });

    it('validates the saved redirectUrl again', () => {
        const save = (href: string) => {
            const { forkParameters } = getForkData(null).payload;
            setItem(
                'fork-state',
                JSON.stringify({
                    fork: {
                        type: SSOType.Proton,
                        payload: { forkParameters: { ...forkParameters, redirectUrl: { url: href } } },
                    },
                    savedAt: Date.now(),
                })
            );
        };

        save('http://localhost:8080/callback');
        expect(readRedirectUrl()).toMatchObject({ consent: 'redirect' });

        save('https://evil.com/');
        expect(readRedirectUrl()).toBe(null);
    });

    it("validates the saved desktop sign-in's redirectUrl again", () => {
        const readDesktopRedirectUrl = (redirectUrl: string) => {
            saveForkState(getDesktopForkData(redirectUrl));
            const forkState = readForkState();
            return forkState?.type === SSOType.Proton ? forkState.payload.desktopForkParameters?.redirectUrl : null;
        };

        expect(readDesktopRedirectUrl('proton-pass://callback')).toBe('proton-pass://callback');
        // The desktop result page opens it
        expect(readDesktopRedirectUrl('javascript:alert(1)')).toBe(undefined);
        expect(readDesktopRedirectUrl('https://evil.com/')).toBe(undefined);
    });

    it('keeps an OAuth fork as it was', () => {
        saveForkState(oauthForkData);

        expect(readForkState()).toEqual(oauthForkData);
    });

    it('keeps a null redirectUrl as null', () => {
        saveForkState(getForkData(null));

        expect(readRedirectUrl()).toBe(null);
    });

    it('returns null for a saved proton fork without fork parameters', () => {
        saveForkState({ type: SSOType.Proton, payload: {} } as unknown as ProtonForkData);

        expect(readForkState()).toBe(null);
    });

    // As long as the API keeps the desktop sign-in's code and the OAuth sign-in's flow; a web fork has nothing there
    it.each([
        { name: 'a web fork', forkData: getForkData(null), lifetime: HOUR },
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
        const forkData = getForkData(null);
        saveForkState(forkData);
        vi.advanceTimersByTime(9 * MINUTE);
        saveForkState(forkData);

        vi.advanceTimersByTime(9 * MINUTE);
        expect(readForkState()).toEqual(forkData);
        vi.useRealTimers();
    });

    it('drops a save without its time, from before the lifetime', () => {
        setItem('fork-state', JSON.stringify({ fork: getForkData(null) }));

        expect(readForkState()).toBe(null);
    });

    it('drops a save of the fork on its own, from before the interruptions', () => {
        setItem('fork-state', JSON.stringify({ ...getForkData(null), savedAt: Date.now() }));

        expect(readForkState()).toBe(null);
    });

    it('forgets the saved fork', () => {
        saveForkState(getForkData(null));
        clearForkState();

        expect(readForkState()).toBe(null);
    });

    describe('saved interruptions', () => {
        const saved = { UID: 'uid', interruptions: ['reauth' as const, 'desktop-fork-consent' as const] };

        it('keeps what the session went through with the fork, and leaves the fork as it was', () => {
            const forkData = getForkData(null);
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
            const forkData = getForkData(null);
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
                    fork: getForkData(null),
                    interruptions: { UID: 'uid', interruptions: ['reauth', 'oauth-consent', 'everything'] },
                    savedAt: Date.now(),
                })
            );

            expect(takeSavedFork()?.interruptions).toEqual({ UID: 'uid', interruptions: ['reauth'] });
        });

        it('forgets them with the fork', () => {
            vi.useFakeTimers();
            saveForkState(getForkData(null), saved);
            // A fork saved again without them, such as a new fork from the URL
            saveForkState(getForkData(null));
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
