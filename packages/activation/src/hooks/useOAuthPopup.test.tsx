import { renderHook } from '@testing-library/react';
import { vi } from 'vitest';

import { openOAuthPopup } from '../helpers/oAuthPopup';
import { ImportProvider } from '../interface';
import useOAuthPopup from './useOAuthPopup';

const mockCreateNotification = vi.fn();

vi.mock('@proton/app-context/useNotifications', () => ({
    useNotifications: () => ({ createNotification: mockCreateNotification }),
}));
vi.mock('@proton/mail/store/importerConfig/hooks', () => ({ useApiEnvironmentConfig: () => [undefined, false] }));
vi.mock('@proton/unleash/useFlag', () => ({ useFlag: () => false }));
vi.mock('../helpers/oAuthPopup', () => ({ openOAuthPopup: vi.fn() }));

const trigger = async (onError?: (reason: 'cancelled' | 'state-mismatch') => void) => {
    const { result } = renderHook(() => useOAuthPopup({ errorMessage: 'Your import will not be processed.' }));
    await result.current.triggerOAuthPopup({
        provider: ImportProvider.GOOGLE,
        features: [],
        callback: vi.fn(),
        onError,
    });
    return vi.mocked(openOAuthPopup).mock.calls[0][0].onError;
};

describe('useOAuthPopup error handling', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it.each([
        ['cancelled', 'Authentication canceled.'],
        ['state-mismatch', 'Authentication error.'],
    ] as const)('notifies "%s" by default', async (reason, title) => {
        const onError = await trigger();

        onError(reason);

        expect(mockCreateNotification).toHaveBeenCalledTimes(1);
        const { text, type } = mockCreateNotification.mock.calls[0][0];
        expect(type).toBe('error');
        expect(JSON.stringify(text)).toContain(title);
    });

    it('lets the caller replace the notification', async () => {
        const callerOnError = vi.fn();
        const onError = await trigger(callerOnError);

        onError('cancelled');

        expect(callerOnError).toHaveBeenCalledWith('cancelled');
        expect(mockCreateNotification).not.toHaveBeenCalled();
    });
});
