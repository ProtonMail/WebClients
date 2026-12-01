// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';

import { renderWithProviders } from '@proton/components/testing/renderWithProviders';
import { APPS } from '@proton/shared/lib/constants';

import type { AuthSession } from '../authSession';
import SessionLimit, { type SessionLimitState, getSignOutLink, getUpgradeUrl } from './SessionLimit';

vi.mock('../../locales', () => vi.importActual('../../locales'));
vi.mock('../localePrefix', () => vi.importActual('../localePrefix'));

const getParams = (url: string) => Object.fromEntries(new URL(url, 'https://a.b').searchParams);

describe('getUpgradeUrl', () => {
    it('opens the plan selection of the app the user signs in to', () => {
        expect(getParams(getUpgradeUrl(3, APPS.PROTONPASS))).toEqual({
            action: 'subscribe-account',
            start: 'compare',
            u: '3',
            app: 'pass',
            // Back to the same session, to sign in again
            redirect: '/?u=3&flow=session-limit',
        });
    });

    it('opens the Pass plans from the Pass browser extension', () => {
        expect(getParams(getUpgradeUrl(3, APPS.PROTONPASSBROWSEREXTENSION))).toHaveProperty('app', 'pass');
    });

    it('opens the generic plan selection for apps without their own plans', () => {
        expect(getParams(getUpgradeUrl(3, APPS.PROTONACCOUNT))).not.toHaveProperty('app');
    });
});

describe('getSignOutLink', () => {
    // Same format as the API message for web clients, see MaxSessionsLoginGuard in Slim-API
    const text =
        'You have reached the maximum number of active sessions. Sign out of an existing session or upgrade your plan.';
    const message = `${text} <a href='https://account.proton.me/lite?action=sign-out#token=the-token'>Manage account</a>`;

    it("takes the sign-out link's token and leaves the rest of the message", () => {
        expect(getSignOutLink(message)).toEqual({ html: text, token: 'the-token' });
    });

    it('leaves a message without a sign-out link as it is', () => {
        const withoutLink = 'You have reached the maximum number of active sessions. Delete an existing session.';
        expect(getSignOutLink(withoutLink)).toEqual({ html: withoutLink, token: undefined });
        expect(getSignOutLink("Sign out. <a href='https://proton.me/support'>Help</a>")).toEqual({
            html: 'Sign out. <a href="https://proton.me/support" rel="noopener noreferrer" target="_blank">Help</a>',
            token: undefined,
        });
    });

    it('only takes the token of the sign-out link', () => {
        const otherAction =
            "Sign out. <a href='https://account.proton.me/lite?action=delete-account#token=the-token'>Go</a>";
        expect(getSignOutLink(otherAction).token).toBeUndefined();
    });

    it('drops what the sanitizer removes from the rest of the message', () => {
        const unsafe = `${message}<img src=x onerror="alert(1)"><script>alert(2)</script>`;
        expect(getSignOutLink(unsafe)).toEqual({ html: text, token: 'the-token' });
    });

    it('returns HTML, so the text shows as written once the link is gone', () => {
        const { html } = getSignOutLink(message.replace('existing session', 'existing session & device'));
        expect(html).toBe(text.replace('existing session', 'existing session &amp; device'));
    });
});

describe('SessionLimit', () => {
    const getState = (): SessionLimitState => ({
        app: APPS.PROTONPASS,
        errorMessage:
            "You have reached the maximum number of active sessions. <a href='https://account.proton.me/lite?action=sign-out#token=the-token'>Manage account</a>",
        localID: 3,
        canPay: false,
        session: {} as AuthSession,
    });

    const renderPage = (state = getState()) => {
        const onSignOutOthers = vi.fn(async () => {});
        const onRetry = vi.fn(async () => {});
        const props = { onBack: vi.fn(), onRetry, onSignOutOthers, onUpgrade: vi.fn() };
        const { rerender } = renderWithProviders(<SessionLimit state={state} {...props} />);
        return {
            onSignOutOthers,
            onRetry,
            rerender: (next: SessionLimitState) => rerender(<SessionLimit state={next} {...props} />),
        };
    };

    it('only signs out on the first step, and signs in once the user continues', async () => {
        const { onSignOutOthers, onRetry } = renderPage();
        fireEvent.click(screen.getByRole('button', { name: 'Sign out of all other devices' }));
        expect(await screen.findByRole('heading', { name: 'Other devices signed out' })).toBeVisible();
        expect(onSignOutOthers).toHaveBeenCalledWith('the-token');
        expect(onRetry).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Continue to Proton Pass' }));
        expect(onRetry).toHaveBeenCalledTimes(1);
    });

    it('stays on the first step with the error when the sign-out fails', async () => {
        const { onSignOutOthers } = renderPage();
        onSignOutOthers.mockRejectedValueOnce(new Error('Invalid token'));
        fireEvent.click(screen.getByRole('button', { name: 'Sign out of all other devices' }));
        expect(await screen.findByRole('alert')).toHaveTextContent('Invalid token');
        expect(screen.getByRole('heading', { name: 'Session limit reached' })).toBeVisible();
    });

    it('asks again when the sign-in reaches the limit again', async () => {
        const { rerender } = renderPage();
        fireEvent.click(screen.getByRole('button', { name: 'Sign out of all other devices' }));
        await screen.findByRole('heading', { name: 'Other devices signed out' });
        rerender(getState());
        expect(screen.getByRole('heading', { name: 'Session limit reached' })).toBeVisible();
    });
});
