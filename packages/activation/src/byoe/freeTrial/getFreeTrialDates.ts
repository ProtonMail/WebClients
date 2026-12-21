import { addDays, subDays } from 'date-fns';

import { BYOE_FREE_TRIAL_DAYS } from './constants';

/** Days before the end of the trial when the user is reminded. */
const BYOE_FREE_TRIAL_REMINDER_DAYS = 7;

/** The dates of a trial that starts on `start`: the reminder, and the day the account goes back to Free. */
export const getFreeTrialDates = (start: Date) => {
    const trialEndDate = addDays(start, BYOE_FREE_TRIAL_DAYS);
    return {
        reminderDate: subDays(trialEndDate, BYOE_FREE_TRIAL_REMINDER_DAYS),
        trialEndDate,
    };
};
