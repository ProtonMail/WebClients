import type { ImportEntryPoint, ImportProvider } from '../../lib/import/types';
import type { InAppNotification, PassPlanResponse } from '../api/pass';
import type { RelatedLoginMatch } from '../worker/autosave';
import type { TelemetryInAppNotificationStatus } from './notification';

export type TelemetryPlatform = 'browser' | 'any';

export enum TelemetryEventName {
    AutofillDisplay = 'autofill.display',
    AutofillTriggered = 'autofill.triggered',
    AutosaveDismissed = 'autosave.dismissed',
    AutosaveDisplay = 'autosave.display',
    AutosaveDone = 'autosave.done',
    AutosaveRelatedDismissed = 'autosave.related_dismissed',
    AutosaveRelatedDisplay = 'autosave.related_display',
    AutosaveRelatedDone = 'autosave.related_done',
    AutosuggestAliasCreated = 'autosuggest.alias_created',
    ErrorResumingSession = 'error.resuming_session',
    ExtensionCopiedFromLogin = 'extension.copied_from_login',
    ExtensionUsed = 'extension.used',
    ImportCompletion = 'import.complete',
    ItemCreation = 'item.creation',
    ItemDeletion = 'item.deletion',
    ItemRead = 'item.read',
    ItemUpdate = 'item.update',
    NativeAutofillDiscoveryCompleted = 'native_autofill.discovery_completed',
    PasskeyAuthSuccess = 'passkey.auth_done',
    PasskeyCreated = 'passkey.create_done',
    PasskeyCreateDisplay = 'passkey.create_prompt_display',
    PasskeysSuggestionsDisplay = 'passkey.display_suggestions',
    PassFileUploaded = 'pass_file_attachment.file_uploaded',
    PassMonitorAddCustomEmailFromSuggestion = 'pass_monitor.add_custom_email_from_suggestion',
    PassMonitorDisplayCompromisedPasswords = 'pass_monitor.display_compromised_passwords',
    PassMonitorDisplayDarkWebMonitoring = 'pass_monitor.display_dark_web_monitoring',
    PassMonitorDisplayExcludedItems = 'pass_monitor.display_excluded_items',
    PassMonitorDisplayHome = 'pass_monitor.display_home',
    PassMonitorDisplayMissing2FA = 'pass_monitor.display_missing_2fa',
    PassMonitorDisplayMonitoringEmailAliases = 'pass_monitor.display_monitoring_email_aliases',
    PassMonitorDisplayMonitoringProtonAddresses = 'pass_monitor.display_monitoring_proton_addresses',
    PassMonitorDisplayReusedPasswords = 'pass_monitor.display_reused_passwords',
    PassMonitorDisplayWeakPasswords = 'pass_monitor.display_weak_passwords',
    PassMonitorItemDetailFromCompromisedPassword = 'pass_monitor.item_detail_from_compromised_password',
    PassMonitorItemDetailFromMissing2FA = 'pass_monitor.item_detail_from_missing_2fa',
    PassMonitorItemDetailFromReusedPassword = 'pass_monitor.item_detail_from_reused_password',
    PassMonitorItemDetailFromWeakPassword = 'pass_monitor.item_detail_from_weak_password',
    PassInviteAccept = 'pass_invite.accept',
    PassInviteCreate = 'pass_invite.create',
    PassInviteDelete = 'pass_invite.delete',
    PassInviteReject = 'pass_invite.reject',
    PassNotificationChangeStatus = 'pass_notifications.change_notification_status',
    PassNotificationCTAClick = 'pass_notifications.notification_cta_click',
    PassNotificationDisplay = 'pass_notifications.display_notification',
    PassSecureLinkCreate = 'pass_secure_link.create',
    PassSecureLinkDelete = 'pass_secure_link.delete',
    SearchClick = 'search.click',
    SearchTriggered = 'search.triggered',
    TwoFAAutofill = '2fa.autofill',
    TwoFACreation = '2fa.creation',
    TwoFADisplay = '2fa.display',
    TwoFAUpdate = '2fa.update',
}

export enum TelemetryItemType {
    note = 'note',
    login = 'login',
    alias = 'alias',
    creditCard = 'credit_card',
    identity = 'identity',
    sshKey = 'ssh_key',
    wifi = 'wifi',
    custom = 'custom',
}

export enum TelemetryFieldType {
    email = 'email',
    username = 'username',
    password = 'password',
    totp = 'totp',
    note = 'note',
    customField = 'custom_field',
}

export enum TelemetryTargetType {
    vault = 'vault',
    item = 'item',
}

/** Telemetry payloads support only ints and strings */
type TelemetryDimensions = Record<string, string>;
type TelemetryValues = Record<string, number>;

export type BaseTelemetryEvent<
    T extends TelemetryEventName,
    V extends TelemetryValues = {},
    D extends TelemetryDimensions = {},
> = {
    MeasurementGroup: `pass.${TelemetryPlatform}.user_actions`;
    Event: T;
    Values: V;
    Dimensions: { user_tier?: PassPlanResponse['InternalName'] } & D;
};

export type ExtensionCopiedFromLoginDimensions = {
    extensionField: TelemetryFieldType;
    hasLoginItemForCurrentWebsite: string;
    extensionCopiedFromCurrentPage: string;
    autofillLoginFormDetected: string;
    loginAutofillEnabled: string;
    uniqueMatch: string;
    autofillPaused: string;
} & AutofillPageTelemetryDimensions;

type ImportValues = { item_count: number; vaults: number };

type ImportDimensions = { source: ImportProvider; importEntryPoint: ImportEntryPoint };
type ItemDimensions = { type: TelemetryItemType };
type FileDimensions = { mimeType: string };
type NotificationDimensions = { notificationKey: InAppNotification['NotificationKey'] };
type NotificationChangeDimensions = NotificationDimensions & { notificationStatus: TelemetryInAppNotificationStatus };
/** `modelVersion` is the registry-delivered model ID in use, or `<extension version>-bundled`. */
export type AutofillPageTelemetryDimensions = { pageLanguage: string; modelVersion: string };
/** Distinct from `pageLanguage: ''` (a real page that doesn't declare a `lang`) — this is for
 * events fired outside any page context (popup, settings) where there's no DOM to read at all. */
export const NO_PAGE_CONTEXT_TELEMETRY_DIMENSIONS: AutofillPageTelemetryDimensions = {
    pageLanguage: 'n/a',
    modelVersion: 'n/a',
};
type AutofillDimensions = { location: 'source' | 'app' } & AutofillPageTelemetryDimensions;
/** `firstDisplay` is `0` when the same prompt already appeared on a previous page */
export type AutosavePromptTelemetryDimensions = {
    mode: 'new' | 'update';
    trigger: 'submit' | 'password_generation';
    firstDisplay: '0' | '1';
};
export type AutosaveTelemetryDimensions = AutosavePromptTelemetryDimensions & AutofillPageTelemetryDimensions;
type AutosaveDismissedDimensions = {
    dismissReason: 'not_now' | 'close' | 'disable';
} & AutosaveTelemetryDimensions;
export type AutosaveRelatedMatch = RelatedLoginMatch | 'both';
type AutosaveRelatedDimensions = { relatedMatch: AutosaveRelatedMatch } & AutosaveTelemetryDimensions;
type AutosaveRelatedDismissedDimensions = {
    dismissReason: 'close' | 'disable' | 'create_new';
} & AutosaveRelatedDimensions;
export type NativeAutofillDiscoveryAction = 'enabled' | 'prompt_declined' | 'not_now' | 'closed';
type NativeAutofillDiscoveryDimensions = { nativeAutofillDiscoveryAction: NativeAutofillDiscoveryAction };
type ErrorResumingSessionDimensions = { extensionBrowser: string; extensionReloadRequired: string };
type TargetDimensions =
    | { type: TelemetryTargetType.item; itemType: TelemetryItemType }
    | { type: TelemetryTargetType.vault };
type InviteDimensions = TargetDimensions & { extensionBrowser?: string };
type SecureLinkDimensions = TargetDimensions & { extensionBrowser?: string };

type TelemetryEvents =
    | BaseTelemetryEvent<TelemetryEventName.AutofillDisplay, {}, AutofillDimensions>
    | BaseTelemetryEvent<TelemetryEventName.AutofillTriggered, {}, AutofillDimensions>
    | BaseTelemetryEvent<TelemetryEventName.AutosaveDismissed, {}, AutosaveDismissedDimensions>
    | BaseTelemetryEvent<TelemetryEventName.AutosaveDisplay, {}, AutosaveTelemetryDimensions>
    | BaseTelemetryEvent<TelemetryEventName.AutosaveDone, {}, AutosaveTelemetryDimensions>
    | BaseTelemetryEvent<TelemetryEventName.AutosaveRelatedDismissed, {}, AutosaveRelatedDismissedDimensions>
    | BaseTelemetryEvent<TelemetryEventName.AutosaveRelatedDisplay, {}, AutosaveRelatedDimensions>
    | BaseTelemetryEvent<TelemetryEventName.AutosaveRelatedDone, {}, AutosaveRelatedDimensions>
    | BaseTelemetryEvent<TelemetryEventName.AutosuggestAliasCreated>
    | BaseTelemetryEvent<TelemetryEventName.ErrorResumingSession, {}, ErrorResumingSessionDimensions>
    | BaseTelemetryEvent<TelemetryEventName.ExtensionCopiedFromLogin, {}, ExtensionCopiedFromLoginDimensions>
    | BaseTelemetryEvent<TelemetryEventName.ExtensionUsed, {}, AutofillPageTelemetryDimensions>
    | BaseTelemetryEvent<TelemetryEventName.ImportCompletion, ImportValues, ImportDimensions>
    | BaseTelemetryEvent<TelemetryEventName.ItemCreation, {}, ItemDimensions>
    | BaseTelemetryEvent<TelemetryEventName.ItemDeletion, {}, ItemDimensions>
    | BaseTelemetryEvent<TelemetryEventName.ItemRead, {}, ItemDimensions>
    | BaseTelemetryEvent<TelemetryEventName.ItemUpdate, {}, ItemDimensions>
    | BaseTelemetryEvent<TelemetryEventName.NativeAutofillDiscoveryCompleted, {}, NativeAutofillDiscoveryDimensions>
    | BaseTelemetryEvent<TelemetryEventName.PasskeyAuthSuccess>
    | BaseTelemetryEvent<TelemetryEventName.PasskeyCreated>
    | BaseTelemetryEvent<TelemetryEventName.PasskeyCreateDisplay>
    | BaseTelemetryEvent<TelemetryEventName.PasskeysSuggestionsDisplay>
    | BaseTelemetryEvent<TelemetryEventName.PassFileUploaded, {}, FileDimensions>
    | BaseTelemetryEvent<TelemetryEventName.PassMonitorAddCustomEmailFromSuggestion>
    | BaseTelemetryEvent<TelemetryEventName.PassMonitorDisplayCompromisedPasswords>
    | BaseTelemetryEvent<TelemetryEventName.PassMonitorDisplayDarkWebMonitoring>
    | BaseTelemetryEvent<TelemetryEventName.PassMonitorDisplayExcludedItems>
    | BaseTelemetryEvent<TelemetryEventName.PassMonitorDisplayHome>
    | BaseTelemetryEvent<TelemetryEventName.PassMonitorDisplayMissing2FA>
    | BaseTelemetryEvent<TelemetryEventName.PassMonitorDisplayMonitoringEmailAliases>
    | BaseTelemetryEvent<TelemetryEventName.PassMonitorDisplayMonitoringProtonAddresses>
    | BaseTelemetryEvent<TelemetryEventName.PassMonitorDisplayReusedPasswords>
    | BaseTelemetryEvent<TelemetryEventName.PassMonitorDisplayWeakPasswords>
    | BaseTelemetryEvent<TelemetryEventName.PassMonitorItemDetailFromCompromisedPassword>
    | BaseTelemetryEvent<TelemetryEventName.PassMonitorItemDetailFromMissing2FA>
    | BaseTelemetryEvent<TelemetryEventName.PassMonitorItemDetailFromReusedPassword>
    | BaseTelemetryEvent<TelemetryEventName.PassMonitorItemDetailFromWeakPassword>
    | BaseTelemetryEvent<TelemetryEventName.PassInviteAccept, {}, InviteDimensions>
    | BaseTelemetryEvent<TelemetryEventName.PassInviteCreate, {}, InviteDimensions>
    | BaseTelemetryEvent<TelemetryEventName.PassInviteDelete, {}, InviteDimensions>
    | BaseTelemetryEvent<TelemetryEventName.PassInviteReject, {}, Omit<InviteDimensions, 'itemType'>>
    | BaseTelemetryEvent<TelemetryEventName.PassNotificationChangeStatus, {}, NotificationChangeDimensions>
    | BaseTelemetryEvent<TelemetryEventName.PassNotificationCTAClick, {}, NotificationDimensions>
    | BaseTelemetryEvent<TelemetryEventName.PassNotificationDisplay, {}, NotificationDimensions>
    | BaseTelemetryEvent<TelemetryEventName.PassSecureLinkCreate, {}, SecureLinkDimensions>
    | BaseTelemetryEvent<TelemetryEventName.PassSecureLinkDelete, {}, SecureLinkDimensions>
    | BaseTelemetryEvent<TelemetryEventName.SearchClick>
    | BaseTelemetryEvent<TelemetryEventName.SearchTriggered>
    | BaseTelemetryEvent<TelemetryEventName.TwoFAAutofill>
    | BaseTelemetryEvent<TelemetryEventName.TwoFACreation>
    | BaseTelemetryEvent<TelemetryEventName.TwoFADisplay>
    | BaseTelemetryEvent<TelemetryEventName.TwoFAUpdate>;

export type TelemetryEvent<T extends TelemetryEventName = TelemetryEventName> = Extract<TelemetryEvents, { Event: T }>;

type TelemetryEventExtra = {
    [TelemetryEventName.ExtensionCopiedFromLogin]: {
        extensionField: TelemetryFieldType;
        itemUrls: string[];
    };
};

export type TelemetryEventDTO<T extends TelemetryEventName = TelemetryEventName> = {
    event: TelemetryEvent<T>;
    extra?: T extends keyof TelemetryEventExtra ? TelemetryEventExtra[T] : never;
};

export type OnTelemetryEvent = <T extends TelemetryEventName = TelemetryEventName>(
    Event: T,
    Values: TelemetryEvent<T>['Values'],
    Dimensions: TelemetryEvent<T>['Dimensions'],
    platform?: TelemetryPlatform,
    extra?: TelemetryEventDTO<T>['extra']
) => void;
