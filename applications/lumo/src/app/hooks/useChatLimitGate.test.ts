import { renderHook } from '@testing-library/react';

import { setRemainingLimits } from '../services/usageLimitsStore';
import { LUMO_USER_TYPE } from '../types';
import { useChatLimitGate } from './useChatLimitGate';

const dispatch = vi.fn();
let plan = { hasLumoPlus: true, lumoUserType: LUMO_USER_TYPE.PAID };
let modelTier = 'lumo-max';
let hasTierErrors = false;

vi.mock('../providers/LumoPlanProvider', () => ({ useLumoPlan: () => plan }));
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
