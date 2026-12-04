import { c } from 'ttag';

import { BRAND_NAME } from '@proton/shared/lib/constants';

import type {
    HeardFromType,
    JoinReasonType,
    PlannedUseType,
    PreviousProviderType,
} from '../../../api/onboardingSurvey';

export interface PostSignupChoice {
    title: string;
    subtitle?: string;
    placeholder?: string;
}

export const getHeardFromChoices = (): Record<HeardFromType, PostSignupChoice> => ({
    friend_family_colleague: {
        title: c('Onboarding modal').t`A friend, family member or colleague`,
    },
    search_engine_app_store: {
        title: c('Onboarding modal').t`A search engine or app store`,
    },
    social_media_forum: {
        title: c('Onboarding modal').t`Social media or a forum, e.g. Instagram or Reddit`,
    },
    review_article: { title: c('Onboarding modal').t`A review or article` },
    youtube_podcast_creator: {
        title: c('Onboarding modal').t`YouTube, a podcast or a creator`,
    },
    online_ad: { title: c('Onboarding modal').t`An online ad` },
    ai_tools: { title: c('Onboarding modal').t`AI tools` },
    other: {
        title: c('Onboarding modal').t`Others (tell us)`,
        placeholder: c('Onboarding modal').t`Tell us in a few words`,
    },
});

export const getPlannedUseChoices = (): Record<PlannedUseType, PostSignupChoice> => ({
    main_email: {
        title: c('Onboarding modal').t`Make ${BRAND_NAME} my main email`,
        subtitle: c('Onboarding modal').t`Switch from my current email to here over time`,
    },
    signups_accounts: {
        title: c('Onboarding modal').t`Use it mostly for sign-ups and accounts`,
        subtitle: c('Onboarding modal').t`Keep my current email, use ${BRAND_NAME} for online accounts and newsletters`,
    },
    private_sensitive_mail: {
        title: c('Onboarding modal').t`Use it for private or sensitive mail`,
        subtitle: c('Onboarding modal').t`Keep my current email, use ${BRAND_NAME} for mail that needs extra privacy`,
    },
    exploring: {
        title: c('Onboarding modal').t`Just exploring for now`,
        subtitle: c('Onboarding modal').t`Haven't decided yet`,
    },
    first_email: { title: c('Onboarding modal').t`This is my first email` },
    work_business: { title: c('Onboarding modal').t`For work or my business` },
    other: {
        title: c('Onboarding modal').t`Others (tell us)`,
        placeholder: c('Onboarding modal').t`Tell us in a few words`,
    },
});

export const getJoinReasonChoices = (): Record<JoinReasonType, PostSignupChoice> => ({
    leave_big_tech: {
        title: c('Onboarding modal').t`I don't want to use Big Tech anymore`,
    },
    private_secure: {
        title: c('Onboarding modal').t`I want my emails private and secure`,
    },
    no_ads_or_spam: {
        title: c('Onboarding modal').t`I want an inbox without ads or spam`,
    },
    other_proton_products: {
        title: c('Onboarding modal').t`I use other ${BRAND_NAME} apps, or want them all in one place`,
    },
    new_address: { title: c('Onboarding modal').t`I need a new email address` },
    other: {
        title: c('Onboarding modal').t`Others (tell us)`,
        placeholder: c('Onboarding modal').t`Tell us in a few words`,
    },
});

export const getPreviousEmailChoices = (): Record<PreviousProviderType, PostSignupChoice> => ({
    // Brand names, not translated
    gmail: { title: 'Gmail' },
    outlook: { title: c('Onboarding modal').t`Outlook or Hotmail` },
    icloud: { title: 'iCloud' },
    yahoo: { title: 'Yahoo' },
    other_private_service: {
        title: c('Onboarding modal').t`Another private email service (e.g. Tuta)`,
    },
    none: { title: c('Onboarding modal').t`None, this is my first email` },
    other: {
        title: c('Onboarding modal').t`Others (tell us)`,
        placeholder: c('Onboarding modal').t`Tell us in a few words`,
    },
});
