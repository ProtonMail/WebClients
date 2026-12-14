import { useRef } from 'react';

import { c } from 'ttag';

import Toggle from '@proton/components/components/toggle/Toggle';
import { SettingsToggleRow } from '@proton/components/containers/account/SettingsToggleRow';
import { EnforcedByOrganization } from '@proton/components/containers/organization/EnforcedByOrganization';
import useSearchParamsEffect from '@proton/components/hooks/useSearchParamsEffect';

interface Props {
    checked: boolean;
    isInherited: boolean;
    loading: boolean;
    onChange: (checked: boolean) => void;
}

const SentinelEmailNotificationsToggle = ({ checked, isInherited, loading, onChange }: Props) => {
    const sentinelNotificationsToggleRef = useRef<HTMLInputElement | null>(null);

    const onChangeRef = useRef(onChange);
    onChangeRef.current = onChange;

    useSearchParamsEffect((params) => {
        const unsubscribeParam = 'sentinel-unsubscribe';
        const unsubscribe = params.get(unsubscribeParam) === 'true';
        params.delete(unsubscribeParam);

        if (unsubscribe) {
            onChangeRef.current(false);
        }

        return params;
    }, []);

    const toggle = (
        <EnforcedByOrganization enforced={isInherited}>
            <Toggle
                ref={sentinelNotificationsToggleRef}
                id="high-security-notifications-toggle"
                disabled={isInherited}
                loading={loading}
                checked={checked}
                onChange={({ target }) => onChange(target.checked)}
            />
        </EnforcedByOrganization>
    );

    return (
        <SettingsToggleRow
            id="high-security-notifications-toggle"
            label={<SettingsToggleRow.Label>{c('Info').t`Enable email notifications`}</SettingsToggleRow.Label>}
            toggle={toggle}
        />
    );
};

export default SentinelEmailNotificationsToggle;
