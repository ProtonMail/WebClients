import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';

import HumanVerificationModal from './HumanVerificationModal';

const createNotification = vi.fn();

vi.mock('@proton/app-context/useNotifications', () => ({ useNotifications: () => ({ createNotification }) }));
vi.mock('@proton/theme/ThemeProvider', () => ({ useTheme: () => ({ information: { dark: false } }) }));
const formErrors: unknown[] = [];

vi.mock('./HumanVerificationForm', () => ({
    __esModule: true,
    default: ({ onSubmit }: { onSubmit: (token: string, tokenType: string) => Promise<void> }) => (
        <>
            <button type="button" onClick={() => onSubmit('', 'session-notification')}>
                approved elsewhere
            </button>
            <button
                type="button"
                onClick={() => onSubmit('user@example.com:123456', 'email').catch((error) => formErrors.push(error))}
            >
                wrong email code
            </button>
        </>
    ),
}));

describe('HumanVerificationModal', () => {
    it('closes and reports the error when the retry after a session approval fails', async () => {
        const tokenInvalid = {
            status: 422,
            data: { Code: API_CUSTOM_ERROR_CODES.TOKEN_INVALID, Error: 'Invalid token' },
        };
        const onVerify = vi.fn().mockRejectedValue(tokenInvalid);
        const onError = vi.fn();
        const onClose = vi.fn();

        render(
            <HumanVerificationModal
                api={vi.fn()}
                open
                token="token"
                methods={['session-notification']}
                onVerify={onVerify}
                onSuccess={vi.fn()}
                onError={onError}
                onClose={onClose}
            />
        );

        await userEvent.click(screen.getByRole('button', { name: 'approved elsewhere' }));

        expect(onVerify).toHaveBeenCalledWith('', 'session-notification');
        expect(onError).toHaveBeenCalledWith(tokenInvalid);
        expect(onClose).toHaveBeenCalled();
        expect(createNotification).not.toHaveBeenCalledWith(
            expect.objectContaining({ text: 'Invalid verification code' })
        );
    });
    it('leaves a wrong email code to the invalid code screen of the form, without a notification', async () => {
        const tokenInvalid = {
            status: 422,
            data: { Code: API_CUSTOM_ERROR_CODES.TOKEN_INVALID, Error: 'Invalid verification code' },
        };
        const onClose = vi.fn();
        createNotification.mockClear();

        render(
            <HumanVerificationModal
                api={vi.fn()}
                open
                token="token"
                methods={['email']}
                onVerify={vi.fn().mockRejectedValue(tokenInvalid)}
                onSuccess={vi.fn()}
                onError={vi.fn()}
                onClose={onClose}
            />
        );

        await userEvent.click(screen.getByRole('button', { name: 'wrong email code' }));

        await waitFor(() => expect(formErrors).toEqual([tokenInvalid]));
        expect(createNotification).not.toHaveBeenCalled();
        expect(onClose).not.toHaveBeenCalled();
    });
});
