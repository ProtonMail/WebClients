import type { ActivateFreeTrial } from './types';

const SIMULATED_DURATION_MS = 1500;

/**
 * The checkout call that starts the trial is not defined yet (it comes with the trial backend, DAWG-173, and the
 * activation logic, DAWG-196). Until then the activation is simulated: it waits, charges nothing and creates nothing.
 * Never enable the `BYOEFreeTrial` flag with it.
 */
export const activateFreeTrial: ActivateFreeTrial = async () => {
    await new Promise((resolve) => setTimeout(resolve, SIMULATED_DURATION_MS));
};
