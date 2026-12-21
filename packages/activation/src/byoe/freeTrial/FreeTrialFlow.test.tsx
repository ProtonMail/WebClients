import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';

import { EASY_SWITCH_SOURCES } from '../../interface';
import { easySwitchRender } from '../../tests/render';
import { FreeTrialFlow } from './FreeTrialFlow';
import type { FreeTrialHandlers } from './types';

vi.mock('@proton/unleash/useFlag', () => ({
    __esModule: true,
    useFlag: vi.fn(() => true),
}));

const mockVersion = vi.hoisted(() => ({ current: 'card' as 'card' | 'cardless' }));
vi.mock('./useBYOEFreeTrial', () => ({
    useBYOEFreeTrial: () => ({ isFreeTrialAvailable: true, version: mockVersion.current }),
}));

vi.mock('../../components/Modals/GmailSyncModal/useBYOEGoogleSignIn', () => ({
    __esModule: true,
    useBYOEGoogleSignIn: ({ onToken }: any) => ({
        signInWithGoogle: (importEmails: boolean) =>
            onToken({ hasError: false, importEmails, importPeriod: undefined, token: undefined }),
    }),
}));

const connected = {
    status: 'success',
    address: { Email: 'me@gmail.com' },
    importEmails: true,
} as any;

describe('FreeTrialFlow', () => {
    const onConnectedRef = { current: undefined } as {
        current: FreeTrialHandlers | undefined;
    };

    const renderFlow = () =>
        easySwitchRender(
            <FreeTrialFlow
                source={EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS}
                onToken={vi.fn().mockResolvedValue(undefined)}
                onConnectedRef={onConnectedRef}
                open
                onClose={vi.fn()}
            />
        );

    it('should render the import step', () => {
        renderFlow();

        screen.getByTestId('EasySwitch:FreeTrialBYOEModal');
        screen.getByText('Continue with Google');
    });

    it('should submit the connection without an import period', async () => {
        const onToken = vi.fn().mockResolvedValue(undefined);

        easySwitchRender(
            <FreeTrialFlow
                source={EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS}
                onToken={onToken}
                onConnectedRef={onConnectedRef}
                open
                onClose={vi.fn()}
            />
        );

        fireEvent.click(screen.getByLabelText(/Connect only/));
        fireEvent.click(screen.getByText('Continue with Google'));

        await waitFor(() => {
            expect(onToken).toHaveBeenCalledWith({
                hasError: false,
                importEmails: false,
                importPeriod: undefined,
                token: undefined,
            });
        });
    });

    it('should register the handler the connect session calls once the address is connected', () => {
        renderFlow();

        expect(onConnectedRef.current?.onConnected).toBeTypeOf('function');
    });

    it('should take over once connected', async () => {
        const onClose = vi.fn();
        easySwitchRender(
            <FreeTrialFlow
                source={EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS}
                onToken={vi.fn()}
                onConnectedRef={onConnectedRef}
                open
                onClose={onClose}
            />
        );

        await expect(onConnectedRef.current?.onConnected(connected)).resolves.toBe(true);
        expect(onClose).not.toHaveBeenCalled();
    });

    it('should hand "Connect only" back to the regular screens and leave', async () => {
        const onClose = vi.fn();
        easySwitchRender(
            <FreeTrialFlow
                source={EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS}
                onToken={vi.fn()}
                onConnectedRef={onConnectedRef}
                open
                onClose={onClose}
            />
        );

        await expect(onConnectedRef.current?.onConnected({ ...connected, importEmails: false })).resolves.toBe(false);
        // The address is connected, so the host completes its own flow
        expect(onClose).toHaveBeenCalledWith(true);
    });

    it('should unregister its handler when it unmounts', () => {
        const { unmount } = renderFlow();
        unmount();

        expect(onConnectedRef.current).toBeUndefined();
    });

    describe('cardless version', () => {
        const renderCardless = (onClose = vi.fn()) => {
            mockVersion.current = 'cardless';
            easySwitchRender(
                <FreeTrialFlow
                    source={EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS}
                    onToken={vi.fn()}
                    onConnectedRef={onConnectedRef}
                    open
                    onClose={onClose}
                />
            );
            return onClose;
        };

        afterEach(() => {
            mockVersion.current = 'card';
        });

        it('should show the cardless step in place once connected, without any card form', async () => {
            renderCardless();

            await act(async () => {
                await onConnectedRef.current?.onConnected(connected);
            });

            screen.getByTestId('FreeTrialNoCardModal:activate');
            screen.getByText('Nothing to cancel. Upgrade anytime.');
            expect(screen.queryByTestId('FreeTrialCardModal:activate')).toBeNull();
        });

        it('should keep the address connected and leave when the user says not now', async () => {
            const onClose = renderCardless();

            await act(async () => {
                await onConnectedRef.current?.onConnected(connected);
            });
            fireEvent.click(screen.getByTestId('FreeTrialNoCardModal:notNow'));

            expect(onClose).toHaveBeenCalledWith(true);
        });
    });
});
