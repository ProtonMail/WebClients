import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import NotificationsProvider from '@proton/components/containers/notifications/Provider';
import { backgroundReducer } from '@proton/meet/store/slices/backgroundSlice';
import { connectionReducer, initialState as initialConnectionState } from '@proton/meet/store/slices/connectionSlice';
import {
    currentMeetingReducer,
    initialState as initialCurrentMeetingState,
} from '@proton/meet/store/slices/currentMeeting';
import {
    initialState as initialParticipantsState,
    participantsReducer,
} from '@proton/meet/store/slices/participants/participantsSlice';
import {
    initialState as initialSortedParticipantsState,
    sortedParticipantsReducer,
} from '@proton/meet/store/slices/participants/sortedParticipantsSlice';
import type { ScreenShareStatusState } from '@proton/meet/store/slices/screenShareStatusSlice';
import { screenShareStatusReducer } from '@proton/meet/store/slices/screenShareStatusSlice';
import type { MeetSettingsState } from '@proton/meet/store/slices/settings';
import { settingsReducer } from '@proton/meet/store/slices/settings';
import { MeetingSideBars, uiStateReducer } from '@proton/meet/store/slices/uiStateSlice';
import { meetUserReducer } from '@proton/meet/store/slices/userSlice';
import { ParticipantCapabilityPermission } from '@proton/meet/types/types';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';
import { ThemeContext, useTheme } from '@proton/theme/ThemeProvider';
import { MotionModeSetting } from '@proton/theme/constants';
import type { ThemeInformation } from '@proton/theme/themes';

import { BackgroundEffectsContext } from '../../contexts/BackgroundEffects/BackgroundEffectsContext';
import type { MediaManagementContextType } from '../../contexts/MediaManagementProvider/MediaManagementContext';
import { MediaManagementContext } from '../../contexts/MediaManagementProvider/MediaManagementContext';
import type { MeetContextValues } from '../../contexts/MeetContext';
import { MeetContext } from '../../contexts/MeetContext';
import { WANTS_CAPTIONS_ATTR } from '../../hooks/captions/useCaptionsPreference';
import { Settings } from './Settings';

const localAttributes = vi.hoisted(() => ({ current: {} as Record<string, string> }));
const enabledFlags = vi.hoisted(() => ({ current: ['MeetLiveCaptions', 'MeetVirtualBackground'] as string[] }));

vi.mock('@livekit/components-react', () => ({
    useRoomContext: () => ({
        localParticipant: { attributes: localAttributes.current, setAttributes: vi.fn() },
        remoteParticipants: new Map(),
        on: vi.fn(),
        off: vi.fn(),
    }),
    useParticipantAttributes: () => ({ attributes: localAttributes.current }),
    useRoomInfo: () => ({ name: 'room', metadata: undefined }),
}));

vi.mock('@proton/unleash/useFlag', () => ({
    useFlag: (flag: string) => enabledFlags.current.includes(flag),
}));

vi.mock('../../contexts/MeetCoreClientContext', () => ({
    useMeetCoreClient: vi.fn(),
}));

const supportMocks = vi.hoisted(() => ({ supportsBackgroundEffects: vi.fn(() => true) }));
vi.mock('../../processors/background-processor/createBackgroundProcessor', () => supportMocks);

const hostParticipantsState = {
    localParticipantIdentity: 'local-participant',
    participantsMap: {
        'local-participant': {
            ParticipantUUID: 'local-participant',
            EncryptedDisplayName: 'encrypted-local-participant',
            IsHost: ParticipantCapabilityPermission.Allowed,
        },
    },
};

const createMockStore = (
    settingsState: Partial<MeetSettingsState> = {},
    participantsState: Partial<typeof initialParticipantsState> = {},
    screenShareState: Partial<ScreenShareStatusState> = {}
) => {
    return configureStore({
        // @ts-expect-error - mock data
        reducer: {
            ...settingsReducer,
            ...uiStateReducer,
            ...participantsReducer,
            ...screenShareStatusReducer,
            ...sortedParticipantsReducer,
            ...connectionReducer,
            ...currentMeetingReducer,
            ...meetUserReducer,
            ...backgroundReducer,
        },
        preloadedState: {
            meetSettings: {
                disableVideos: false,
                participantsWithDisabledVideos: [],
                selfView: true,
                meetingLocked: false,
                automaticPictureInPicture: 'screenShare',
                waitingRoomSetting: false,
                joinLeaveSoundsEnabled: true,
                mirrorSelfView: true,
                ...settingsState,
            },
            uiState: {
                meetingReadyPopupOpen: false,
                showDuration: true,
                sideBarState: {
                    [MeetingSideBars.Participants]: false,
                    [MeetingSideBars.AssignHost]: false,
                    [MeetingSideBars.Settings]: true,
                    [MeetingSideBars.Chat]: false,
                    [MeetingSideBars.MeetingDetails]: false,
                    [MeetingSideBars.Backgrounds]: false,
                },
                popupState: {
                    Microphone: false,
                    Camera: false,
                    LeaveMeeting: false,
                    LeaveMeetingParticipant: false,
                    ScreenShareLeaveWarning: false,
                    EndMeeting: false,
                },
                permissionPromptStatus: 'CLOSED',
                noDeviceDetected: 'CLOSED',
            },
            participants: {
                ...initialParticipantsState,
                ...participantsState,
            },
            screenShareStatus: {
                participantScreenSharingIdentity: null,
                ...screenShareState,
            },
            sortedParticipants: {
                ...initialSortedParticipantsState,
            },
            // Settings are only reachable from inside a meeting.
            connection: {
                ...initialConnectionState,
                joinedRoom: true,
            },
            currentMeeting: {
                ...initialCurrentMeetingState,
                meetingLinkName: 'meeting-link',
            },
            meetUser: {
                isGuest: false,
            },
            background: {
                appliedBackgroundEffect: 'none',
            },
        },
    });
};

const mockContextValues = {
    handleMeetingLockToggle: vi.fn(),
};

const Wrapper = ({
    children,
    contextValue = {},
    mediaContextValue = {},
    settingsState = {},
    participantsState = {},
    screenShareState = {},
    themeInformation = {},
}: {
    children: React.ReactNode;
    contextValue?: Partial<MeetContextValues>;
    mediaContextValue?: Partial<MediaManagementContextType>;
    settingsState?: Partial<MeetSettingsState>;
    participantsState?: Partial<typeof initialParticipantsState>;
    screenShareState?: Partial<ScreenShareStatusState>;
    themeInformation?: Partial<ThemeInformation>;
}) => {
    const store = createMockStore(settingsState, participantsState, screenShareState);
    const theme = useTheme();

    return (
        <Provider context={ProtonStoreContext} store={store}>
            <ThemeContext.Provider value={{ ...theme, information: { ...theme.information, ...themeInformation } }}>
                <NotificationsProvider>
                    {/* @ts-expect-error - contextValue is a partial MeetContextValues */}
                    <MeetContext.Provider value={{ ...mockContextValues, ...contextValue }}>
                        <MediaManagementContext.Provider value={mediaContextValue as MediaManagementContextType}>
                            <BackgroundEffectsContext.Provider
                                // @ts-expect-error - only the blur toggle is needed
                                value={{ toggleBackgroundBlur: vi.fn() }}
                            >
                                {children}
                            </BackgroundEffectsContext.Provider>
                        </MediaManagementContext.Provider>
                    </MeetContext.Provider>
                </NotificationsProvider>
            </ThemeContext.Provider>
        </Provider>
    );
};

describe('Settings', () => {
    beforeEach(() => {
        localAttributes.current = {};
        enabledFlags.current = ['MeetLiveCaptions', 'MeetVirtualBackground', 'MeetSaveCaptionLanguagePreference'];
    });

    it('should have the correct title', () => {
        render(
            <Wrapper>
                <Settings />
            </Wrapper>
        );
        expect(screen.getByText('Settings')).toBeInTheDocument();
    });

    it('should group the settings into sections', () => {
        render(
            <Wrapper>
                <Settings />
            </Wrapper>
        );

        expect(screen.getByRole('region', { name: 'Video and audio' })).toBeInTheDocument();
        expect(screen.getByRole('region', { name: 'Background' })).toBeInTheDocument();
        expect(screen.getByRole('region', { name: 'Display' })).toBeInTheDocument();
    });

    it('should allow for toggling the incoming video', async () => {
        render(
            <Wrapper settingsState={{ disableVideos: false }}>
                <Settings />
            </Wrapper>
        );

        const user = userEvent.setup();

        const incomingVideoCheckbox = screen.getByRole('checkbox', { name: 'Incoming video' });
        expect(incomingVideoCheckbox).toBeChecked();

        await user.click(incomingVideoCheckbox);

        expect(incomingVideoCheckbox).not.toBeChecked();
    });

    it('should allow for toggling the self view', async () => {
        render(
            <Wrapper settingsState={{ selfView: true }}>
                <Settings />
            </Wrapper>
        );

        const user = userEvent.setup();

        const selfViewCheckbox = screen.getByRole('checkbox', { name: 'Self view' });
        expect(selfViewCheckbox).toBeChecked();

        await user.click(selfViewCheckbox);

        expect(selfViewCheckbox).not.toBeChecked();
    });

    describe('automatic picture-in-picture', () => {
        it('should list the four choices with the current one selected', async () => {
            render(
                <Wrapper settingsState={{ automaticPictureInPicture: 'screenShare' }}>
                    <Settings />
                </Wrapper>
            );

            const user = userEvent.setup();

            const button = screen.getByRole('button', {
                name: 'Automatic picture-in-picture When I share my screen',
            });
            expect(button).toHaveAttribute('aria-expanded', 'false');

            await user.click(button);

            expect(button).toHaveAttribute('aria-expanded', 'true');
            const listbox = screen.getByRole('listbox', { name: 'Automatic picture-in-picture' });
            const options = within(listbox).getAllByRole('option');
            const expectedNames = ['Never', 'When I switch tabs', 'When I share my screen', 'Always'];
            expect(options).toHaveLength(expectedNames.length);
            expectedNames.forEach((name, index) => expect(options[index]).toHaveAccessibleName(name));
            expect(within(listbox).getByRole('option', { name: 'When I share my screen' })).toHaveAttribute(
                'aria-selected',
                'true'
            );
            expect(within(listbox).getByRole('option', { name: 'Always' })).toHaveAttribute('aria-selected', 'false');
        });

        it('should apply the chosen value', async () => {
            render(
                <Wrapper settingsState={{ automaticPictureInPicture: 'screenShare' }}>
                    <Settings />
                </Wrapper>
            );

            const user = userEvent.setup();

            await user.click(screen.getByRole('button', { name: /^Automatic picture-in-picture / }));
            await user.click(screen.getByRole('option', { name: 'Always' }));

            const button = screen.getByRole('button', { name: 'Automatic picture-in-picture Always' });
            await user.click(button);
            expect(screen.getByRole('option', { name: 'Always' })).toHaveAttribute('aria-selected', 'true');
        });

        // Starting or stopping the local share re-creates the PiP session, so the setting is frozen while sharing.
        it('should be locked while the local participant is sharing their screen', () => {
            render(
                <Wrapper
                    participantsState={hostParticipantsState}
                    screenShareState={{ participantScreenSharingIdentity: 'local-participant' }}
                >
                    <Settings />
                </Wrapper>
            );

            const button = screen.getByRole('button', { name: /^Automatic picture-in-picture / });
            expect(button).toBeDisabled();
            expect(button).toHaveAccessibleDescription('Stop sharing your screen to change this setting');
        });

        it('should show the full value on hover, since it can be truncated', async () => {
            render(
                <Wrapper settingsState={{ automaticPictureInPicture: 'screenShare' }}>
                    <Settings />
                </Wrapper>
            );

            const user = userEvent.setup();
            const button = screen.getByRole('button', { name: 'Automatic picture-in-picture When I share my screen' });

            await user.hover(button);

            expect(await screen.findByRole('tooltip')).toHaveTextContent('When I share my screen');
            expect(button).not.toHaveAccessibleDescription();
        });

        it('should show the full value and why it is locked on hover while sharing', async () => {
            render(
                <Wrapper
                    participantsState={hostParticipantsState}
                    screenShareState={{ participantScreenSharingIdentity: 'local-participant' }}
                    settingsState={{ automaticPictureInPicture: 'screenShare' }}
                >
                    <Settings />
                </Wrapper>
            );

            const user = userEvent.setup();

            await user.hover(
                screen.getByRole('button', { name: 'Automatic picture-in-picture When I share my screen' })
            );

            const tooltip = await screen.findByRole('tooltip');
            expect(tooltip).toHaveTextContent('When I share my screen');
            expect(tooltip).toHaveTextContent('Stop sharing your screen to change this setting');
        });
    });

    describe('join and leave sounds', () => {
        beforeEach(() => {
            localStorage.clear();
        });

        it('should be hidden when the feature is off', () => {
            render(
                <Wrapper>
                    <Settings />
                </Wrapper>
            );

            expect(screen.queryByRole('checkbox', { name: 'Join and leave sounds' })).not.toBeInTheDocument();
        });

        it('should allow for toggling it and remember the choice', async () => {
            enabledFlags.current = [...enabledFlags.current, 'MeetJoinLeaveSoundsNotifications'];

            render(
                <Wrapper>
                    <Settings />
                </Wrapper>
            );

            const user = userEvent.setup();

            const soundsCheckbox = screen.getByRole('checkbox', { name: 'Join and leave sounds' });
            expect(soundsCheckbox).toBeChecked();

            await user.click(soundsCheckbox);

            expect(soundsCheckbox).not.toBeChecked();
            expect(localStorage.getItem('guest.joinLeaveSounds')).toBe('false');
        });
    });

    describe('mirror self view', () => {
        beforeEach(() => {
            localStorage.clear();
        });

        it('should be hidden when the feature is off', () => {
            render(
                <Wrapper>
                    <Settings />
                </Wrapper>
            );

            expect(screen.queryByRole('checkbox', { name: 'Mirror self view' })).not.toBeInTheDocument();
        });

        it('should allow for toggling it and remember the choice', async () => {
            enabledFlags.current = [...enabledFlags.current, 'MeetSelfViewMirrorToggle'];

            render(
                <Wrapper>
                    <Settings />
                </Wrapper>
            );

            const user = userEvent.setup();

            const mirrorCheckbox = screen.getByRole('checkbox', { name: 'Mirror self view' });
            expect(mirrorCheckbox).toBeChecked();

            await user.click(mirrorCheckbox);

            expect(mirrorCheckbox).not.toBeChecked();
            expect(localStorage.getItem('guest.mirrorSelfView')).toBe('false');
        });
    });

    it('should allow for toggling the meeting timer', async () => {
        render(
            <Wrapper>
                <Settings />
            </Wrapper>
        );

        const user = userEvent.setup();

        const meetingTimerCheckbox = screen.getByRole('checkbox', { name: 'Meeting timer' });
        expect(meetingTimerCheckbox).toBeChecked();

        await user.click(meetingTimerCheckbox);

        expect(meetingTimerCheckbox).not.toBeChecked();
    });

    describe('host settings', () => {
        it('should be shown when the user is a host or admin', () => {
            render(
                <Wrapper participantsState={hostParticipantsState}>
                    <Settings />
                </Wrapper>
            );

            expect(screen.getByRole('region', { name: 'Host settings' })).toBeInTheDocument();
            expect(screen.getByText('Lock meeting')).toBeInTheDocument();
        });

        it('should be hidden for regular participants', () => {
            render(
                <Wrapper>
                    <Settings />
                </Wrapper>
            );

            expect(screen.queryByRole('region', { name: 'Host settings' })).not.toBeInTheDocument();
            expect(screen.queryByText('Lock meeting')).not.toBeInTheDocument();
        });

        it('should point free hosts at a paid plan for the waiting room', () => {
            enabledFlags.current = [...enabledFlags.current, 'MeetWaitingRoom'];

            render(
                <Wrapper participantsState={hostParticipantsState}>
                    <Settings />
                </Wrapper>
            );

            const waitingRoomCheckbox = screen.getByRole('checkbox', { name: 'Enable waiting room' });
            expect(waitingRoomCheckbox).toHaveAccessibleDescription('Available with a paid plan');
            expect(waitingRoomCheckbox).toBeDisabled();
        });

        it('should point free hosts at a paid plan for live captions', () => {
            render(
                <Wrapper participantsState={hostParticipantsState}>
                    <Settings />
                </Wrapper>
            );

            const liveCaptionsCheckbox = screen.getByRole('checkbox', { name: 'Allow live captions' });
            expect(liveCaptionsCheckbox).toHaveAccessibleDescription('Available with a paid plan');
            expect(liveCaptionsCheckbox).toBeDisabled();
        });

        // Otherwise the host controls availability of a feature no participant can reach.
        it('should hide the live captions availability toggle when the feature is off', () => {
            enabledFlags.current = enabledFlags.current.filter((flag) => flag !== 'MeetLiveCaptions');

            render(
                <Wrapper participantsState={hostParticipantsState}>
                    <Settings />
                </Wrapper>
            );

            expect(screen.getByRole('region', { name: 'Host settings' })).toBeInTheDocument();
            expect(screen.queryByRole('checkbox', { name: 'Allow live captions' })).not.toBeInTheDocument();
        });

        it('should offer the whiteboard availability right after live captions when the whiteboard is on', () => {
            enabledFlags.current = [...enabledFlags.current, 'MeetWhiteboard'];

            render(
                <Wrapper participantsState={hostParticipantsState}>
                    <Settings />
                </Wrapper>
            );

            const hostSettings = within(screen.getByRole('region', { name: 'Host settings' }));
            expect(hostSettings.getAllByRole('checkbox').slice(-2)).toEqual([
                hostSettings.getByRole('checkbox', { name: 'Allow live captions' }),
                hostSettings.getByRole('checkbox', { name: 'Allow whiteboard' }),
            ]);
        });

        it('should hide the whiteboard availability toggle when the whiteboard is off', () => {
            render(
                <Wrapper participantsState={hostParticipantsState}>
                    <Settings />
                </Wrapper>
            );

            expect(screen.queryByRole('checkbox', { name: 'Allow whiteboard' })).not.toBeInTheDocument();
        });
    });

    it('should show the live captions display option', () => {
        render(
            <Wrapper>
                <Settings />
            </Wrapper>
        );

        expect(screen.getByRole('checkbox', { name: 'Live captions' })).toBeInTheDocument();
    });

    it('should only offer the spoken language while live captions are on', () => {
        const { rerender } = render(
            <Wrapper>
                <Settings />
            </Wrapper>
        );

        expect(screen.queryByText('Spoken language')).not.toBeInTheDocument();

        localAttributes.current = { [WANTS_CAPTIONS_ATTR]: 'true' };
        rerender(
            <Wrapper>
                <Settings />
            </Wrapper>
        );

        expect(screen.getByText('Spoken language')).toBeInTheDocument();
    });

    it('should hide the spoken language if feature flag is off', () => {
        enabledFlags.current = enabledFlags.current.filter((flag) => flag !== 'MeetSaveCaptionLanguagePreference');
        localAttributes.current = { [WANTS_CAPTIONS_ATTR]: 'true' };

        render(
            <Wrapper>
                <Settings />
            </Wrapper>
        );

        expect(screen.getByRole('checkbox', { name: 'Live captions' })).toBeInTheDocument();
        expect(screen.queryByText('Spoken language')).not.toBeInTheDocument();
    });

    // The captions bar takes its height from the panel, so the section can end up below the fold.
    it('scrolls the captions setting back into view once captions are turned on', () => {
        const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => {});

        const { rerender } = render(
            <Wrapper>
                <Settings />
            </Wrapper>
        );

        expect(scrollIntoView).not.toHaveBeenCalled();

        localAttributes.current = { [WANTS_CAPTIONS_ATTR]: 'true' };
        rerender(
            <Wrapper>
                <Settings />
            </Wrapper>
        );

        expect(scrollIntoView).toHaveBeenCalledWith(expect.objectContaining({ behavior: 'smooth' }));
        scrollIntoView.mockRestore();
    });

    it.each([
        {
            reason: 'the system asks for reduced motion',
            themeInformation: { motionMode: MotionModeSetting.Reduce },
        },
        {
            reason: 'the account disables animations',
            themeInformation: {
                motionMode: MotionModeSetting.No_preference,
                features: { scrollbars: false, animations: true },
            },
        },
    ])('jumps to the captions setting without smooth scrolling when $reason', ({ themeInformation }) => {
        const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => {});

        const { rerender } = render(
            <Wrapper themeInformation={themeInformation}>
                <Settings />
            </Wrapper>
        );

        localAttributes.current = { [WANTS_CAPTIONS_ATTR]: 'true' };
        rerender(
            <Wrapper themeInformation={themeInformation}>
                <Settings />
            </Wrapper>
        );

        expect(scrollIntoView).toHaveBeenCalledWith(expect.objectContaining({ behavior: 'auto' }));
        scrollIntoView.mockRestore();
    });

    it('leaves the panel at the top when it is opened with captions already on', () => {
        const scrollIntoView = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => {});
        localAttributes.current = { [WANTS_CAPTIONS_ATTR]: 'true' };

        render(
            <Wrapper>
                <Settings />
            </Wrapper>
        );

        expect(scrollIntoView).not.toHaveBeenCalled();
        scrollIntoView.mockRestore();
    });

    describe('virtual backgrounds button', () => {
        afterEach(() => {
            supportMocks.supportsBackgroundEffects.mockReturnValue(true);
        });

        it('should be enabled when background effects are supported', () => {
            render(
                <Wrapper>
                    <Settings />
                </Wrapper>
            );

            expect(screen.getByRole('button', { name: 'Virtual backgrounds' })).toBeEnabled();
        });

        it('should stay visible but disabled when background effects are not supported', () => {
            supportMocks.supportsBackgroundEffects.mockReturnValue(false);

            render(
                <Wrapper>
                    <Settings />
                </Wrapper>
            );

            expect(screen.getByRole('button', { name: 'Virtual backgrounds' })).toBeDisabled();
        });

        it('should explain on hover why it is disabled', async () => {
            supportMocks.supportsBackgroundEffects.mockReturnValue(false);

            render(
                <Wrapper>
                    <Settings />
                </Wrapper>
            );

            const user = userEvent.setup();

            await user.hover(screen.getByRole('button', { name: 'Virtual backgrounds' }));

            expect(await screen.findByText('Background effects aren’t supported in this browser')).toBeInTheDocument();
        });
    });
});
