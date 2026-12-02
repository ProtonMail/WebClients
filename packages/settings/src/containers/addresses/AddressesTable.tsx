import { type ReactNode, useEffect, useRef, useState } from 'react';

import { useSortable } from '@dnd-kit/react/sortable';
import isDeepEqual from 'lodash/isEqual';
import { c } from 'ttag';

import { orderAddresses } from '@proton/account/addresses/actions';
import { useAllowAddressDeletion } from '@proton/account/allowAddressDeletion/hooks';
import { useOrganizationKey } from '@proton/account/organizationKey/hooks';
import { getIsSignInAddress, getIsSignInRestricted } from '@proton/account/signInRestriction/helpers';
import { useUser } from '@proton/account/user/hooks';
import { useUserSettings } from '@proton/account/userSettings/hooks';
import { useNotifications } from '@proton/app-context/useNotifications';
import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import { SortableList } from '@proton/components/components/dnd/SortableList';
import { Handle } from '@proton/components/components/table/Handle';
import Table from '@proton/components/components/table/Table';
import TableBody from '@proton/components/components/table/TableBody';
import TableCell from '@proton/components/components/table/TableCell';
import TableHeader from '@proton/components/components/table/TableHeader';
import TableRow from '@proton/components/components/table/TableRow';
import { getSettingsCardTableProps } from '@proton/components/containers/account/getSettingsCardTableProps';
import { usePostSubscriptionTourTelemetry } from '@proton/components/hooks/mail/usePostSubscriptionTourTelemetry';
import { IcArrowsCross } from '@proton/icons/icons/IcArrowsCross';
import AddressStatus from '@proton/mail-settings/addresses/AddressStatus';
import ExternalAddressInfo from '@proton/mail-settings/addresses/ExternalAddressInfo';
import { getPermissions, getStatus } from '@proton/mail-settings/addresses/helper';
import { useDispatch } from '@proton/redux-shared-store/sharedProvider';
import { TelemetryPostSubscriptionTourEvents } from '@proton/shared/lib/api/telemetry';
import { ADDRESS_TYPE } from '@proton/shared/lib/constants';
import { textToClipboard } from '@proton/shared/lib/helpers/browser';
import type { Address } from '@proton/shared/lib/interfaces/Address';
import type { Member } from '@proton/shared/lib/interfaces/Member';
import { getIsNonDefault, sortAddresses } from '@proton/shared/lib/mail/addresses';
import move from '@proton/utils/move';

import AddressActions from './AddressActions';

interface RowProps {
    address: Address;
    index: number;
    isSelf: boolean;
    disableSort: boolean;
    isSignInRestricted: boolean;
    onClickEmail: (email: string) => void;
    actions: ReactNode;
}

const AddressRow = ({ address, index, isSelf, disableSort, isSignInRestricted, onClickEmail, actions }: RowProps) => {
    const {
        isDragging,
        ref: sortableRef,
        handleRef,
    } = useSortable({
        id: address.ID,
        index,
        disabled: disableSort,
    });

    return (
        <TableRow ref={sortableRef} dragging={isDragging}>
            {isSelf &&
                (disableSort ? (
                    <TableCell> </TableCell>
                ) : (
                    <TableCell ref={handleRef}>
                        <Handle />
                    </TableCell>
                ))}
            <TableCell>
                <Tooltip title={address.Email}>
                    <button
                        type="button"
                        className="user-select text-ellipsis w-auto max-w-full text-left"
                        data-testid="users-and-addresses-table:address"
                        onClick={() => onClickEmail(address.Email)}
                    >
                        <div className="text-ellipsis">{address.Email}</div>
                        {isSelf && !isSignInRestricted && <ExternalAddressInfo address={address} />}
                    </button>
                </Tooltip>
            </TableCell>
            <TableCell>
                <AddressStatus
                    {...getStatus(address, index)}
                    isSignInAddress={isSignInRestricted && getIsSignInAddress(address)}
                />
            </TableCell>
            <TableCell>{actions}</TableCell>
        </TableRow>
    );
};

interface Props {
    /** Undefined or the self member: the own addresses, which can be reordered. */
    member?: Member;
    addresses: Address[] | undefined;
    loading: boolean;
    isPrimaryAdmin?: boolean;
    /** Renders the table flush inside a settings card. */
    card?: boolean;
}

const AddressesTable = ({ member, addresses, loading, isPrimaryAdmin, card }: Props) => {
    const isSelf = !member || !!member.Self;
    const [user] = useUser();
    const [organizationKey] = useOrganizationKey();
    const [allowAddressDeletion] = useAllowAddressDeletion();
    const { createNotification } = useNotifications();
    const dispatch = useDispatch();
    const sendTelemetryEvent = usePostSubscriptionTourTelemetry();
    const containerRef = useRef<HTMLTableSectionElement>(null);
    const [savingIndex, setSavingIndex] = useState<number | undefined>();
    const [list, setList] = useState<Address[]>(() => sortAddresses(addresses || []));
    const [userSettings] = useUserSettings();
    // The sign-in policy belongs to the signed-in user, so it only applies to their own addresses
    const isSignInRestricted = isSelf && getIsSignInRestricted(userSettings.LoginIdentifierPolicy);

    useEffect(() => {
        if (addresses) {
            setList(sortAddresses(addresses));
        }
    }, [addresses]);

    const handleSortEnd = async ({ oldIndex, newIndex }: { oldIndex: number; newIndex: number }) => {
        try {
            const newList = move(list, oldIndex, newIndex);
            const { isExternal, isDisabled } = getStatus(newList[0], 0);

            if (isDeepEqual(list, newList)) {
                return;
            }

            if (newIndex === 0 && (isDisabled || isExternal)) {
                const errorMessage = isDisabled
                    ? c('Notification').t`A disabled address cannot be default`
                    : c('Notification').t`An external address cannot be default`;
                createNotification({ type: 'error', text: errorMessage });
                setList(sortAddresses(addresses || []));
                return;
            }

            setList(newList);
            setSavingIndex(newIndex);

            await dispatch(orderAddresses({ member, addresses: newList }));

            setSavingIndex(undefined);

            if (
                list.length &&
                newList.length &&
                list[0].Type === ADDRESS_TYPE.TYPE_PREMIUM &&
                newList[0].Type !== ADDRESS_TYPE.TYPE_PREMIUM
            ) {
                void sendTelemetryEvent({
                    event: TelemetryPostSubscriptionTourEvents.replaced_default_short_domain_address,
                    dimensions: {
                        isForCustomDomain: newList[0].Type === ADDRESS_TYPE.TYPE_CUSTOM_DOMAIN ? 'yes' : 'no',
                    },
                });
            }
        } catch {
            setSavingIndex(undefined);
            setList(sortAddresses(addresses || []));
        }
    };

    const handleCopyEmail = (email: string) => {
        textToClipboard(email);
        createNotification({ type: 'success', text: c('Success').t`Email address copied to clipboard` });
    };

    const cardTable = card ? getSettingsCardTableProps() : undefined;
    const colSpan = isSelf ? 4 : 3;

    return (
        <Table hasActions responsive="cards" {...cardTable} className={cardTable ? cardTable.className : 'mt-4'}>
            <TableHeader>
                <tr>
                    {isSelf && (
                        // The card table pads cells more: keep room for the drag icon
                        <th scope="col" className="w-custom" style={{ '--w-custom': cardTable ? '3rem' : '5%' }}>
                            <IcArrowsCross alt={c('Header for addresses table').t`Drag to reorder`} />
                        </th>
                    )}
                    <th scope="col">{c('Header for addresses table').t`Address`}</th>
                    <th scope="col">{c('Header for addresses table').t`Status`}</th>
                    <th scope="col">{c('Header for addresses table').t`Actions`}</th>
                </tr>
            </TableHeader>
            <TableBody colSpan={colSpan} loading={loading} ref={containerRef}>
                <SortableList onSortEnd={handleSortEnd} containerRef={containerRef}>
                    {list.map((address, index) => (
                        <AddressRow
                            key={address.ID}
                            address={address}
                            index={index}
                            isSelf={isSelf}
                            disableSort={!isSelf || getIsNonDefault(address)}
                            isSignInRestricted={isSignInRestricted}
                            onClickEmail={handleCopyEmail}
                            actions={
                                <AddressActions
                                    address={address}
                                    member={member}
                                    user={user}
                                    onSetDefault={
                                        isSelf ? () => handleSortEnd({ oldIndex: index, newIndex: 0 }) : undefined
                                    }
                                    savingIndex={savingIndex}
                                    addressIndex={index}
                                    allowAddressDeletion={allowAddressDeletion ?? false}
                                    permissions={getPermissions({
                                        addressIndex: index,
                                        member,
                                        address,
                                        addresses: list,
                                        user,
                                        isPrimaryAdmin,
                                        organizationKey,
                                    })}
                                />
                            }
                        />
                    ))}
                </SortableList>
            </TableBody>
        </Table>
    );
};

export default AddressesTable;
