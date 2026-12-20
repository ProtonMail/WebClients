import type { AssistantFeedback } from '@proton/shared/lib/api/feedback';

import type { Language, LanguageCode, SourceLanguage } from './languages';
import { MODEL_TIER } from './lumo';
import type { TranslationStyle } from './translationStyle';

/**
 * Feedback on a translation goes to the same endpoint as Lumo's (`ai/v1/feedback`), as Translate's. A thumb up
 * sends that it was liked and which model wrote it, nothing of the text. A thumb down sends the reason, the comment
 * and the settings it was translated with. The text and its translation go only if the reader ticks the box for it:
 * feedback isn't encrypted for Lumo as translations are, and the text can come from a private document.
 */

/** The values are what the backend receives. */
export const FEEDBACK_CATEGORIES = [
    'wrong-meaning',
    'unnatural',
    'missing-or-added',
    'wrong-language',
    'did-not-follow-style',
    'unsafe-or-problematic',
] as const;

export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];

export const FEEDBACK_BODY_MAX_LENGTH = 1000;

export interface FeedbackSubject {
    sourceText: string;
    translation: string;
    source: SourceLanguage;
    detectedLanguage?: LanguageCode;
    target: Language;
    style: TranslationStyle;
    modelID?: string;
    isAlternative: boolean;
    isRewritten: boolean;
}

interface Metadata {
    appVersion: string;
}

const getMetadata = (subject: FeedbackSubject, { appVersion }: Metadata) => ({
    Environment: 'Remote' as const,
    Component: 'Translate' as const,
    ModelID: subject.modelID,
    RequestedModel: MODEL_TIER,
    Platform: 'web' as const,
    AppVersion: appVersion,
});

export const getPositiveFeedback = (subject: FeedbackSubject, metadata: Metadata): AssistantFeedback => ({
    Category: 'positive',
    Sentiment: 'Positive',
    ...getMetadata(subject, metadata),
    Body: '',
});

export const getNegativeFeedback = (
    subject: FeedbackSubject,
    { category, body, includeText }: { category: FeedbackCategory; body: string; includeText: boolean },
    metadata: Metadata
): AssistantFeedback => ({
    Category: category,
    Sentiment: 'Negative',
    ...getMetadata(subject, metadata),
    Body: body.trim().slice(0, FEEDBACK_BODY_MAX_LENGTH),
    ...(includeText && { Prompt: subject.sourceText, ModelOutput: subject.translation }),
    // Lumo sends the conversation here. A translation has none: what it was asked with takes its place.
    Conversation: JSON.stringify({
        mode: 'text',
        source: subject.source,
        detectedLanguage: subject.detectedLanguage,
        target: subject.target,
        style: subject.style,
        isAlternative: subject.isAlternative,
        isRewritten: subject.isRewritten,
    }),
});

const INTRO_STORAGE_KEY = 'translate:feedback-intro-seen:v1';

export const hasSeenFeedbackIntro = (): boolean => {
    try {
        return window.localStorage.getItem(INTRO_STORAGE_KEY) === '1';
    } catch {
        // Storage can be blocked: the note then shows before every thumb up rather than never.
        return false;
    }
};

export const markFeedbackIntroSeen = () => {
    try {
        window.localStorage.setItem(INTRO_STORAGE_KEY, '1');
    } catch {
        // Nothing to do: see above.
    }
};
