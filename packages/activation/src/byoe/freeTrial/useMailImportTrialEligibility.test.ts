import { renderHook } from '@testing-library/react';
import { vi } from 'vitest';

import { useMailImportTrialEligibility } from './useMailImportTrialEligibility';

const mockApi = vi.fn();
vi.mock('@proton/app-context/useApi', () => ({
    useApi: () => mockApi,
}));

describe('useMailImportTrialEligibility', () => {
    beforeEach(() => {
        mockApi.mockReset();
    });

    it('asks the backend at call time and does not cache the answer', async () => {
        mockApi.mockResolvedValueOnce({ Eligible: true }).mockResolvedValueOnce({ Eligible: false });
        const { result } = renderHook(() => useMailImportTrialEligibility());

        expect(mockApi).not.toHaveBeenCalled();
        await expect(result.current()).resolves.toBe(true);
        await expect(result.current()).resolves.toBe(false);
        expect(mockApi).toHaveBeenCalledTimes(2);
        expect(mockApi).toHaveBeenCalledWith(
            expect.objectContaining({
                url: 'importer/v1/mail/trial/eligibility',
            })
        );
    });

    it('returns false when the request fails', async () => {
        mockApi.mockRejectedValue(new Error('network'));
        const { result } = renderHook(() => useMailImportTrialEligibility());

        await expect(result.current()).resolves.toBe(false);
    });
});
