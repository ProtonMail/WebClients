import { telemetry } from '@proton/shared/lib/telemetry';
import { getStandaloneUnleashClient } from '@proton/unleash/standaloneClient';

import type { WebpageViewMode } from '../components/Conversation/artifact/ArtifactContent';
import type { ArtifactPanelLayout } from '../components/Conversation/artifact/ArtifactPanel';
import type { ArtifactSaveFormat } from '../components/Conversation/artifact/artifactSaveFormats';
import type { ArtifactType } from '../components/Conversation/artifact/parseArtifacts';
import type { ArtifactCreationSetting, ArtifactToolMode } from '../components/Conversation/helper';
import type { RetrievalUsage } from '../features/client-tools/retrievalTool/retrievalTool';
import type { ArtifactActionKind, ChatSearchReach } from '../types';

/**
 * The shared telemetry singleton can only send events once it has been
 * initialised with a valid UID and the user has telemetry enabled. When that's
 * not the case (e.g. guests without a session, or users who opted out of
 * telemetry), attempting to send events makes the singleton report a
 * "telemetry has not been initialised" message to Sentry for every interaction.
 *
 * We therefore track whether telemetry is usable at the Lumo level and skip
 * sending events entirely when it isn't.
 */
let telemetryEnabled = false;

export const setLumoTelemetryEnabled = (enabled: boolean) => {
    telemetryEnabled = enabled;
};

const sendLumoCustomEvent: (typeof telemetry)['sendCustomEvent'] = (...args) => {
    if (!telemetryEnabled) {
        return;
    }

    return telemetry.sendCustomEvent(...args);
};

export const sendHappinessPromptParticipationEvent = (
    eventType: 'shown' | 'answered',
    { survey, surveyArm }: { survey: string; surveyArm: string }
): boolean => {
    if (!telemetryEnabled || !getStandaloneUnleashClient()?.isEnabled('LumoHappinessPromptTelemetry')) {
        return false;
    }
    sendLumoCustomEvent('lumo-happiness-prompt-event', { eventType, survey, surveyArm });
    return true;
};

/**
 * One per reply that used the knowledge lookup tools: how often the model searches and reads,
 * how often it finds nothing, and how often it runs into the per-reply limits. Counts and
 * settings only, never queries, file names or results.
 */
export const sendRetrievalReplyEvent = ({
    usage,
    chatSearch,
    searchOtherSpaces,
    isProject,
    modelTier,
}: {
    usage: RetrievalUsage;
    chatSearch: ChatSearchReach;
    searchOtherSpaces: boolean;
    isProject: boolean;
    modelTier?: string;
}) => {
    sendLumoCustomEvent('lumo-retrieval-event', {
        eventType: 'retrieval-reply',
        ...usage,
        chatSearch,
        searchOtherSpaces,
        isProject,
        ...(modelTier && { modelTier }),
    });
};

export const sendNewMessageDataEvent = (
    actionType: 'send' | 'edit' | 'regenerate',
    isNewConversation: boolean,
    isWebSearchButtonToggled: boolean,
    hasAttachments: boolean,
    isGhostConversation: boolean
) => {
    sendLumoCustomEvent('lumo-user-prompt-event', {
        actionType,
        isNewConversation,
        isWebSearchButtonToggled,
        hasAttachments,
        isGhostConversation,
    });
};

export const sendUpgradeButtonClickedEvent = ({
    feature,
    // buttonType,
    to,
}: {
    feature: string;
    // buttonType?: string;
    to?: string;
}) => {
    sendLumoCustomEvent('lumo-upgrade-button-clicked', {
        feature,
        // buttonType,
        to,
    });
};

/**
 * Telemetry events for the composer component
 */
const sendLumoComposerEvent = (eventType: string, eventData?: Record<string, any>) => {
    sendLumoCustomEvent('lumo-composer-event', {
        eventType,
        ...eventData,
    });
};

export const sendWebSearchButtonToggledEvent = (isToggled: boolean) => {
    sendLumoComposerEvent('web-search', {
        action: isToggled ? 'disable' : 'enable',
    });
};

export type ArtifactCreationToggleScope = 'conversation' | 'pending-new-chat';

/**
 * `globalDefault` is the Settings default at the time, so a disable can be told apart from undoing
 * an earlier per-chat enable. `conversationHasArtifact` separates turning creations off in reaction
 * to one from turning them off before any appeared.
 */
export const sendArtifactCreationToggledEvent = ({
    isCurrentlyEnabled,
    scope,
    globalDefault,
    conversationHasArtifact,
}: {
    isCurrentlyEnabled: boolean;
    scope: ArtifactCreationToggleScope;
    globalDefault: boolean;
    conversationHasArtifact: boolean;
}) => {
    sendLumoComposerEvent('artifact-creation', {
        action: isCurrentlyEnabled ? 'disable' : 'enable',
        scope,
        globalDefault,
        conversationHasArtifact,
    });
};

export const sendFileUploadEvent = () => {
    sendLumoComposerEvent('file-upload');
};

export const sendFileUploadFromDriveEvent = () => {
    sendLumoComposerEvent('file-upload-drive');
};

export const sendVoiceEntryEvent = (action: 'start' | 'cancel' | 'accept') => {
    sendLumoComposerEvent('voice-entry', { action });
};

/**
 * Telemetry events for the file upload
 */
const sendLumoFileUploadEvent = (eventType: string, eventData?: Record<string, any>) => {
    sendLumoCustomEvent('lumo-file-upload-event', {
        eventType,
        ...eventData,
    });
};

export const sendFileUploadFinishEvent = (
    fileSize: number,
    fileType: string,
    processedStatus: boolean,
    unsupported: boolean,
    error: boolean,
    processingDurationMs: number
) => {
    sendLumoFileUploadEvent('single-file-upload', {
        fileSize,
        fileType,
        processedStatus,
        unsupported,
        error,
        processingDurationMs,
    });
};

/**
 * Telemetry events for the subscription modal
 */

const sendLumoSubscriptionModalEvent = (event: string, upsellRef?: string) => {
    sendLumoCustomEvent('lumo-subscription-modal-event', {
        upsellRef,
        event,
    });
};

export const sendSubscriptionModalSubscribedEvent = (upsellRef?: string) => {
    sendLumoSubscriptionModalEvent('subscribed', upsellRef);
};

export const sendSubscriptionModalInitializedEvent = (upsellRef?: string) => {
    sendLumoSubscriptionModalEvent('initialized', upsellRef);
};

/**
 * Telemetry events for messages
 */

const sendLumoMessageEvent = (eventType: string, eventData?: Record<string, any>) => {
    sendLumoCustomEvent('lumo-message-event', {
        eventType,
        ...eventData,
    });
};

export const sendMessageSendEvent = () => {
    sendLumoMessageEvent('send');
};

/** `artifactInFlight`: the response being stopped had started a create_artifact call. */
export const sendMessageGenerationAbortedEvent = ({ artifactInFlight }: { artifactInFlight: boolean }) => {
    sendLumoMessageEvent('abort', { artifactInFlight });
};
export const sendMessageEditEvent = () => {
    sendLumoMessageEvent('edit');
};

export const sendMessageCopyEvent = () => {
    sendLumoMessageEvent('copy');
};

/**
 * Telemetry events for conversations
 */

const sendLumoConversationEvent = (eventType: string, eventData?: Record<string, any>) => {
    sendLumoCustomEvent('lumo-conversation-event', {
        eventType,
        ...eventData,
    });
};

export const sendConversationDeleteEvent = () => {
    sendLumoConversationEvent('delete');
};

export const sendConversationFavoriteEvent = (guest: boolean, favorited?: boolean, location?: 'sidebar' | 'header') => {
    sendLumoConversationEvent('favorite', {
        action: !favorited ? 'add' : 'remove',
        guest,
        location,
    });
};

export type ConversationMoveFailureReason = 'limit' | 'busy' | 'unsupported' | 'unavailable' | 'privacy' | 'other';

export type ConversationMoveDurationBucket = '0-2s' | '2s-10s' | '10s-30s' | '30s+';

const bucketConversationMoveDuration = (durationMs: number): ConversationMoveDurationBucket => {
    if (durationMs < 2_000) {
        return '0-2s';
    }
    if (durationMs < 10_000) {
        return '2s-10s';
    }
    if (durationMs < 30_000) {
        return '10s-30s';
    }
    return '30s+';
};

/**
 * One per finished move of a chat into a project (success or failure), so success and failure
 * counts give the denominator. Outcome, failure category and duration only, never ids or content.
 */
export const sendConversationMoveToProjectEvent = (
    payload:
        | { result: 'success'; durationMs: number }
        | { result: 'failure'; reason: ConversationMoveFailureReason; durationMs: number }
) => {
    const { durationMs, ...rest } = payload;
    sendLumoConversationEvent('move-to-project', {
        ...rest,
        durationBucket: bucketConversationMoveDuration(durationMs),
    });
};

export const sendConversationEditTitleEvent = (location?: 'sidebar' | 'header') => {
    sendLumoConversationEvent('edit-title', {
        location,
    });
};

/**
 * Telemetry events for projects
 */

const sendLumoProjectEvent = (eventType: string, eventData?: Record<string, any>) => {
    sendLumoCustomEvent('lumo-project-event', {
        eventType,
        ...eventData,
    });
};

export const sendProjectCreateEvent = () => {
    sendLumoProjectEvent('create');
};

export const sendProjectDeleteEvent = () => {
    sendLumoProjectEvent('delete');
};

export const sendProjectDriveFolderLinkEvent = () => {
    sendLumoProjectEvent('drive-folder-link');
};

export const sendProjectDriveFolderUnlinkEvent = () => {
    sendLumoProjectEvent('drive-folder-unlink');
};

/**
 * Telemetry events for the guest notification card
 */

const sendLumoGuestNotificationEvent = (eventType: string, eventData?: Record<string, any>) => {
    sendLumoCustomEvent('lumo-guest-notification-event', {
        eventType,
        ...eventData,
    });
};

export const sendGuestNotificationDismissedEvent = (messageCount: number) => {
    sendLumoGuestNotificationEvent('dismissed', { messageCount });
};

export const sendGuestNotificationCtaClickedEvent = (messageCount: number) => {
    sendLumoGuestNotificationEvent('cta-clicked', { messageCount });
};

/**
 * Telemetry events for the ghost chat button
 */

export const sendGhostChatToggledEvent = (enabled: boolean) => {
    sendLumoCustomEvent('lumo-ghost-chat-toggled', { enabled });
};

/**
 * Telemetry events for artifacts
 */

// Where a panel open came from: auto-opened by a generation, or by the user from a chat chip,
// the header's artifact switcher, an "edited artifact" marker in the chat, a Library card, or the
// right drawer's file list.
export type ArtifactPanelOpenSource = 'auto' | 'chip' | 'switcher' | 'edit-marker' | 'library' | 'drawer';

export type ArtifactRevisionSource = 'prompt' | 'inline-edit' | 'manual-edit';

export type ArtifactDownloadFormat = 'source' | 'txt' | 'docx' | 'pdf' | 'pptx';

/** Where a download started: one of the panel layouts, or a card's menu in the Library. */
export type ArtifactDownloadLayout = ArtifactPanelLayout | 'library';

/**
 * - `success`: a file was generated and downloaded.
 * - `print_dialog`: document PDF: the print dialog opened for "Save as PDF". Browsers don't report
 *   whether the user then saved or cancelled, so this is the furthest the funnel can be measured.
 * - `print_fallback`: presentation PDF generation failed, so the print dialog opened instead.
 * - `image_fallback`: document PDF: the print dialog couldn't open, so an image-page PDF was downloaded.
 * - `error`: nothing was produced.
 */
export type ArtifactDownloadResult = 'success' | 'print_dialog' | 'print_fallback' | 'image_fallback' | 'error';

export type ArtifactContentLengthBucket = '0-1k' | '1k-10k' | '10k+';

export const bucketArtifactContentLength = (length: number): ArtifactContentLengthBucket => {
    if (length < 1000) {
        return '0-1k';
    }
    if (length < 10000) {
        return '1k-10k';
    }
    return '10k+';
};

// Model-supplied free text, so it's mapped onto a fixed list before it's sent.
const ARTIFACT_LANGUAGE_ALIASES = {
    js: 'javascript',
    jsx: 'javascript',
    javascript: 'javascript',
    ts: 'typescript',
    tsx: 'typescript',
    typescript: 'typescript',
    py: 'python',
    python: 'python',
    html: 'html',
    css: 'css',
    java: 'java',
    c: 'c',
    cpp: 'cpp',
    'c++': 'cpp',
    cs: 'csharp',
    csharp: 'csharp',
    'c#': 'csharp',
    go: 'go',
    golang: 'go',
    rust: 'rust',
    rs: 'rust',
    ruby: 'ruby',
    rb: 'ruby',
    php: 'php',
    swift: 'swift',
    kotlin: 'kotlin',
    kt: 'kotlin',
    sql: 'sql',
    bash: 'shell',
    sh: 'shell',
    shell: 'shell',
    zsh: 'shell',
    powershell: 'powershell',
    json: 'json',
    yaml: 'yaml',
    yml: 'yaml',
    markdown: 'markdown',
    md: 'markdown',
    text: 'text',
    plaintext: 'text',
} as const satisfies Record<string, string>;

export type ArtifactLanguageBucket =
    | (typeof ARTIFACT_LANGUAGE_ALIASES)[keyof typeof ARTIFACT_LANGUAGE_ALIASES]
    | 'other'
    | 'none';

const artifactLanguageLookup: Record<string, ArtifactLanguageBucket | undefined> = ARTIFACT_LANGUAGE_ALIASES;

export const bucketArtifactLanguage = (language: string | undefined): ArtifactLanguageBucket => {
    if (!language) {
        return 'none';
    }
    return artifactLanguageLookup[language.trim().toLowerCase()] ?? 'other';
};

const MAX_ARTIFACT_POSITION = 10;

// Caps the artifact's ordinal in its conversation; 10 means "10th or later".
export const capArtifactPosition = (position: number): number => {
    return Math.min(position, MAX_ARTIFACT_POSITION);
};

// Whether this tab has created or shown an artifact since it loaded, so a change to the Settings
// default can be read as a reaction to artifacts or as a choice made before seeing any.
let artifactSeenThisSession = false;

const markArtifactSeenThisSession = () => {
    artifactSeenThisSession = true;
};

const sendLumoArtifactEvent = (eventType: string, eventData?: Record<string, unknown>) => {
    sendLumoCustomEvent('lumo-artifact-event', {
        eventType,
        ...eventData,
    });
};

export const sendArtifactCreationDefaultChangedEvent = (enabled: boolean) => {
    sendLumoArtifactEvent('artifact-creation-default-changed', {
        enabled,
        sawArtifactThisSession: artifactSeenThisSession,
    });
};

export type ArtifactGenerationType = 'new' | 'regenerate' | 'retry';

/**
 * One per generation where the artifact feature is available — the denominator for how often the
 * model reaches for `create_artifact` in each mode. Sent from the send paths with the mode the
 * request was actually built with.
 *
 * `creationSetting` says whether creation is on or off for this chat and whether that comes from
 * the Settings default or the chat's own choice: the share of generations running with creation
 * off, without needing to count users.
 */
export const sendArtifactTurnContextEvent = ({
    generationType,
    artifactToolMode,
    hasExistingArtifact,
    creationSetting,
}: {
    generationType: ArtifactGenerationType;
    artifactToolMode: ArtifactToolMode;
    hasExistingArtifact: boolean;
    creationSetting: ArtifactCreationSetting;
}) => {
    sendLumoArtifactEvent('artifact-turn-context', {
        generationType,
        artifactToolMode,
        hasExistingArtifact,
        creationSetting,
    });
};

export interface ArtifactCreatedEventPayload {
    artifactType: ArtifactType;
    // Undefined only for versions that didn't come from the model (manual edits).
    artifactToolMode?: ArtifactToolMode;
    artifactPosition: number;
    contentLengthBucket: ArtifactContentLengthBucket;
    // Code artifacts only.
    languageBucket?: ArtifactLanguageBucket;
}

export const sendArtifactCreatedEvent = ({
    artifactType,
    artifactToolMode,
    artifactPosition,
    contentLengthBucket,
    languageBucket,
}: ArtifactCreatedEventPayload) => {
    markArtifactSeenThisSession();
    sendLumoArtifactEvent('artifact-created', {
        artifactType,
        ...(artifactToolMode !== undefined && { artifactToolMode }),
        artifactPosition,
        contentLengthBucket,
        ...(languageBucket !== undefined && { languageBucket }),
    });
};

export interface ArtifactRevisedEventPayload {
    artifactType: ArtifactType;
    artifactToolMode?: ArtifactToolMode;
    artifactPosition: number;
    contentLengthBucket: ArtifactContentLengthBucket;
    revisionSource: ArtifactRevisionSource;
    // 1-based: the first revision is version 2.
    versionNumber: number;
    /**
     * The panel was showing an older version of this artifact when the revision arrived — the user
     * likely asked for a change while looking at that version, but the model revised the latest.
     * How often this happens decides whether "continue from this version" is worth building.
     */
    viewedOlderVersion: boolean;
}

export const sendArtifactRevisedEvent = ({
    artifactType,
    artifactToolMode,
    artifactPosition,
    contentLengthBucket,
    revisionSource,
    versionNumber,
    viewedOlderVersion,
}: ArtifactRevisedEventPayload) => {
    markArtifactSeenThisSession();
    sendLumoArtifactEvent('artifact-revised', {
        artifactType,
        ...(artifactToolMode !== undefined && { artifactToolMode }),
        artifactPosition,
        contentLengthBucket,
        revisionSource,
        versionNumber,
        viewedOlderVersion,
    });
};

/**
 * - `invalid-json`: the create_artifact call's JSON didn't parse.
 * - `missing-fields`: it parsed, but had no arguments object, title or content.
 */
export type ArtifactToolCallInvalidReason = 'invalid-json' | 'missing-fields';

/**
 * A create_artifact call in a finished response (not stopped, not failed) that produced no
 * creation. These are dropped silently, so without this event they don't show up anywhere.
 */
export interface ArtifactToolCallInvalidEventPayload {
    reason: ArtifactToolCallInvalidReason;
    artifactToolMode?: ArtifactToolMode;
    /** The same response also produced a valid creation, so the user still got one. */
    recoveredInSameMessage: boolean;
}

export const sendArtifactToolCallInvalidEvent = ({
    reason,
    artifactToolMode,
    recoveredInSameMessage,
}: ArtifactToolCallInvalidEventPayload) => {
    sendLumoArtifactEvent('artifact-tool-call-invalid', {
        reason,
        ...(artifactToolMode !== undefined && { artifactToolMode }),
        recoveredInSameMessage,
    });
};

/** The canvas preview crashed and fell back to showing the raw content. */
export const sendArtifactRenderFailedEvent = ({ artifactType }: { artifactType: ArtifactType }) => {
    sendLumoArtifactEvent('render-failed', {
        artifactType,
    });
};

export const sendArtifactPanelOpenedEvent = ({
    source,
    artifactType,
    artifactPosition,
}: {
    source: ArtifactPanelOpenSource;
    artifactType: ArtifactType;
    artifactPosition: number;
}) => {
    markArtifactSeenThisSession();
    sendLumoArtifactEvent('panel-opened', {
        source,
        artifactType,
        artifactPosition,
    });
};

/** The user entered or left fullscreen with the canvas's own controls (button or Escape). */
export const sendArtifactFullscreenToggledEvent = ({ entered }: { entered: boolean }) => {
    sendLumoArtifactEvent('panel-fullscreen-toggled', {
        entered,
    });
};

export type ArtifactPanelOpenDurationBucket = '0-10s' | '10s-1m' | '1m-5m' | '5m+';

export const bucketArtifactPanelOpenDuration = (durationMs: number): ArtifactPanelOpenDurationBucket => {
    if (durationMs < 10_000) {
        return '0-10s';
    }
    if (durationMs < 60_000) {
        return '10s-1m';
    }
    if (durationMs < 300_000) {
        return '1m-5m';
    }
    return '5m+';
};

/**
 * `closedDuringLoading` is a close before any artifact content appeared (only the loading
 * skeleton was showing), so there is no artifact type or open duration to report.
 */
export type ArtifactPanelClosedEventPayload =
    | { closedDuringLoading: true }
    | {
          closedDuringLoading: false;
          artifactType: ArtifactType;
          openDurationBucket: ArtifactPanelOpenDurationBucket;
      };

export const sendArtifactPanelClosedEvent = (payload: ArtifactPanelClosedEventPayload) => {
    sendLumoArtifactEvent('panel-closed', { ...payload });
};

export const sendArtifactContentCopiedEvent = ({
    artifactType,
    layout,
    viewedOlderVersion,
}: {
    artifactType: ArtifactType;
    layout: ArtifactPanelLayout;
    /** Copying an older version is the manual workaround for "continue from this version". */
    viewedOlderVersion: boolean;
}) => {
    sendLumoArtifactEvent('content-copied', {
        artifactType,
        layout,
        viewedOlderVersion,
    });
};

/**
 * `contentLengthBucket` shows whether export reliability (and the choice of format) depends on
 * artifact size, e.g. long documents falling back or failing more often.
 */
export const sendArtifactDownloadedEvent = ({
    format,
    artifactType,
    layout,
    result,
    contentLengthBucket,
    viewedOlderVersion,
}: {
    format: ArtifactDownloadFormat;
    artifactType: ArtifactType;
    layout: ArtifactDownloadLayout;
    result: ArtifactDownloadResult;
    contentLengthBucket: ArtifactContentLengthBucket;
    viewedOlderVersion: boolean;
}) => {
    sendLumoArtifactEvent('downloaded', {
        format,
        artifactType,
        layout,
        result,
        contentLengthBucket,
        viewedOlderVersion,
    });
};

/**
 * The panel's title menu was opened. It holds the version list and every action on the artifact
 * (copy, download, Save to Drive, edit), so it is the denominator for those actions.
 * `versionCount` is how many versions the artifact had.
 */
export const sendArtifactTitleMenuOpenedEvent = ({
    artifactType,
    layout,
    versionCount,
}: {
    artifactType: ArtifactType;
    layout: ArtifactPanelLayout;
    versionCount: number;
}) => {
    sendLumoArtifactEvent('title-menu-opened', {
        artifactType,
        layout,
        versionCount,
    });
};

export type ArtifactVersionSelectSource = 'history' | 'banner';

/**
 * A version was picked from the history list, or "View latest" was clicked on the older-version
 * banner. `versionsBehindLatest` is 0 for the latest version.
 */
export const sendArtifactVersionSelectedEvent = ({
    artifactType,
    layout,
    source,
    versionsBehindLatest,
}: {
    artifactType: ArtifactType;
    layout: ArtifactPanelLayout;
    source: ArtifactVersionSelectSource;
    versionsBehindLatest: number;
}) => {
    sendLumoArtifactEvent('version-selected', {
        artifactType,
        layout,
        source,
        versionsBehindLatest,
    });
};

export const sendArtifactInlineActionSentEvent = ({
    kind,
    artifactType,
    layout,
}: {
    kind: ArtifactActionKind;
    artifactType: ArtifactType;
    layout: ArtifactPanelLayout;
}) => {
    sendLumoArtifactEvent('inline-action-sent', {
        kind,
        artifactType,
        layout,
    });
};

export const sendArtifactSaveToDriveCompletedEvent = ({
    format,
    artifactType,
    result,
}: {
    format: ArtifactSaveFormat;
    artifactType: ArtifactType;
    result: 'success' | 'error';
}) => {
    sendLumoArtifactEvent('save-to-drive-completed', {
        format,
        artifactType,
        result,
    });
};

export const sendArtifactWebpageViewToggledEvent = ({
    mode,
    layout,
}: {
    mode: WebpageViewMode;
    layout: ArtifactPanelLayout;
}) => {
    sendLumoArtifactEvent('webpage-view-toggled', {
        mode,
        layout,
    });
};

export type LibraryTabName = 'creations' | 'images';

/**
 * The Library page was opened, sent once its creations have loaded. `panel-opened` with
 * `source: 'library'` counts the cards opened from it. `hasCreations` keeps empty Libraries apart
 * from visits where nothing was opened; it's absent when the list failed to load.
 */
export const sendLibraryOpenedEvent = ({ tab, hasCreations }: { tab: LibraryTabName; hasCreations?: boolean }) => {
    sendLumoArtifactEvent('library-opened', {
        tab,
        ...(hasCreations !== undefined && { hasCreations }),
    });
};

/*
 * Desktop app introduction (web, mobile web and the iOS/Android apps).
 * `surface` says where it was shown; `platform` is the computer we picked an installer for
 * ('unknown' when we send people to the download page instead, 'mobile' on phones).
 */
export type DesktopOnboardingSurface = 'web' | 'mobile-web' | 'ios-app' | 'android-app';
export type DesktopOnboardingPlatform = 'macos' | 'windows' | 'linux' | 'unknown' | 'mobile';
export type DesktopOnboardingDismissMethod = 'not-now' | 'got-it' | 'close';
export type DesktopOnboardingDownloadResult = 'installer' | 'download-page';

const sendLumoDesktopOnboardingEvent = (eventType: string, eventData: Record<string, string>) => {
    sendLumoCustomEvent('lumo-desktop-onboarding-event', {
        eventType,
        ...eventData,
    });
};

export const sendDesktopOnboardingShownEvent = ({
    surface,
    platform,
}: {
    surface: DesktopOnboardingSurface;
    platform: DesktopOnboardingPlatform;
}) => {
    sendLumoDesktopOnboardingEvent('shown', { surface, platform });
};

/** "Download the desktop app" was clicked; `result` says whether an installer or the download page opened. */
export const sendDesktopOnboardingDownloadEvent = ({
    surface,
    platform,
    result,
}: {
    surface: DesktopOnboardingSurface;
    platform: DesktopOnboardingPlatform;
    result: DesktopOnboardingDownloadResult;
}) => {
    sendLumoDesktopOnboardingEvent('download-clicked', { surface, platform, result });
};

/** Closed without downloading: "Not now", "Got it", or Escape / clicking outside ('close'). */
export const sendDesktopOnboardingDismissedEvent = ({
    surface,
    method,
}: {
    surface: DesktopOnboardingSurface;
    method: DesktopOnboardingDismissMethod;
}) => {
    sendLumoDesktopOnboardingEvent('dismissed', { surface, method });
};

/*
 * First-launch tour inside the desktop app. `finalStep` is 'upsell' for free users and 'connector'
 * for everyone else; `stepCount` is 5 when the notifications step was skipped (already granted).
 */
export type DesktopAppOnboardingStepName =
    | 'welcome'
    | 'connectors'
    | 'skills'
    | 'schedules'
    | 'notifications'
    | 'final';
export type DesktopAppOnboardingFinalStep = 'upsell' | 'connector';
export type DesktopAppOnboardingEndMethod = 'close' | 'start-chatting' | 'get-lumo-plus' | 'set-up-connector';
export type DesktopAppOnboardingNotificationResult = 'granted' | 'not-granted' | 'opened-settings' | 'not-now';

const sendLumoDesktopAppOnboardingEvent = (eventType: string, eventData: Record<string, string>) => {
    sendLumoCustomEvent('lumo-desktop-app-onboarding-event', {
        eventType,
        ...eventData,
    });
};

export const sendDesktopAppOnboardingShownEvent = ({
    finalStep,
    stepCount,
}: {
    finalStep: DesktopAppOnboardingFinalStep;
    stepCount: number;
}) => {
    sendLumoDesktopAppOnboardingEvent('shown', { finalStep, stepCount: String(stepCount) });
};

/** Sent each time a step comes into view, Back included, so drop-off per step can be read. */
export const sendDesktopAppOnboardingStepViewedEvent = ({ step }: { step: DesktopAppOnboardingStepName }) => {
    sendLumoDesktopAppOnboardingEvent('step-viewed', { step });
};

/** The notifications step: what the OS said, or that settings opened, or "Not now". */
export const sendDesktopAppOnboardingNotificationsEvent = ({
    result,
}: {
    result: DesktopAppOnboardingNotificationResult;
}) => {
    sendLumoDesktopAppOnboardingEvent('notifications', { result });
};

/** How the tour ended and on which step: × / Escape ('close'), or one of the last step's buttons. */
export const sendDesktopAppOnboardingEndedEvent = ({
    step,
    method,
    finalStep,
}: {
    step: DesktopAppOnboardingStepName;
    method: DesktopAppOnboardingEndMethod;
    finalStep: DesktopAppOnboardingFinalStep;
}) => {
    sendLumoDesktopAppOnboardingEvent('ended', { step, method, finalStep });
};

/*
 * Lumo Code tour (web and desktop app, not the iOS/Android apps): Lumo Code, the API, then Lumo Ultra.
 * `surface` says where it was shown; `stepCount` is 2 when the Ultra step was left out (the user
 * already has Lumo Code, is in an organization, or can't buy a plan here).
 */
export type CodeOnboardingSurface = 'web' | 'desktop-app';
export type CodeOnboardingStepName = 'lumo-code' | 'api' | 'ultra';
export type CodeOnboardingEndMethod = 'close' | 'got-it' | 'see-plans';

const sendLumoCodeOnboardingEvent = (eventType: string, eventData: Record<string, string>) => {
    sendLumoCustomEvent('lumo-code-onboarding-event', {
        eventType,
        ...eventData,
    });
};

export const sendCodeOnboardingShownEvent = ({
    surface,
    stepCount,
}: {
    surface: CodeOnboardingSurface;
    stepCount: number;
}) => {
    sendLumoCodeOnboardingEvent('shown', { surface, stepCount: String(stepCount) });
};

/** Sent each time a step comes into view, so drop-off per step can be read. */
export const sendCodeOnboardingStepViewedEvent = ({
    surface,
    step,
}: {
    surface: CodeOnboardingSurface;
    step: CodeOnboardingStepName;
}) => {
    sendLumoCodeOnboardingEvent('step-viewed', { surface, step });
};

/** "Install Lumo Code" opened proton.me/lumo/code; the tour stays open. */
export const sendCodeOnboardingInstallClickedEvent = ({ surface }: { surface: CodeOnboardingSurface }) => {
    sendLumoCodeOnboardingEvent('install-clicked', { surface });
};

/** How the tour ended and on which step: × / Escape ('close'), "Got it", or "See plans". */
export const sendCodeOnboardingEndedEvent = ({
    surface,
    step,
    method,
    stepCount,
}: {
    surface: CodeOnboardingSurface;
    step: CodeOnboardingStepName;
    method: CodeOnboardingEndMethod;
    stepCount: number;
}) => {
    sendLumoCodeOnboardingEvent('ended', { surface, step, method, stepCount: String(stepCount) });
};

/*
 * Skills, scheduled tasks and Lumo Desktop connectors: how often each is added and deleted.
 * One event name per action, so each can be counted on its own; the properties only describe the
 * action and never carry a name, an id or any content. Edits and on/off toggles are not tracked.
 */

/** 'editor': written in the skill editor; 'upload': imported from a file; 'catalog': a Proton plugin. */
export type SkillAddedSource = 'editor' | 'upload' | 'catalog';

/** One per skill added by the user. Custom agents converted to skills automatically are not counted. */
export const sendSkillAddedEvent = ({ source }: { source: SkillAddedSource }) => {
    sendLumoCustomEvent('lumo-skill-added', { source });
};

export const sendSkillDeletedEvent = () => {
    sendLumoCustomEvent('lumo-skill-deleted', {});
};

/** 'blank' or 'template': from the Scheduled tasks page; 'chat': Lumo drafted it in a chat and the user confirmed. */
export type ScheduleCreatedSource = 'blank' | 'template' | 'chat';

export const sendScheduleCreatedEvent = ({ source }: { source: ScheduleCreatedSource }) => {
    sendLumoCustomEvent('lumo-schedule-created', { source });
};

/**
 * Lumo drafted a scheduled task in a chat and it passed validation, so the user sees it. Compare with
 * `lumo-schedule-created` where `source` is 'chat' for how many drafts are accepted. A follow-up or
 * regenerated reply that redrafts the task counts again.
 */
export const sendScheduleDraftedInChatEvent = () => {
    sendLumoCustomEvent('lumo-schedule-drafted-in-chat', {});
};

export const sendScheduleDeletedEvent = () => {
    sendLumoCustomEvent('lumo-schedule-deleted', {});
};

/** 'catalog': a connector from Lumo Desktop's catalog; 'mcp': a custom MCP server. */
export type ConnectorKind = 'catalog' | 'mcp';

/** Sent when Lumo Desktop reports a connector was added; desktop builds without that signal send nothing. */
export const sendConnectorAddedEvent = ({ kind }: { kind: ConnectorKind }) => {
    sendLumoCustomEvent('lumo-connector-added', { kind });
};

/** Sent when Lumo Desktop reports a connector was removed; desktop builds without that signal send nothing. */
export const sendConnectorRemovedEvent = ({ kind }: { kind: ConnectorKind }) => {
    sendLumoCustomEvent('lumo-connector-removed', { kind });
};
