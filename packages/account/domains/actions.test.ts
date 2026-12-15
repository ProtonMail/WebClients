import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';
import { getTestStore } from '@proton/redux-utilities/testing/getTestStore';
import { ADDRESS_STATUS, ADDRESS_TYPE, MEMBER_PRIVATE } from '@proton/shared/lib/constants';
import type { Domain } from '@proton/shared/lib/interfaces/Domain';
import { DOMAIN_STATE, VERIFY_STATE } from '@proton/shared/lib/interfaces/Domain';
import type { EnhancedMember } from '@proton/shared/lib/interfaces/Member';

import { addressKeysReducer } from '../addressKeys';
import { addressesReducer } from '../addresses';
import { ktSlice } from '../kt';
import { membersReducer } from '../members';
import { organizationReducer } from '../organization';
import type * as ConvertAddresses from '../organizationKey/convertAddresses';
import { organizationKeyReducer } from '../organizationKey/index';
import { getModelState } from '../testing/getModelState';
import { userReducer } from '../user';
import { userKeysReducer } from '../userKeys';
import { userPermissionsReducer } from '../userPermissions';
import { createDomain, disableDomainMail, disableMailOfConvertedDomains } from './actions';
import type { DomainsState } from './index';
import { domainsReducer, upsertDomain } from './index';

const { conversionStarts } = vi.hoisted(() => {
    const conversionStarts: (boolean | undefined)[] = [];
    return { conversionStarts };
});

// Records whether the store already had the flag when each conversion started
vi.mock('../organizationKey/convertAddresses', async (importOriginal) => {
    const actual = await importOriginal<typeof ConvertAddresses>();
    const convert = () => async (_dispatch: unknown, getState: () => DomainsState) => {
        conversionStarts.push(getState().domains.value?.[0]?.Flags['external-address']);
    };
    return { ...actual, convertMemberAddresses: convert, convertOwnAddresses: convert };
});

const domain = {
    ID: 'domain-id',
    DomainName: 'sso.test',
    State: DOMAIN_STATE.DOMAIN_STATE_VERIFIED,
    VerifyState: VERIFY_STATE.VERIFY_STATE_GOOD,
    Flags: { 'mail-intent': true, 'sso-intent': true, 'dark-web-monitoring': false, 'external-address': false },
} as Domain;

const flaggedDomain = { ...domain, Flags: { ...domain.Flags, 'external-address': true } };

// Every address on the domain is already external, so the background job considers it ready
const member = {
    ID: 'member-id',
    Self: 0,
    Private: MEMBER_PRIVATE.READABLE,
    Addresses: [
        {
            ID: 'address-id',
            Email: 'member@sso.test',
            Type: ADDRESS_TYPE.TYPE_EXTERNAL,
            Status: ADDRESS_STATUS.STATUS_ENABLED,
            Permissions: 0,
        },
    ],
} as EnhancedMember;

type FlagsData = { AllowedForMail?: boolean; AllowedForExternalAddress?: boolean };

const setup = (storedDomain: Domain) => {
    let current = storedDomain;
    const api = vi.fn(async ({ url, data }: { url: string; data?: FlagsData }) => {
        if (url !== `domains/${storedDomain.ID}/flags`) {
            throw new Error(`Unexpected request to ${url}`);
        }
        // Slow enough that the modal and the background job are both waiting on it at the same time
        await new Promise((resolve) => setTimeout(resolve, 20));
        const mail = data?.AllowedForMail ?? current.Flags['mail-intent'];
        const externalAddress = data?.AllowedForExternalAddress ?? current.Flags['external-address'];
        // The API clears the external-address flag when Mail is turned off
        current = {
            ...current,
            Flags: { ...current.Flags, 'mail-intent': mail, 'external-address': mail && externalAddress },
        };
        return { Domain: current };
    });
    const { store } = getTestStore({
        // The user and key slices are only there for the thunks' state types: these tests don't use them
        reducer: {
            ...domainsReducer,
            ...userReducer,
            ...userPermissionsReducer,
            ...organizationReducer,
            ...membersReducer,
            ...addressesReducer,
            ...addressKeysReducer,
            ...organizationKeyReducer,
            ...userKeysReducer,
            [ktSlice.name]: ktSlice.reducer,
        },
        preloadedState: {
            domains: {
                ...getModelState([storedDomain]),
                meta: { type: 1, fetchedAt: Date.now(), fetchedEphemeral: true },
            },
            members: {
                ...getModelState([member]),
                meta: { type: 1, fetchedAt: Date.now(), fetchedEphemeral: true },
                unprivatization: { members: {}, loading: { approval: false, automatic: false } },
            },
            addresses: getModelState([]),
        },
        extraThunkArguments: { api } as unknown as ProtonThunkArguments,
    });
    const getFlagRequests = () => api.mock.calls.map(([{ data }]) => data);
    return { store, getFlagRequests };
};

describe('disableDomainMail', () => {
    beforeEach(() => {
        conversionStarts.length = 0;
    });

    it('stores the flagged domain before converting, so the background job skips it and joins the conversion', async () => {
        const { store, getFlagRequests } = setup(domain);

        await store.dispatch(disableDomainMail({ domain, onProgress: vi.fn() }));

        expect(conversionStarts).toEqual([true, true]);
        expect(getFlagRequests()).toEqual([{ AllowedForExternalAddress: true }, { AllowedForMail: false }]);
    });

    it('turns Mail off once when the modal and the background job finish together', async () => {
        const { store, getFlagRequests } = setup(flaggedDomain);

        await Promise.all([
            store.dispatch(disableDomainMail({ domain: flaggedDomain, onProgress: vi.fn() })),
            store.dispatch(disableMailOfConvertedDomains({ domains: [flaggedDomain] })),
        ]);

        expect(getFlagRequests()).toEqual([{ AllowedForMail: false }]);
    });

    it('does not turn Mail off again once the other one already did', async () => {
        const { store, getFlagRequests } = setup(flaggedDomain);

        await store.dispatch(disableDomainMail({ domain: flaggedDomain, onProgress: vi.fn() }));
        await store.dispatch(disableMailOfConvertedDomains({ domains: [flaggedDomain] }));

        expect(getFlagRequests()).toEqual([{ AllowedForMail: false }]);
    });
});

const createdDomain = { ID: 'domain-id', DomainName: 'acme.onproton.me' } as Domain;

/**
 * Dispatches plain actions straight through and runs thunks with `run`, which stands in for everything the
 * organization refetch does.
 */
const buildDispatch = (run: () => Promise<unknown>) =>
    vi.fn((action: unknown) => (typeof action === 'function' ? run() : action)) as any;

const runCreateDomain = (dispatch: any, api: any) =>
    createDomain({ name: 'acme.onproton.me' })(dispatch, vi.fn() as any, { api } as any);

describe('createDomain', () => {
    it('returns the created domain and adds it to the list', async () => {
        const api = vi.fn().mockResolvedValue({ Domain: createdDomain });
        const dispatch = buildDispatch(() => Promise.resolve({}));

        await expect(runCreateDomain(dispatch, api)).resolves.toEqual(createdDomain);
        expect(dispatch).toHaveBeenCalledWith(upsertDomain(createdDomain));
    });

    it('reports a successful creation as a success even when refreshing the organization fails', async () => {
        // The domain exists and its name is taken by the time the refetch runs. Rejecting here would report a
        // creation that cannot be retried as a failure.
        const api = vi.fn().mockResolvedValue({ Domain: createdDomain });
        const dispatch = buildDispatch(() => Promise.reject(new Error('Failed to fetch organization')));

        await expect(runCreateDomain(dispatch, api)).resolves.toEqual(createdDomain);
    });

    it('still fails when the domain itself could not be created', async () => {
        const api = vi.fn().mockRejectedValue({ status: 409, data: { Code: 2500 } });
        const dispatch = buildDispatch(() => Promise.resolve({}));

        await expect(runCreateDomain(dispatch, api)).rejects.toMatchObject({ status: 409 });
        expect(dispatch).not.toHaveBeenCalled();
    });
});
