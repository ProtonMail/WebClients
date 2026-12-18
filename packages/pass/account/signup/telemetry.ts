import type { TelemetryAccountSignupEvents } from '@proton/shared/lib/api/telemetry';
import { TelemetryMeasurementGroups } from '@proton/shared/lib/api/telemetry';
import { sendTelemetryReport } from '@proton/shared/lib/helpers/metrics';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import noop from '@proton/utils/noop';

import { Clients } from '../../constants';

export type TelemetryExtensionPlatform = 'ios' | 'ff' | 'android' | 'chrome' | 'safari' | 'edge' | 'brave' | 'unknown';

export type TelemetryGetExtension = `get_${TelemetryExtensionPlatform}`;
export type TelemetryDownloadExtension = `download_${TelemetryExtensionPlatform}`;

export const getTelemetryClientType = (clientType: 'safari' | Clients) => {
    if (clientType === 'safari') {
        return 'safari';
    }
    if (clientType === Clients.iOS) {
        return 'ios';
    }
    if (clientType === Clients.Android) {
        return 'android';
    }
    if (clientType === Clients.Chrome) {
        return 'chrome';
    }
    if (clientType === Clients.Brave) {
        return 'brave';
    }
    if (clientType === Clients.Firefox) {
        return 'ff';
    }
    return 'unknown';
};

type OnboardingVariant = 'old' | 'new';

type SignupFlow = 'pass_ctx_signup' | 'pass_signup_v2';

const DEFAULT_SIGNUP_FLOW: SignupFlow = 'pass_ctx_signup';

export const getSignupFlow = (value: string | null): SignupFlow =>
    value === 'pass_signup_v2' ? value : DEFAULT_SIGNUP_FLOW;

type PassSignupCtxTelemetryData = { flow: SignupFlow } & (
    | {
          event: TelemetryAccountSignupEvents.onboardFinish;
          dimensions: {
              onboarding: OnboardingVariant;
          };
      }
    | {
          event: TelemetryAccountSignupEvents.interactDownload;
          dimensions: {
              click: TelemetryDownloadExtension;
              onboarding: OnboardingVariant;
          };
      }
);

export const measureSignupCtx = async (api: Api, { flow, ...data }: PassSignupCtxTelemetryData) => {
    return sendTelemetryReport({
        api,
        measurementGroup: TelemetryMeasurementGroups.accountSignup,
        event: data.event,
        dimensions: { flow, ...('dimensions' in data ? data.dimensions : {}) },
        delay: false,
    }).catch(noop);
};
