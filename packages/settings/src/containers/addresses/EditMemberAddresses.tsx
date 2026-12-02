import { useMemo } from 'react';

import { c } from 'ttag';

import { useMemberAddressRules, useMembers } from '@proton/account/members/hooks';
import { useMemberAddresses } from '@proton/account/members/useMemberAddresses';
import { useUser } from '@proton/account/user/hooks';
import { useUserPermissions } from '@proton/account/userPermissions/hooks';
import { Button } from '@proton/atoms/Button/Button';
import { Loader } from '@proton/atoms/Loader/Loader';
import GenericError from '@proton/components/containers/error/GenericError';
import type { Address } from '@proton/shared/lib/interfaces/Address';
import type { PartialMemberAddress } from '@proton/shared/lib/interfaces/Member';
import { isSuperAdmin } from '@proton/shared/lib/organization/helper';

import AddAddressButton from './AddAddressButton';
import AddressesTable from './AddressesTable';

interface Props {
    memberID: string;
}

const isFullAddress = (address: Address | PartialMemberAddress): address is Address => 'Keys' in address;

/** A member's addresses as managed by an organization admin, for any plan. */
const EditMemberAddresses = ({ memberID }: Props) => {
    const [user] = useUser();
    const [members] = useMembers();
    const [{ showAddAddress }] = useMemberAddressRules();
    const [{ permissions }] = useUserPermissions();
    const member = members?.find(({ ID }) => ID === memberID);
    const selectedMembers = useMemo(() => (member ? [member] : []), [member]);
    const { value: memberAddressesMap, retry } = useMemberAddresses({ members: selectedMembers, partial: false });

    if (!member) {
        return <Loader />;
    }

    if (member.addressState === 'rejected') {
        return (
            <GenericError>
                <Button onClick={() => retry([member])}>{c('Action').t`Retry`}</Button>
            </GenericError>
        );
    }

    const memberAddresses = memberAddressesMap[member.ID];
    const addresses = memberAddresses?.every(isFullAddress) ? memberAddresses : undefined;

    return (
        <>
            {showAddAddress && user.isSelf && permissions?.['account.user.update'] && (
                <div className="mb-2">
                    <AddAddressButton member={member} />
                </div>
            )}
            <AddressesTable
                member={member}
                addresses={addresses}
                loading={!addresses}
                isPrimaryAdmin={isSuperAdmin(members ?? [])}
            />
        </>
    );
};

export default EditMemberAddresses;
