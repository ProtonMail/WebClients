export type LoadLevel = 'critical' | 'serious' | 'relieved';

export interface LoadStepperState {
    dropCount: number;
    streak: { level: Exclude<LoadLevel, 'serious'>; elapsedMs: number } | null;
    countedUntil: number;
    pausedAt: number | null;
}

export interface LoadStepperTimings {
    firstDropAfterMs: number;
    dropAfterMs: number;
    revertAfterMs: number;
}

export const createLoadStepperState = (now: number, dropCount = 0): LoadStepperState => ({
    dropCount,
    streak: null,
    countedUntil: now,
    pausedAt: null,
});

export const pauseLoadStepper = (state: LoadStepperState, now: number): LoadStepperState => ({
    ...state,
    countedUntil: state.countedUntil + now - (state.pausedAt ?? now),
    pausedAt: now,
});

export const stepLoad = (
    state: LoadStepperState,
    { level, now, maxDrops, timings }: { level: LoadLevel; now: number; maxDrops: number; timings: LoadStepperTimings }
): LoadStepperState => {
    if (level === 'serious') {
        return { ...state, streak: null, countedUntil: now, pausedAt: null };
    }

    const elapsedMs = state.streak?.level === level ? state.streak.elapsedMs + now - state.countedUntil : 0;
    const isCritical = level === 'critical';
    const shouldChange = isCritical
        ? state.dropCount < maxDrops &&
          elapsedMs >= (state.dropCount === 0 ? timings.firstDropAfterMs : timings.dropAfterMs)
        : state.dropCount > 0 && elapsedMs >= timings.revertAfterMs;

    return {
        dropCount: shouldChange ? state.dropCount + (isCritical ? 1 : -1) : state.dropCount,
        streak: { level, elapsedMs: shouldChange ? 0 : elapsedMs },
        countedUntil: now,
        pausedAt: null,
    };
};
