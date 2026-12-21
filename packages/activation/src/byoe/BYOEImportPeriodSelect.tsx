import { c } from 'ttag';

import { DropdownSizeUnit } from '@proton/components/components/dropdown/utils';
import Option from '@proton/components/components/option/Option';
import SelectTwo from '@proton/components/components/selectTwo/SelectTwo';

import { getTimeUnitLabels } from '../constants';
import { TIME_PERIOD } from '../interface';

interface Props {
    value: TIME_PERIOD;
    onChange: (period: TIME_PERIOD) => void;
    disabled?: boolean;
    compact?: boolean;
    className?: string;
    'data-testid': string;
}

export const BYOEImportPeriodSelect = ({
    value,
    onChange,
    disabled,
    compact = false,
    className,
    'data-testid': testId,
}: Props) => {
    const timeUnitLabels = getTimeUnitLabels();

    return (
        <SelectTwo<TIME_PERIOD>
            value={value}
            onChange={({ value }) => onChange(value)}
            disabled={disabled}
            className={className}
            unstyled={compact}
            fullWidth={!compact}
            size={compact ? { width: DropdownSizeUnit.Dynamic, maxWidth: DropdownSizeUnit.Viewport } : undefined}
            aria-label={c('Label').t`Import interval`}
            data-testid={testId}
        >
            {Object.values(TIME_PERIOD).map((period) => (
                <Option key={period} value={period} title={timeUnitLabels[period]}>
                    {timeUnitLabels[period]}
                </Option>
            ))}
        </SelectTwo>
    );
};
