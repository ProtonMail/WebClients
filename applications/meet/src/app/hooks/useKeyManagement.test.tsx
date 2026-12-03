import { renderHook } from '@testing-library/react';

import { useMeetCoreClient } from '../contexts/MeetCoreClientContext';
import type { ProtonMeetKeyProvider } from '../utils/ProtonMeetKeyProvider';
import { subscribeToGroupKey } from '../utils/groupKeyChanges';
import { createMeetCoreClientMock } from '../wasm/__mocks__/MeetCoreClient.mock';
import { useKeyManagement } from './useKeyManagement';

vi.mock('@proton/meet/hooks/useMeetErrorReporting', () => ({
    useMeetErrorReporting: () => ({ reportMeetError: vi.fn() }),
}));

vi.mock('@proton/meet/store/hooks', () => ({
    useMeetDispatch: () => vi.fn(),
}));

vi.mock('@proton/unleash/useFlag', () => ({
    useFlag: () => false,
}));

vi.mock('../contexts/MeetCoreClientContext', () => ({
    useMeetCoreClient: vi.fn(),
}));

vi.mock('./useMlsGroupState', () => ({
    useMlsGroupState: () => ({ mlsGroupStateRef: { current: null }, refreshMlsGroupState: vi.fn() }),
}));

describe('useKeyManagement', () => {
    it('publishes the group key meet-core reports when asked for it', async () => {
        vi.mocked(useMeetCoreClient).mockReturnValue(
            createMeetCoreClientMock({ getGroupKey: vi.fn().mockResolvedValue({ key: 'group-key', epoch: 3n }) })
        );
        const listener = vi.fn();
        const unsubscribe = subscribeToGroupKey(listener);
        const { result } = renderHook(() => useKeyManagement({ keyProvider: {} as ProtonMeetKeyProvider }));

        await result.current.getGroupKeyInfo();
        unsubscribe();

        expect(listener).toHaveBeenCalledWith('group-key', 3n);
    });
});
