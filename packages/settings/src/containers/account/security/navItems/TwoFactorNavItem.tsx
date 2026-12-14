import { c } from 'ttag';

import { useUserSettings } from '@proton/account/userSettings/hooks';
import SettingsNavItem from '@proton/components/containers/layout/SettingsNavItem';
import { StatusBadge, StatusBadgeStatus } from '@proton/components/containers/layout/StatusBadge';
import { IcLocks } from '@proton/icons/icons/IcLocks';
import { getHasFIDO2SettingEnabled, getHasTOTPSettingEnabled } from '@proton/shared/lib/settings/twoFactor';

interface Props {
    to: string;
    title: string;
}

const TwoFactorBadge = () => {
    const [userSettings, loading] = useUserSettings();

    if (loading) {
        return <StatusBadge status={StatusBadgeStatus.Off} loading />;
    }

    // Either an authenticator app (TOTP) or a security key (FIDO2) counts as 2FA being on
    const isEnabled = getHasTOTPSettingEnabled(userSettings) || getHasFIDO2SettingEnabled(userSettings);

    if (!isEnabled) {
        // translator: status badge shown when two-factor authentication is off, prompting the user to turn it on
        return <StatusBadge status={StatusBadgeStatus.Warning} text={c('Status').t`Enable`} />;
    }

    return <StatusBadge status={StatusBadgeStatus.On} text={c('Status').t`On`} />;
};

const TwoFactorNavItem = ({ to, title }: Props) => {
    return (
        <SettingsNavItem to={to} icon={IcLocks} title={title}>
            <TwoFactorBadge />
        </SettingsNavItem>
    );
};

export default TwoFactorNavItem;
