import { act, renderHook } from '@testing-library/react';

import { useUser } from '@proton/account/user/hooks';
import { buildUser } from '@proton/shared/testing/buildUser';

import { useOneTimeCodeSettings } from './useOneTimeCodeSettings';

vi.mock('@proton/account/user/hooks', () => {
    return { useUser: vi.fn() };
});

const user = buildUser();
const otherUser = buildUser({ ID: `${user.ID}-other` });

describe('useOneTimeCodeSettings', () => {
    beforeEach(() => {
        localStorage.clear();
        vi.mocked(useUser).mockReturnValue([user, false]);
    });

    it('has detection on and Move to Trash off for a user who never set them', () => {
        const { result } = renderHook(() => {
            return useOneTimeCodeSettings();
        });

        expect(result.current.detectionEnabled).toBe(true);
        expect(result.current.moveToTrashEnabled).toBe(false);
    });

    it('stores each preference under its own key for the user', () => {
        const { result } = renderHook(() => {
            return useOneTimeCodeSettings();
        });

        act(() => {
            result.current.setDetectionEnabled(false);
        });
        act(() => {
            result.current.setMoveToTrashEnabled(true);
        });

        expect(localStorage.getItem(`one-time-code-detection-enabled-${user.ID}`)).toBe('false');
        expect(localStorage.getItem(`one-time-code-move-to-trash-${user.ID}`)).toBe('true');
        expect(result.current.detectionEnabled).toBe(false);
        expect(result.current.moveToTrashEnabled).toBe(true);
    });

    it('reads what is already stored for the user', () => {
        localStorage.setItem(`one-time-code-detection-enabled-${user.ID}`, 'false');
        localStorage.setItem(`one-time-code-move-to-trash-${user.ID}`, 'true');

        const { result } = renderHook(() => {
            return useOneTimeCodeSettings();
        });

        expect(result.current.detectionEnabled).toBe(false);
        expect(result.current.moveToTrashEnabled).toBe(true);
    });

    it('shows a change made by another hook instance', () => {
        const { result: writer } = renderHook(() => {
            return useOneTimeCodeSettings();
        });
        const { result: reader } = renderHook(() => {
            return useOneTimeCodeSettings();
        });

        act(() => {
            writer.current.setDetectionEnabled(false);
        });
        act(() => {
            writer.current.setMoveToTrashEnabled(true);
        });

        expect(reader.current.detectionEnabled).toBe(false);
        expect(reader.current.moveToTrashEnabled).toBe(true);
    });

    it('keeps another user independent', () => {
        const { result: firstUser } = renderHook(() => {
            return useOneTimeCodeSettings();
        });
        act(() => {
            firstUser.current.setDetectionEnabled(false);
        });
        act(() => {
            firstUser.current.setMoveToTrashEnabled(true);
        });
        vi.mocked(useUser).mockReturnValue([otherUser, false]);

        const { result } = renderHook(() => {
            return useOneTimeCodeSettings();
        });

        expect(result.current.detectionEnabled).toBe(true);
        expect(result.current.moveToTrashEnabled).toBe(false);
    });
});
