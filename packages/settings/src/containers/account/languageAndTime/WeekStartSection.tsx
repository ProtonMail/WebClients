import { c } from 'ttag';

import { SettingsIconRow } from '@proton/components/containers/account/SettingsIconRow';
import {
    SettingsSelectRow,
    getSettingsSelectRowLabelId,
} from '@proton/components/containers/account/SettingsSelectRow';
import WeekStartSelector from '@proton/components/containers/general/WeekStartSelector';
import { IcCalendarGrid } from '@proton/icons/icons/IcCalendarGrid';

export const WeekStartSection = () => {
    return (
        <SettingsIconRow icon={<IcCalendarGrid size={6} className="color-weak" />}>
            <SettingsSelectRow
                // WeekStartSelector owns this id on its own select
                id="week-start-select"
                label={<SettingsSelectRow.Label>{c('Label').t`Week start`}</SettingsSelectRow.Label>}
                select={<WeekStartSelector aria-labelledby={getSettingsSelectRowLabelId('week-start-select')} />}
            />
        </SettingsIconRow>
    );
};
