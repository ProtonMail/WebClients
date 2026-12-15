import type { ThunkAction, UnknownAction } from '@reduxjs/toolkit';

import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';
import { CacheType } from '@proton/redux-utilities/interface';
import {
    addDomain,
    deleteDomain as deleteDomainConfig,
    getDomain,
    updateDomainFlags,
} from '@proton/shared/lib/api/domains';
import { getSilentApi } from '@proton/shared/lib/api/helpers/customConfig';
import { ADDRESS_TYPE } from '@proton/shared/lib/constants';
import type { Domain } from '@proton/shared/lib/interfaces/Domain';
import noop from '@proton/utils/noop';

import type { AddressKeysState } from '../addressKeys';
import { type AddressesState, addressesThunk } from '../addresses';
import type { KtState } from '../kt';
import { type MembersState, membersThunk } from '../members';
import { type OrganizationState, organizationThunk } from '../organization';
import {
    convertMemberAddresses,
    convertOwnAddresses,
    getAddressesToConvert,
    getDomainsReadyForSsoOnly,
    getMembersWithAddressesToConvert,
    runConversionOnce,
} from '../organizationKey/convertAddresses';
import type { OrganizationKeyState } from '../organizationKey/index';
import type { UserKeysState } from '../userKeys';
import { type DomainsState, removeDomain, selectDomains, upsertDomain } from './index';

export const createDomain = ({
    name,
    allowedForSSO = false,
    allowedForMail = !allowedForSSO,
}: {
    name: string;
    allowedForSSO?: boolean;
    allowedForMail?: boolean;
}): ThunkAction<Promise<Domain>, DomainsState & OrganizationState, ProtonThunkArguments, UnknownAction> => {
    return async (dispatch, getState, extra) => {
        const silentApi = getSilentApi(extra.api);
        const { Domain } = await silentApi<{ Domain: Domain }>(
            addDomain({
                Name: name,
                AllowedForMail: allowedForMail,
                AllowedForSSO: allowedForSSO,
            })
        );
        dispatch(upsertDomain(Domain));
        // Creating a domain also modifies the organization, so it needs to be refetched. A failure to refetch is not
        // a failure to create: the domain exists and its name is taken, so reporting the creation as failed would
        // send the caller back to a form it can never succeed in. The stale counts are corrected by the next fetch
        // or event.
        await dispatch(organizationThunk({ cache: CacheType.None })).catch(noop);
        return Domain;
    };
};

export const deleteDomain = (
    domain: Domain
): ThunkAction<Promise<void>, DomainsState & OrganizationState, ProtonThunkArguments, UnknownAction> => {
    return async (dispatch, getState, extra) => {
        const silentApi = getSilentApi(extra.api);
        await silentApi<{ Domain: Domain }>(deleteDomainConfig(domain.ID));
        // Removing a domain also modifies the organization, so it needs to be refetched.
        dispatch(removeDomain(domain));
        await dispatch(organizationThunk({ cache: CacheType.None }));
    };
};

// The modal and the background job can both finish the same domain: a second call joins the request in flight or
// finds Mail already off, so it's only turned off once
const turnOffDomainMail = (
    domainID: string
): ThunkAction<Promise<void>, DomainsState, ProtonThunkArguments, UnknownAction> => {
    return (dispatch, getState, extra) =>
        runConversionOnce(`mail:${domainID}`, undefined, async () => {
            const domain = selectDomains(getState()).value?.find(({ ID }) => ID === domainID);
            if (domain && !domain.Flags['mail-intent']) {
                return;
            }
            const { Domain } = await getSilentApi(extra.api)<{ Domain: Domain }>(
                updateDomainFlags(domainID, { AllowedForMail: false })
            );
            dispatch(upsertDomain(Domain));
        });
};

/** Converts the domain's custom addresses to external addresses, then turns off its Mail flag */
export const disableDomainMail = ({
    domain,
    onProgress,
}: {
    domain: Domain;
    onProgress: (progress: { converted: number; total: number }) => void;
}): ThunkAction<
    Promise<void>,
    DomainsState & KtState & OrganizationKeyState & MembersState & UserKeysState & AddressesState & AddressKeysState,
    ProtonThunkArguments,
    UnknownAction
> => {
    return async (dispatch, getState, extra) => {
        let domainToConvert = domain;
        if (!domain.Flags['external-address']) {
            // The flag lets the conversion resume in the background if this flow is interrupted. Storing the domain
            // right away makes the background job skip its external → custom step here and join this conversion.
            domainToConvert = (
                await getSilentApi(extra.api)<{ Domain: Domain }>(
                    updateDomainFlags(domain.ID, { AllowedForExternalAddress: true })
                )
            ).Domain;
            dispatch(upsertDomain(domainToConvert));
        }
        const domains = [domainToConvert];
        const to = ADDRESS_TYPE.TYPE_EXTERNAL;

        const [members, addresses] = await Promise.all([dispatch(membersThunk()), dispatch(addressesThunk())]);
        const total =
            getMembersWithAddressesToConvert({ members, domains, to }).reduce(
                (sum, { memberAddresses }) => sum + memberAddresses.length,
                0
            ) + getAddressesToConvert({ addresses, domains, to }).length;
        let converted = 0;
        onProgress({ converted, total });
        const onAddressConverted = () => {
            converted += 1;
            onProgress({ converted, total });
        };

        await dispatch(convertMemberAddresses({ domains, to, onAddressConverted }));
        await dispatch(convertOwnAddresses({ domains, to, onAddressConverted }));
        // Fails while the domain still has custom addresses, e.g. of private members
        await dispatch(turnOffDomainMail(domain.ID));
    };
};

/** Finishes the "Use for SSO only" flow in the background: turns off Mail once no custom address is left */
export const disableMailOfConvertedDomains = ({
    domains,
}: {
    domains: Domain[];
}): ThunkAction<Promise<void>, DomainsState & MembersState & AddressesState, ProtonThunkArguments, UnknownAction> => {
    return async (dispatch) => {
        if (!domains.some((domain) => domain.Flags['sso-intent'] && domain.Flags['external-address'])) {
            return;
        }
        const [members, addresses] = await Promise.all([dispatch(membersThunk()), dispatch(addressesThunk())]);
        await Promise.all(
            getDomainsReadyForSsoOnly({ domains, members, addresses }).map((domain) =>
                dispatch(turnOffDomainMail(domain.ID))
            )
        );
    };
};

export const syncDomain = (
    domain: Domain
): ThunkAction<Promise<Domain>, DomainsState, ProtonThunkArguments, UnknownAction> => {
    return async (dispatch, getState, extra) => {
        const silentApi = getSilentApi(extra.api);

        // Fetching the domain to ensure we have the latest data. It triggers a verification update.
        const { Domain } = await silentApi<{ Domain: Domain }>(getDomain(domain.ID, true));

        dispatch(upsertDomain(Domain));
        return Domain;
    };
};
