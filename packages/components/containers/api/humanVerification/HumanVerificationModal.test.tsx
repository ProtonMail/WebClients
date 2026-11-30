import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';

import HumanVerificationModal from './HumanVerificationModal';

const createNotification = vi.fn();

vi.mock('@proton/app-context/useNotifications', () => ({ useNotifications: () => ({ createNotification }) }));
vi.mock('@proton/theme/ThemeProvider', () => ({ useTheme: () => ({ information: { dark: false } }) }));
vi.mock('./HumanVerificationForm', () => ({
    __esModule: true,
    default: ({ onSubmit }: { onSubmit: (token: string, tokenType: string) => void }) => (
        <button type="button" onClick={() => onSubmit('', 'session-notification')}>
            approved elsewhere
        </button>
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
});
