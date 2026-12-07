import { useEffect } from 'react';

import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import NotificationButton from '@proton/components/containers/notifications/NotificationButton';
import { useMeetDispatch, useMeetSelector, useMeetStore } from '@proton/meet/store/hooks';
import { SpotlightSources, selectIsWhiteboardShown, setSpotlightSource } from '@proton/meet/store/slices/layoutSlice';
import {
    selectIsLocalScreenShare,
    selectScreenSharingParticipantIdentity,
    selectScreenSharingParticipantName,
} from '@proton/meet/store/slices/screenShareStatusSlice';

const PresentationStartedNotice = () => {
    const dispatch = useMeetDispatch();
    const presenterName = useMeetSelector(selectScreenSharingParticipantName);

    const text = presenterName
        ? // translator: notice shown on the whiteboard when someone starts sharing their screen, ${presenterName} is their display name, e.g. "Marina Norbert is presenting"
          c('Info').t`${presenterName} is presenting`
        : c('Info').t`A participant is presenting`;

    return (
        <>
            <span>{text}</span>{' '}
            <NotificationButton onClick={() => dispatch(setSpotlightSource(SpotlightSources.ScreenShare))}>
                {c('Action').t`View`}
            </NotificationButton>
        </>
    );
};

export const usePresentationStartedNotice = () => {
    const store = useMeetStore();
    const { createNotification, hideNotification } = useNotifications();

    useEffect(() => {
        let noticeId: number | undefined;
        let previousPresenter = selectScreenSharingParticipantIdentity(store.getState());

        const hideNotice = () => {
            if (noticeId !== undefined) {
                hideNotification(noticeId);
                noticeId = undefined;
            }
        };

        const unsubscribe = store.subscribe(() => {
            const state = store.getState();
            const presenter = selectScreenSharingParticipantIdentity(state);
            const hasNewPresenter = presenter !== previousPresenter;
            const isWhiteboardShown = selectIsWhiteboardShown(state);
            previousPresenter = presenter;

            if (hasNewPresenter || !isWhiteboardShown) {
                hideNotice();
            }

            if (hasNewPresenter && presenter && isWhiteboardShown && !selectIsLocalScreenShare(state)) {
                noticeId = createNotification({
                    type: 'info',
                    showCloseButton: false,
                    text: <PresentationStartedNotice />,
                });
            }
        });

        return () => {
            unsubscribe();
            hideNotice();
        };
    }, [store, createNotification, hideNotification]);
};
