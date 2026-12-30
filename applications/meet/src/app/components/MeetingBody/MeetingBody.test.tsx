import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { act, render, screen } from '@testing-library/react';

import { rootReducer } from '@proton/meet/store/rootReducer';
import { breakoutSwitchFinished, breakoutSwitchStarted } from '@proton/meet/store/slices/breakoutRoomsSlice';
import { ParticipantsLayouts, setParticipantsLayout } from '@proton/meet/store/slices/layoutSlice';
import { MeetingSideBars, toggleSideBarState } from '@proton/meet/store/slices/uiStateSlice';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';

import { MeetingBody } from './MeetingBody';

const breakpoint = vi.hoisted(() => ({ isLarge: false }));

vi.mock('@proton/components/hooks/useActiveBreakpoint', () => ({
    default: () => ({
        activeBreakpoint: breakpoint.isLarge ? 'large' : 'medium',
        viewportWidth: { '<=small': false, '>=large': breakpoint.isLarge, '>=xlarge': false },
    }),
}));
vi.mock('@proton/unleash/useFlag', () => ({ useFlag: () => true }));
vi.mock('../../hooks/useDevicesBlockedNotification', () => ({ useDevicesBlockedNotification: () => {} }));
vi.mock('../../hooks/useMeetingInitialisation', () => ({ useMeetingInitialisation: () => {} }));
vi.mock('../../hooks/useNotificationsAboveControlBar', () => ({ useNotificationsAboveControlBar: () => {} }));
vi.mock('../../hooks/whiteboard/usePresentationStartedNotice', () => ({ usePresentationStartedNotice: () => {} }));
vi.mock('../../contexts/MediaManagementProvider/MediaManagementContext', () => ({
    useMediaManagementContext: () => ({ handleRotateCamera: vi.fn(), isVideoEnabled: false }),
}));
vi.mock('../AssignHostSidebar/AssignHostSidebar', () => ({ AssignHostSidebar: () => null }));
vi.mock('../AudioPlaybackPrompt/AudioPlaybackFrozenBanner', () => ({ AudioPlaybackFrozenBanner: () => null }));
vi.mock('../Backgrounds/Backgrounds', () => ({ Backgrounds: () => null }));
vi.mock('../BreakoutRooms/BreakoutRoomBanners', () => ({ BreakoutRoomBanners: () => null }));
vi.mock('../BreakoutRooms/BreakoutRoomsSidebar', () => ({ BreakoutRoomsSidebar: () => null }));
vi.mock('../Captions/Captions', () => ({ Captions: () => null }));
vi.mock('../Chat/Chat', () => ({ Chat: () => null }));
vi.mock('../MeetingDetails/MeetingDetails', () => ({ MeetingDetails: () => null, WrappedMeetingDetails: () => null }));
vi.mock('../MeetingName/MeetingName', () => ({ MeetingName: () => null }));
vi.mock('../MeetingReadyPopup/MeetingReadyPopup', () => ({ MeetingReadyPopup: () => null }));
vi.mock('../MeetingTopBanner/MeetingTopBanner', () => ({ MeetingTopBanner: () => null }));
vi.mock('../NoDeviceDetectedInfo/NoDeviceDetectedInfo', () => ({ NoDeviceDetectedInfo: () => null }));
vi.mock('../NoDeviceDetectedModal/NoDeviceDetectedModal', () => ({ NoDeviceDetectedModal: () => null }));
vi.mock('../NoPermissionInfo/NoPermissionInfo', () => ({ NoPermissionInfo: () => null }));
vi.mock('../ParticipantControls/ParticipantControls', () => ({ ParticipantControls: () => null }));
vi.mock('../ParticipantList/ParticipantList', () => ({ ParticipantList: () => null }));
vi.mock('../ParticipantsLayout/ParticipantsLayout', () => ({ ParticipantsLayout: () => null }));
vi.mock('../PermissionRequest/PermissionRequest', () => ({ PermissionRequest: () => null }));
vi.mock('../ReactionStream/ReactionStream', () => ({ ReactionStream: () => null }));
vi.mock('../RecordingInProgressModal/RecordingInProgressModal', () => ({ RecordingInProgressModal: () => null }));
vi.mock('../Settings/Settings', () => ({ Settings: () => null }));
vi.mock('../Whiteboard/WhiteboardShortcutsSideBar', () => ({ WhiteboardShortcutsSideBar: () => null }));
vi.mock('./AudioRenderer', () => ({ AudioRenderer: () => null }));

const renderWithChatOpen = (participantsLayout: ParticipantsLayouts) => {
    const store = configureStore({ reducer: rootReducer });
    store.dispatch(setParticipantsLayout(participantsLayout));
    store.dispatch(toggleSideBarState(MeetingSideBars.Chat));
    const { container } = render(
        <Provider context={ProtonStoreContext} store={store}>
            <MeetingBody connectionStatus={{ phase: 'connected' }} />
        </Provider>
    );
    return container.querySelector('.min-w-custom');
};

describe('MeetingBody', () => {
    beforeEach(() => {
        breakpoint.isLarge = false;
    });

    it('keeps the side panel at the call edge spacing in the gallery layout, where no participant sidebar shows', () => {
        const sidePanel = renderWithChatOpen(ParticipantsLayouts.Gallery);

        expect(sidePanel).toBeInTheDocument();
        expect(sidePanel).not.toHaveClass('ml-2');
    });

    it('adds the extra side panel spacing next to the participant sidebar of the speaker layout', () => {
        breakpoint.isLarge = true;
        const sidePanel = renderWithChatOpen(ParticipantsLayouts.Speaker);

        expect(sidePanel).toHaveClass('ml-2');
    });

    it('makes the meeting behind the room switch screen inert while it shows, and not the screen', () => {
        const store = configureStore({ reducer: rootReducer });
        render(
            <Provider context={ProtonStoreContext} store={store}>
                <MeetingBody connectionStatus={{ phase: 'connected' }} />
            </Provider>
        );

        act(() => {
            store.dispatch(breakoutSwitchStarted(null));
        });
        expect(screen.getByRole('main')).toHaveAttribute('inert');
        expect(screen.getByText('Returning to the main room…').closest('[inert]')).toBeNull();

        act(() => {
            store.dispatch(breakoutSwitchFinished());
        });
        expect(screen.getByRole('main')).not.toHaveAttribute('inert');
    });
});
