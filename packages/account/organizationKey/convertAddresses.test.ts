import { createKTVerifier } from '@proton/key-transparency/helpers/createKTVerifier';
import { KeyTransparencyActivation } from '@proton/key-transparency/interfaces';
import { getSignedKeyListWithDeferredPublish } from '@proton/key-transparency/signedKeyList/signedKeyList';
import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';
import { getTestStore } from '@proton/redux-utilities/testing/getTestStore';
import { ADDRESS_STATUS, ADDRESS_TYPE, MEMBER_PRIVATE } from '@proton/shared/lib/constants';
import type { Address } from '@proton/shared/lib/interfaces/Address';
import type { Domain } from '@proton/shared/lib/interfaces/Domain';
import { DOMAIN_STATE, VERIFY_STATE } from '@proton/shared/lib/interfaces/Domain';
import type { EnhancedMember, PartialMemberAddress } from '@proton/shared/lib/interfaces/Member';
import type { CachedOrganizationKey } from '@proton/shared/lib/interfaces/OrganizationKey';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import { formatUser } from '@proton/shared/lib/user/helpers';

import { addressKeysReducer } from '../addressKeys';
import { addressesReducer } from '../addresses';
import { domainsReducer } from '../domains';
import { ktSlice } from '../kt';
import { membersReducer, selectMembers } from '../members';
import { organizationReducer } from '../organization';
import { getModelState } from '../testing/getModelState';
import { userReducer } from '../user';
import { userKeysReducer } from '../userKeys';
import { userPermissionsReducer } from '../userPermissions';
import {
    convertExternalAddress,
    convertMemberAddresses,
    getAddressesToConvert,
    getDomainsReadyForSsoOnly,
    getMembersWithAddressesToConvert,
    runConversionOnce,
} from './convertAddresses';
import { organizationKeyReducer } from './index';

vi.mock('@proton/key-transparency/helpers/createKTVerifier', { spy: true });
vi.mock('@proton/key-transparency/signedKeyList/signedKeyList', { spy: true });

const getDomain = (DomainName: string, flags: Partial<Domain['Flags']>): Domain =>
    ({
        DomainName,
        State: DOMAIN_STATE.DOMAIN_STATE_VERIFIED,
        VerifyState: VERIFY_STATE.VERIFY_STATE_GOOD,
        Flags: {
            'mail-intent': true,
            'sso-intent': false,
            'dark-web-monitoring': false,
            'external-address': false,
            ...flags,
        },
    }) as Domain;

const custom = (Email: string) => ({ Email, Type: ADDRESS_TYPE.TYPE_CUSTOM_DOMAIN });
const external = (Email: string) => ({ Email, Type: ADDRESS_TYPE.TYPE_EXTERNAL });
const getMember = (ID: string, member: Partial<EnhancedMember>) =>
    ({
        ID,
        Self: 0,
        Private: MEMBER_PRIVATE.READABLE,
        Addresses: [{ ...custom(`${ID}@sso.test`), ID }] as PartialMemberAddress[],
        ...member,
    }) as EnhancedMember;

describe('getAddressesToConvert', () => {
    const mailDomain = getDomain('mail.test', {});
    const ssoDomain = getDomain('sso.test', { 'sso-intent': true, 'external-address': true });
    const domains = [mailDomain, ssoDomain];
    const addresses = [
        custom('a@mail.test'),
        external('b@mail.test'),
        custom('c@sso.test'),
        external('d@sso.test'),
        custom('e@other.test'),
    ];

    it('converts external addresses to custom on verified mail domains that do not allow external addresses', () => {
        expect(getAddressesToConvert({ addresses, domains, to: ADDRESS_TYPE.TYPE_CUSTOM_DOMAIN })).toEqual([
            external('b@mail.test'),
        ]);
    });

    it('converts custom addresses to external on active domains that allow external addresses', () => {
        expect(getAddressesToConvert({ addresses, domains, to: ADDRESS_TYPE.TYPE_EXTERNAL })).toEqual([
            custom('c@sso.test'),
        ]);
    });

    it('does not convert to external on a domain that is not active', () => {
        const inactive = { ...ssoDomain, State: DOMAIN_STATE.DOMAIN_STATE_DEFAULT };
        expect(getAddressesToConvert({ addresses, domains: [inactive], to: ADDRESS_TYPE.TYPE_EXTERNAL })).toEqual([]);
    });
});

describe('getMembersWithAddressesToConvert', () => {
    const domains = [getDomain('sso.test', { 'sso-intent': true, 'external-address': true })];

    it('only takes readable members other than the admin', () => {
        const readable = getMember('readable', {});
        const members = [
            readable,
            getMember('private', { Private: MEMBER_PRIVATE.UNREADABLE }),
            getMember('self', { Self: 1 }),
        ];
        expect(getMembersWithAddressesToConvert({ members, domains, to: ADDRESS_TYPE.TYPE_EXTERNAL })).toEqual([
            { member: readable, memberAddresses: readable.Addresses },
        ]);
    });
});

describe('runConversionOnce', () => {
    it('lets a second caller join the running conversion and get its progress', async () => {
        let notify = () => {};
        let finish = () => {};
        const run = vi.fn((onConverted: () => void) => {
            notify = onConverted;
            return new Promise<void>((resolve) => {
                finish = resolve;
            });
        });
        const first = vi.fn();
        const second = vi.fn();

        const firstPromise = runConversionOnce('key', first, run);
        const secondPromise = runConversionOnce('key', second, run);
        notify();
        finish();
        await Promise.all([firstPromise, secondPromise]);

        expect(run).toHaveBeenCalledTimes(1);
        expect(first).toHaveBeenCalledTimes(1);
        expect(second).toHaveBeenCalledTimes(1);
    });

    it('starts a new conversion once the previous one is done, and runs other keys separately', async () => {
        const run = vi.fn(() => Promise.resolve());

        await runConversionOnce('key', undefined, run);
        await Promise.all([runConversionOnce('key', undefined, run), runConversionOnce('other', undefined, run)]);

        expect(run).toHaveBeenCalledTimes(3);
    });
});

describe('getDomainsReadyForSsoOnly', () => {
    const ssoDomain = getDomain('sso.test', { 'sso-intent': true, 'external-address': true });
    const enabled = (address: { Email: string; Type: ADDRESS_TYPE }, Status = ADDRESS_STATUS.STATUS_ENABLED) => ({
        ...address,
        ID: address.Email,
        Permissions: 0,
        Status,
    });
    const member = (Addresses: PartialMemberAddress[], Self = 0) => ({ Self, Addresses });

    it('takes an SSO domain once every address on it is external', () => {
        const members = [member([enabled(external('a@sso.test'))])];
        expect(getDomainsReadyForSsoOnly({ domains: [ssoDomain], members, addresses: [] })).toEqual([ssoDomain]);
    });

    it('waits while a member, private or not, still has an enabled custom address', () => {
        const members = [member([enabled(external('a@sso.test')), enabled(custom('b@sso.test'))])];
        expect(getDomainsReadyForSsoOnly({ domains: [ssoDomain], members, addresses: [] })).toEqual([]);
    });

    it("checks the admin's own addresses from the addresses model, not the admin's member entry", () => {
        const members = [member([enabled(custom('admin@sso.test'))], 1)];
        expect(
            getDomainsReadyForSsoOnly({
                domains: [ssoDomain],
                members,
                addresses: [enabled(external('admin@sso.test'))],
            })
        ).toEqual([ssoDomain]);
        expect(
            getDomainsReadyForSsoOnly({
                domains: [ssoDomain],
                members: [],
                addresses: [enabled(custom('admin@sso.test'))],
            })
        ).toEqual([]);
    });

    it('ignores disabled custom addresses, like the API', () => {
        const members = [member([enabled(custom('a@sso.test'), ADDRESS_STATUS.STATUS_DISABLED)])];
        expect(getDomainsReadyForSsoOnly({ domains: [ssoDomain], members, addresses: [] })).toEqual([ssoDomain]);
    });

    it('skips domains without SSO or without the external-address flag', () => {
        const domains = [
            getDomain('mail.test', { 'external-address': true }),
            getDomain('sso2.test', { 'sso-intent': true }),
        ];
        expect(getDomainsReadyForSsoOnly({ domains, members: [], addresses: [] })).toEqual([]);
    });
});

describe('convertMemberAddresses', () => {
    const ssoDomain = getDomain('sso.test', { 'sso-intent': true, 'external-address': true });
    // Without keys there's no signed key list, and with key transparency off nothing is committed
    const address = {
        ID: 'address-id',
        Email: 'member@sso.test',
        Type: ADDRESS_TYPE.TYPE_CUSTOM_DOMAIN,
        Status: ADDRESS_STATUS.STATUS_ENABLED,
        Permissions: 0,
        HasKeys: 0,
    } as Address;
    const member = getMember('member-id', { Keys: [], Addresses: [address], addressState: 'partial' });

    it("reloads only the converted member's addresses, not every member", async () => {
        let type = ADDRESS_TYPE.TYPE_CUSTOM_DOMAIN;
        const urls: string[] = [];
        const api = vi.fn(async ({ url }: { url: string }) => {
            urls.push(url);
            if (url === `core/v4/members/${member.ID}/addresses`) {
                return { Addresses: [{ ...address, Type: type }], Total: 1 };
            }
            if (url === `core/v4/addresses/${address.ID}/type`) {
                type = ADDRESS_TYPE.TYPE_EXTERNAL;
                return {};
            }
            throw new Error(`Unexpected request to ${url}`);
        });
        const { store } = getTestStore({
            reducer: {
                ...membersReducer,
                ...organizationKeyReducer,
                ...organizationReducer,
                ...domainsReducer,
                ...userReducer,
                ...userPermissionsReducer,
                ...userKeysReducer,
                ...addressesReducer,
                ...addressKeysReducer,
                [ktSlice.name]: ktSlice.reducer,
            },
            preloadedState: {
                members: {
                    ...getModelState([member]),
                    meta: { type: 1, fetchedAt: Date.now(), fetchedEphemeral: true },
                    unprivatization: { members: {}, loading: { approval: false, automatic: false } },
                },
                organizationKey: getModelState({ Key: {}, privateKey: {} } as CachedOrganizationKey),
                user: getModelState(formatUser({ Flags: {} } as UserModel)),
                userKeys: getModelState([]),
            },
            extraThunkArguments: { api, config: {} } as unknown as ProtonThunkArguments,
        });

        await store.dispatch(convertMemberAddresses({ domains: [ssoDomain], to: ADDRESS_TYPE.TYPE_EXTERNAL }));

        expect(urls).toEqual([
            `core/v4/members/${member.ID}/addresses`,
            `core/v4/addresses/${address.ID}/type`,
            `core/v4/members/${member.ID}/addresses`,
        ]);
        const [storedMember] = selectMembers(store.getState()).value ?? [];
        expect(storedMember.Addresses?.[0].Type).toBe(ADDRESS_TYPE.TYPE_EXTERNAL);
    });
});

describe('convertExternalAddress', () => {
    const address = {
        ID: 'address-id',
        Email: 'partner@mail.test',
        Type: ADDRESS_TYPE.TYPE_EXTERNAL,
        Status: ADDRESS_STATUS.STATUS_ENABLED,
        HasKeys: 1,
        Keys: [],
    } as unknown as Address;

    it('converts the address with a signed key list verified and committed through key transparency', async () => {
        const keyTransparencyVerify = vi.fn();
        const keyTransparencyCommit = vi.fn();
        const onSKLPublishSuccess = vi.fn();
        const signedKeyList = { Data: 'data', Signature: 'signature' };
        vi.mocked(createKTVerifier).mockReturnValueOnce({ keyTransparencyVerify, keyTransparencyCommit });
        vi.mocked(getSignedKeyListWithDeferredPublish).mockResolvedValueOnce([signedKeyList, onSKLPublishSuccess]);

        const api = vi.fn(async ({ url }: { url: string }) => {
            return url === 'core/v4/addresses' ? { Addresses: [address], Total: 1 } : {};
        });
        const user = formatUser({ Flags: {}, Keys: [] } as unknown as UserModel);
        const { store } = getTestStore({
            reducer: {
                ...userReducer,
                ...userKeysReducer,
                ...addressesReducer,
                ...addressKeysReducer,
                [ktSlice.name]: ktSlice.reducer,
            },
            preloadedState: {
                user: getModelState(user),
                userKeys: getModelState([]),
                addresses: getModelState([address]),
                kt: { ...ktSlice.getInitialState(), value: KeyTransparencyActivation.SHOW_UI },
            },
            extraThunkArguments: {
                api,
                config: {},
                authentication: { getPassword: () => 'password' },
            } as unknown as ProtonThunkArguments,
        });

        await store.dispatch(convertExternalAddress({ externalAddress: address }));

        expect(createKTVerifier).toHaveBeenLastCalledWith(
            expect.objectContaining({ ktActivation: KeyTransparencyActivation.SHOW_UI })
        );
        expect(getSignedKeyListWithDeferredPublish).toHaveBeenCalledWith(
            expect.anything(),
            address,
            keyTransparencyVerify
        );
        expect(api).toHaveBeenCalledWith(
            expect.objectContaining({
                url: `core/v4/addresses/${address.ID}/type`,
                data: { Type: ADDRESS_TYPE.TYPE_CUSTOM_DOMAIN, SignedKeyList: signedKeyList },
            })
        );
        expect(onSKLPublishSuccess).toHaveBeenCalledTimes(1);
        expect(keyTransparencyCommit).toHaveBeenCalledWith(user, []);
    });
});
