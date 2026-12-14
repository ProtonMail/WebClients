import { useRef } from 'react';

import Toggle from '@proton/components/components/toggle/Toggle';
import SettingsLayout from '@proton/components/containers/account/SettingsLayout';
import SettingsLayoutLeft from '@proton/components/containers/account/SettingsLayoutLeft';
import SettingsLayoutRight from '@proton/components/containers/account/SettingsLayoutRight';
import { SettingsToggleRow } from '@proton/components/containers/account/SettingsToggleRow';
import { getEnableString } from '@proton/components/containers/credentialLeak/helpers';
import { EnforcedByOrganization } from '@proton/components/containers/organization/EnforcedByOrganization';
import useSearchParamsEffect from '@proton/components/hooks/useSearchParamsEffect';
import { PROTON_SENTINEL_NAME } from '@proton/shared/lib/constants';

interface Props {
    checked: boolean;
    isInherited: boolean;
    loading: boolean;
    onChange: (checked: boolean) => void;
    /**
     * `row` (default): label on the left, toggle on the far right, as in the Sentinel card.
     * `columns`: label column, then the toggle, like the other rows of the organization settings and Console
     * (SettingsLayout).
     */
    layout?: 'row' | 'columns';
}

const SentinelToggle = ({ checked, isInherited, loading, onChange, layout = 'row' }: Props) => {
    const sentinelToggleRef = useRef<HTMLInputElement | null>(null);

    const checkedRef = useRef(checked);
    checkedRef.current = checked;

    useSearchParamsEffect((params) => {
        if (!sentinelToggleRef.current) {
            return;
        }

        const enableSentinelParam = params.get('enable-sentinel');
        params.delete('enable-sentinel');
        if (!enableSentinelParam) {
            return params;
        }

        if (checkedRef.current) {
            return params;
        }

        sentinelToggleRef.current.click();

        return params;
    }, []);

    // `?enable-sentinel` links and the e2e tests rely on its ref and id
    const toggle = (
        <EnforcedByOrganization enforced={isInherited}>
            <Toggle
                ref={sentinelToggleRef}
                id="high-security-toggle"
                disabled={isInherited}
                loading={loading}
                checked={checked}
                onChange={({ target }) => onChange(target.checked)}
            />
        </EnforcedByOrganization>
    );

    if (layout === 'columns') {
        return (
            <SettingsLayout>
                <SettingsLayoutLeft>
                    <label htmlFor="high-security-toggle" className="text-semibold">
                        {getEnableString(PROTON_SENTINEL_NAME)}
                    </label>
                </SettingsLayoutLeft>
                <SettingsLayoutRight isToggleContainer>{toggle}</SettingsLayoutRight>
            </SettingsLayout>
        );
    }

    return (
        <SettingsToggleRow
            id="high-security-toggle"
            label={<SettingsToggleRow.Label>{getEnableString(PROTON_SENTINEL_NAME)}</SettingsToggleRow.Label>}
            toggle={toggle}
        />
    );
};

export default SentinelToggle;
