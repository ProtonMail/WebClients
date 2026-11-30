import { sessionVerificationLoop } from '@proton/account-security/sessionVerification/eventLoopV6';
import { sessionVerificationListener } from '@proton/account-security/sessionVerification/listener';
import { authDevicesLoop } from '@proton/account-security/sso/eventLoopV6';
import { bootstrapEvent } from '@proton/account/bootstrap/action';
import { groupKeysListener } from '@proton/account/groups/groupKeysListener';
import { membersListener } from '@proton/account/members/membersListener';
import { unprivatizeMembersListener } from '@proton/account/members/unprivatizeMembersListener';
import { convertAddressesListener } from '@proton/account/organizationKey/convertAddressesListener';
import { organizationKeysManagementListener } from '@proton/account/organizationKey/listener';
import { resetOrganizationKeyListener } from '@proton/account/organizationKey/resetOrganizationKeyListener';
import { startListeningToPlanNameChange } from '@proton/account/subscription/startListeningToPlanNameChange';
import { startOffersDeliveryListener } from '@proton/offers-delivery/store/listener';
import { startCoreEventLoopV6Listening } from '@proton/redux-shared-store/eventLoop/coreEventLoopV6';
import { startSharedListening } from '@proton/redux-shared-store/sharedListeners';

import type { AppStartListening } from './store';

export const start = ({ startListening, mode }: { startListening: AppStartListening; mode: 'public' | 'default' }) => {
    if (mode === 'default') {
        startCoreEventLoopV6Listening(startListening, { loops: [authDevicesLoop, sessionVerificationLoop] });
        startSharedListening(startListening);
        organizationKeysManagementListener(startListening);
        resetOrganizationKeyListener(startListening);
        startListeningToPlanNameChange(startListening);
        convertAddressesListener(startListening);
        unprivatizeMembersListener(startListening);
        membersListener(startListening);
        groupKeysListener(startListening);
        sessionVerificationListener(startListening);
        startOffersDeliveryListener(startListening, { appReady: bootstrapEvent });
    }
};
