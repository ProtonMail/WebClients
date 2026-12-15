import { c } from 'ttag';

import { selectAccountRecovery } from '@proton/account/recovery/accountRecovery';
import { useHasSentinelRecoveryRules } from '@proton/account/recovery/sentinelHooks';
import SettingsNavItem from '@proton/components/containers/layout/SettingsNavItem';
import { StatusBadge, StatusBadgeStatus } from '@proton/components/containers/layout/StatusBadge';
import { IcEnvelope } from '@proton/icons/icons/IcEnvelope';
import { IcShieldExclamationFilled } from '@proton/icons/icons/IcShieldExclamationFilled';
import { useSelector } from '@proton/redux-shared-store/sharedProvider';

import { LastChanged } from '../LastChanged';
import { NavItemStatus } from './NavItemStatus';

interface Props {
    to: string;
}

type EmailState =
    | { type: 'no-email' }
    | { type: 'unverified'; email: string }
    | { type: 'off'; email: string }
    | { type: 'active'; email: string };

const getEmailState = (emailRecovery: ReturnType<typeof selectAccountRecovery>['emailRecovery']): EmailState => {
    if (!emailRecovery.value) {
        return { type: 'no-email' };
    }
    if (!emailRecovery.hasReset) {
        return { type: 'off', email: emailRecovery.value };
    }
    if (!emailRecovery.isVerified) {
        return { type: 'unverified', email: emailRecovery.value };
    }
    return { type: 'active', email: emailRecovery.value };
};

const RecoveryEmailBadge = () => {
    const { emailRecovery, loading } = useSelector(selectAccountRecovery);
    const [{ hasSentinelRecoveryRules }, loadingHasSentinelRecoveryRules] = useHasSentinelRecoveryRules();

    if (loading || loadingHasSentinelRecoveryRules) {
        return <StatusBadge status={StatusBadgeStatus.Off} loading={true} />;
    }

    const state = getEmailState(emailRecovery);
    if (hasSentinelRecoveryRules) {
        if (state.type === 'active' || state.type === 'unverified') {
            return (
                <StatusBadge
                    status={StatusBadgeStatus.Danger}
                    text={c('Status').t`Disable recovery by email`}
                    icon={IcShieldExclamationFilled}
                />
            );
        }
        if (state.type === 'off') {
            return <span className="color-weak">{state.email}</span>;
        }
    }
    if (state.type === 'off') {
        return <StatusBadge status={StatusBadgeStatus.Off} text={c('Status').t`Off`} />;
    }
    if (state.type === 'no-email') {
        return <StatusBadge status={StatusBadgeStatus.Warning} text={c('Status').t`Add an email address`} />;
    }
    if (state.type === 'unverified') {
        const value = state.email;
        return <StatusBadge status={StatusBadgeStatus.Warning} text={c('Status').t`Verify ${value}`} />;
    }
    return <span className="color-weak">{state.email}</span>;
};

const RecoveryEmail = ({ to }: Props) => {
    const { emailRecovery } = useSelector(selectAccountRecovery);

    return (
        <SettingsNavItem
            to={to}
            icon={IcEnvelope}
            title={c('Title').t`Email verification`}
            tooltip={c('Tooltip').t`Allow recovering your account with a one-time code sent to your recovery email`}
        >
            <NavItemStatus>
                <RecoveryEmailBadge />
                <LastChanged date={emailRecovery.updateTime} data-testid="account:recovery-email:last-changed-date" />
            </NavItemStatus>
        </SettingsNavItem>
    );
};

export default RecoveryEmail;
