import { configureStore } from '@reduxjs/toolkit';
import type { Mocked } from 'vitest';

import type { SshAgentService } from '@proton/pass/lib/ssh-agent/service';
import { getUserAccessSuccess, getUserFeaturesSuccess, setUserAccess } from '@proton/pass/store/actions/creators/user';
import { type HydratedAccessState, rootReducer } from '@proton/pass/store/reducers';
import { PlanType } from '@proton/pass/types/api/pass';

import { registerSshAgentListeners, sshAgentMiddleware } from './ssh-agent.middleware';

const sshAgent: Mocked<SshAgentService> = {
    start: vi.fn(),
    destroy: vi.fn(),
    sync: vi.fn(),
    clear: vi.fn(),
    enabled: true,
};

registerSshAgentListeners(sshAgent);

const createStore = () =>
    configureStore({
        reducer: rootReducer,
        middleware: (getDefault) => getDefault({ serializableCheck: false }).concat(sshAgentMiddleware),
    });

const flush = () => new Promise(process.nextTick);

const accessWithPlan = (Type: PlanType, InternalName?: string) =>
    ({ plan: { Type, InternalName } }) as HydratedAccessState;

describe('SSH agent middleware', () => {
    let store: ReturnType<typeof createStore>;

    const signInWithPlusPlan = () => store.dispatch(getUserAccessSuccess('user-access', accessWithPlan(PlanType.PLUS)));
    const loadFeatureFlagsWhileUnleashIsDown = () =>
        store.dispatch(getUserFeaturesSuccess('user-features', { features: {}, variants: {} }));
    const downgradeToFree = () => store.dispatch(getUserAccessSuccess('user-access', accessWithPlan(PlanType.FREE)));
    const downgradeToFreeThroughUserEvents = () => store.dispatch(setUserAccess(accessWithPlan(PlanType.FREE)));
    const downgradeToPassEssentials = () =>
        store.dispatch(setUserAccess(accessWithPlan(PlanType.BUSINESS, 'passpro2024')));

    beforeEach(() => {
        vi.clearAllMocks();
        store = createStore();
    });

    test('keeps the SSH agent running when feature flags are loaded while Unleash is down', async () => {
        signInWithPlusPlan();
        loadFeatureFlagsWhileUnleashIsDown();
        await flush();

        expect(sshAgent.destroy).not.toHaveBeenCalled();
    });

    test('stops the SSH agent when the plan is downgraded to free', async () => {
        signInWithPlusPlan();
        downgradeToFree();
        await flush();

        expect(sshAgent.destroy).toHaveBeenCalledTimes(1);
    });

    test('stops the SSH agent when the plan is downgraded to free through user events', async () => {
        signInWithPlusPlan();
        downgradeToFreeThroughUserEvents();
        await flush();

        expect(sshAgent.destroy).toHaveBeenCalledTimes(1);
    });

    test('stops the SSH agent when the plan is downgraded to Pass Essentials', async () => {
        signInWithPlusPlan();
        downgradeToPassEssentials();
        await flush();

        expect(sshAgent.destroy).toHaveBeenCalledTimes(1);
    });
});
