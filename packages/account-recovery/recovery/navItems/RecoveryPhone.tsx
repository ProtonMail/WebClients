import { c } from 'ttag';

import { selectAccountRecovery } from '@proton/account/recovery/accountRecovery';
import { useHasSentinelRecoveryRules } from '@proton/account/recovery/sentinelHooks';
import SettingsNavItem from '@proton/components/containers/layout/SettingsNavItem';
import { StatusBadge, StatusBadgeStatus } from '@proton/components/containers/layout/StatusBadge';
import { IcMobile } from '@proton/icons/icons/IcMobile';
import { IcShieldExclamationFilled } from '@proton/icons/icons/IcShieldExclamationFilled';
import { useSelector } from '@proton/redux-shared-store/sharedProvider';

import { LastChanged } from '../LastChanged';
import { NavItemStatus } from './NavItemStatus';

interface Props {
    to: string;
}

type PhoneState =
    | { type: 'no-phone' }
    | { type: 'unverified'; phone: string }
    | { type: 'off'; phone: string }
    | { type: 'active'; phone: string };

const getPhoneState = (phoneRecovery: ReturnType<typeof selectAccountRecovery>['phoneRecovery']): PhoneState => {
    if (!phoneRecovery.value) {
        return { type: 'no-phone' };
    }
    if (!phoneRecovery.hasReset) {
        return { type: 'off', phone: phoneRecovery.value };
    }
    if (!phoneRecovery.isVerified) {
        return { type: 'unverified', phone: phoneRecovery.value };
    }
    return { type: 'active', phone: phoneRecovery.value };
};

const RecoveryPhoneBadge = () => {
    const { phoneRecovery, loading } = useSelector(selectAccountRecovery);
    const [{ hasSentinelRecoveryRules }, loadingHasSentinelRecoveryRules] = useHasSentinelRecoveryRules();

    if (loading || loadingHasSentinelRecoveryRules) {
        return <StatusBadge status={StatusBadgeStatus.Off} loading={true} />;
    }

    const state = getPhoneState(phoneRecovery);

    if (hasSentinelRecoveryRules) {
        if (state.type === 'active' || state.type === 'unverified') {
            return (
                <StatusBadge
                    status={StatusBadgeStatus.Danger}
                    text={c('Status').t`Disable recovery by phone`}
                    icon={IcShieldExclamationFilled}
                />
            );
        }

        if (state.type === 'off') {
            return <span className="color-weak">{state.phone}</span>;
        }
    }
    if (state.type === 'off') {
        return <StatusBadge status={StatusBadgeStatus.Off} text={c('Status').t`Off`} />;
    }
    if (state.type === 'no-phone') {
        return <StatusBadge status={StatusBadgeStatus.Warning} text={c('Status').t`Add a phone number`} />;
    }
    if (state.type === 'unverified') {
        const value = state.phone;
        return <StatusBadge status={StatusBadgeStatus.Warning} text={c('Status').t`Verify ${value}`} />;
    }
    return <span className="color-weak">{state.phone}</span>;
};

const RecoveryPhone = ({ to }: Props) => {
    const { phoneRecovery } = useSelector(selectAccountRecovery);

    return (
        <SettingsNavItem
            to={to}
            icon={IcMobile}
            title={c('Title').t`SMS verification`}
            tooltip={c('Tooltip').t`Allow recovering your account with a one-time code sent to your recovery phone`}
        >
            <NavItemStatus>
                <RecoveryPhoneBadge />
                <LastChanged date={phoneRecovery.updateTime} data-testid="account:recovery-phone:last-changed-date" />
            </NavItemStatus>
        </SettingsNavItem>
    );
};

export default RecoveryPhone;
