import { z } from 'zod';

import type { Environment } from '@proton/shared/lib/interfaces/Environment';
import type { ThemeSettingPayload } from '@proton/shared/lib/interfaces/UserSettings';
import type { DesktopInboxHeartbeatMetricPayload } from '@proton/shared/lib/metrics/desktopInboxHeartbeat';

import { type DailyStatsStored, zDailyStatsReport } from './DailyStats';
import { type DefaultProtocol, zDefaultProtocol } from './DefaultProtocol';
import type { AppVersion, DesktopVersion } from './DesktopVersion';
import type { ProtocolSource } from './externalProtocols';
import type { SerializedUrlRule } from './urls/builder';

const changeViewTarget = z.enum(['mail', 'calendar', 'account']);

export const electronNotificationSchema = z
    .object({
        title: z.string().max(256),
        body: z.string().transform((s) => s.slice(0, 1024)),
        app: changeViewTarget,
        elementID: z.string().max(256).optional(),
        messageID: z.string().max(256).optional(),
        labelID: z.string().max(256).optional(),
    })
    .strict();

export type ElectronNotification = z.infer<typeof electronNotificationSchema>;
export type CHANGE_VIEW_TARGET = z.infer<typeof changeViewTarget>;

export type ESUserChoice = boolean | null;

// This type must be updated in the Electron application as well
export type IPCInboxDesktopFeature =
    | 'ThemeSelection'
    | 'InAppPayments'
    | 'EarlyAccess'
    | 'MultiAccount'
    | 'LatestVersionCheck'
    | 'InstallSource'
    | 'MailtoTelemetry'
    | 'MailtoUpdate'
    | 'ESUserChoice'
    | 'FullTheme'
    | 'StoreVersion'
    | 'HeartbeatMetrics'
    | 'StatsTelemetry'
    | 'RestrictedThemeSelection'
    | 'ClearAppModal'
    | 'SnapSupport'
    | 'BugReportLogAttachments'
    | 'BugReportProfilerAttachments'
    /**
     * @deprecated on Desktop clients running Electron 41+
     */
    | 'PrintDialog'
    | 'UserLogoutV2'
    | 'MailtoBannerPermanentDismiss'
    | 'OAuthPopupV2'
    | 'SwitchViewShortcuts'
    | 'SetAllowedProtocols'
    | 'RegisterUrlRedirectRules'
    | 'AuthStatusCheck'
    | 'AppInFocusTelemetry';
export type IPCInboxGetInfoMessage =
    | { type: 'theme'; result: ThemeSettingPayload }
    | { type: 'latestVersion'; result: DesktopVersion | null }
    | { type: 'isSnap'; result: boolean | null }
    | { type: 'snapRevision'; result: string }
    | { type: 'installSource'; result: string | null }
    | { type: 'defaultMailto'; result: DefaultProtocol }
    | { type: 'defaultMailtoBannerDismissed'; result: boolean }
    | { type: 'colorScheme'; result: number }
    | { type: 'getAllAppVersions'; result: string }
    | { type: 'dailyStats'; result: DailyStatsStored };
export type IPCInboxGetUserInfoMessage = { type: 'esUserChoice'; result: ESUserChoice };
export type IPCInboxClientUpdateMessage =
    | { type: 'updateNotification'; payload: number }
    | { type: 'userLogin'; payload?: undefined }
    | { type: 'userLogout'; payload?: undefined } // Deprecated by `userLogoutV2`; older desktop clients still rely on the message.
    | { type: 'clearAppData'; payload?: undefined }
    | { type: 'oauthPopupOpened'; payload: 'oauthPopupStarted' | 'oauthPopupFinished' } // Deprecated by `oauthPopupOpenedV2`; older desktop clients still rely on the message.
    | {
          type: 'oauthPopupOpenedV2';
          payload:
              | { action: 'oauthPopupStarted'; authorizationUrl: string; sessionId: string }
              | { action: 'oauthPopupFinished'; sessionId: string };
      }
    | { type: 'subscriptionModalOpened'; payload: 'subscriptionModalStarted' | 'subscriptionModalFinished' }
    | { type: 'openExternal'; payload: string }
    | { type: 'changeView'; payload: CHANGE_VIEW_TARGET }
    | { type: 'trialEnd'; payload?: 'trialEnded' | 'resetTrialEnded' | undefined }
    | { type: 'showNotification'; payload: ElectronNotification }
    | { type: 'updateLocale'; payload: string }
    | { type: 'setTheme'; payload: ThemeSettingPayload }
    | { type: 'earlyAccess'; payload: Environment | undefined }
    | { type: 'checkDefaultMailtoAndSignal'; payload?: undefined }
    | { type: 'setDefaultMailto'; payload?: undefined }
    | { type: 'setShouldCheckDefaultMailto'; payload: boolean }
    | { type: 'checkDailyStatsAndSignal'; payload?: undefined }
    | { type: 'setDefaultMailtoBannerDismissed'; payload: boolean }
    | { type: 'defaultMailtoTelemetryReported'; payload: number }
    | { type: 'dailyStatsReported'; payload: number }
    | { type: 'setESUserChoice'; payload: { userID: string; userChoice: boolean } }
    | { type: 'storeAppVersion'; payload: AppVersion }
    | { type: 'triggerCrash'; payload?: undefined }
    | { type: 'reportTestingError'; payload?: undefined }
    | { type: 'metricsListenerChanged'; payload: 'ready' | 'removed' }
    /**
     * @deprecated for Desktop Clients with Electron 41+
     */
    | { type: 'togglePrintDialog'; payload: string }
    | { type: 'userLogoutV2'; payload: string }
    | { type: 'logoutAllUsers'; payload?: undefined }
    | { type: 'setDefaultMailtoBannerDismissedPermanently'; payload?: undefined }
    | { type: 'setAllowedProtocols'; payload: { protocols: string[]; source: ProtocolSource } }
    | { type: 'setUrlRedirectRules'; payload: { rules: SerializedUrlRule[] } }
    | { type: 'authStatusResult'; payload: { hasAuth: boolean; uuid: string } };
export type IPCInboxClientGetAsyncDataMessage =
    | {
          type: 'getElectronLogs';
          args: [maxSize?: number];
          result: Uint8Array<ArrayBuffer> | null;
      }
    | {
          type: 'getProfilerReports';
          args: [maxSize?: number];
          result: { name: string; data: Uint8Array<ArrayBuffer> }[];
      };
export type IPCInboxClientUpdateMessageType = IPCInboxClientUpdateMessage['type'];

export const IPCInboxHostUpdateMessageSchema = z.discriminatedUnion('type', [
    z.object({
        type: z.literal('defaultMailtoChecked'),
        payload: zDefaultProtocol,
    }),
    z.object({
        type: z.literal('dailyStatsChecked'),
        payload: zDailyStatsReport,
    }),
    z.object({
        type: z.literal('sentHeartbeatMetrics'),
        payload: z.custom<DesktopInboxHeartbeatMetricPayload>(),
    }),
    z.object({
        type: z.literal('refreshEventLoop'),
        payload: z.undefined().optional(),
    }),
    z.object({
        type: z.literal('openHelpAndFeedback'),
        payload: z.undefined().optional(),
    }),
    z.object({
        type: z.literal('authStatusCheck'),
        payload: z.string().uuid(),
    }),
    z.object({
        type: z.literal('desktopAppInFocus'),
        payload: z.undefined().optional(),
    }),
]);

type IPCInboxHostUpdateMessage = z.infer<typeof IPCInboxHostUpdateMessageSchema>;
export type IPCInboxHostUpdateMessageType = IPCInboxHostUpdateMessage['type'];
type IPCInboxHostUpdateMessagePayload = IPCInboxHostUpdateMessage['payload'];
export type IPCInboxHostUpdateListener = (payload: IPCInboxHostUpdateMessagePayload) => void;
export type IPCInboxHostUpdateListenerRemover = { removeListener: () => void };

// THIS NEEDS REFACTOR: inda-refactor-001
// The orininal idea for `on` function was that this type will be defined by
// generic T extends IPCInboxHostUpdateMessageType, but it makes it messy
// because generic doesn't pick one value but also union of all possible types
// and therefore payload and callback need to accpet all.
type IPCInboxHostUpdateListenerAdder = (
    eventType: IPCInboxHostUpdateMessageType,
    callback: IPCInboxHostUpdateListener
) => IPCInboxHostUpdateListenerRemover;

/**
 * Electron injects an object in the window object
 * This object can then be used to communicate from the web app to the desktop app
 * This type can be used in any file that needs to communicate with the desktop app.
 *
 * The object can be injected when used in specific clients to avoid adding it globally
 */
export type IPCInboxMessageBroker = {
    hasFeature?: (feature: IPCInboxDesktopFeature) => boolean;
    getInfo?: <T extends IPCInboxGetInfoMessage['type']>(
        type: T
    ) => Extract<IPCInboxGetInfoMessage, { type: T }>['result'];
    getUserInfo?: <T extends IPCInboxGetUserInfoMessage['type']>(
        type: T,
        userID: string
    ) => Extract<IPCInboxGetUserInfoMessage, { type: T }>['result'];

    getAsyncData?: <T extends IPCInboxClientGetAsyncDataMessage['type']>(
        type: T,
        ...args: Extract<IPCInboxClientGetAsyncDataMessage, { type: T }>['args']
    ) => Promise<Extract<IPCInboxClientGetAsyncDataMessage, { type: T }>['result']>;

    on?: IPCInboxHostUpdateListenerAdder;
    send?: <T extends IPCInboxClientUpdateMessageType>(
        type: T,
        payload: Extract<IPCInboxClientUpdateMessage, { type: T }>['payload']
    ) => void;
};

export type PayloadOfHostUpdateType<T extends IPCInboxHostUpdateMessageType> = Extract<
    IPCInboxHostUpdateMessage,
    { type: T }
>['payload'];

export type IPCMeetClientUpdateMessage = { type: 'openExternal'; payload: string };
type IPCMeetClientUpdateMessageType = IPCMeetClientUpdateMessage['type'];

// "not-requested" means macOS has not shown its prompt yet; once it has, only System Settings can grant it.
export type MeetScreenCaptureAccess = 'granted' | 'not-requested' | 'denied';

export type IPCMeetMessageBroker = {
    send?: <T extends IPCMeetClientUpdateMessageType>(
        type: T,
        payload: Extract<IPCMeetClientUpdateMessage, { type: T }>['payload']
    ) => void;
    getScreenCaptureAccess?: () => Promise<MeetScreenCaptureAccess>;
    requestScreenCaptureAccess?: () => Promise<MeetScreenCaptureAccess>;
    setLocale?: (locale: string) => void;
    setRecordingSaveInProgress?: (isInProgress: boolean) => void;
};

export interface InboxDesktopFreeTrialDates {
    trialStartDate?: Date;
    trialEndDate?: Date;
}

export interface InboxDesktopFreeTrialReminders {
    first: boolean;
    second: boolean;
    third: boolean;
}
