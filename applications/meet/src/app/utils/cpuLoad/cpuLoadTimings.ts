import type { LoadStepperTimings } from '../loadShedding/loadStepper';

export const CPU_LOAD_TIMINGS: LoadStepperTimings = {
    firstDropAfterMs: 30_000,
    dropAfterMs: 20_000,
    revertAfterMs: 15_000,
};
