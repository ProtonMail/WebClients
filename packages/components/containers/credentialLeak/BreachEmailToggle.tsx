import { c } from 'ttag';

import { IcBell } from '@proton/icons/icons/IcBell';

import CredentialLeakToggle from './CredentialLeakToggle';

interface Props {
    enabled: boolean;
    loading: boolean;
    onToggle: (newState: boolean) => void;
}

const BreachEmailToggle = ({ enabled, ...rest }: Props) => {
    return (
        <CredentialLeakToggle
            id="breach-email-toggle"
            title={c('Info').t`Enable email notifications`}
            searchParam="dwm-unsubscribe"
            toggleCondition={enabled}
            nextToggleState={false}
            enabled={enabled}
            icon={<IcBell size={6} className="color-weak" />}
            {...rest}
        />
    );
};

export default BreachEmailToggle;
