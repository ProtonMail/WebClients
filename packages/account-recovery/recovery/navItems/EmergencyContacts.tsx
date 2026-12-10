import { c, msgid } from 'ttag';

import { useIncomingItems } from '@proton/account/delegatedAccess/shared/incoming/useIncomingItems';
import { useOutgoingItems } from '@proton/account/delegatedAccess/shared/outgoing/useOutgoingItems';
import { SkeletonLoader } from '@proton/atoms/SkeletonLoader/SkeletonLoader';
import SettingsNavItem from '@proton/components/containers/layout/SettingsNavItem';
import { StatusBadge, StatusBadgeStatus } from '@proton/components/containers/layout/StatusBadge';
import { IcEmergencyAccess } from '@proton/icons/icons/IcEmergencyAccess';

import { LastChanged } from '../LastChanged';
import { NavItemStatus } from './NavItemStatus';

interface Props {
    to: string;
}

const PeopleCount = ({ count }: { count: number }) => (
    <span className="color-weak">{c('Status').ngettext(msgid`${count} person`, `${count} people`, count)}</span>
);

const EmergencyContactsStatus = () => {
    const {
        emergencyContacts: { items: contacts, hasUpsell, lastModifiedTime },
        loading,
    } = useOutgoingItems();

    if (loading) {
        return <SkeletonLoader width={'3rem'} />;
    }

    const count = contacts.length;

    if (count === 0 && hasUpsell) {
        return <StatusBadge status={StatusBadgeStatus.Upsell} text={c('emergency_access').t`Add emergency contact`} />;
    }

    return (
        <>
            {count === 0 ? (
                <StatusBadge status={StatusBadgeStatus.Warning} text={c('Title').t`Add an emergency contact`} />
            ) : (
                <PeopleCount count={count} />
            )}
            <LastChanged date={lastModifiedTime} data-testid="account:emergency-contacts:last-changed-date" />
        </>
    );
};

const IncomingEmergencyContactsStatus = () => {
    const { items, loading } = useIncomingItems();

    if (loading) {
        return <SkeletonLoader width={'3rem'} />;
    }

    return <PeopleCount count={items.emergencyContacts.length} />;
};

const EmergencyContacts = ({ to }: Props) => {
    return (
        <SettingsNavItem
            to={to}
            icon={IcEmergencyAccess}
            title={c('Title').t`Emergency access`}
            tooltip={c('Tooltip').t`Allow trusted contacts to request access to your account`}
        >
            <NavItemStatus>
                <EmergencyContactsStatus />
            </NavItemStatus>
        </SettingsNavItem>
    );
};

export const IncomingEmergencyContacts = ({ to }: Props) => {
    return (
        <SettingsNavItem
            to={to}
            icon={IcEmergencyAccess}
            title={c('Title').t`Emergency access`}
            tooltip={c('Tooltip').t`People who trust you to request access to their account`}
        >
            <NavItemStatus>
                <IncomingEmergencyContactsStatus />
            </NavItemStatus>
        </SettingsNavItem>
    );
};

export default EmergencyContacts;
