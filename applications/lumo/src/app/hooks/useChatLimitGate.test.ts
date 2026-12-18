import { act, renderHook, waitFor } from '@testing-library/react';

import { fetchUsageLimits } from '@proton/lumo-api-client/core/network';

import { getExhaustedLimitNotice, setRemainingLimits } from '../services/usageLimitsStore';
import { LUMO_USER_TYPE } from '../types';
import { useChatLimitGate } from './useChatLimitGate';
import { usePrefetchUsageLimits } from './usePrefetchUsageLimits';

const api = vi.fn();
vi.mock('@proton/app-context/useApi', () => ({ useApi: () => api }));
vi.mock('@proton/lumo-api-client/core/network', () => ({ fetchUsageLimits: vi.fn() }));

const dispatch = vi.fn();
let plan = { hasLumoPlus: true, lumoUserType: LUMO_USER_TYPE.PAID };
let modelTier = 'lumo-max';
let hasTierErrors = false;

vi.mock('../providers/LumoPlanProvider', () => ({
    useLumoPlan: () => ({ ...plan, lumoTier: 'plus', isLumoPlanLoading: false }),
}));
vi.mock('../providers/ModelTierProvider', () => ({ useOptionalModelTier: () => ({ modelTier }) }));
vi.mock('../redux/hooks', () => ({ useLumoDispatch: () => dispatch }));
vi.mock('./useMaxModelAvailability', () => ({ useMaxModelAvailability: () => ({ isMaxAvailableByFlag: true }) }));
vi.mock('./useLumoFlags', () => ({
    useLumoFlags: () => ({ apertusModelAvailable: true, previewModelAvailable: false }),
}));
vi.mock('./useTierErrors', () => ({ useTierErrors: () => ({ hasTierErrors }) }));

const renderGate = () => {
    return renderHook(() => {
        return useChatLimitGate();
    }).result.current;
};

describe('useChatLimitGate', () => {
    beforeEach(() => {
        dispatch.mockReset();
        plan = { hasLumoPlus: true, lumoUserType: LUMO_USER_TYPE.PAID };
        modelTier = 'lumo-max';
        hasTierErrors = false;
    });

    it('unblocks the same composer and clears its warning when focus returns after a refill', async () => {
        vi.mocked(fetchUsageLimits).mockResolvedValueOnce({ lite: 0, max: 0 }).mockResolvedValue({ lite: 5, max: 5 });
        setRemainingLimits({ lite: 1, max: 1 });
        const { result } = renderHook(() => {
            usePrefetchUsageLimits();
            return useChatLimitGate();
        });
        await waitFor(() => expect(result.current.isBlocked).toBe(true));
        act(() => result.current.ensureTierError());
        expect(getExhaustedLimitNotice()?.limitCategory).toBe('max');

        await act(async () => {
            window.dispatchEvent(new Event('focus'));
        });

        expect(result.current.isBlocked).toBe(false);
        expect(getExhaustedLimitNotice()).toBeNull();
    });

    it('blocks a paid user whose selected model has no messages left', () => {
        setRemainingLimits({ lite: 120, max: 0, images: 40 });

        const gate = renderGate();
        expect(gate.isBlocked).toBe(true);

        gate.ensureTierError();
        expect(dispatch).toHaveBeenCalledTimes(1);
    });

    it('lets a paid user send while the selected model has messages left', () => {
        setRemainingLimits({ lite: 0, max: 150, images: 40 });

        expect(renderGate().isBlocked).toBe(false);
    });

    it('never blocks a pool without a limit', () => {
        setRemainingLimits({ lite: null, max: null, images: null });

        const gate = renderGate();
        expect(gate.isBlocked).toBe(false);

        gate.ensureTierError();
        expect(dispatch).not.toHaveBeenCalled();
    });

    it('still blocks free users at the limit', () => {
        plan = { hasLumoPlus: false, lumoUserType: LUMO_USER_TYPE.FREE };
        setRemainingLimits({ lite: 10, max: 0, images: 5 });

        expect(renderGate().isBlocked).toBe(true);
    });
});
