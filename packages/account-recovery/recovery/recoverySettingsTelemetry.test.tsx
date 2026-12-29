import type { PropsWithChildren } from 'react';
import { MemoryRouter } from 'react-router-dom';

import { renderHook, waitFor } from '@testing-library/react';

import type { HasLockedData } from '@proton/account/inactiveKeys/actions';
import { TelemetryMeasurementGroups, TelemetryRecoverySettingsEvents } from '@proton/shared/lib/api/telemetry';
import { APPS } from '@proton/shared/lib/constants';
import { sendTelemetryReport, setMetricsEnabled, telemetryReportsBatchQueue } from '@proton/shared/lib/helpers/metrics';
import { wait } from '@proton/shared/lib/helpers/promise';

import {
    RecoverySettingsTelemetryVariantProvider,
    useRecoveryEventTelemetry,
    useRecoverySettingsTelemetry,
} from './recoverySettingsTelemetry';

const mockApi = vi.fn();
const mockLoadRecoveryState = vi.hoisted(() => vi.fn());
const mockCheckHasLockedData = vi.fn<() => Promise<HasLockedData>>();

vi.mock('@proton/app-context/useApi', () => ({ useApi: () => mockApi }));
vi.mock('@proton/app-context/useConfig', () => ({ useConfig: () => ({ APP_NAME: APPS.PROTONACCOUNT }) }));
vi.mock('@proton/redux-shared-store/sharedProvider', () => ({
    useDispatch: () => (action: () => unknown) => action(),
    useStore: () => ({ getState: vi.fn() }),
}));
vi.mock('@proton/account/inactiveKeys/actions', () => ({ checkHasLockedDataThunk: () => mockCheckHasLockedData }));
vi.mock('@proton/account/safetyReview/recoveryState/useRecoveryState', () => ({
    useLoadRecoveryState: mockLoadRecoveryState,
}));

const wrapper = ({ children }: PropsWithChildren) => (
    <MemoryRouter initialEntries={['/u/0/vpn/recovery']}>
        <RecoverySettingsTelemetryVariantProvider value="B">{children}</RecoverySettingsTelemetryVariantProvider>
    </MemoryRouter>
);

describe('recovery settings telemetry delivery', () => {
    beforeEach(() => {
        mockApi.mockReset().mockResolvedValue(undefined);
        mockLoadRecoveryState.mockClear();
        mockCheckHasLockedData.mockReset().mockResolvedValue('yes');
        setMetricsEnabled(true);
    });

    afterEach(() => {
        telemetryReportsBatchQueue.clear();
        setMetricsEnabled(false);
    });

    const getSentEvent = (event: TelemetryRecoverySettingsEvents, dimensions: object) =>
        expect.objectContaining({
            data: {
                EventInfo: [expect.objectContaining({ Event: event, Dimensions: expect.objectContaining(dimensions) })],
            },
        });

    it('sends a recovery event and its dimensions immediately in one request, without loading recovery state', () => {
        const { result } = renderHook(useRecoveryEventTelemetry, { wrapper });

        result.current.sendRecoveryEvent(TelemetryRecoverySettingsEvents.recovery_overview_loaded, {
            locked_data: 'yes',
        });

        expect(mockLoadRecoveryState).not.toHaveBeenCalled();
        expect(mockApi).toHaveBeenCalledExactlyOnceWith(
            expect.objectContaining({
                url: 'data/v1/stats/multiple',
                data: {
                    EventInfo: [
                        {
                            MeasurementGroup: TelemetryMeasurementGroups.accountRecoverySettings,
                            Event: TelemetryRecoverySettingsEvents.recovery_overview_loaded,
                            Values: {},
                            Dimensions: {
                                variant: 'B',
                                app_name: APPS.PROTONVPN_SETTINGS,
                                host_app: APPS.PROTONACCOUNT,
                                score_banner_variant: 'B2',
                                locked_data: 'yes',
                            },
                        },
                    ],
                },
            })
        );
    });

    it('sends each event once until the component is unmounted', () => {
        const { result, rerender, unmount } = renderHook(useRecoveryEventTelemetry, { wrapper });

        result.current.sendRecoveryEventOnce(TelemetryRecoverySettingsEvents.dismissal_canceled);
        rerender();
        result.current.sendRecoveryEventOnce(TelemetryRecoverySettingsEvents.dismissal_canceled);
        expect(mockApi).toHaveBeenCalledTimes(1);

        result.current.sendRecoveryEventOnce(TelemetryRecoverySettingsEvents.dismissal_confirmed);
        expect(mockApi).toHaveBeenCalledTimes(2);

        unmount();
        const { result: nextResult } = renderHook(useRecoveryEventTelemetry, { wrapper });
        nextResult.current.sendRecoveryEventOnce(TelemetryRecoverySettingsEvents.dismissal_canceled);
        expect(mockApi).toHaveBeenCalledTimes(3);
    });

    it.each(['yes', 'no', 'unknown'] as const)(
        'reports a recovery with its source and whether data is still locked (%s)',
        async (status) => {
            mockCheckHasLockedData.mockResolvedValue(status);
            const { result } = renderHook(useRecoveryEventTelemetry, { wrapper });

            result.current.sendFileRecoverySucceeded('banner');

            await waitFor(() =>
                expect(mockApi).toHaveBeenCalledExactlyOnceWith(
                    getSentEvent(TelemetryRecoverySettingsEvents.data_recovery_succeeded, {
                        source: 'banner',
                        remaining_inactive_keys: status,
                    })
                )
            );
        }
    );

    it('reports a recovery method created while data is locked', async () => {
        const { result } = renderHook(useRecoverySettingsTelemetry, { wrapper });

        result.current.sendRecoveryMethodCreatedIfDataLocked('recovery_phrase');

        await waitFor(() =>
            expect(mockApi).toHaveBeenCalledExactlyOnceWith(
                getSentEvent(TelemetryRecoverySettingsEvents.recovery_method_created_while_locked, {
                    setting: 'recovery_phrase',
                })
            )
        );
    });

    it.each(['no', 'unknown'] as const)(
        'skips the recovery method event when the locked data status is %s',
        async (status) => {
            mockCheckHasLockedData.mockResolvedValue(status);
            const { result } = renderHook(useRecoverySettingsTelemetry, { wrapper });

            result.current.sendRecoveryMethodCreatedIfDataLocked('recovery_phrase');
            await wait(0);

            expect(mockCheckHasLockedData).toHaveBeenCalledTimes(1);
            expect(mockApi).not.toHaveBeenCalled();
        }
    );

    it('sends nothing and does not decrypt keys when metrics are disabled', async () => {
        setMetricsEnabled(false);
        const { result } = renderHook(useRecoveryEventTelemetry, { wrapper });

        result.current.sendRecoveryEvent(TelemetryRecoverySettingsEvents.locked_data_banner_shown);
        result.current.sendFileRecoverySucceeded('banner');
        result.current.sendRecoveryMethodCreatedIfDataLocked('recovery_phrase');
        await wait(0);

        expect(mockApi).not.toHaveBeenCalled();
        expect(mockCheckHasLockedData).not.toHaveBeenCalled();
    });

    it('leaves the shared queue alone when metrics are disabled', async () => {
        await sendTelemetryReport({
            api: mockApi,
            delay: false,
            measurementGroup: TelemetryMeasurementGroups.accountRecoverySettings,
            event: TelemetryRecoverySettingsEvents.locked_data_banner_shown,
        });
        setMetricsEnabled(false);
        const { result } = renderHook(useRecoveryEventTelemetry, { wrapper });

        result.current.sendRecoveryEvent(TelemetryRecoverySettingsEvents.locked_data_banner_shown);

        expect(mockApi).not.toHaveBeenCalled();
    });
});
