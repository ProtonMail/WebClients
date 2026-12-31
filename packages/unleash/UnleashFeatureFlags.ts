/**
 * Feature flag list from Unleash
 * Format should be FeatureFlagName = 'FeatureFlagName'
 */

enum AccountB2BFeatureFlag {
    AccountSettingsUserDisableFE = 'AccountSettingsUserDisableFE',
    AdminConsoleSurvey = 'AdminConsoleSurvey',
    AdminRolesWithMSP = 'AdminRolesWithMSP',
    CustomAdminRoles = 'CustomAdminRoles',
    DataRetentionPolicy = 'DataRetentionPolicy',
    MembersRemote = 'MembersRemote',
    MspV2 = 'MspV2',
    SsoForPbs = 'SsoForPbs',
    SyncOwnerRoleClientKillSwitch = 'SyncOwnerRoleClientKillSwitch',
    UserGroupsGroupOwner = 'UserGroupsGroupOwner',
    UserGroupsScimGroups = 'UserGroupsScimGroups',
}

enum AccountCryptoFeatureFlag {
    CryptoPostQuantumOptIn = 'CryptoPostQuantumOptIn',
    // Spotlight leading users to turn on post-quantum protection (child of 'CryptoPostQuantumOptIn')
    CryptoPostQuantumOptInSpotlight = 'CryptoPostQuantumOptInSpotlight',
    SocialRecoverySklDisabled = 'SocialRecoverySklDisabled',
}

enum AccountFeatureFlag {
    DisableSsoBackupPassword = 'DisableSsoBackupPassword',
    DriveDashboard = 'DriveDashboard',
    DriveTrialOffer = 'DriveTrialOffer',
    EduGainSSO = 'EduGainSSO',
    EnableZenDeskAIAgent = 'EnableZenDeskAIAgent',
    MailTrialOffer = 'MailTrialOffer',
    MemberResetLink = 'MemberResetLink',
    MemberResetSendReminder = 'MemberResetSendReminder',
    PassAccountNewOnboarding = 'PassAccountNewOnboarding',
    PassCompromisedPasswordsReport = 'PassCompromisedPasswordsReport',
    PassPolicyStorePasskey = 'PassPolicyStorePasskey',
    PassPolicyStoreTotp = 'PassPolicyStoreTotp',
    PassTrialOffer = 'PassTrialOffer',
    ServiceAccounts = 'ServiceAccounts',
    SessionVerificationViaNotification = 'SessionVerificationViaNotification',
    ShowLiteAppCheckoutV2 = 'ShowLiteAppCheckoutV2',
    SpacesAvailable = 'SpacesAvailable',
    VisionarySignup = 'VisionarySignup',
    VpnBitcoinPaymentMethod = 'VpnBitcoinPaymentMethod',
    VPNDashboard = 'VPNDashboard',
    VpnDashboardVisionaryUpsell = 'VpnDashboardVisionaryUpsell',
}

enum AccountMSAFeatureFlag {
    B2BDarkWebMonitoring = 'B2BDarkWebMonitoring',
    B2BNonPrivateEmailPhone = 'B2BNonPrivateEmailPhone',
    MSPStorageOptionEnabled = 'MSPStorageOptionEnabled',
}

enum AccountVPNFeatureFlag {
    B2BAlwaysOnWindowsRelease = 'B2BAlwaysOnWindowsRelease',
    VpnB2bUserActivity = 'VpnB2bUserActivity',
    VpnOrganizationLogRelayGatewayCreationMultiIp = 'VpnOrganizationLogRelayGatewayCreationMultiIp',
    VpnOrganizationLogRelayGatewayUpdateMultiIp = 'VpnOrganizationLogRelayGatewayUpdateMultiIp',
    B2BGatewayChartViewEnabled = 'B2BGatewayChartViewEnabled',
}

type AccountProjectFeatureFlag =
    | `${AccountB2BFeatureFlag}`
    | `${AccountCryptoFeatureFlag}`
    | `${AccountFeatureFlag}`
    | `${AccountMSAFeatureFlag}`
    | `${AccountVPNFeatureFlag}`;

enum ActivationFeatureFlag {
    BYOEFreeTrial = 'BYOEFreeTrial',
    MaintenanceImporter = 'MaintenanceImporter',
}

enum ActivationKillSwitchFlag {
    CanClaimExternalAddressDisabled = 'CanClaimExternalAddressDisabled',
}

enum AdminFeatureFlag {
    MLInsiderThreatAPIReportOnly = 'MLInsiderThreatAPIReportOnly',
    SplitLookup = 'SplitLookup',
    UserSecurityModal = 'UserSecurityModal',
}

enum B2BAdminConsoleFeatureFlag {
    ConsoleOverviewCharts = 'ConsoleOverviewCharts',
    ConsolePrototypeStyles = 'ConsolePrototypeStyles',
    OrganizationConsoleWidgets = 'OrganizationConsoleWidgets',
}

export enum CalendarFeatureFlag {
    CalendarEventsPrefetch = 'CalendarEventsPrefetch',
    CalendarMetrics = 'CalendarMetrics',
    EditSingleOccurrenceWeb = 'EditSingleOccurrenceWeb',
    NGCUpliftCalendar = 'NGCUpliftCalendar',
    NGCWebAccess = 'NGCWebAccess',
}

export enum CalendarKillSwitchFlag {
    CalendarBookingsDisabled = 'CalendarBookingsDisabled',
    CalendarExternalBookingsDisabled = 'CalendarExternalBookingsDisabled',
    ZoomIntegrationDisabled = 'ZoomIntegrationDisabled',
}

export enum CommonFeatureFlag {
    AlwaysOnUpsell = 'AlwaysOnUpsell',
    AuthenticatorSettingsEnabled = 'AuthenticatorSettingsEnabled',
    AutoAddMeetingLink = 'AutoAddMeetingLink',
    AvatarColorWeb = 'AvatarColorWeb',
    AvatarColorWebUserDropDown = 'AvatarColorWebUserDropDown',
    B2BAlwaysOnEnabled = 'B2BAlwaysOnEnabled',
    B2BOnboardingDisabled = 'B2BOnboardingDisabled',
    B2BProtonSubdomains = 'B2BProtonSubdomains',
    BreachAlertsNotificationsCommon = 'BreachAlertsNotificationsCommon',
    BrowserSupportNotices = 'BrowserSupportNotices',
    CentralisedOffersDelivery = 'CentralisedOffersDelivery',
    CollectLogs = 'CollectLogs',
    CryptoDisableUndecryptableKeys = 'CryptoDisableUndecryptableKeys',
    DarkWebEmailNotifications = 'DarkWebEmailNotifications',
    DesktopDownloadApiEnabled = 'DesktopDownloadApiEnabled',
    DisableElectronMail = 'DisableElectronMail',
    DisablePostSubscriptionB2BOnboarding = 'DisablePostSubscriptionB2BOnboarding',
    DomainDnsLookup = 'DomainDnsLookup',
    DriveFilePicker = 'DriveFilePicker',
    EasySwitchB2CForDriveWebSidebarRollout = 'EasySwitchB2CForDriveWebSidebarRollout',
    EventLoopInterval = 'EventLoopInterval',
    ForceReload = 'ForceReload',
    GoUnlimitedOffer2025 = 'GoUnlimitedOffer2025',
    InboxBringYourOwnEmail = 'InboxBringYourOwnEmail',
    InboxBringYourOwnEmailCleanup = 'InboxBringYourOwnEmailCleanup',
    InboxBringYourOwnEmailCleanupExperiment = 'InboxBringYourOwnEmailCleanupExperiment',
    InboxByoeNewMessageReminderClient = 'InboxByoeNewMessageReminderClient',
    InboxDesktopDefaultEmailSetupHelperDisabledV2 = 'InboxDesktopDefaultEmailSetupHelperDisabledV2',
    InboxDesktopInAppPayments = 'InboxDesktopInAppPayments',
    InboxDesktopMacSigningMigrationBanner = 'InboxDesktopMacSigningMigrationBanner',
    InboxWebPostSubscriptionFlow = 'InboxWebPostSubscriptionFlow',
    KeyTransparencyLogOnly = 'KeyTransparencyLogOnly',
    KeyTransparencyShowUI = 'KeyTransparencyShowUI',
    LumoDeactivateGuestModeFrontend = 'LumoDeactivateGuestModeFrontend',
    LumoEarlyAccess = 'LumoEarlyAccess',
    LumoHighLoad = 'LumoHighLoad',
    LumoSmoothedRendering = 'LumoSmoothedRendering',
    LumoTooling = 'LumoTooling',
    MailPostSignupZeroNinetyNinePromo = 'MailPostSignupZeroNinetyNinePromo',
    MaxContactsImport = 'MaxContactsImport',
    MeetSpotlightType = 'MeetSpotlightType',
    NewCancellationFlowUpsell = 'NewCancellationFlowUpsell',
    NewScheduleOption = 'NewScheduleOption',
    NgcUplift = 'NgcUplift',
    NgcUpliftDrive = 'NgcUpliftDrive',
    NGCWebDrawer = 'NGCWebDrawer',
    NGCWebDrawerNewDomain = 'NGCWebDrawerNewDomain',
    OrganizationLevelEasySwitch = 'OrganizationLevelEasySwitch',
    PassNewOnboarding = 'PassNewOnboarding',
    PassSimpleLoginLifetimeOffer = 'PassSimpleLoginLifetimeOffer',
    PingOMatic = 'PingOMatic',
    PingOMaticDedicatedDomain = 'PingOMaticDedicatedDomain',
    PingOMaticEventLoopInterval = 'PingOMaticEventLoopInterval',
    PingOMaticWebSocket = 'PingOMaticWebSocket',
    ReferralExpansionDiscover = 'ReferralExpansionDiscover',
    ReferralFreeUsersDiscover = 'ReferralFreeUsersDiscover',
    ReferralProgramB2C2B = 'ReferralProgramB2C2B',
    SelfTroubleshoot = 'SelfTroubleshoot',
    SupportTicketAIAgent = 'SupportTicketAIAgent',
    SupportTicketAIAgentOptOut = 'SupportTicketAIAgentOptOut',
    UnlimitedToDuoPermanentOffer = 'UnlimitedToDuoPermanentOffer',
    UnlimitedToDuoDiscountedOffer = 'UnlimitedToDuoDiscountedOffer',
    UpgradePageMailPlusMonthlyExperiment = 'UpgradePageMailPlusMonthlyExperiment',
    VPNDrawer = 'VPNDrawer',
    WalletAztecoWeb = 'WalletAztecoWeb',
    WalletFullSync = 'WalletFullSync',
    WebApiRateLimiter = 'WebApiRateLimiter',
}

enum CommonKillSwitchFlag {
    CreateInboxBringYourOwnEmailDisabled = 'CreateInboxBringYourOwnEmailDisabled',
    EasySwitchOutlookSelectAccountDisabled = 'EasySwitchOutlookSelectAccountDisabled',
    InboxDesktopDefaultEmailSetupHelperDisabled = 'InboxDesktopDefaultEmailSetupHelperDisabled',
    InboxDesktopManualUpdateBannerDisabled = 'InboxDesktopManualUpdateBannerDisabled',
    LogWasmLoadingDisabled = 'LogWasmLoadingDisabled',
    SubscriberNudgeBundleMonthlyDisabled = 'SubscriberNudgeBundleMonthlyDisabled',
    SubscriberNudgeDriveMonthlyDisabled = 'SubscriberNudgeDriveMonthlyDisabled',
    SubscriberNudgeMailMonthlyDisabled = 'SubscriberNudgeMailMonthlyDisabled',
    WebNPSModalDisabled = 'WebNPSModalDisabled',
}

enum DocsFeatureFlag {
    // General
    DocsDarkTheme = 'DocsDarkTheme',
    DocsEmojiPicker = 'DocsEmojiPicker',
    DocsGatePrivateInviteAccess = 'DocsGatePrivateInviteAccess',
    DocsHomepageBulkMove = 'DocsHomepageBulkMove',
    DocsHomepageBulkTrash = 'DocsHomepageBulkTrash',
    DocsHomepageModule = 'DocsHomepageModule',
    DocsODTEnabled = 'DocsODTEnabled',
    DocsOpenTracer = 'DocsOpenTracer',
    DocsPageBreaksEnabled = 'DocsPageBreaksEnabled',
    DocsPublicEditing = 'DocsPublicEditing',
    DocsSubscriptSuperscriptEnabled = 'DocsSubscriptSuperscriptEnabled',
    DownloadLogs = 'DownloadLogs',
    DriveDocsDisabled = 'DriveDocsDisabled',
    DriveWebTextFileEdit = 'DriveWebTextFileEdit',
    // Comments
    DocsEnableNotificationsOnNewComment = 'DocsEnableNotificationsOnNewComment',
    // Public sharing
    DriveDocsPublicSharingDisabled = 'DriveDocsPublicSharingDisabled',
    // Suggestions
    DocsSuggestionsDisabled = 'DocsSuggestionsDisabled',
    // Sheets
    DocsSheetsDisabled = 'DocsSheetsDisabled',
    SheetsActionsStorageEnabled = 'SheetsActionsStorageEnabled',
    SheetsCustomDateTimeFormatEnabled = 'SheetsCustomDateTimeFormatEnabled',
    SheetsCustomNumberFormatEnabled = 'SheetsCustomNumberFormatEnabled',
    SheetsDriftDetectionEnabled = 'SheetsDriftDetectionEnabled',
    SheetsMountAfterInitialLoadDisabled = 'SheetsMountAfterInitialLoadDisabled',
    SheetsODSExportEnabled = 'SheetsODSExportEnabled',
    SheetsODSImportEnabled = 'SheetsODSImportEnabled',
    SheetsPatchesStorageEnabled = 'SheetsPatchesStorageEnabled',
    SheetsSdkFormatting = 'SheetsSdkFormatting',
    SheetsStatusBarEnabled = 'SheetsStatusBarEnabled',
    SheetsTablesEnabled = 'SheetsTablesEnabled',
    // Update compression and chunking
    DocsClientSquashingDisabled = 'DocsClientSquashingDisabled',
    DocsClientSquashingEnabled = 'DocsClientSquashingEnabled',
    DocsUpdateChunkingEnabled = 'DocsUpdateChunkingEnabled',
    DocsUpdateCompressionEnabled = 'DocsUpdateCompressionEnabled',
    SheetsClientSquashingDisabled = 'SheetsClientSquashingDisabled',
    SheetsClientSquashingEnabled = 'SheetsClientSquashingEnabled',
    SheetsUpdateChunkingEnabled = 'SheetsUpdateChunkingEnabled',
    SheetsUpdateCompressionEnabled = 'SheetsUpdateCompressionEnabled',
    // SDK Migration
    DocsRealtimeSdkEnabled = 'DocsRealtimeSdkEnabled',
    SheetsRealtimeSdkEnabled = 'SheetsRealtimeSdkEnabled',
}

enum DriveFeatureFlag {
    // Kill switches
    DriveDownloadScanDisabled = 'DriveDownloadScanDisabled',
    DriveExternalInvitationsDisabled = 'DriveSharingExternalInvitationsDisabled',
    DrivePublicShareEditModeDisabled = 'DrivePublicShareEditModeDisabled',
    DriveSharingDisabled = 'DriveSharingDisabled',
    DriveSharingEditingDisabled = 'DriveSharingEditingDisabled',
    // Rollouts
    DriveWebMoveCopyModal = 'DriveWebMoveCopyModal',
    DriveWebRecentlyAccessed = 'DriveWebRecentlyAccessed',
    DriveWebSearchFoundation = 'DriveWebSearchFoundation',
    DriveWebVideoStreaming = 'DriveWebVideoStreaming',
    // Offers
    DrivePostSignupOneDollarPromo = 'DrivePostSignupOneDollarPromo',
    // Promos
    DriveWebSharePageUpsell = 'DriveWebSharePageUpsell',
    DriveWebShareURLSignupModal = 'DriveWebShareURLSignupModal',
    // Others
    DriveWebEncryptedThumbnailCache = 'DriveWebEncryptedThumbnailCache',
    DriveWebRecoveryASV = 'DriveWebRecoveryASV',
    DriveWebReportAbuseDirectShare = 'DriveWebReportAbuseDirectShare',
    DriveWebSDKMismatchDetection = 'DriveWebSDKMismatchDetection',
    // SDK rollouts — names should match @protontech/drive-sdk FeatureFlags enum, or have a manual mapping
    DriveCryptoEncryptBlocksWithPgpAead = 'DriveCryptoEncryptBlocksWithPgpAead',
    DriveSmallFileUpload = 'DriveSmallFileUpload',
    // Lumo in Drive
    DriveWebLumo = 'DriveWebLumo',
    DriveWebLumoDestructiveActionsDisabled = 'DriveWebLumoDestructiveActionsDisabled',
}

enum LumoFeatureFlag {
    LumoAiPaperTrail = 'LumoAiPaperTrail',
    LumoAiPaperTrailPopup = 'LumoAiPaperTrailPopup',
    LumoAiPaperTrailRoute = 'LumoAiPaperTrailRoute',
    LumoAllowAutomaticCreditTopUps = 'LumoAllowAutomaticCreditTopUps',
    LumoAllowPurchasingCredits = 'LumoAllowPurchasingCredits',
    LumoApertusModel = 'LumoApertusModel',
    LumoAPIKeyManagement = 'LumoAPIKeyManagement',
    LumoArtifactSlides = 'LumoArtifactSlides',
    LumoResumableGeneration = 'LumoResumableGeneration',
    LumoArtifactsView = 'LumoArtifactsView',
    LumoArtifactsViewSpotlight = 'LumoArtifactsViewSpotlight',
    LumoAskUserQuestionsTool = 'LumoAskUserQuestionsTool',
    LumoCodeOnboardingModal = 'LumoCodeOnboardingModal',
    LumoCreateScheduleTool = 'LumoCreateScheduleTool',
    LumoCustomAgents = 'LumoCustomAgents',
    LumoCustomize = 'LumoCustomize',
    LumoDarkMode = 'LumoDarkMode',
    LumoDebugPanel = 'LumoDebugPanel',
    LumoAnswerNow = 'LumoAnswerNow',
    LumoAnswerNowQuietThreshold = 'LumoAnswerNowQuietThreshold',
    LumoAnswerNowFallback = 'LumoAnswerNowFallback',
    LumoDesktopAppOnboarding = 'LumoDesktopAppOnboarding',
    LumoDesktopExperimentalConnectors = 'LumoDesktopExperimentalConnectors',
    LumoDesktopOnboardingModal = 'LumoDesktopOnboardingModal',
    LumoDictationV2 = 'LumoDictationV2',
    LumoHappinessPrompt = 'LumoHappinessPrompt',
    LumoHappinessPromptTelemetry = 'LumoHappinessPromptTelemetry',
    LumoImageTools = 'LumoImageTools',
    LumoMaxAvailableFree = 'LumoMaxAvailableFree',
    LumoMaxAvailableGuest = 'LumoMaxAvailableGuest',
    LumoMeowmory = 'LumoMeowmory',
    LumoMoveToProject = 'LumoMoveToProject',
    LumoNativeAuthAndroid = 'LumoNativeAuthAndroid',
    LumoNativeAuthIOS = 'LumoNativeAuthIOS',
    LumoNativeComposer = 'LumoNativeComposer',
    LumoNativeComposerImage = 'LumoNativeComposerImage',
    LumoNativeComposerModelSelection = 'LumoNativeComposerModelSelection',
    LumoNewMarketingLinks = 'LumoNewMarketingLinks',
    LumoPreviewModel = 'LumoPreviewModel',
    LumoProjects = 'LumoProjects',
    LumoRetrievalTools = 'LumoRetrievalTools',
    LumoSchedules = 'LumoSchedules',
    LumoShowNextPromptSuggestions = 'LumoShowNextPromptSuggestions',
    LumoSmoothedRendering = 'LumoSmoothedRendering',
    LumoSpecialTheme = 'LumoSpecialTheme',
    LumoSurveyFreeUsers = 'LumoSurveyFreeUsers',
    LumoSurveyGuestUsers = 'LumoSurveyGuestUsers',
    LumoSurveyPaidUsers = 'LumoSurveyPaidUsers',
    LumoToolResultPruning = 'LumoToolResultPruning',
    LumoVisualizationInstructions = 'LumoVisualizationInstructions',
    WhatsNewV1p2 = 'WhatsNewV1p2',
    WhatsNewV1p3 = 'WhatsNewV1p3',
    WhatsNewV2 = 'WhatsNewV2',
}

export enum MailFeatureFlag {
    // Bookmark nudge A/B test (Control/Treatment). Turning it off in Unleash stops the nudge
    BookmarkNudgeExperiment = 'BookmarkNudgeExperiment',
    MailDomainMxTopBanner = 'MailDomainMxTopBanner',
    MailMetrics = 'MailMetrics',
    MailOnboardingTelemetryWithoutSignupMarker = 'MailOnboardingTelemetryWithoutSignupMarker',
    NgcUpliftMail = 'NgcUpliftMail',
    OnboardingStepsExperiment = 'OnboardingStepsExperiment',
    PasswordNudge = 'PasswordNudge',
    PasswordNudgeForPaidUsers = 'PasswordNudgeForPaidUsers',
    PostSignupSurveyExperiment = 'PostSignupSurveyExperiment',
    RemoveReplyStyles = 'RemoveReplyStyles',
    // Category view flags, used to control the whole category view
    CategoryOnboardingDisableCategorize = 'CategoryOnboardingDisableCategorize',
    UseUserEmbedding = 'UseUserEmbedding',
    MailStoreDebugMode = 'MailStoreDebugMode',
    // Attempt to fix the unability to save/send drafts on huge accounts
    PreventEventLoopCallOnCompose = 'PreventEventLoopCallOnCompose',
    //ML R&D
    LumoInMail = 'LumoInMail',
    LumoInMailStandalonePrompt = 'LumoInMailStandalonePrompt',
    LumoSafetyCheck = 'LumoSafetyCheck',
    OneTimePasscode = 'OneTimePasscode',
    ScribeToLumo = 'ScribeToLumo',
    // reworked local search using foundation search
    ContentSearch = 'ContentSearch',
    // The new search dialog (folder and filter pills), for content search v2 and server search
    MailWebSearchDialog = 'MailWebSearchDialog',
    // Gates the booking page entry point in the composer footer (moved into the More options menu on small screens)
    BookingsInComposerEnabled = 'BookingsInComposerEnabled',
    // Runs the composer editor on roosterjs 9, through its roosterjs 8 compatible adapter
    MailComposerRoosterV9 = 'MailComposerRoosterV9',
    // Save to Drive in Mail: the button on received attachments, and loading Drive's code for it
    MailSaveToDrive = 'MailSaveToDrive',
    // Send from Drive in Mail: the composer's Drive button that opens Drive's file picker
    MailSendFromDrive = 'MailSendFromDrive',
}

enum MailKillSwitchFlag {
    CategoryViewDisabled = 'CategoryViewDisabled',
    CategoryViewConversationPrefetchDisabled = 'CategoryViewConversationPrefetchDisabled',
    ComposerInlineImageReuploadDisabled = 'ComposerInlineImageReuploadDisabled',
    EncryptedSearchMigrationSystemDisabled = 'EncryptedSearchMigrationSystemDisabled',
    MailInfitiniteLoopRateLimiterDisabled = 'MailInfitiniteLoopRateLimiterDisabled',
    MailPostSignupOneDollarPromoDisabled = 'MailPostSignupOneDollarPromoDisabled',
    RawLinkParsingDisabled = 'RawLinkParsingDisabled',
    RetryElementsOnReconnectDisabled = 'RetryElementsOnReconnectDisabled',
    CategoryReportUnreadCountDisabled = 'CategoryReportUnreadCountDisabled',
}

enum MeetFeatureFlag {
    MeetActivityEventsJoinLeave = 'MeetActivityEventsJoinLeave',
    MeetAdaptiveJitterBuffer = 'MeetAdaptiveJitterBuffer',
    MeetAdaptiveStream = 'MeetAdaptiveStream',
    MeetAdminLowerHand = 'MeetAdminLowerHand',
    MeetAllowMLSLogExport = 'MeetAllowMLSLogExport',
    MeetAllowNewHostAssignment = 'MeetAllowNewHostAssignment',
    MeetAudioDtx = 'MeetAudioDtx',
    MeetBackgroundEffectsOnMobileBrowsers = 'MeetBackgroundEffectsOnMobileBrowsers',
    MeetBlurMulticlassPersonConfidenceBoost = 'MeetBlurMulticlassPersonConfidenceBoost',
    MeetBlurPersonConfidenceBoost = 'MeetBlurPersonConfidenceBoost',
    MeetBreakoutRooms = 'MeetBreakoutRooms',
    MeetChatFileSharing = 'MeetChatFileSharing',
    MeetChatMentions = 'MeetChatMentions',
    MeetChatThreads = 'MeetChatThreads',
    MeetClientMetricsLog = 'MeetClientMetricsLog',
    MeetCollectLogsKillSwitch = 'MeetCollectLogsKillSwitch',
    MeetConnectionOwner = 'MeetConnectionOwner',
    MeetCoreWorker = 'MeetCoreWorker',
    MeetCountdownUpsell = 'MeetCountdownUpsell',
    MeetCpuLoadShedding = 'MeetCpuLoadShedding',
    MeetCpuOptimizations = 'MeetCpuOptimizations',
    MeetCustomReactions = 'MeetCustomReactions',
    MeetCustomVirtualBackground = 'MeetCustomVirtualBackground',
    MeetDebugMode = 'MeetDebugMode',
    MeetDeepFilterNetMobile = 'MeetDeepFilterNetMobile',
    MeetDesktopMacSigningMigrationBanner = 'MeetDesktopMacSigningMigrationBanner',
    MeetDesktopScreenPickerEnabled = 'MeetDesktopScreenPickerEnabled',
    MeetDisableBuiltInBrowserNoiseCancellation = 'MeetDisableBuiltInBrowserNoiseCancellation',
    MeetDocumentPictureInPicture = 'MeetDocumentPictureInPicture',
    MeetDtlnPerfMonitor = 'MeetDtlnPerfMonitor',
    MeetDynacast = 'MeetDynacast',
    MeetE2eeDebugStats = 'MeetE2eeDebugStats',
    MeetE2eeDisableRecovery = 'MeetE2eeDisableRecovery',
    MeetE2eeRecoveryAggressive = 'MeetE2eeRecoveryAggressive',
    MeetEnableAudioMixing = 'MeetEnableAudioMixing',
    MeetEnableScreenShareAudio = 'MeetEnableScreenShareAudio',
    MeetEnableSpatialAudio = 'MeetEnableSpatialAudio',
    MeetFeedbackOnSkip = 'MeetFeedbackOnSkip',
    MeetFixedAudioContextSampleRate = 'MeetFixedAudioContextSampleRate',
    MeetForceDisableNoiseCancellationOnEdge = 'MeetForceDisableNoiseCancellationOnEdge',
    MeetFrozenAudioPlaybackBanner = 'MeetFrozenAudioPlaybackBanner',
    MeetFrozenVideoIndicator = 'MeetFrozenVideoIndicator',
    MeetH264 = 'MeetH264',
    MeetHiddenParticipantWarning = 'MeetHiddenParticipantWarning',
    MeetHigherBitrate = 'MeetHigherBitrate',
    MeetInfiniteMirrorFix = 'MeetInfiniteMirrorFix',
    MeetJoinTelemetry = 'MeetJoinTelemetry',
    MeetLiveCaptions = 'MeetLiveCaptions',
    MeetLogMlsRelatedEvents = 'MeetLogMlsRelatedEvents',
    MeetLumoEmojiQuickReactions = 'MeetLumoEmojiQuickReactions',
    MeetMeetingTimeout = 'MeetMeetingTimeout',
    MeetNetworkLoadShedding = 'MeetNetworkLoadShedding',
    MeetNewChatHandling = 'MeetNewChatHandling',
    MeetOpenDesktopAppOnLoad = 'MeetOpenDesktopAppOnLoad',
    MeetPastMeetings = 'MeetPastMeetings',
    MeetPrepareLiveKitConnection = 'MeetPrepareLiveKitConnection',
    MeetProtonCalendarDeepLink = 'MeetProtonCalendarDeepLink',
    MeetQualityTelemetry = 'MeetQualityTelemetry',
    MeetQualityTelemetryKillSwitch = 'MeetQualityTelemetryKillSwitch',
    MeetRecordingEncryption = 'MeetRecordingEncryption',
    MeetRecordingShowAllRecordings = 'MeetRecordingShowAllRecordings',
    MeetRoomPolicyV2 = 'MeetRoomPolicyV2',
    MeetSaveCaptionLanguagePreference = 'MeetSaveCaptionLanguagePreference',
    MeetScheduleInAdvance = 'MeetScheduleInAdvance',
    MeetScreenShareAudioSupportedElectronVersion = 'MeetScreenShareAudioSupportedElectronVersion',
    MeetScreenShareLowLayer = 'MeetScreenShareLowLayer',
    MeetSeamlessKeyRotationEnabled = 'MeetSeamlessKeyRotationEnabled',
    MeetSelfViewMirrorToggle = 'MeetSelfViewMirrorToggle',
    MeetShowReconnectionBannerIfServerConnectionLost = 'MeetShowReconnectionBannerIfServerConnectionLost',
    MeetShowReloadTrackButton = 'MeetShowReloadTrackButton',
    MeetSimulcast = 'MeetSimulcast',
    MeetSoundNotificationsEnabled = 'MeetSoundNotificationsEnabled',
    MeetSpeakerLayoutFloatingSelfViewTile = 'MeetSpeakerLayoutFloatingSelfViewTile',
    MeetUpsell = 'MeetUpsell',
    MeetUseCachedServerTime = 'MeetUseCachedServerTime',
    MeetUseMessageQueues = 'MeetUseMessageQueues',
    MeetVersionCheckBeforeJoin = 'MeetVersionCheckBeforeJoin',
    MeetVirtualBackground = 'MeetVirtualBackground',
    MeetVp9 = 'MeetVp9',
    MeetWaitingRoom = 'MeetWaitingRoom',
    MeetWebClientDebug = 'MeetWebClientDebug',
    MeetWhiteboard = 'MeetWhiteboard',
    MeetParticipantCountMismatch = 'MeetParticipantCountMismatch',
    MeetTranscription = 'MeetTranscription',
    MeetExtendedTelemetry = 'MeetExtendedTelemetry',
    MeetHostAbsentOnLeave = 'MeetHostAbsentOnLeave',
    MeetJoinLeaveSoundsNotifications = 'MeetJoinLeaveSoundsNotifications',
}

enum PaymentsFeatureFlag {
    ApplePayCapabilities = 'ApplePayCapabilities',
    CheckoutAddonsPlacement = 'CheckoutAddonsPlacement',
    DomainVpnBiz2023 = 'DomainVpnBiz2023',
    EmailForInvoices = 'EmailForInvoices',
    EmailForInvoicesKillSwitch = 'EmailForInvoicesKillSwitch',
    EnableIdeal = 'EnableIdeal',
    LumoMultiSubscriptions = 'LumoMultiSubscriptions',
    LumoPlans2026 = 'LumoPlans2026',
    PaymentsOffers = 'PaymentsOffers',
    PaypalKrw = 'PaypalKrw',
    SepaPayments = 'SepaPayments',
    SepaPaymentsB2C = 'SepaPaymentsB2C',
}

enum TranslateFeatureFlag {
    // Choosing files from Proton Drive and saving translations to it
    TranslateDrive = 'TranslateDrive',
}

enum VPNFeatureFlag {
    PurchaseAttributionSurveyEnabled = 'PurchaseAttributionSurveyEnabled',
}

enum WalletFeatureFlag {
    ImportPaperWallet = 'ImportPaperWallet',
    WalletDarkMode = 'WalletDarkMode',
    WalletExportTransaction = 'WalletExportTransaction',
    WalletMessageSigner = 'WalletMessageSigner',
}

export type FeatureFlag =
    | AccountProjectFeatureFlag
    | `${ActivationFeatureFlag}`
    | `${ActivationKillSwitchFlag}`
    | `${AdminFeatureFlag}`
    | `${B2BAdminConsoleFeatureFlag}`
    | `${CalendarFeatureFlag}`
    | `${CalendarKillSwitchFlag}`
    | `${CommonFeatureFlag}`
    | `${CommonKillSwitchFlag}`
    | `${DocsFeatureFlag}`
    | `${DriveFeatureFlag}`
    | `${LumoFeatureFlag}`
    | `${MailFeatureFlag}`
    | `${MailKillSwitchFlag}`
    | `${MeetFeatureFlag}`
    | `${PaymentsFeatureFlag}`
    | `${TranslateFeatureFlag}`
    | `${VPNFeatureFlag}`
    | `${WalletFeatureFlag}`;
