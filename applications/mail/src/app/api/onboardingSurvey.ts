const JOIN_REASONS = [
    'leave_big_tech',
    'private_secure',
    'no_ads_or_spam',
    'other_proton_products',
    'new_address',
    'other',
] as const;

const HEARD_FROM = [
    'friend_family_colleague',
    'search_engine_app_store',
    'social_media_forum',
    'review_article',
    'youtube_podcast_creator',
    'online_ad',
    'ai_tools',
    'other',
] as const;

const PLANNED_USE = [
    'main_email',
    'signups_accounts',
    'private_sensitive_mail',
    'exploring',
    'first_email',
    'work_business',
    'other',
] as const;

const PREVIOUS_PROVIDERS = ['gmail', 'outlook', 'icloud', 'yahoo', 'other_private_service', 'none', 'other'] as const;

export type Variant = 'T1' | 'T2' | 'T3' | 'T4';
export type HeardFromType = (typeof HEARD_FROM)[number];
export type PlannedUseType = (typeof PLANNED_USE)[number];
export type JoinReasonType = (typeof JOIN_REASONS)[number];
export type PreviousProviderType = (typeof PREVIOUS_PROVIDERS)[number];

export interface OnboardingSurveyPayload {
    Variant: Variant;
    HeardFrom?: HeardFromType;
    /** Free text sent to the backend unencrypted. */
    HeardFromDetail?: string;
    PlannedUse?: PlannedUseType;
    /** Free text sent to the backend unencrypted. */
    PlannedUseDetail?: string;
    JoinReasons?: JoinReasonType[];
    /** Free text sent to the backend unencrypted. */
    JoinReasonDetail?: string;
    PreviousProviders?: PreviousProviderType[];
    /** Free text sent to the backend unencrypted. */
    PreviousProviderDetail?: string;
}

/** What the user answered so far, the payload without the arm */
export type OnboardingSurveyAnswers = Partial<Omit<OnboardingSurveyPayload, 'Variant'>>;

export const submitOnboardingSurvey = (data: OnboardingSurveyPayload) => ({
    method: 'post',
    url: 'mail/v4/onboarding-survey/submit',
    data,
});

export const dismissOnboardingSurvey = (variant: Variant) => ({
    method: 'post',
    url: 'mail/v4/onboarding-survey/dismiss',
    data: { Variant: variant },
});
