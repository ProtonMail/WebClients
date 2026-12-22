import { act, renderHook, waitFor } from '@testing-library/react';
import { getUnixTime } from 'date-fns';
import type { MockInstance } from 'vitest';

import { useGetUser } from '@proton/account/user/hooks';
import type { BusDriverClient } from '@proton/drive/modules/busDriver';
import { BusDriverEventName, getBusDriver } from '@proton/drive/modules/busDriver';
import { getDrive } from '@proton/drive/sdk';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import { useFlag } from '@proton/unleash/useFlag';

import { EasySwitchUserType, NO_USER_INFO } from './getEasySwitchSidebarUserType';
import { useEasySwitchSidebarUserType } from './useEasySwitchSidebarUserType';

vi.mock('@proton/drive/sdk', async () => ({
    ...(await vi.importActual('@proton/drive/sdk')),
    getDrive: vi.fn(),
}));
vi.mock('@proton/account/user/hooks', () => ({ useGetUser: vi.fn() }));
vi.mock('@proton/unleash/useFlag', () => ({ useFlag: vi.fn() }));

const ROOT_UID = 'root-uid';

const unsubscribeFromCreatedNodes = vi.fn();

const emitCreatedNode = (item: { parentUid: string; isTrashed?: boolean }) =>
    act(() =>
        getBusDriver().emit(
            { type: BusDriverEventName.CREATED_NODES, items: [{ uid: 'new-node-uid', ...item }] },
            {} as BusDriverClient
        )
    );

let subscribeSpy: MockInstance<ReturnType<typeof getBusDriver>['subscribe']>;

const renderWithEmptyRoot = async () => {
    const hook = renderHook(() => useEasySwitchSidebarUserType(false));
    await waitFor(() =>
        expect(subscribeSpy).toHaveBeenCalledWith(BusDriverEventName.CREATED_NODES, expect.any(Function))
    );
    return hook;
};

beforeEach(() => {
    vi.clearAllMocks();
    const busDriver = getBusDriver();
    const subscribe = busDriver.subscribe.bind(busDriver);
    subscribeSpy = vi.spyOn(busDriver, 'subscribe').mockImplementation((eventType, listener) => {
        const unsubscribe = subscribe(eventType, listener);
        return () => {
            unsubscribeFromCreatedNodes();
            unsubscribe();
        };
    });
    vi.mocked(useFlag).mockReturnValue(true);
    vi.mocked(useGetUser).mockReturnValue(async () => ({ CreateTime: getUnixTime(new Date()) }) as UserModel);
    vi.mocked(getDrive).mockReturnValue({
        getMyFilesRootFolder: async () => ({ uid: ROOT_UID, creationTime: new Date(), treeEventScopeId: 'scope-id' }),
        // eslint-disable-next-line @typescript-eslint/no-empty-function
        iterateFolderChildrenNodeUids: async function* () {},
    } as unknown as ReturnType<typeof getDrive>);
});

afterEach(() => {
    subscribeSpy.mockRestore();
});

describe('useEasySwitchSidebarUserType', () => {
    it('shows the entry once the first item is created in the empty root', async () => {
        const { result } = await renderWithEmptyRoot();
        expect(result.current).toEqual(NO_USER_INFO);

        await emitCreatedNode({ parentUid: ROOT_UID });

        expect(result.current).toEqual({ userType: EasySwitchUserType.NewUser, showNewBadge: true });
    });

    it('ignores items created outside the root or trashed', async () => {
        const { result } = await renderWithEmptyRoot();

        await emitCreatedNode({ parentUid: 'other-folder-uid' });
        await emitCreatedNode({ parentUid: ROOT_UID, isTrashed: true });

        expect(result.current).toEqual(NO_USER_INFO);
    });

    it('stops listening to events once the root is not empty anymore', async () => {
        await renderWithEmptyRoot();
        expect(unsubscribeFromCreatedNodes).not.toHaveBeenCalled();

        await emitCreatedNode({ parentUid: ROOT_UID });

        expect(unsubscribeFromCreatedNodes).toHaveBeenCalled();
    });
});
