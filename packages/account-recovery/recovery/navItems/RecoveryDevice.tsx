import { c } from 'ttag';

import { selectRecoveryFileData } from '@proton/account/recovery/recoveryFileActions';
import SettingsNavItem from '@proton/components/containers/layout/SettingsNavItem';
import { StatusBadge, StatusBadgeStatus } from '@proton/components/containers/layout/StatusBadge';
import { IcDeviceDataBackup } from '@proton/icons/icons/IcDeviceDataBackup';
import { useSelector } from '@proton/redux-shared-store/sharedProvider';

import { NavItemStatus } from './NavItemStatus';

const RecoveryDeviceBadge = ({ recoveryFileData }: { recoveryFileData: ReturnType<typeof selectRecoveryFileData> }) => {
    const { hasDeviceRecoveryEnabled, loading } = recoveryFileData;

    if (loading) {
        return <StatusBadge status={StatusBadgeStatus.Off} loading={true} />;
    }
    if (hasDeviceRecoveryEnabled) {
        return <StatusBadge status={StatusBadgeStatus.On} text={c('Status').t`On`} />;
    }
    return <StatusBadge status={StatusBadgeStatus.Off} text={c('Status').t`Off`} />;
};

interface Props {
    to: string;
}
const RecoveryDevice = ({ to }: Props) => {
    const recoveryFileData = useSelector(selectRecoveryFileData);

    return (
        <SettingsNavItem
            to={to}
            icon={IcDeviceDataBackup}
            title={c('Title').t`Device data backup`}
            tooltip={c('Tooltip')
                .t`Save an encryption backup file in this browser to recover your data after a password reset`}
        >
            <NavItemStatus>
                <RecoveryDeviceBadge recoveryFileData={recoveryFileData} />
                {recoveryFileData.isAvailableOnDevice && (
                    <span className="text-sm color-weak">{c('Status').t`Available on this device`}</span>
                )}
            </NavItemStatus>
        </SettingsNavItem>
    );
};

export default RecoveryDevice;
