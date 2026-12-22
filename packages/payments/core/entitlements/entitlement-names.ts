// AUTO-GENERATED FILE — DO NOT EDIT BY HAND.
// Source of truth: Chargebee features.
// Regenerate: `pnpm --filter @proton/payments run generate:entitlement-names`.
// Customize enum keys or descriptions in core/entitlements/scripts/overrides.json.

export enum EntitlementName {
    ActivityMonitorPass = 'activity-monitor-pass',
    ActivityMonitorVpn = 'activity-monitor-vpn',
    AdminRoles = 'admin-roles',
    /** Determines eligibility for breach alerts. */
    BreachAlerts = 'breach-alerts',
    /** Indicates whether this is a business. */
    Business = 'business',
    CatchAll = 'catch-all',
    CustomDomainAddresses = 'custom-domain-addresses',
    /**
     * @deprecated Archived in Chargebee and scheduled for removal.
     */
    CustomLogo = 'custom-logo',
    /** Custom Organization logo */
    CustomOrganizationLogo = 'custom-organization-logo',
    CustomOrganizationName = 'custom-organization-name',
    /** Determines whether the plan is eligible for the data retention policy. */
    DataRetentionPolicy = 'data-retention-policy',
    ExternalInvitedMembers = 'external-invited-members',
    /** Indicates whether external managed members are supported for this plan. */
    ExternalManagedMembers = 'external-managed-members',
    FamilyMemberTrial = 'family-member-trial',
    /** Drive features */
    FlagsDrive = 'flags-drive',
    /** Inbox features */
    FlagsInbox = 'flags-inbox',
    /** Lumo features */
    FlagsLumo = 'flags-lumo',
    /** Meet features */
    FlagsMeet = 'flags-meet',
    /** Pass features */
    FlagsPass = 'flags-pass',
    /** VPN features */
    FlagsVpn = 'flags-vpn',
    /** Wallet features */
    FlagsWallet = 'flags-wallet',
    FreeUploadGrowthInitiative = 'free-upload-growth-initiative',
    /** Indicates whether the plan supports full members. */
    FullMembers = 'full-members',
    /** Determines eligibility for the groups feature. */
    Groups = 'groups',
    InvitationRefillInterval = 'invitation-refill-interval',
    /** Loyalty Bonus Space for every year of loyalty */
    LoyaltyBonusSpace = 'loyalty-bonus-space',
    LumoApi = 'lumo-api',
    LumoApiSuspended = 'lumo-api-suspended',
    /** Access to Lumo Code */
    LumoCode = 'lumo-code',
    LumoCredits = 'lumo-credits',
    LumoLiteCachedTokens = 'Lumo-Lite-Cached-Tokens',
    LumoLiteInputTokens = 'Lumo-Lite-Input-Tokens',
    /** Messages per day on the Lite model */
    LumoLiteModelDailyMessages = 'lumo-lite-model-daily-messages',
    LumoLiteOutputTokens = 'Lumo-Lite-Output-Tokens',
    LumoMaxCachedTokens = 'Lumo-Max-Cached-Tokens',
    /** Maximum context size, in tokens */
    LumoMaxContextTokens = 'lumo-max-context-tokens',
    LumoMaxInputTokens = 'Lumo-Max-Input-Tokens',
    /** Messages per day on the Max model */
    LumoMaxModelDailyMessages = 'lumo-max-model-daily-messages',
    LumoMaxOutputTokens = 'Lumo-Max-Output-Tokens',
    /** Maximum number of projects */
    LumoMaxProjects = 'lumo-max-projects',
    /** Maximum number of schedules */
    LumoMaxSchedules = 'lumo-max-schedules',
    /** Maximum number of skills */
    LumoMaxSkills = 'lumo-max-skills',
    LumoTranslateInputTokens = 'Lumo-Translate-Input-Tokens',
    /** Images generated or edited per week */
    LumoWeeklyImages = 'lumo-weekly-images',
    /** Indicates whether this plan supports managed members. */
    ManagedMembers = 'managed-members',
    /** The maximum amount of active meetings */
    MaxActiveMeetings = 'max-active-meetings',
    /** Max addresses */
    MaxAddresses = 'max-addresses',
    MaxBookingPages = 'max-booking-pages',
    /** Max calendars */
    MaxCalendars = 'max-calendars',
    /** Max Custom Breach Emails */
    MaxCustomBreachEmails = 'max-custom-breach-emails',
    MaxDedicatedIps = 'max-dedicated-ips',
    /** Max domains */
    MaxDomains = 'max-domains',
    MaxDriveSpace = 'max-drive-space',
    /** The maximum number of emergency contacts a user can have, for emergency access. */
    MaxEmergencyAccessContacts = 'max-emergency-access-contacts',
    MaxInvitations = 'max-invitations',
    /** Max number of users having top priority access to Lumo */
    MaxLumoSeats = 'max-lumo-seats',
    /** The maximum duration of a meeting, in seconds */
    MaxMeetingDuration = 'max-meeting-duration',
    /** The max amount of participants per meeting */
    MaxMeetingParticipants = 'max-meeting-participants',
    /** Max members */
    MaxMembers = 'max-members',
    /** Max Members Subsidiaries */
    MaxMembersSubsidiaries = 'max-members-subsidiaries',
    /** Max number of Revisions that can be kept regardless of age */
    MaxRevisionCount = 'max-revision-count',
    /** Max days Revisions can be kept */
    MaxRevisionDays = 'max-revision-days',
    /** Max scribe */
    MaxScribe = 'max-scribe',
    MaxServiceAccounts = 'max-service-accounts',
    /** Max login sessions */
    MaxSessions = 'max-sessions',
    /** Max space */
    MaxSpace = 'max-space',
    /** Max sub-wallets */
    MaxSubWallets = 'max-sub-wallets',
    /** Max Subsidiaries */
    MaxSubsidiaries = 'max-subsidiaries',
    /** Max members during a trial */
    MaxTrialMembers = 'max-trial-members',
    MaxVaultFolderShares = 'max-vault-folder-shares',
    /** Max Vault Item Shares */
    MaxVaultItemShares = 'max-vault-item-shares',
    /** Max Vault Shares */
    MaxVaultShares = 'max-vault-shares',
    /** Max vaults */
    MaxVaults = 'max-vaults',
    /** Max VPN */
    MaxVpn = 'max-vpn',
    /** Max wallets */
    MaxWallets = 'max-wallets',
    /** If set, the plan has the ability to have multiple users, even if max-users is currently 1 */
    MultiUser = 'multi-user',
    /** Organization Policy toggle for high-paying B2B organizations. */
    OrganizationPolicy = 'organization-policy',
    /** Grants access to paid (Tier 2) VPN servers. */
    PaidVpnServers = 'paid-vpn-servers',
    PassAliasManagement = 'pass-alias-management',
    PassAutoMigrateOwnership = 'pass-auto-migrate-ownership',
    PassAutotype = 'pass-autotype',
    /** This entitlement check does NOT cover all Pass B2B plans.It only says that user has a plan that has entitlements on the level of at least passbiz2024. Thus passpro2024 does NOT include pass-business entitlement. */
    PassBusiness = 'pass-business',
    PassBusinessUpsell = 'pass-business-upsell',
    PassCli = 'pass-cli',
    PassCreditCard = 'pass-credit-card',
    PassCustomFields = 'pass-custom-fields',
    /** Plan includes the Pass-specific features that Pass Essentials would grant */
    PassEssentials = 'pass-essentials',
    PassFileUpload = 'pass-file-upload',
    PassFolderSharing = 'pass-folder-sharing',
    PassFolders = 'pass-folders',
    PassIdentityCustomSections = 'pass-identity-custom-sections',
    PassItemHistory = 'pass-item-history',
    PassItemSharing = 'pass-item-sharing',
    PassMaxAliases = 'pass-max-aliases',
    PassMaxShares = 'pass-max-shares',
    PassMaxTotp = 'pass-max-totp',
    PassMonitorCompromisedPasswords = 'pass-monitor-compromised-passwords',
    PassMonitorDarkWeb = 'pass-monitor-dark-web',
    PassMonitorDeduplication = 'pass-monitor-deduplication',
    PassMonitorInactive2fa = 'pass-monitor-inactive-2fa',
    PassOrgActivityLog = 'pass-org-activity-log',
    PassOrgPolicies = 'pass-org-policies',
    PassOrgReports = 'pass-org-reports',
    PassSecureLink = 'pass-secure-link',
    PassSshAgent = 'pass-ssh-agent',
    PassVaultLimitHidden = 'pass-vault-limit-hidden',
    PassVaultOwnershipAutoMigration = 'pass-vault-ownership-auto-migration',
    /** Indicates whether the plan supports private members. */
    PrivateMembers = 'private-members',
    /** Add-on that gives a separate product, such as Lumo, Scribe or Meet */
    ProductAddon = 'product-addon',
    /** Whether the organization can claim a Proton subdomain (<name>.onproton.me) as a custom domain. */
    ProtonSubdomain = 'proton-subdomain',
    /** Allows users to collaborate with anyone on documents. */
    PublicCollaboration = 'public-collaboration',
    /** Plans available for the referrer in the referral program. */
    ReferralProgram = 'referral-program',
    Sentinel = 'sentinel',
    /** Determines whether SSO is supported. */
    Sso = 'sso',
    /** Determines whether keys for SSO are required */
    SsoKeys = 'sso-keys',
    UltraVpnServers = 'ultra-vpn-servers',
    /** Enables location filtering for VPN (also known as shared servers). */
    VpnLocationFilter = 'vpn-location-filter',
}
