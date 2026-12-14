import { addMonths } from 'date-fns';

import { BYOE_FREE_TRIAL_MONTHS } from './constants';
import type { ActivateFreeTrial } from './types';

const SIMULATED_DURATION_MS = 1500;

/**
 * The checkout call that starts the trial is not defined yet (it comes with the trial backend, DAWG-173, and the
 * activation logic, DAWG-196). Until then the activation is simulated: it waits, charges nothing, creates nothing
 * and answers with the end date the trial would have. Never enable the `BYOEFreeTrial` flag with it.
 */
export const activateFreeTrial: ActivateFreeTrial = async () => {
    await new Promise((resolve) => setTimeout(resolve, SIMULATED_DURATION_MS));
    return { trialEndDate: addMonths(new Date(), BYOE_FREE_TRIAL_MONTHS) };
};
