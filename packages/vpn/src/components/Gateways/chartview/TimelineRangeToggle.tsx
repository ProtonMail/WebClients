import { Tabs } from '@proton/components/components/tabs/Tabs';

import { TIMELINE_RANGES, TIMELINE_RANGE_CONFIG, type TimelineRange } from './timelineRange';

interface Props {
    value: TimelineRange;
    onChange: (range: TimelineRange) => void;
}

export const TimelineRangeToggle = ({ value, onChange }: Props) => (
    <Tabs
        className="shrink-0"
        variant="modern"
        contained
        value={TIMELINE_RANGES.indexOf(value)}
        onChange={(index) => onChange(TIMELINE_RANGES[index])}
        tabs={TIMELINE_RANGES.map((range) => ({ title: TIMELINE_RANGE_CONFIG[range].getToggleLabel() }))}
    />
);
