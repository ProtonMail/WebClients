import { renderHook } from '@testing-library/react';
import { createActor } from 'xstate';

import type { Paths } from '../helper';
import { AuthType } from './auth/interface';
import { useSignInMachine } from './useSignInMachine';

vi.mock('@proton/app-context/useConfig', () => ({
    __esModule: true,
    useConfig: () => ({ APP_NAME: 'proton-account' }),
}));
vi.mock('@proton/app-context/useSilentApi', () => ({
    __esModule: true,
    useSilentApi: () => () => new Promise(() => {}),
}));
vi.mock('../hooks/useGetAccountKTActivation', () => ({ useGetAccountKTActivation: () => vi.fn() }));

const options = {
    productParam: undefined,
    externalRedirect: undefined,
    onPreSubmit: undefined,
    onStartAuth: () => Promise.resolve(),
    onSessionExpired: () => () => {},
    onLogin: vi.fn(),
    paths: {} as Paths,
    ephemeral: false,
};

describe('useSignInMachine', () => {
    it('keeps the machine, and running children call the latest callbacks', () => {
        const firstOnBack = vi.fn();
        const latestOnBack = vi.fn();
        const { result, rerender } = renderHook((onBack: () => void) => useSignInMachine({ ...options, onBack }), {
            initialProps: firstOnBack,
        });
        const machine = result.current;

        // The credentials step starts with the page and lives as long as it
        const actor = createActor(machine, {
            input: {
                username: '',
                authTypeData: { type: AuthType.Auto },
                canNavigateBack: true,
                redirectsSSOToAccount: false,
                externalSSO: undefined,
                showSSONotice: false,
                setupVPN: false,
            },
        }).start();

        rerender(latestOnBack);
        expect(result.current === machine).toBe(true);

        actor.getSnapshot().children.credentials?.send({ type: 'decision.back' });
        expect(firstOnBack).not.toHaveBeenCalled();
        expect(latestOnBack).toHaveBeenCalledTimes(1);
        actor.stop();
    });
});
