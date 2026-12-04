import { renderHook, waitFor } from '@testing-library/react';

import { useApi } from '@proton/app-context/useApi';

import type { LumoPlanData } from '../providers/LumoPlanProvider';
import { useLumoPlan } from '../providers/LumoPlanProvider';
import { useRemainingLimits } from '../services/usageLimitsStore';
import { usePrefetchUsageLimits } from './usePrefetchUsageLimits';

vi.mock('@proton/app-context/useApi', () => ({ useApi: vi.fn() }));
vi.mock('../providers/LumoPlanProvider', () => ({ useLumoPlan: vi.fn() }));

it('refreshes exhausted image limits when the user upgrades in place', async () => {
    const api = vi
        .fn()
        .mockResolvedValueOnce({ limits: { images: 0 } })
        .mockResolvedValueOnce({ limits: { images: 50 } });
    vi.mocked(useApi).mockReturnValue(api);
    vi.mocked(useLumoPlan).mockReturnValue({ lumoTier: 'basic', isLumoPlanLoading: false } as LumoPlanData);

    const { result, rerender } = renderHook(() => {
        usePrefetchUsageLimits();
        return useRemainingLimits();
    });

    await waitFor(() => expect(result.current?.images).toBe(0));

    vi.mocked(useLumoPlan).mockReturnValue({ lumoTier: 'plus', isLumoPlanLoading: false } as LumoPlanData);
    rerender();

    await waitFor(() => expect(result.current?.images).toBe(50));
    expect(api).toHaveBeenCalledTimes(2);
    expect(api).toHaveBeenLastCalledWith({ url: 'ai/v1/limits', method: 'get', silence: true });
});
