import { act, renderHook, waitFor } from '@testing-library/react';

import { useNotifications } from '@proton/app-context/useNotifications';
import { mockNotifications } from '@proton/components/testing/mockNotifications';

import { usePassBridge } from '../../../lib/bridge/PassBridgeProvider';
import { fetchPassAliases } from './PassAliasesProvider.helpers';
import type { CreateModalFormState } from './interface';
import { usePassAliasesSetup } from './usePassAliasesProviderSetup';

vi.mock('@proton/app-context/useNotifications');
// Stable values: the hook loads the aliases again whenever the user or addresses change
const user = {};
const addresses: unknown[] = [];

vi.mock('@proton/account/user/hooks', () => ({ useUser: vi.fn(() => [user, false]) }));
vi.mock('@proton/account/addresses/hooks', () => ({ useAddresses: vi.fn(() => [addresses, false]) }));
vi.mock('@proton/components/hooks/useAuthentication', () => ({ default: vi.fn(() => ({})) }));
vi.mock('@proton/shared/lib/helpers/browser', () => ({ textToClipboard: vi.fn() }));
vi.mock('@proton/shared/lib/helpers/sentry', () => ({ traceInitiativeError: vi.fn() }));
vi.mock('../../../lib/bridge/PassBridgeProvider', () => ({ usePassBridge: vi.fn() }));
vi.mock('./PassAliasesProvider.helpers', () => ({ fetchPassAliases: vi.fn() }));

const formValues = {
    name: 'Newsletters',
    alias: 'newsletters.abc@passmail.net',
    signedSuffix: '.abc@passmail.net.signed',
    mailbox: { id: 1, email: 'me@proton.me' },
    note: '',
} as CreateModalFormState;

const setup = (createAlias: () => Promise<unknown>, onAliasCreated = vi.fn()) => {
    vi.mocked(usePassBridge).mockReturnValue({
        init: vi.fn().mockResolvedValue(undefined),
        vault: { getDefault: vi.fn().mockResolvedValue({ shareId: 'share-1', content: { name: 'Vault' } }) },
        alias: {
            create: vi.fn(createAlias),
            getAllByShareId: { flush: vi.fn().mockResolvedValue([]) },
        },
    } as unknown as ReturnType<typeof usePassBridge>);
    const view = renderHook(() => usePassAliasesSetup({ onAliasCreated }));
    return { ...view, onAliasCreated };
};

describe('usePassAliasesSetup', () => {
    beforeEach(() => {
        vi.mocked(useNotifications).mockReturnValue(mockNotifications);
        vi.mocked(fetchPassAliases).mockResolvedValue({
            aliasesCountLimit: 10,
            aliases: [],
            filteredAliases: [],
        } as unknown as Awaited<ReturnType<typeof fetchPassAliases>>);
    });

    it('tells the app once an alias has been created', async () => {
        const { result, onAliasCreated } = setup(() => Promise.resolve({}));
        await waitFor(() => {
            expect(result.current.loading).toBe(false);
        });

        await act(async () => {
            await result.current.submitNewAlias(formValues);
        });

        expect(onAliasCreated).toHaveBeenCalledTimes(1);
    });

    it("doesn't tell the app when creating the alias fails", async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        const { result, onAliasCreated } = setup(() => Promise.reject(new Error('offline')));
        await waitFor(() => {
            expect(result.current.loading).toBe(false);
        });

        await act(async () => {
            await result.current.submitNewAlias(formValues);
        });

        expect(onAliasCreated).not.toHaveBeenCalled();
        vi.mocked(console.error).mockRestore();
    });

    it("doesn't report a saved alias as failed when the app's callback throws", async () => {
        const { result } = setup(
            () => Promise.resolve({}),
            vi.fn(() => {
                throw new Error('callback failed');
            })
        );
        await waitFor(() => {
            expect(result.current.loading).toBe(false);
        });

        await act(async () => {
            await result.current.submitNewAlias(formValues);
        });

        const notifications = vi.mocked(mockNotifications.createNotification).mock.calls.map(([options]) => options);
        expect(notifications).toEqual([expect.objectContaining({ text: 'Alias saved and copied' })]);
    });
});
