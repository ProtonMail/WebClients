import type { Mock } from 'vitest';

import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';
import { CacheType } from '@proton/redux-utilities/interface';
import { createAddress as createAddressConfig, updateAddressesOrder } from '@proton/shared/lib/api/addresses';
import { updateMemberAddressesOrder } from '@proton/shared/lib/api/members';
import { ADDRESS_TYPE } from '@proton/shared/lib/constants';
import type { Address } from '@proton/shared/lib/interfaces/Address';
import type { Member } from '@proton/shared/lib/interfaces/Member';

import { createAddressKeysThunk } from '../addressKeys/createAddressKeys';
import { getMemberAddresses, upsertMember } from '../members';
import { createAddress, orderAddresses } from './actions';

const { mockState } = vi.hoisted(() => ({
    mockState: {
        created: {} as Address,
        // The addresses createAddressKeysThunk returns, refetched after generating keys
        updatedAddresses: [] as Address[],
    },
}));

vi.mock('../user', () => ({ userThunk: vi.fn(() => 'userThunk') }));
vi.mock('./index', async () => ({
    ...(await vi.importActual('./index')),
    addressesThunk: vi.fn(() => 'addressesThunk'),
}));
vi.mock('../protonDomains', () => ({ protonDomainsThunk: vi.fn(() => 'protonDomainsThunk') }));
vi.mock('../organization', () => ({ organizationThunk: vi.fn(() => 'organizationThunk') }));
vi.mock('../members/getMember', () => ({ getMember: vi.fn(async () => ({ ID: 'member', Name: 'renamed' })) }));
vi.mock('../members', async () => ({
    ...(await vi.importActual('../members')),
    upsertMember: vi.fn(() => 'upsertMember'),
    getMemberAddresses: vi.fn(() => 'getMemberAddresses'),
}));
vi.mock('../addressKeys/createAddressKeys', () => ({
    getCreateAddressKeysPayload: vi.fn(() => 'getCreateAddressKeysPayload'),
    createAddressKeysThunk: vi.fn(() => 'createAddressKeysThunk'),
}));

const api = vi.fn(async (config: { url: string }) =>
    config.url === 'core/v4/addresses' && 'data' in config ? { Address: mockState.created } : {}
);
const extra = { api } as unknown as ProtonThunkArguments;
const dispatch: Mock = vi.fn(async (action: unknown) => {
    if (typeof action === 'function') {
        return action(dispatch, vi.fn(), extra);
    }
    switch (action) {
        case 'userThunk':
            return { Name: 'admin' };
        case 'addressesThunk':
            return [];
        case 'protonDomainsThunk':
            return { premiumDomains: ['pm.me'] };
        case 'getCreateAddressKeysPayload':
            return 'payload';
        case 'createAddressKeysThunk':
            return mockState.updatedAddresses;
    }
});

const member = { ID: 'member', Self: 0 } as Member;
const withKeys = { Keys: [{ ID: 'key' }] } as Partial<Address>;
const oldAddress = { ID: 'old', Email: 'jane@example.com', Type: ADDRESS_TYPE.TYPE_EXTERNAL, ...withKeys } as Address;
const newAddress = {
    ID: 'new',
    Email: 'jane.new@example.com',
    Type: ADDRESS_TYPE.TYPE_EXTERNAL,
    HasKeys: 0,
} as Address;

const changeSSOEmail = () =>
    dispatch(
        createAddress({
            member,
            emailAddressParts: { Local: 'jane.new', Domain: 'example.com' },
            setDefault: true,
            updateSsoLogin: true,
        })
    );

const getOrderCalls = () =>
    api.mock.calls
        .filter(([config]) => config.url.endsWith('addresses/order'))
        .map(([{ url, method, data }]: any) => ({ url, method, data }));

describe('createAddress for an SSO email change', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockState.created = newAddress;
        mockState.updatedAddresses = [oldAddress, { ...newAddress, ...withKeys }];
    });

    it('asks the API to change the SSO email, and refreshes the member', async () => {
        await changeSSOEmail();

        expect(api).toHaveBeenCalledWith(
            expect.objectContaining(
                createAddressConfig({
                    MemberID: 'member',
                    Local: 'jane.new',
                    Domain: 'example.com',
                    UpdateSsoLogin: true,
                })
            )
        );
        expect(upsertMember).toHaveBeenCalledWith({
            member: { ID: 'member', Name: 'renamed' },
            invalidateAddresses: true,
        });
    });

    it('generates keys for the new address, then makes it default through the member route', async () => {
        await changeSSOEmail();

        expect(createAddressKeysThunk).toHaveBeenCalledWith({
            addressKeyCreationPayload: 'payload',
            addressesToGenerate: [newAddress],
        });
        expect(getOrderCalls()).toEqual([updateMemberAddressesOrder('member', ['new', 'old'])]);
    });

    it('does not generate keys again for an address of the member that has them', async () => {
        mockState.created = { ...newAddress, HasKeys: 1 };

        await changeSSOEmail();

        expect(createAddressKeysThunk).toHaveBeenCalledWith({
            addressKeyCreationPayload: 'payload',
            addressesToGenerate: [],
        });
    });

    it('keeps the default address while the new one has no keys, as new devices use its keys', async () => {
        mockState.updatedAddresses = [oldAddress, newAddress];

        await changeSSOEmail();

        expect(getOrderCalls()).toEqual([]);
    });

    it('keeps a custom domain address default, as the API refuses an external one before it', async () => {
        mockState.updatedAddresses = [
            { ...oldAddress, Type: ADDRESS_TYPE.TYPE_CUSTOM_DOMAIN },
            { ...newAddress, ...withKeys },
        ];

        await changeSSOEmail();

        expect(getOrderCalls()).toEqual([]);
    });
});

describe('orderAddresses', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it("orders the user's own addresses through the self route", async () => {
        await dispatch(orderAddresses({ member: { ...member, Self: 1 }, addresses: [newAddress, oldAddress] }));

        expect(getOrderCalls()).toEqual([updateAddressesOrder(['new', 'old'])]);
    });

    it("orders another member's addresses through the member route, then refetches them", async () => {
        await dispatch(orderAddresses({ member, addresses: [newAddress, oldAddress] }));

        expect(getOrderCalls()).toEqual([updateMemberAddressesOrder('member', ['new', 'old'])]);
        expect(getMemberAddresses).toHaveBeenCalledWith({ member, cache: CacheType.None, retry: true });
    });
});
