import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';

import HumanVerificationModal from './HumanVerificationModal';

const mockCreateNotification = jest.fn();

jest.mock('@proton/app-context/useNotifications', () => ({
    useNotifications: () => ({ createNotification: mockCreateNotification }),
}));
jest.mock('../../themes/ThemeProvider', () => ({ useTheme: () => ({ information: { dark: false } }) }));
jest.mock('./HumanVerificationForm', () => ({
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
        const onVerify = jest.fn().mockRejectedValue(tokenInvalid);
        const onError = jest.fn();
        const onClose = jest.fn();

        render(
            <HumanVerificationModal
                api={jest.fn()}
                open
                token="token"
                methods={['session-notification']}
                onVerify={onVerify}
                onSuccess={jest.fn()}
                onError={onError}
                onClose={onClose}
            />
        );

        await userEvent.click(screen.getByRole('button', { name: 'approved elsewhere' }));

        expect(onVerify).toHaveBeenCalledWith('', 'session-notification');
        expect(onError).toHaveBeenCalledWith(tokenInvalid);
        expect(onClose).toHaveBeenCalled();
        expect(mockCreateNotification).not.toHaveBeenCalledWith(
            expect.objectContaining({ text: 'Invalid verification code' })
        );
    });
});
