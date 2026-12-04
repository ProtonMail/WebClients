import { useRoomContext } from '@livekit/components-react';
import throttle from 'lodash/throttle';
import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import { useMeetErrorReporting } from '@proton/meet/hooks/useMeetErrorReporting';
import { useMeetDispatch, useMeetStore } from '@proton/meet/store/hooks';
import { SpotlightSources, setSpotlightSource } from '@proton/meet/store/slices/layoutSlice';
import { selectParticipantName } from '@proton/meet/store/slices/participants/participantsSlice';
import { closeWhiteboard, openWhiteboard, selectIsWhiteboardOpen } from '@proton/meet/store/slices/whiteboardSlice';
import type { WhiteboardCollaboratorInfo } from '@proton/meet/whiteboard/types';
import { SECOND } from '@proton/shared/lib/constants';

import { useMeetCoreClient } from '../../contexts/MeetCoreClientContext';
import { exposeWhiteboardDebug } from '../../dev/whiteboardDebug';
import { getParticipantDisplayColorsByIdentity } from '../../utils/participantDisplayColors/getParticipantDisplayColorsByIdentity';
import { resolveParticipantCanvasColor } from '../../utils/participantDisplayColors/resolveParticipantCanvasColor';
import { createWhiteboardTransport } from './createWhiteboardTransport';
import { WHITEBOARD_ATTRIBUTE, WHITEBOARD_HOLDER_VALUE, getRemoteWhiteboardHolders } from './whiteboardHolders';
import { getWhiteboardSession, loadWhiteboardModule, setWhiteboardSession } from './whiteboardSession';

const REFUSAL_NOTICE_INTERVAL_MS = 5 * SECOND;

export const useWhiteboardActions = () => {
    const room = useRoomContext();
    const store = useMeetStore();
    const dispatch = useMeetDispatch();
    const meetCoreClient = useMeetCoreClient();
    const { reportMeetError } = useMeetErrorReporting();
    const { createNotification } = useNotifications();

    const publishWhiteboardHolder = () => {
        room.localParticipant
            .setAttributes({ [WHITEBOARD_ATTRIBUTE]: WHITEBOARD_HOLDER_VALUE })
            .catch((error: unknown) => reportMeetError('Failed to publish the whiteboard presence', error));
    };

    const getCollaboratorInfo = (identity: string): WhiteboardCollaboratorInfo => {
        const color = resolveParticipantCanvasColor(getParticipantDisplayColorsByIdentity(identity).profileColor);

        return {
            username: selectParticipantName(store.getState(), identity),
            color: { background: color, stroke: color },
        };
    };

    const notifyBoardFull = () => {
        createNotification({
            type: 'warning',
            text: c('Info').t`The whiteboard is full. Delete some shapes to add new ones.`,
        });
    };

    const notifyContentTooLarge = () => {
        createNotification({
            type: 'warning',
            text: c('Info').t`This is too large to add to the whiteboard. Try adding less at a time.`,
        });
    };

    const notifyEditingPaused = () => {
        createNotification({
            type: 'warning',
            text: c('Info').t`Connection lost. The whiteboard is read-only until you reconnect.`,
        });
    };

    const handleOpenWhiteboard = async () => {
        dispatch(openWhiteboard());
        const isOpen = () => selectIsWhiteboardOpen(store.getState());

        const whiteboardModule = await loadWhiteboardModule().catch((error: unknown) => {
            if (isOpen()) {
                reportMeetError('Failed to load the whiteboard', error);
                createNotification({ type: 'error', text: c('Error').t`Whiteboard could not be opened. Try again.` });
                dispatch(closeWhiteboard());
            }
            return null;
        });
        if (!whiteboardModule || !isOpen()) {
            return;
        }
        if (getWhiteboardSession()) {
            publishWhiteboardHolder();
            return;
        }

        const transport = createWhiteboardTransport({ room, meetCoreClient, reportMeetError });
        const sync = whiteboardModule.createWhiteboardSync({
            transport,
            getRemoteHolders: () => getRemoteWhiteboardHolders(room),
            getCollaboratorInfo,
            onBoardFull: throttle(notifyBoardFull, REFUSAL_NOTICE_INTERVAL_MS, { trailing: false }),
            onContentTooLarge: throttle(notifyContentTooLarge, REFUSAL_NOTICE_INTERVAL_MS, { trailing: false }),
            onEditingPaused: notifyEditingPaused,
        });
        exposeWhiteboardDebug();

        setWhiteboardSession({
            sync,
            WhiteboardEditor: whiteboardModule.WhiteboardEditor,
            dispose: () => {
                sync.dispose();
                transport.dispose();
            },
        });
        publishWhiteboardHolder();
        sync.requestSync();
    };

    const handleCloseWhiteboard = () => {
        dispatch(closeWhiteboard());
    };

    const handleRepublishWhiteboardPresence = () => {
        const session = getWhiteboardSession();
        if (!session) {
            return;
        }
        publishWhiteboardHolder();
        session.sync.requestSync();
    };

    const handleShowWhiteboard = () => {
        dispatch(setSpotlightSource(SpotlightSources.Whiteboard));
    };

    return {
        openWhiteboard: handleOpenWhiteboard,
        closeWhiteboard: handleCloseWhiteboard,
        showWhiteboard: handleShowWhiteboard,
        republishWhiteboardPresence: handleRepublishWhiteboardPresence,
    };
};
