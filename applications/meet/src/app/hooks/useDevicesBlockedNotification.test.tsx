import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { act, renderHook } from '@testing-library/react';

import { deviceManagementReducer, setPermissions } from '@proton/meet/store/slices/deviceManagementSlice';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';

import { useDevicesBlockedNotification } from './useDevicesBlockedNotification';

const createNotification = vi.fn();

vi.mock('@proton/app-context/useNotifications', () => ({ useNotifications: () => ({ createNotification }) }));

const BOTH_BLOCKED_TEXT = 'Please enable access to your microphone and camera for the best experience.';
const CAMERA_BLOCKED_TEXT = 'Please enable access to your camera for the best experience.';
const MICROPHONE_BLOCKED_TEXT = 'Please enable access to your microphone for the best experience.';

const renderInMeeting = (
    permissionsAtJoin: { camera: PermissionState; microphone: PermissionState } = {
        camera: 'granted',
        microphone: 'granted',
    }
) => {
    const store = configureStore({ reducer: deviceManagementReducer });
    store.dispatch(setPermissions(permissionsAtJoin));

    renderHook(() => useDevicesBlockedNotification(), {
        wrapper: ({ children }) => (
            <Provider context={ProtonStoreContext} store={store}>
                {children}
            </Provider>
        ),
    });

    return (permissions: Partial<Record<'camera' | 'microphone', PermissionState>>) => {
        act(() => {
            store.dispatch(setPermissions(permissions));
        });
    };
};

const shownTexts = () => createNotification.mock.calls.map(([options]) => options.text);

describe('useDevicesBlockedNotification', () => {
    beforeEach(() => {
        createNotification.mockClear();
    });

    it('shows one warning toast without a close button when camera and microphone are blocked during the meeting', () => {
        const changePermissions = renderInMeeting();

        changePermissions({ camera: 'denied', microphone: 'denied' });

        expect(createNotification).toHaveBeenCalledTimes(1);
        expect(createNotification).toHaveBeenCalledWith(
            expect.objectContaining({ type: 'warning', text: BOTH_BLOCKED_TEXT, showCloseButton: false })
        );
    });

    it('names only the camera when only the camera is blocked', () => {
        const changePermissions = renderInMeeting();

        changePermissions({ camera: 'denied' });

        expect(shownTexts()).toEqual([CAMERA_BLOCKED_TEXT]);
    });

    it('names only the microphone when only the microphone is blocked', () => {
        const changePermissions = renderInMeeting();

        changePermissions({ microphone: 'denied' });

        expect(shownTexts()).toEqual([MICROPHONE_BLOCKED_TEXT]);
    });

    it('replaces the camera toast with the combined one when the microphone is blocked right after', () => {
        const changePermissions = renderInMeeting();

        changePermissions({ camera: 'denied' });
        changePermissions({ microphone: 'denied' });

        expect(shownTexts()).toEqual([CAMERA_BLOCKED_TEXT, BOTH_BLOCKED_TEXT]);
        const [[first], [second]] = createNotification.mock.calls;
        expect(second.key).toBe(first.key);
    });

    it('does not show the toast again while the block lasts', () => {
        const changePermissions = renderInMeeting();

        changePermissions({ camera: 'denied' });
        changePermissions({ camera: 'denied' });
        changePermissions({ microphone: 'granted' });

        expect(createNotification).toHaveBeenCalledTimes(1);
    });

    it('shows the toast again when a device is blocked again after being allowed', () => {
        const changePermissions = renderInMeeting();

        changePermissions({ camera: 'denied' });
        changePermissions({ camera: 'granted' });
        changePermissions({ camera: 'denied' });

        expect(shownTexts()).toEqual([CAMERA_BLOCKED_TEXT, CAMERA_BLOCKED_TEXT]);
    });

    it('does not show a toast for a block that was already there when the meeting opened', () => {
        const changePermissions = renderInMeeting({ camera: 'denied', microphone: 'denied' });

        changePermissions({ camera: 'denied', microphone: 'denied' });

        expect(createNotification).not.toHaveBeenCalled();
    });
});
