import { renderHook, waitFor } from '@testing-library/react';

import { fetchUsageLimits } from '@proton/lumo-api-client/core/network';

import { getRemainingLimits, setRemainingLimits, useRemainingLimits } from '../services/usageLimitsStore';
import { reloadUsageLimits, usePrefetchUsageLimits } from './usePrefetchUsageLimits';

const api = vi.fn();
let plan = { lumoTier: 'free', hasLumoPlus: false, isLumoPlanLoading: false };

vi.mock('@proton/app-context/useApi', () => ({ useApi: () => api }));
vi.mock('@proton/lumo-api-client/core/network', () => ({ fetchUsageLimits: vi.fn() }));
vi.mock('../providers/LumoPlanProvider', () => ({ useLumoPlan: () => plan }));

const renderPrefetch = () => {
    return renderHook(() => {
        return usePrefetchUsageLimits();
    });
};

describe('usePrefetchUsageLimits', () => {
    beforeEach(() => {
        vi.mocked(fetchUsageLimits).mockReset();
        plan = { lumoTier: 'free', hasLumoPlus: false, isLumoPlanLoading: false };
        setRemainingLimits({});
    });

    it('loads the limits once per plan, whatever the plan', async () => {
        plan = { lumoTier: 'plus', hasLumoPlus: true, isLumoPlanLoading: false };
        vi.mocked(fetchUsageLimits).mockResolvedValue({ lite: 300, max: 200, images: 150 });

        const { rerender } = renderPrefetch();
        rerender();

        await waitFor(() => {
            expect(getRemainingLimits()).toEqual({ lite: 300, max: 200, images: 150 });
        });
        expect(fetchUsageLimits).toHaveBeenCalledTimes(1);
        expect(fetchUsageLimits).toHaveBeenCalledWith(api);
    });

    it('stores pools without a limit as null', async () => {
        vi.mocked(fetchUsageLimits).mockResolvedValue({ lite: null, max: null, images: null });

        renderPrefetch();

        await waitFor(() => {
            expect(getRemainingLimits()).toEqual({ lite: null, max: null, images: null });
        });
    });

    it('waits for the plan before loading', async () => {
        plan = { lumoTier: 'free', hasLumoPlus: false, isLumoPlanLoading: true };
        vi.mocked(fetchUsageLimits).mockResolvedValue({ lite: 70, max: 20, images: 20 });

        const { rerender } = renderPrefetch();
        expect(fetchUsageLimits).not.toHaveBeenCalled();

        plan = { lumoTier: 'free', hasLumoPlus: false, isLumoPlanLoading: false };
        rerender();

        await waitFor(() => {
            expect(fetchUsageLimits).toHaveBeenCalledTimes(1);
        });
    });

    it('loads them again after an upgrade, so a free user at the limit is not left blocked', async () => {
        vi.mocked(fetchUsageLimits).mockResolvedValueOnce({ lite: 0, max: 0, images: 20 });
        const { rerender } = renderPrefetch();
        await waitFor(() => {
            expect(getRemainingLimits()).toEqual({ lite: 0, max: 0, images: 20 });
        });

        vi.mocked(fetchUsageLimits).mockResolvedValueOnce({ lite: null, max: null, images: null });
        plan = { lumoTier: 'plus', hasLumoPlus: true, isLumoPlanLoading: false };
        rerender();

        await waitFor(() => {
            expect(getRemainingLimits()).toEqual({ lite: null, max: null, images: null });
        });
        expect(fetchUsageLimits).toHaveBeenCalledTimes(2);
    });

    it('keeps the latest plan when an earlier answer comes back last', async () => {
        let answerFree: (limits: { lite: number; max: number; images: number }) => void = () => {};
        vi.mocked(fetchUsageLimits).mockReturnValueOnce(
            new Promise((resolve) => {
                answerFree = resolve;
            })
        );
        const { rerender } = renderPrefetch();

        vi.mocked(fetchUsageLimits).mockResolvedValueOnce({ lite: 300, max: 200, images: 150 });
        plan = { lumoTier: 'plus', hasLumoPlus: true, isLumoPlanLoading: false };
        rerender();
        await waitFor(() => {
            expect(getRemainingLimits()).toEqual({ lite: 300, max: 200, images: 150 });
        });

        answerFree({ lite: 0, max: 0, images: 20 });
        await Promise.resolve();
        expect(getRemainingLimits()).toEqual({ lite: 300, max: 200, images: 150 });
    });
    it('refreshes exhausted image limits when the user upgrades in place', async () => {
        plan = { lumoTier: 'basic', hasLumoPlus: true, isLumoPlanLoading: false };
        vi.mocked(fetchUsageLimits).mockResolvedValueOnce({ images: 0 }).mockResolvedValueOnce({ images: 50 });

        const { result, rerender } = renderHook(() => {
            usePrefetchUsageLimits();
            return useRemainingLimits();
        });

        await waitFor(() => {
            expect(result.current?.images).toBe(0);
        });

        plan = { lumoTier: 'plus', hasLumoPlus: true, isLumoPlanLoading: false };
        rerender();

        await waitFor(() => {
            expect(result.current?.images).toBe(50);
        });
        expect(fetchUsageLimits).toHaveBeenCalledTimes(2);
    });

    it('drops the answer when a chat response updated the limits while it was on its way', async () => {
        let answer: (limits: { lite: number; max: number; images: number }) => void = () => {};
        vi.mocked(fetchUsageLimits).mockReturnValueOnce(
            new Promise((resolve) => {
                answer = resolve;
            })
        );
        renderPrefetch();

        setRemainingLimits({ lite: 5, max: 2, images: 20 });
        answer({ lite: 70, max: 20, images: 20 });
        await new Promise((resolve) => {
            setTimeout(resolve, 0);
        });

        expect(getRemainingLimits()).toEqual({ lite: 5, max: 2, images: 20 });
    });
});

describe('reloadUsageLimits', () => {
    beforeEach(() => {
        vi.mocked(fetchUsageLimits).mockReset();
        setRemainingLimits({ lite: 0, max: 0, images: 0 });
    });

    it('stores the new plan limits right after a checkout', async () => {
        vi.mocked(fetchUsageLimits).mockResolvedValue({ lite: 1000, max: 1000, images: 200 });

        await reloadUsageLimits(api as any);

        expect(getRemainingLimits()).toEqual({ lite: 1000, max: 1000, images: 200 });
    });

    it('keeps the answer of the latest call when an earlier one comes back last', async () => {
        let answerOld: (limits: { lite: number; max: number; images: number }) => void = () => {};
        vi.mocked(fetchUsageLimits).mockReturnValueOnce(
            new Promise((resolve) => {
                answerOld = resolve;
            })
        );
        const older = reloadUsageLimits(api as any);
        vi.mocked(fetchUsageLimits).mockResolvedValueOnce({ lite: 1000, max: 1000, images: 200 });
        await reloadUsageLimits(api as any);

        answerOld({ lite: 300, max: 0, images: 150 });
        await older;
        expect(getRemainingLimits()).toEqual({ lite: 1000, max: 1000, images: 200 });
    });
});
