// @vitest-environment jsdom
import { screen, waitFor } from '@testing-library/react';

import { renderWithProviders } from '@proton/components/testing/renderWithProviders';
import { sendExternalSSOResult } from '@proton/shared/lib/authentication/ssoExternalLogin';

import ExternalSSOConsumer from './ExternalSSOConsumer';

vi.mock('@proton/shared/lib/authentication/ssoExternalLogin', () => ({ sendExternalSSOResult: vi.fn() }));

const render = (path: string) => {
    window.history.replaceState(null, '', path);
    const onLogin = vi.fn();
    renderWithProviders(
        <ExternalSSOConsumer onLogin={onLogin} onOAuthLogin={vi.fn()}>
            loading
        </ExternalSSOConsumer>
    );
    return { onLogin };
};

describe('ExternalSSOConsumer without an opener, when no tab takes the result', () => {
    beforeEach(() => {
        vi.mocked(sendExternalSSOResult).mockResolvedValue(false);
    });

    it('tells the user to go back for a re-auth, instead of signing in with its token', async () => {
        const { onLogin } = render('/sso/reauth#token=token&uid=uid');
        expect(await screen.findByText("Verification didn't finish")).toBeVisible();
        expect(sendExternalSSOResult).toHaveBeenCalledWith({ uid: 'uid', token: 'token' });
        expect(onLogin).not.toHaveBeenCalled();
    });

    it('signs in from this tab for a sign-in', async () => {
        const { onLogin } = render('/sso/login#token=token&uid=uid');
        await waitFor(() => expect(onLogin).toHaveBeenCalledWith(expect.objectContaining({ token: 'token' })));
        expect(screen.queryByText("Verification didn't finish")).not.toBeInTheDocument();
    });
});
