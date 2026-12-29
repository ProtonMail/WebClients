import { createContext, useContext, useRef } from 'react';
import { useLocation } from 'react-router-dom';

import { checkHasLockedDataThunk } from '@proton/account/inactiveKeys/actions';
import { selectRecoveryState } from '@proton/account/safetyReview/recoveryState/recoveryState';
import { useLoadRecoveryState } from '@proton/account/safetyReview/recoveryState/useRecoveryState';
import { useApi } from '@proton/app-context/useApi';
import { useConfig } from '@proton/app-context/useConfig';
import { useDispatch, useStore } from '@proton/redux-shared-store/sharedProvider';
import type { TelemetryReport } from '@proton/shared/lib/api/telemetry';
import { TelemetryMeasurementGroups, TelemetryRecoverySettingsEvents } from '@proton/shared/lib/api/telemetry';
import { getAppFromPathnameSafe } from '@proton/shared/lib/apps/slugHelper';
import { getMetricsEnabled, sendTelemetryReport } from '@proton/shared/lib/helpers/metrics';

import type { ReactivateKeysEntryPoint } from './reactivateKeys/interface';

type RecoverySettingsTelemetryVariant = 'A' | 'B';

const RecoverySettingsTelemetryVariantContext = createContext<RecoverySettingsTelemetryVariant>('A');

/** Set `value` to `B` for the account recovery settings redesign; defaults to `A` when omitted. */
export const RecoverySettingsTelemetryVariantProvider = RecoverySettingsTelemetryVariantContext.Provider;

/** Sends recovery events that don't need the recovery state, so it doesn't load it. */
export const useRecoveryEventTelemetry = () => {
    const api = useApi();
    const dispatch = useDispatch();
    const variant = useContext(RecoverySettingsTelemetryVariantContext);
    const { APP_NAME } = useConfig();
    const location = useLocation();
    // `app_name` is the product whose settings are being viewed, `host_app` is the web app serving them. Account
    // hosts every product behind a slug (/u/0/vpn/recovery), so the product comes from the path there. Standalone
    // settings apps and generic account settings have no slug, so both dimensions are the app itself.
    const appName = getAppFromPathnameSafe(location.pathname) ?? APP_NAME;

    const sendRecoveryEvent = (event: TelemetryRecoverySettingsEvents, dimensions?: TelemetryReport['dimensions']) => {
        void sendTelemetryReport({
            api,
            measurementGroup: TelemetryMeasurementGroups.accountRecoverySettings,
            delay: false,
            flushImmediately: true,
            event,
            dimensions: {
                ...dimensions,
                variant,
                app_name: appName,
                host_app: APP_NAME,
                ...(variant === 'B' && { score_banner_variant: 'B2' }),
            },
        });
    };

    const sentEventsRef = useRef(new Set<TelemetryRecoverySettingsEvents>());
    /** Sends the event at most once for as long as the component using this hook stays mounted. */
    const sendRecoveryEventOnce = (event: TelemetryRecoverySettingsEvents) => {
        if (!sentEventsRef.current.has(event)) {
            sentEventsRef.current.add(event);
            sendRecoveryEvent(event);
        }
    };

    // The two events below decrypt every key to know if data is locked, so skip that work when telemetry is off.
    const sendFileRecoverySucceeded = (entryPoint: ReactivateKeysEntryPoint) => {
        if (!getMetricsEnabled()) {
            return;
        }
        // Some keys were just recovered, so this says if others are still locked.
        void dispatch(checkHasLockedDataThunk()).then((stillHasLockedData) => {
            sendRecoveryEvent(TelemetryRecoverySettingsEvents.data_recovery_succeeded, {
                source: entryPoint,
                remaining_inactive_keys: stillHasLockedData,
            });
        });
    };

    const sendRecoveryMethodCreatedIfDataLocked = (
        setting: 'recovery_phrase' | 'device_recovery' | 'recovery_file_download' | 'recovery_contacts'
    ) => {
        if (!getMetricsEnabled()) {
            return;
        }
        // Setting up a recovery method doesn't unlock data, so this also says if it was locked before the setup.
        void dispatch(checkHasLockedDataThunk()).then((hasLockedData) => {
            if (hasLockedData === 'yes') {
                sendRecoveryEvent(TelemetryRecoverySettingsEvents.recovery_method_created_while_locked, { setting });
            }
        });
    };

    return {
        sendRecoveryEvent,
        sendRecoveryEventOnce,
        sendFileRecoverySucceeded,
        sendRecoveryMethodCreatedIfDataLocked,
    };
};

export const useRecoverySettingsTelemetry = () => {
    const { sendRecoveryEvent, sendRecoveryMethodCreatedIfDataLocked } = useRecoveryEventTelemetry();
    const store = useStore();
    useLoadRecoveryState();

    const getCurrentRecoveryTelemetryDimensions = () => {
        const { recoveryScore, cohort } = selectRecoveryState(store.getState());
        return { cohort, score: String(recoveryScore.score) };
    };

    const sendRecoveryPageLoad = () => {
        sendRecoveryEvent(TelemetryRecoverySettingsEvents.page_load, getCurrentRecoveryTelemetryDimensions());
    };

    const sendAccountSafetyReviewClick = () => {
        sendRecoveryEvent(
            TelemetryRecoverySettingsEvents.account_safety_review_click,
            getCurrentRecoveryTelemetryDimensions()
        );
    };

    const sendRecoverySettingEnabled = ({
        setting,
    }: {
        setting:
            | 'qr_code_sign_in'
            | 'session_recovery'
            | 'recovery_file_download'
            | 'recovery_phrase'
            | 'device_recovery'
            | 'recovery_by_email'
            | 'recovery_by_phone'
            | 'emergency_contacts'
            | 'recovery_contacts';
    }) => {
        sendRecoveryEvent(TelemetryRecoverySettingsEvents.setting_enabled, {
            setting,
            ...getCurrentRecoveryTelemetryDimensions(),
        });
    };

    return {
        sendRecoveryPageLoad,
        sendAccountSafetyReviewClick,
        sendRecoverySettingEnabled,
        sendRecoveryMethodCreatedIfDataLocked,
    };
};
