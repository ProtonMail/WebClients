import type { SharedStartListening } from '@proton/redux-shared-store-types/interface';
import { ADDRESS_TYPE } from '@proton/shared/lib/constants';
import noop from '@proton/utils/noop';

import { type DomainsState, selectDomains } from '../domains';
import { disableMailOfConvertedDomains } from '../domains/actions';
import type { KtState } from '../kt';
import type { MembersState } from '../members';
import { convertMemberAddresses, convertOwnAddresses } from '../organizationKey/convertAddresses';
import type { OrganizationKeyState } from '../organizationKey/index';
import type { UserKeysState } from '../userKeys';

export const convertAddressesListener = (
    startListening: SharedStartListening<KtState & OrganizationKeyState & MembersState & DomainsState & UserKeysState>
) => {
    startListening({
        predicate: (action, currentState, previousState) => {
            const currentDomains = selectDomains(currentState).value || [];
            const previousDomains = selectDomains(previousState).value;
            return currentDomains.length > 0 && currentDomains !== previousDomains;
        },
        effect: async (action, listenerApi) => {
            try {
                listenerApi.unsubscribe();
                const state = listenerApi.getState();
                const domains = selectDomains(state).value || [];
                await listenerApi
                    .dispatch(convertMemberAddresses({ domains, to: ADDRESS_TYPE.TYPE_CUSTOM_DOMAIN }))
                    .catch(noop);
                await listenerApi
                    .dispatch(convertOwnAddresses({ domains, to: ADDRESS_TYPE.TYPE_CUSTOM_DOMAIN }))
                    .catch(noop);
                await listenerApi
                    .dispatch(convertMemberAddresses({ domains, to: ADDRESS_TYPE.TYPE_EXTERNAL }))
                    .catch(noop);
                await listenerApi
                    .dispatch(convertOwnAddresses({ domains, to: ADDRESS_TYPE.TYPE_EXTERNAL }))
                    .catch(noop);
                await listenerApi.dispatch(disableMailOfConvertedDomains({ domains })).catch(noop);
            } finally {
                listenerApi.subscribe();
            }
        },
    });
};
