import { useEffect, useRef } from 'react';

import { ConnectionState } from 'livekit-client';
import { c } from 'ttag';

import TopBanner from '@proton/components/containers/topBanners/TopBanner';
import useActiveBreakpoint from '@proton/components/hooks/useActiveBreakpoint';
import { IcMeetRotateCamera } from '@proton/icons/icons/IcMeetRotateCamera';
import { useMeetSelector } from '@proton/meet/store/hooks';
import { selectIsWebsocketReconnecting } from '@proton/meet/store/slices/connectionSlice';
import { selectMeetingLink } from '@proton/meet/store/slices/currentMeeting';
import { selectParticipantSideBarOpen } from '@proton/meet/store/slices/layoutSlice';
import { selectIsSideBarOpen } from '@proton/meet/store/slices/uiStateSlice';
import { selectIsGuest } from '@proton/meet/store/slices/userSlice';
import { isMobile } from '@proton/shared/lib/helpers/browser';
import { isElectronApp } from '@proton/shared/lib/helpers/desktop';
import { useFlag } from '@proton/unleash/useFlag';
import clsx from '@proton/utils/clsx';

import { CircleButton } from '../../atoms/CircleButton/CircleButton';
import { useMediaManagementContext } from '../../contexts/MediaManagementProvider/MediaManagementContext';
import { useIsLargerThanMd } from '../../hooks/useIsLargerThanMd';
import { useIsNarrowHeight } from '../../hooks/useIsNarrowHeight';
import { useMeetingInitialisation } from '../../hooks/useMeetingInitialisation';
import { AssignHostSidebar } from '../AssignHostSidebar/AssignHostSidebar';
import { AudioPlaybackFrozenBanner } from '../AudioPlaybackPrompt/AudioPlaybackFrozenBanner';
import { Backgrounds } from '../Backgrounds/Backgrounds';
import { Captions } from '../Captions/Captions';
import { Chat } from '../Chat/Chat';
import { MeetingDetails, WrappedMeetingDetails } from '../MeetingDetails/MeetingDetails';
import { MeetingName } from '../MeetingName/MeetingName';
import { MeetingReadyPopup } from '../MeetingReadyPopup/MeetingReadyPopup';
import { MeetingTopBanner } from '../MeetingTopBanner/MeetingTopBanner';
import { NoDeviceDetectedInfo } from '../NoDeviceDetectedInfo/NoDeviceDetectedInfo';
import { NoDeviceDetectedModal } from '../NoDeviceDetectedModal/NoDeviceDetectedModal';
import { NoPermissionInfo } from '../NoPermissionInfo/NoPermissionInfo';
import { ParticipantControls } from '../ParticipantControls/ParticipantControls';
import { ParticipantList } from '../ParticipantList/ParticipantList';
import { ParticipantsLayout } from '../ParticipantsLayout/ParticipantsLayout';
import { PermissionRequest } from '../PermissionRequest/PermissionRequest';
import { ReactionStream } from '../ReactionStream/ReactionStream';
import { RecordingInProgressModal } from '../RecordingInProgressModal/RecordingInProgressModal';
import { Settings } from '../Settings/Settings';
import { AudioRenderer } from './AudioRenderer';
import { getConnectionBanner } from './getConnectionBanner';

import './MeetingBody.scss';

interface MeetingBodyProps {
    liveKitConnectionState: ConnectionState | null;
    showReconnectedMessage: boolean;
    setShowReconnectedMessage: React.Dispatch<React.SetStateAction<boolean>>;
    setLiveKitConnectionState: React.Dispatch<React.SetStateAction<ConnectionState | null>>;
    isDisconnected: boolean;
    isReconnecting: boolean;
    mlsRetrying: boolean;
}

export const MeetingBody = ({
    liveKitConnectionState,
    showReconnectedMessage,
    setShowReconnectedMessage,
    setLiveKitConnectionState,
    isDisconnected,
    isReconnecting,
    mlsRetrying,
}: MeetingBodyProps) => {
    useMeetingInitialisation();

    const isGuest = useMeetSelector(selectIsGuest);

    const isLargerThanMd = useIsLargerThanMd();

    const isNarrowHeight = useIsNarrowHeight();

    const { activeBreakpoint, viewportWidth } = useActiveBreakpoint();
    const isXSmallScreen = activeBreakpoint === 'xsmall';
    const isLargeDesktop = viewportWidth['>=xlarge'];

    const participantSideBarOpen = useMeetSelector(selectParticipantSideBarOpen);

    const meetingLink = useMeetSelector(selectMeetingLink);

    const { handleRotateCamera, isVideoEnabled } = useMediaManagementContext();

    const isEarlyAccess = useFlag('MeetEarlyAccess');

    const isSideBarOpen = useMeetSelector(selectIsSideBarOpen);

    const isWebsocketReconnecting = useMeetSelector(selectIsWebsocketReconnecting);
    const connectionBanner = getConnectionBanner({
        isReconnecting,
        mlsRetrying,
        isDisconnected,
        liveKitConnectionState,
        showReconnectedMessage,
        isWebsocketReconnecting,
    });

    // Firefox/macOS leaves focus on browser chrome after joining; move it into the page so the
    // live region is observed immediately without the user having to click first.
    const mainContainerRef = useRef<HTMLElement>(null);
    useEffect(() => {
        mainContainerRef.current?.focus();
    }, []);

    const isMeetEnableAudioMixing = useFlag('MeetEnableAudioMixing');
    const isMeetEnableSpatialAudio = useFlag('MeetEnableSpatialAudio');
    const isSpatialAudioEnabled = isMeetEnableAudioMixing && isMeetEnableSpatialAudio;

    const getConnectionStatusMessage = (
        showReconnectedMessage: boolean,
        liveKitConnectionState: ConnectionState | null
    ) => {
        if (showReconnectedMessage) {
            return c('Info').t`Reconnected successfully`;
        }
        if (liveKitConnectionState === ConnectionState.SignalReconnecting) {
            return c('Info').t`Connection interrupted. Reconnecting...`;
        }
        return c('Info').t`Reconnecting to meeting...`;
    };

    return (
        <main ref={mainContainerRef} tabIndex={-1} className="w-full h-full flex flex-column flex-nowrap outline-none">
            <AudioPlaybackFrozenBanner />
            <MeetingTopBanner />
            <div
                className={clsx(
                    'w-full h-full flex flex-column flex-nowrap overflow-hidden gap-4 pl-4 pr-4 pb-0 pt-4',
                    isElectronApp && 'pt-6'
                )}
            >
                {/* Visual-only: announced centrally by useConnectionAnnouncements. */}
                {connectionBanner === 'fullReconnect' && (
                    <TopBanner className="bg-warning meet-radius" announce={false}>
                        {c('Info').t`Connection lost. Reconnecting…`}
                    </TopBanner>
                )}
                {connectionBanner === 'mlsRetrying' && (
                    <TopBanner className="bg-warning meet-radius" announce={false}>
                        {c('Info').t`Connection issue detected. Attempting to recover…`}
                    </TopBanner>
                )}
                {connectionBanner === 'liveKit' && (
                    <TopBanner
                        className={showReconnectedMessage ? 'bg-success meet-radius' : 'bg-warning meet-radius'}
                        announce={false}
                        onClose={() => {
                            setShowReconnectedMessage(false);
                            setLiveKitConnectionState(null);
                        }}
                    >
                        {getConnectionStatusMessage(showReconnectedMessage, liveKitConnectionState)}
                    </TopBanner>
                )}
                {connectionBanner === 'meetingServerReconnecting' && (
                    <TopBanner className="bg-info meet-radius" announce={false}>
                        {c('Info').t`Lost connection to the meeting server. Reconnecting…`}
                    </TopBanner>
                )}
                {!isNarrowHeight && !isLargeDesktop && (
                    <div className="flex flex-nowrap gap-2 justify-between items-center">
                        <MeetingName classNames={{ name: 'flex-1 text-lg text-semibold' }} />
                        <div className="shrink-0">
                            {isVideoEnabled && isMobile() && (
                                <CircleButton
                                    IconComponent={IcMeetRotateCamera}
                                    onClick={() => {
                                        handleRotateCamera();
                                    }}
                                    ariaLabel={c('Alt').t`Rotate camera`}
                                    size={5}
                                    buttonStyle={{
                                        'padding-block': 0,
                                        'padding-inline': 0,
                                        width: '2.5rem',
                                        height: '2.5rem',
                                    }}
                                />
                            )}
                        </div>
                    </div>
                )}
                <div
                    className={clsx(
                        'flex flex-nowrap w-full flex-1 overflow-hidden',
                        (participantSideBarOpen || isSideBarOpen) && isLargerThanMd ? 'gap-4' : 'gap-0'
                    )}
                >
                    <ParticipantsLayout />

                    {isSideBarOpen && (
                        <div
                            className="h-full shrink-0 min-w-custom"
                            style={{ flexGrow: 3, flexBasis: 0, '--min-w-custom': 'min(20rem, 100%)' }}
                        >
                            <ParticipantList />
                            <Settings />
                            <Chat />
                            <AssignHostSidebar />
                            <Backgrounds />
                            {isGuest || !isEarlyAccess ? <MeetingDetails /> : <WrappedMeetingDetails />}
                        </div>
                    )}
                </div>
                <Captions />
                <ParticipantControls />
                <ReactionStream />
                <AudioRenderer isSpatialAudioEnabled={isSpatialAudioEnabled} />
                <NoDeviceDetectedInfo />
                <NoDeviceDetectedModal />
                <NoPermissionInfo />
                <PermissionRequest />
                {isXSmallScreen && <MeetingReadyPopup meetingLink={meetingLink} closeBySlide={true} />}
                <RecordingInProgressModal />
            </div>
        </main>
    );
};
