import { createSelector } from '@reduxjs/toolkit';
import { fromUnixTime } from 'date-fns';

import type { Address } from '@proton/shared/lib/interfaces/Address';
import type { OrganizationExtended } from '@proton/shared/lib/interfaces/Organization';
import { MNEMONIC_STATUS, type User } from '@proton/shared/lib/interfaces/User';
import { getIsSSOAccount } from '@proton/shared/lib/keys/accountType';
import { getHasMigratedAddressKeys } from '@proton/shared/lib/keys/keyMigration';
import { isPrivate, isSelf } from '@proton/shared/lib/user/helpers';

import { selectAddresses } from '../addresses';
import { selectOrganization } from '../organization';
import { selectUser } from '../user';
import { selectUserSettings } from '../userSettings';

const getIsMnemonicAvailable = ({
    addresses,
    user,
    organization,
}: {
    addresses: Address[];
    user: User;
    organization: OrganizationExtended | undefined;
}) => {
    const hasMigratedKeys = getHasMigratedAddressKeys(addresses);
    const isAvailableToNonPrivateMember =
        !getIsSSOAccount(user) && !!organization?.Settings?.AdminOptionalForPasswordChange;
    return hasMigratedKeys && isSelf(user) && (isPrivate(user) || isAvailableToNonPrivateMember);
};

export const selectMnemonicData = createSelector(
    [selectUser, selectUserSettings, selectAddresses, selectOrganization],
    ({ value: user }, { value: userSettings }, { value: addresses }, { value: organization }) => {
        if (!user || !addresses) {
            return {
                updateTime: null,
                isMnemonicSet: false,
                isMnemonicAvailable: false,
                mnemonicCanBeSet: false,
                mnemonicCanBeRegenerated: false,
                hasOutdatedMnemonic: false,
                createMnemonic: false,
                username: '',
                emailAddress: '',
                loading: true,
            };
        }
        const isMnemonicAvailable = getIsMnemonicAvailable({ user, addresses, organization });
        const hasOutdatedMnemonic = user.MnemonicStatus === MNEMONIC_STATUS.OUTDATED;
        const mnemonicCanBeSet =
            user.MnemonicStatus === MNEMONIC_STATUS.ENABLED || user.MnemonicStatus === MNEMONIC_STATUS.PROMPT;
        const mnemonicCanBeRegenerated =
            user.MnemonicStatus === MNEMONIC_STATUS.SET || user.MnemonicStatus === MNEMONIC_STATUS.OUTDATED;
        const createMnemonic =
            user.MnemonicStatus === MNEMONIC_STATUS.DISABLED ||
            user.MnemonicStatus === MNEMONIC_STATUS.ENABLED ||
            user.MnemonicStatus === MNEMONIC_STATUS.PROMPT;
        const callReactivateEndpoint =
            user.MnemonicStatus === MNEMONIC_STATUS.ENABLED ||
            user.MnemonicStatus === MNEMONIC_STATUS.OUTDATED ||
            user.MnemonicStatus === MNEMONIC_STATUS.PROMPT;
        const updateTime = userSettings?.Mnemonic?.UpdateTime;
        return {
            updateTime: updateTime && updateTime > 0 ? fromUnixTime(updateTime) : null,
            isMnemonicSet: user.MnemonicStatus === MNEMONIC_STATUS.SET,
            callReactivateEndpoint,
            isMnemonicAvailable,
            mnemonicCanBeSet,
            mnemonicCanBeRegenerated,
            hasOutdatedMnemonic,
            createMnemonic,
            username: user.Name || '',
            emailAddress: user.Email || user.Name || '',
            loading: false,
        };
    }
);
