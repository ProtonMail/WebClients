import { renderHook, waitFor } from '@testing-library/react';

import { fetchUsageLimits } from '@proton/lumo-api-client/core/network';

import { LUMO_API_ERRORS, LUMO_USER_TYPE } from '../../types';
import { getExhaustedLimitNotice, setRemainingLimits } from '../usageLimitsStore';
import { handleGenerationError, handleTierError } from './errorHandling';
import { useActionErrorHandler } from './useActionErrorHandler';

const dispatch = vi.fn();

vi.mock('@proton/app-context/useApi', () => ({ useApi: () => vi.fn() }));
vi.mock('@proton/components/hooks/useErrorHandler', () => ({ default: () => vi.fn() }));
vi.mock('@proton/lumo-api-client/core/network', () => ({ fetchUsageLimits: vi.fn() }));
vi.mock('../../providers/LumoPlanProvider', () => ({
    useLumoPlan: () => ({ hasLumoPlus: true, lumoUserType: LUMO_USER_TYPE.PAID }),
}));
vi.mock('../../providers/ModelTierProvider', () => ({
    getSelectedModelTier: (tier: string) => tier,
    useOptionalModelTier: () => ({ modelTier: 'lumo-max' }),
}));
vi.mock('../../redux/hooks', () => ({ useLumoDispatch: () => dispatch }));
vi.mock('../../remote/nativeComposerBridgeHelpers', () => ({ onComposerError: vi.fn() }));
vi.mock('./errorHandling', () => ({
    handleGenerationError: vi.fn((error: { type: string }) => ({ kind: 'generation', type: error.type })),
    handleTierError: vi.fn(() => ({ kind: 'tier' })),
}));

const tooManyRequests = Object.assign(new Error('429'), { status: 429 });

const handle = () => {
    const { result } = renderHook(() => {
        return useActionErrorHandler();
    });
    result.current.handleActionError(tooManyRequests, { conversationId: 'c1' } as any);
};

describe('useActionErrorHandler, 429 for a paid user', () => {
    beforeEach(() => {
        dispatch.mockReset();
        vi.mocked(handleTierError).mockClear();
        vi.mocked(handleGenerationError).mockClear();
        setRemainingLimits({ lite: 100, max: 100, images: 100 });
    });

    it('shows the tier limit when the selected model has no messages left', async () => {
        vi.mocked(fetchUsageLimits).mockResolvedValue({ lite: 120, max: 0, images: 40 });

        handle();

        await waitFor(() => {
            expect(handleTierError).toHaveBeenCalledWith(LUMO_USER_TYPE.PAID);
        });
        expect(getExhaustedLimitNotice()).toEqual({ limitCategory: 'max', modelTier: 'lumo-max' });
        expect(handleGenerationError).not.toHaveBeenCalled();
    });

    it('treats a 429 with messages left as the per-minute rate limit', async () => {
        vi.mocked(fetchUsageLimits).mockResolvedValue({ lite: 120, max: 50, images: 40 });

        handle();

        await waitFor(() => {
            expect(handleGenerationError).toHaveBeenCalledWith(
                expect.objectContaining({ type: LUMO_API_ERRORS.RATE_LIMIT }),
                LUMO_USER_TYPE.PAID
            );
        });
        expect(handleTierError).not.toHaveBeenCalled();
    });

    it('treats a 429 without limits (null) as the per-minute rate limit', async () => {
        vi.mocked(fetchUsageLimits).mockResolvedValue({ lite: null, max: null, images: null });

        handle();

        await waitFor(() => {
            expect(handleGenerationError).toHaveBeenCalledWith(
                expect.objectContaining({ type: LUMO_API_ERRORS.RATE_LIMIT }),
                LUMO_USER_TYPE.PAID
            );
        });
        expect(handleTierError).not.toHaveBeenCalled();
    });
});
