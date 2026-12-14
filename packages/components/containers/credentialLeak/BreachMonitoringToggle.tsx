import { IcShield2Bolt } from '@proton/icons/icons/IcShield2Bolt';
import { DARK_WEB_MONITORING_NAME } from '@proton/shared/lib/constants';

import CredentialLeakToggle from './CredentialLeakToggle';
import { getEnableString } from './helpers';

interface Props {
    enabled: boolean;
    loading: boolean;
    onToggle: (newState: boolean) => void;
}

const BreachMonitoringToggle = ({ enabled, ...rest }: Props) => {
    return (
        <CredentialLeakToggle
            id="breach-monitoring-toggle"
            title={getEnableString(DARK_WEB_MONITORING_NAME)}
            searchParam="dwm-enable"
            toggleCondition={!enabled}
            nextToggleState={true}
            enabled={enabled}
            icon={<IcShield2Bolt size={6} className="color-weak" />}
            {...rest}
        />
    );
};

export default BreachMonitoringToggle;
