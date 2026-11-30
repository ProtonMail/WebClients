import type { ReactNode } from 'react';

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { SessionVerificationTopBanner } from './SessionVerificationTopBanner';
import type { SessionVerificationRequest } from './slice';

const request = {
    SessionUID: 'uid-1',
    LocalizedClientName: 'Proton Mail for web',
    ExpiresAt: Math.floor(Date.now() / 1000) + 600,
    Time: Math.floor(Date.now() / 1000),
    Details: [],
};

const goToSettings = vi.fn();

vi.mock('@proton/unleash/useFlag', () => ({ useFlag: () => true }));
vi.mock('@proton/account/store/hooks', () => ({
    useDispatch: () => vi.fn(),
    useSelector: (selector: (state: unknown) => unknown) =>
        selector({ sessionVerification: { requests: [request], requestID: undefined } }),
}));
vi.mock('@proton/components/components/link/useSettingsLink', () => ({
    __esModule: true,
    default: () => goToSettings,
}));
vi.mock('@proton/components/containers/topBanners/TopBanner', () => ({
    __esModule: true,
    default: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
// Stands in for the prompt, down to the step that offers to change the password
vi.mock('./SessionVerificationModal', () => ({
    __esModule: true,
    default: ({
        open,
        request,
        onChangePassword,
    }: {
        open: boolean;
        request: SessionVerificationRequest;
        onChangePassword: () => void;
    }) =>
        open ? (
            <button type="button" onClick={onChangePassword}>
                Change password for {request.SessionUID}
            </button>
        ) : null,
}));

describe('SessionVerificationTopBanner', () => {
    it('opens the request and sends "Change password" to the password settings', async () => {
        render(<SessionVerificationTopBanner />);

        await userEvent.click(screen.getByRole('button', { name: 'View request' }));
        await userEvent.click(screen.getByRole('button', { name: 'Change password for uid-1' }));

        expect(goToSettings).toHaveBeenCalledWith('/account-password');
    });
});
