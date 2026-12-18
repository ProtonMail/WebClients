import type { KeyboardEvent } from 'react';

import type { CalendarStep } from './viewModels/CalendarViewModel';

/** The keys that move through the days, while the focus is on them. */
export const DAY_KEY_STEPS: Record<string, CalendarStep> = {
    ArrowLeft: 'previousDay',
    ArrowRight: 'nextDay',
    ArrowUp: 'previousWeek',
    ArrowDown: 'nextWeek',
    Home: 'weekStart',
    End: 'weekEnd',
};

/** Page Up / Page Down change the month, and the year with Shift. */
export const getPageStep = (event: KeyboardEvent): CalendarStep | undefined => {
    if (event.key === 'PageUp') {
        return event.shiftKey ? 'previousYear' : 'previousMonth';
    }
    if (event.key === 'PageDown') {
        return event.shiftKey ? 'nextYear' : 'nextMonth';
    }
    return undefined;
};
