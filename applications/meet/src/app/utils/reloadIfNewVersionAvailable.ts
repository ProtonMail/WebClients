import type { MeetState } from '@proton/meet/store/rootReducer';
import { selectJoiningInProgress } from '@proton/meet/store/slices/connectionSlice';
import { WaitingRoomAdmissionStatus, selectAdmissionStatus } from '@proton/meet/store/slices/waitingRoomSlice';
import { withTimeout } from '@proton/meet/utils/withTimeout';
import busy, { isNewVersionAvailable } from '@proton/shared/lib/busy/busy';
import { SECOND } from '@proton/shared/lib/constants';
import { getItem, removeItem, setItem } from '@proton/shared/lib/helpers/sessionStorage';
import type { ProtonConfig } from '@proton/shared/lib/interfaces/config';

const RELOADED_FROM_COMMIT_STORAGE_KEY = 'meet.reloadedFromCommit';

export const VERSION_CHECK_TIMEOUT_MS = 3 * SECOND;

const canReload = (getState: () => MeetState) => {
    const state = getState();
    return (
        !busy.getIsBusy() &&
        !selectJoiningInProgress(state) &&
        selectAdmissionStatus(state) === WaitingRoomAdmissionStatus.INACTIVE
    );
};

export const reloadIfNewVersionAvailable = async ({
    config,
    getState,
}: {
    config: ProtonConfig;
    getState: () => MeetState;
}) => {
    const reloadedFromCommit = getItem(RELOADED_FROM_COMMIT_STORAGE_KEY);
    removeItem(RELOADED_FROM_COMMIT_STORAGE_KEY);
    if (reloadedFromCommit === config.COMMIT || !canReload(getState)) {
        return;
    }
    const newVersionAvailable = await withTimeout(
        isNewVersionAvailable(config),
        'Version check',
        VERSION_CHECK_TIMEOUT_MS
    ).catch(() => false);
    if (newVersionAvailable && canReload(getState)) {
        setItem(RELOADED_FROM_COMMIT_STORAGE_KEY, config.COMMIT);
        window.location.reload();
    }
};
