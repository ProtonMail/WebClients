import { onTestFinished } from 'vitest';
import type { MockInstance } from 'vitest';

import type { MeetState } from '@proton/meet/store/rootReducer';
import { rootReducer } from '@proton/meet/store/rootReducer';
import { setJoiningInProgress } from '@proton/meet/store/slices/connectionSlice';
import { WaitingRoomAdmissionStatus, setAdmissionStatus } from '@proton/meet/store/slices/waitingRoomSlice';
import busy from '@proton/shared/lib/busy/busy';
import { APPS, CLIENT_TYPES } from '@proton/shared/lib/constants';
import type { ProtonConfig } from '@proton/shared/lib/interfaces/config';

import { VERSION_CHECK_TIMEOUT_MS, reloadIfNewVersionAvailable } from './reloadIfNewVersionAvailable';

const mocks = vi.hoisted(() => ({
    isNewVersionAvailable: vi.fn(),
}));

vi.mock('@proton/shared/lib/busy/busy', async (importOriginal) => ({
    ...(await importOriginal()),
    isNewVersionAvailable: mocks.isNewVersionAvailable,
}));

let reload: MockInstance<Location['reload']>;
let state: MeetState;
const config: ProtonConfig = {
    API_URL: '',
    APP_NAME: APPS.PROTONMEET,
    APP_VERSION: '',
    BRANCH: '',
    CLIENT_SECRET: '',
    CLIENT_TYPE: CLIENT_TYPES.MAIL,
    COMMIT: 'running-commit',
    DATE_VERSION: '',
    LOCALES: {},
    LOGICAL_SCSS: false,
    SENTRY_DSN: '',
    SSO_URL: '',
    VERSION_PATH: '',
};

const getState = () => state;

const checkOnNewPage = (commit = 'running-commit') =>
    reloadIfNewVersionAvailable({ config: { ...config, COMMIT: commit }, getState });

beforeEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
    mocks.isNewVersionAvailable.mockResolvedValue(true);
    state = rootReducer(undefined, { type: 'init' });
    window.sessionStorage.clear();
    reload = vi.spyOn(window.location, 'reload').mockImplementation(() => {});
});

const pageStates = [
    { alreadyThere: 'nothing is in progress', arriving: 'nothing starts', reloads: true, enter: () => {} },
    {
        alreadyThere: 'the page blocks unloading',
        arriving: 'the page starts blocking unloading',
        reloads: false,
        enter: () => onTestFinished(busy.register()),
    },
    {
        alreadyThere: 'a join is in progress',
        arriving: 'a join starts',
        reloads: false,
        enter: () => {
            state = rootReducer(state, setJoiningInProgress(true));
        },
    },
    {
        alreadyThere: 'the guest waits for the host to start the meeting',
        arriving: 'the guest starts waiting for the host to start the meeting',
        reloads: false,
        enter: () => {
            state = rootReducer(state, setAdmissionStatus(WaitingRoomAdmissionStatus.HOST_NOT_STARTED));
        },
    },
    {
        alreadyThere: 'the guest waits for the host to admit them',
        arriving: 'the guest asks the host to admit them',
        reloads: false,
        enter: () => {
            state = rootReducer(state, setAdmissionStatus(WaitingRoomAdmissionStatus.AWAITING));
        },
    },
    {
        alreadyThere: 'the host has admitted the guest',
        arriving: 'the host admits the guest',
        reloads: false,
        enter: () => {
            state = rootReducer(state, setAdmissionStatus(WaitingRoomAdmissionStatus.ADMITTED));
        },
    },
    {
        alreadyThere: 'the admission request of the guest has expired',
        arriving: 'the admission request of the guest expires',
        reloads: false,
        enter: () => {
            state = rootReducer(state, setAdmissionStatus(WaitingRoomAdmissionStatus.EXPIRED));
        },
    },
    {
        alreadyThere: 'the host has rejected the guest',
        arriving: 'the host rejects the guest',
        reloads: false,
        enter: () => {
            state = rootReducer(state, setAdmissionStatus(WaitingRoomAdmissionStatus.REJECTED));
        },
    },
    {
        alreadyThere: 'the person has entered the waiting room',
        arriving: 'the person enters the waiting room',
        reloads: false,
        enter: () => {
            state = rootReducer(state, setJoiningInProgress(true));
            state = rootReducer(state, setAdmissionStatus(WaitingRoomAdmissionStatus.AWAITING));
            state = rootReducer(state, setJoiningInProgress(false));
        },
    },
    {
        alreadyThere: 'a join has failed',
        arriving: 'a join fails',
        reloads: true,
        enter: () => {
            state = rootReducer(state, setJoiningInProgress(true));
            state = rootReducer(state, setJoiningInProgress(false));
        },
    },
];

const statesThatBlockTheReload = pageStates.filter(({ reloads }) => !reloads);
const statesThatAllowTheReload = pageStates.filter(({ reloads }) => reloads);

const enterDuringTheVersionCheck = (enter: () => void) => {
    mocks.isNewVersionAvailable.mockImplementation(async () => {
        enter();
        return true;
    });
};

describe('reloadIfNewVersionAvailable', () => {
    it.each(statesThatAllowTheReload)('checks the version and reloads when $alreadyThere', async ({ enter }) => {
        enter();

        await checkOnNewPage();

        expect(mocks.isNewVersionAvailable).toHaveBeenCalledTimes(1);
        expect(reload).toHaveBeenCalledTimes(1);
    });

    it.each(statesThatBlockTheReload)('does not check the version when $alreadyThere', async ({ enter }) => {
        enter();

        await checkOnNewPage();

        expect(mocks.isNewVersionAvailable).not.toHaveBeenCalled();
        expect(reload).not.toHaveBeenCalled();
    });

    it.each(statesThatAllowTheReload)('reloads when $arriving during the version check', async ({ enter }) => {
        enterDuringTheVersionCheck(enter);

        await checkOnNewPage();

        expect(reload).toHaveBeenCalledTimes(1);
    });

    it.each(statesThatBlockTheReload)('does not reload when $arriving during the version check', async ({ enter }) => {
        enterDuringTheVersionCheck(enter);

        await checkOnNewPage();

        expect(reload).not.toHaveBeenCalled();
    });

    it.each([false, undefined])('does not reload when the version check resolves %s', async (newVersionAvailable) => {
        mocks.isNewVersionAvailable.mockResolvedValue(newVersionAvailable);

        await checkOnNewPage();

        expect(reload).not.toHaveBeenCalled();
    });

    it('gives up on a version check that does not answer in time', async () => {
        vi.useFakeTimers();
        onTestFinished(() => {
            vi.useRealTimers();
        });
        mocks.isNewVersionAvailable.mockReturnValue(new Promise(() => {}));

        const checked = checkOnNewPage();
        await vi.advanceTimersByTimeAsync(VERSION_CHECK_TIMEOUT_MS);
        await checked;

        expect(reload).not.toHaveBeenCalled();
    });

    it('does not check again on the next page after a reload that kept the running build', async () => {
        await checkOnNewPage();

        await checkOnNewPage();

        expect(mocks.isNewVersionAvailable).toHaveBeenCalledTimes(1);
        expect(reload).toHaveBeenCalledTimes(1);
    });

    it('checks again on the page after the one it skipped', async () => {
        await checkOnNewPage();
        await checkOnNewPage();

        await checkOnNewPage();

        expect(mocks.isNewVersionAvailable).toHaveBeenCalledTimes(2);
        expect(reload).toHaveBeenCalledTimes(2);
    });

    it('checks again after a reload that changed the running build', async () => {
        await checkOnNewPage('previous-commit');

        await checkOnNewPage('running-commit');

        expect(mocks.isNewVersionAvailable).toHaveBeenCalledTimes(2);
        expect(reload).toHaveBeenCalledTimes(2);
    });
});
