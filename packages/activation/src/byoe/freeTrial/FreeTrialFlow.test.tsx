import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';

import { EASY_SWITCH_SOURCES, TIME_PERIOD } from '../../interface';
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
        signInWithGoogle: (importEmails: boolean, importPeriod?: TIME_PERIOD) =>
            onToken({ hasError: false, importEmails, importPeriod, token: undefined }),
    }),
}));

const activateTrial = vi.hoisted(() => vi.fn());

vi.mock('./useActivateFreeTrial', () => ({
    useActivateFreeTrial: () => activateTrial,
}));

vi.mock('./useFreeTrialPlan', () => ({
    useFreeTrialPlan: () => ({ currency: 'EUR', todayPrice: '€0', monthlyPrice: '€4.99' }),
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

    it.each([
        { mode: 'Connect and import', expectedPeriod: TIME_PERIOD.LAST_3_MONTHS },
        { mode: 'Connect only', expectedPeriod: undefined },
    ])('should forward the import period for $mode', async ({ mode, expectedPeriod }) => {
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

        fireEvent.click(screen.getByLabelText('Import interval'));
        fireEvent.click(screen.getByText('Last 3 months only'));
        fireEvent.click(screen.getByLabelText(new RegExp(mode)));
        fireEvent.click(screen.getByText('Continue with Google'));

        await waitFor(() => {
            expect(onToken).toHaveBeenCalledWith({
                hasError: false,
                importEmails: mode === 'Connect and import',
                importPeriod: expectedPeriod,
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

        beforeEach(() => {
            vi.useFakeTimers({ toFake: ['Date'] });
            vi.setSystemTime(new Date(2026, 11, 10));
            activateTrial.mockReset();
        });

        afterEach(() => {
            vi.useRealTimers();
            mockVersion.current = 'card';
        });

        it('should show the cardless step in place once connected, without any card form', async () => {
            renderCardless();

            await act(async () => {
                await onConnectedRef.current?.onConnected(connected);
            });

            screen.getByTestId('FreeTrialNoCardModal:activate');
            screen.getByText('30 days of Mail Plus, free. €0 today.');
            screen.getByText('Jan 2, 2027');
            screen.getByText('Jan 9, 2027');
            screen.getByText('Nothing to cancel. Upgrade anytime.');
            expect(screen.queryByTestId('FreeTrialCardModal:activate')).toBeNull();
        });

        it('shows success without a renewal price when the cardless trial starts', async () => {
            activateTrial.mockResolvedValue({ trialEndDate: new Date(2027, 0, 9) });
            renderCardless();

            await act(async () => {
                await onConnectedRef.current?.onConnected(connected);
            });
            fireEvent.click(screen.getByTestId('FreeTrialNoCardModal:activate'));

            await screen.findByTestId('EasySwitch:FreeTrialSuccessModal');
            expect(activateTrial).toHaveBeenCalledExactlyOnceWith({ currency: 'EUR' });
            screen.getByText('Free until Jan 9, 2027');
            expect(screen.queryByText(/Cancel anytime/)).toBeNull();
        });

        it('keeps the cardless step open when activation fails', async () => {
            activateTrial.mockRejectedValue(new Error('nope'));
            renderCardless();

            await act(async () => {
                await onConnectedRef.current?.onConnected(connected);
            });
            fireEvent.click(screen.getByTestId('FreeTrialNoCardModal:activate'));

            await screen.findByText("We couldn't start your free trial. Please try again.");
            expect(screen.queryByTestId('EasySwitch:FreeTrialSuccessModal')).toBeNull();
        });

        it('should keep the address connected and leave when the user says not now', async () => {
            const onClose = renderCardless();

            await act(async () => {
                await onConnectedRef.current?.onConnected(connected);
            });
            fireEvent.click(screen.getByTestId('FreeTrialNoCardModal:notNow'));

            expect(activateTrial).not.toHaveBeenCalled();
            expect(onClose).toHaveBeenCalledWith(true);
        });
    });
});
