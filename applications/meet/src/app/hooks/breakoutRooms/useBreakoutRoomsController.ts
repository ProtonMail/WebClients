import { useEffect } from 'react';

import { useMeetStore } from '@proton/meet/store/hooks';
import type { MeetState } from '@proton/meet/store/rootReducer';
import {
    selectBreakoutHostVisit,
    selectBreakoutLeftRoomName,
    selectBreakoutSession,
    selectCanManageBreakoutRooms,
    selectCurrentBreakoutRoomName,
    selectIsBreakoutSwitching,
} from '@proton/meet/store/slices/breakoutRoomsSlice';
import {
    selectIsReconnecting,
    selectJoinedRoom,
    selectReconnectionFailed,
} from '@proton/meet/store/slices/connectionSlice';
import { getDesiredRoomName, pickReturnAtMs } from '@proton/meet/utils/breakoutRooms';
import { getServerNow } from '@proton/meet/utils/serverNow';
import { useFlag } from '@proton/unleash/useFlag';

const canSwitchRoom = (state: MeetState) =>
    selectJoinedRoom(state) &&
    !selectIsReconnecting(state) &&
    !selectReconnectionFailed(state) &&
    !selectIsBreakoutSwitching(state);

export const useBreakoutRoomsController = ({
    switchRoom,
}: {
    switchRoom: (targetRoomName: string | null) => Promise<void>;
}) => {
    const isEnabled = useFlag('MeetBreakoutRooms');
    const store = useMeetStore();

    useEffect(() => {
        if (!isEnabled) {
            return;
        }

        let returnAt: { returnBy: number; atMs: number } | null = null;
        let returnTimeout: ReturnType<typeof setTimeout> | undefined;
        let isOwnSwitchRunning = false;

        const update = () => {
            const state = store.getState();
            const session = selectBreakoutSession(state);
            const returnBy = session?.returnBy ?? null;

            if (returnBy !== (returnAt?.returnBy ?? null)) {
                returnAt = returnBy === null ? null : { returnBy, atMs: pickReturnAtMs(returnBy) };
            }
            clearTimeout(returnTimeout);
            const nowMs = getServerNow();
            if (returnAt && nowMs < returnAt.atMs) {
                returnTimeout = setTimeout(update, returnAt.atMs - nowMs);
            }

            if (isOwnSwitchRunning || !canSwitchRoom(state)) {
                return;
            }

            const desiredRoomName = getDesiredRoomName({
                session,
                nowMs,
                returnAtMs: returnAt?.atMs ?? null,
                leftRoomName: selectBreakoutLeftRoomName(state),
                isHostOrAdmin: selectCanManageBreakoutRooms(state),
                hostVisit: selectBreakoutHostVisit(state),
            });

            if (desiredRoomName === selectCurrentBreakoutRoomName(state)) {
                return;
            }

            isOwnSwitchRunning = true;
            void switchRoom(desiredRoomName).finally(() => {
                isOwnSwitchRunning = false;
                // A switch that changed nothing (refused while a leave runs) would otherwise be retried in a loop
                if (store.getState() !== state) {
                    update();
                }
            });
        };

        update();
        const unsubscribe = store.subscribe(update);

        return () => {
            unsubscribe();
            clearTimeout(returnTimeout);
        };
    }, [isEnabled, store, switchRoom]);
};
