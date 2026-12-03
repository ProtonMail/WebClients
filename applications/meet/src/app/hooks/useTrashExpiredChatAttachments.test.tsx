import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { selectIsGuest, selectUserId } from '@proton/meet/store/slices/userSlice';

import { useTrashExpiredChatAttachments } from './useTrashExpiredChatAttachments';

const state = vi.hoisted(() => ({
    isGuest: false,
    userId: 'user-1',
    hasDrive: true,
    flags: { MeetNewChatHandling: true, MeetChatFileSharing: true } as Record<string, boolean>,
}));

const trashExpiredChatAttachments = vi.hoisted(() => vi.fn(async () => {}));
const reportMeetError = vi.hoisted(() => vi.fn());

vi.mock('@proton/meet/store/hooks', () => ({
    useMeetSelector: (selector: unknown) => {
        if (selector === selectIsGuest) {
            return state.isGuest;
        }
        return selector === selectUserId ? state.userId : undefined;
    },
}));
vi.mock('@proton/unleash/useFlag', () => ({ useFlag: (name: string) => state.flags[name] ?? false }));
vi.mock('@proton/drive/sdk', () => ({ getDrive: () => (state.hasDrive ? {} : undefined) }));
vi.mock('@proton/meet/hooks/useMeetErrorReporting', () => ({ useMeetErrorReporting: () => ({ reportMeetError }) }));
vi.mock('../utils/chatAttachments/uploadChatAttachment', () => ({ trashExpiredChatAttachments }));

describe('useTrashExpiredChatAttachments', () => {
    afterEach(() => {
        Object.assign(state, {
            isGuest: false,
            userId: 'user-1',
            hasDrive: true,
            flags: { MeetNewChatHandling: true, MeetChatFileSharing: true },
        });
        vi.clearAllMocks();
    });

    it('cleans up the signed-in user’s expired chat files once, and stops when unmounted', () => {
        const { unmount, rerender } = renderHook(() => useTrashExpiredChatAttachments());
        rerender();

        expect(trashExpiredChatAttachments).toHaveBeenCalledTimes(1);
        expect(trashExpiredChatAttachments).toHaveBeenCalledWith({
            signal: expect.any(AbortSignal),
            report: reportMeetError,
        });

        const [[{ signal }]] = trashExpiredChatAttachments.mock.calls as unknown as [[{ signal: AbortSignal }]];
        unmount();

        expect(signal.aborted).toBe(true);
    });

    it.each([
        ['a guest', () => (state.isGuest = true)],
        ['no user yet', () => (state.userId = '')],
        ['no Drive client', () => (state.hasDrive = false)],
        ['chat file sharing off', () => (state.flags.MeetChatFileSharing = false)],
        ['the new chat handling off', () => (state.flags.MeetNewChatHandling = false)],
    ])('leaves Drive alone for %s', (_, arrange) => {
        arrange();

        renderHook(() => useTrashExpiredChatAttachments());

        expect(trashExpiredChatAttachments).not.toHaveBeenCalled();
    });
});
