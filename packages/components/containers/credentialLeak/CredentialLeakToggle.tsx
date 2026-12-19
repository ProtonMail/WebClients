import type { ReactNode } from 'react';

import { Toggle } from '@proton/atoms/Toggle/Toggle';

import useSearchParamsEffect from '../../hooks/useSearchParamsEffect';
import { SettingsIconRow } from '../account/SettingsIconRow';
import { SettingsToggleRow } from '../account/SettingsToggleRow';

interface Props {
    enabled: boolean;
    loading: boolean;
    onToggle: (newState: boolean) => void;
    id: string;
    searchParam: string;
    toggleCondition: boolean;
    nextToggleState: boolean;
    title: string;
    icon: ReactNode;
}

const CredentialLeakToggle = ({
    enabled,
    loading,
    onToggle,
    id,
    searchParam,
    nextToggleState,
    title,
    toggleCondition,
    icon,
}: Props) => {
    useSearchParamsEffect(
        (params) => {
            const subscribeParams = params.get(searchParam);
            params.delete(searchParam);

            if (!subscribeParams) {
                return params;
            }

            if (toggleCondition) {
                onToggle(nextToggleState);
                return params;
            }

            return params;
        },
        [toggleCondition, searchParam, toggleCondition, nextToggleState]
    );

    const toggle = (
        <Toggle
            id={id}
            disabled={false}
            checked={enabled}
            loading={loading}
            onChange={({ target }) => {
                void onToggle(target.checked);
            }}
        />
    );

    return (
        <SettingsIconRow icon={icon}>
            <SettingsToggleRow
                id={id}
                label={<SettingsToggleRow.Label>{title}</SettingsToggleRow.Label>}
                toggle={toggle}
            />
        </SettingsIconRow>
    );
};

export default CredentialLeakToggle;
