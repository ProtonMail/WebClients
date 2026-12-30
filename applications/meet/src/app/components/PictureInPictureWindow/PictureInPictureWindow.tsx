import { useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';

import { c, msgid } from 'ttag';

import TopBanner from '@proton/components/containers/topBanners/TopBanner';
import { useMeetDispatch, useMeetSelector } from '@proton/meet/store/hooks';
import { selectActiveSpeakerIdentity } from '@proton/meet/store/slices/participants/participantsSlice';
import { selectIsLocalScreenShare, selectIsScreenShare } from '@proton/meet/store/slices/screenShareStatusSlice';
import { selectSelfView } from '@proton/meet/store/slices/settings';
import {
    pictureInPictureWindowClosed,
    pictureInPictureWindowOpened,
    selectPictureInPictureChatOpen,
    selectShowsPromptInPictureInPictureWindow,
    setPictureInPictureChatOpen,
    setPictureInPictureWindowInUse,
} from '@proton/meet/store/slices/uiStateSlice';
import { selectWaitingParticipantsCount } from '@proton/meet/store/slices/waitingRoomSlice';

import { PermissionsModal } from '../../contexts/MediaManagementProvider/PermissionsModal/PermissionsModal';
import { useSortedParticipants } from '../../contexts/ParticipantsProvider/SortedParticipantsProvider';
import { usePictureInPictureDocument } from '../../contexts/PictureInPictureDocumentContext';
import { Chat } from '../Chat/Chat';
import { useChatAnnouncements } from '../MeetingAnnouncer/announcementSources/useChatAnnouncements';
import { useHandRaiseAnnouncements } from '../MeetingAnnouncer/announcementSources/useHandRaiseAnnouncements';
import { WaitingRoomTopBanner } from '../MeetingTopBanner/WaitingRoomTopBanner';
import { NoDeviceDetectedModal } from '../NoDeviceDetectedModal/NoDeviceDetectedModal';
import { ScreenShareTile } from '../ParticipantsLayout/Layouts/shared/ScreenShareTile';
import { PermissionRequest } from '../PermissionRequest/PermissionRequest';
import { PictureInPictureAlerts } from './PictureInPictureAlerts';
import { PictureInPictureControls } from './PictureInPictureControls';
import { PictureInPictureTile } from './PictureInPictureTile';
import { getPictureInPictureTiles } from './getPictureInPictureTiles';

import './PictureInPictureWindow.scss';

export const PictureInPictureWindow = () => {
    const dispatch = useMeetDispatch();
    const participants = useSortedParticipants();
    const selfView = useMeetSelector(selectSelfView);
    const speakerIdentity = useMeetSelector(selectActiveSpeakerIdentity);
    const isRemoteScreenShare = useMeetSelector(
        (state) => selectIsScreenShare(state) && !selectIsLocalScreenShare(state)
    );
    const waitingRoomParticipantsCount = useMeetSelector(selectWaitingParticipantsCount);

    const isChatOpen = useMeetSelector(selectPictureInPictureChatOpen);
    const showsNoDevice = useMeetSelector((state) => selectShowsPromptInPictureInPictureWindow(state, 'noDevice'));
    const showsPermissionRequest = useMeetSelector((state) =>
        selectShowsPromptInPictureInPictureWindow(state, 'permissionRequest')
    );
    const showsPermissionsModal = useMeetSelector((state) =>
        selectShowsPromptInPictureInPictureWindow(state, 'permissionsModal')
    );
    const moreButtonRef = useRef<HTMLButtonElement>(null);
    const windowDocument = usePictureInPictureDocument() ?? document;

    useChatAnnouncements();
    useHandRaiseAnnouncements();

    useEffect(() => {
        dispatch(pictureInPictureWindowOpened());

        return () => {
            dispatch(pictureInPictureWindowClosed());
        };
    }, [dispatch]);

    useEffect(() => {
        let inUse = false;
        const setInUse = (value: boolean) => {
            if (value !== inUse) {
                inUse = value;
                dispatch(setPictureInPictureWindowInUse(value));
            }
        };
        const markWindowInUse = () => setInUse(true);
        const markCallTabInUse = () => setInUse(false);
        const events = ['pointerdown', 'keydown', 'click'] as const;

        events.forEach((event) => {
            windowDocument.addEventListener(event, markWindowInUse, true);
            document.addEventListener(event, markCallTabInUse, true);
        });

        return () => {
            events.forEach((event) => {
                windowDocument.removeEventListener(event, markWindowInUse, true);
                document.removeEventListener(event, markCallTabInUse, true);
            });
        };
    }, [dispatch, windowDocument]);

    const openChat = () => {
        dispatch(setPictureInPictureChatOpen(true));
    };

    const closeChat = () => {
        flushSync(() => dispatch(setPictureInPictureChatOpen(false)));
        moreButtonRef.current?.focus();
    };

    const { speaker, others, hiddenCount } = getPictureInPictureTiles({
        participants,
        speakerIdentity,
        selfView,
        isScreenShare: isRemoteScreenShare,
    });

    return (
        <main className="app-root fixed inset-0 flex flex-column flex-nowrap">
            {waitingRoomParticipantsCount > 0 && (
                <TopBanner className="meeting-top-banner text-semibold shrink-0">
                    <WaitingRoomTopBanner
                        waitingRoomParticipantsCount={waitingRoomParticipantsCount}
                        onView={() => window.focus()}
                    />
                </TopBanner>
            )}
            <div className="picture-in-picture-stage relative flex-auto pt-2 flex flex-column flex-nowrap gap-2 overflow-hidden">
                {isChatOpen ? (
                    <Chat isPictureInPicture onClose={closeChat} />
                ) : (
                    <>
                        {isRemoteScreenShare && (
                            <div className="picture-in-picture-screen-share flex-none ratio-16/9 overflow-hidden">
                                <ScreenShareTile />
                            </div>
                        )}
                        <div className="picture-in-picture-people flex-auto grid grid-cols-2 content-start gap-2">
                            {speaker && <PictureInPictureTile participant={speaker} size="large" />}
                            {others.map((participant) => (
                                <PictureInPictureTile
                                    key={participant.identity}
                                    participant={participant}
                                    size="small"
                                />
                            ))}
                            {hiddenCount > 0 && (
                                <div className="picture-in-picture-more-tile meet-background-norm flex items-center justify-center text-xl text-semibold color-norm">
                                    <span aria-hidden="true">{`+${hiddenCount}`}</span>
                                    <span className="sr-only">
                                        {
                                            // translator: read by screen readers in place of the "+5" tile of the picture-in-picture window: the number of participants the window does not show
                                            c('Accessibility').ngettext(
                                                msgid`${hiddenCount} more participant`,
                                                `${hiddenCount} more participants`,
                                                hiddenCount
                                            )
                                        }
                                    </span>
                                </div>
                            )}
                        </div>
                    </>
                )}
                <PictureInPictureAlerts isChatOpen={isChatOpen} onOpenChat={openChat} />
            </div>
            <PictureInPictureControls moreButtonRef={moreButtonRef} onOpenChat={openChat} />
            {showsNoDevice && <NoDeviceDetectedModal />}
            {showsPermissionRequest && <PermissionRequest />}
            {showsPermissionsModal && <PermissionsModal />}
        </main>
    );
};
