import { c } from 'ttag';

import { SettingsIconRow } from '@proton/components/containers/account/SettingsIconRow';
import {
    SettingsSelectRow,
    getSettingsSelectRowLabelId,
} from '@proton/components/containers/account/SettingsSelectRow';
import TimeFormatSelector from '@proton/components/containers/general/TimeFormatSelector';
import { IcClock } from '@proton/icons/icons/IcClock';

export const TimeFormatSection = () => {
    return (
        <SettingsIconRow icon={<IcClock size={6} className="color-weak" />}>
            <SettingsSelectRow
                id="time-format-select"
                label={<SettingsSelectRow.Label>{c('Label').t`Time format`}</SettingsSelectRow.Label>}
                select={
                    <TimeFormatSelector
                        id="time-format-select"
                        aria-labelledby={getSettingsSelectRowLabelId('time-format-select')}
                    />
                }
            />
        </SettingsIconRow>
    );
};
