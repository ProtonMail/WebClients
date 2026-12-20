import { afterEach, describe, expect, it } from 'vitest';

import type { FeedbackSubject } from './feedback';
import {
    FEEDBACK_BODY_MAX_LENGTH,
    getNegativeFeedback,
    getPositiveFeedback,
    hasSeenFeedbackIntro,
    markFeedbackIntroSeen,
} from './feedback';
import { DEFAULT_STYLE } from './translationStyle';

const subject: FeedbackSubject = {
    sourceText: 'Bonjour le monde',
    translation: 'Hello world',
    source: 'auto',
    detectedLanguage: 'fr',
    target: 'en',
    style: { ...DEFAULT_STYLE, formality: 'formal', context: 'a letter' },
    modelID: 'model-a',
    isAlternative: false,
    isRewritten: true,
};

const metadata = { appVersion: '1.2.3' };

describe('getPositiveFeedback', () => {
    it('sends who wrote it, and nothing of the text', () => {
        const feedback = getPositiveFeedback(subject, metadata);

        expect(feedback).toEqual({
            Category: 'positive',
            Sentiment: 'Positive',
            Environment: 'Remote',
            Component: 'Translate',
            ModelID: 'model-a',
            RequestedModel: 'lumo-preview',
            Platform: 'web',
            AppVersion: '1.2.3',
            Body: '',
        });
        expect(JSON.stringify(feedback)).not.toContain('Bonjour');
        expect(JSON.stringify(feedback)).not.toContain('Hello');
        expect(JSON.stringify(feedback)).not.toContain('a letter');
    });
});

describe('getNegativeFeedback', () => {
    it('sends the text, its translation and what it was translated with, when the reader agrees', () => {
        const feedback = getNegativeFeedback(
            subject,
            { category: 'unnatural', body: '  Too stiff  ', includeText: true },
            metadata
        );

        expect(feedback).toMatchObject({
            Category: 'unnatural',
            Sentiment: 'Negative',
            Component: 'Translate',
            ModelID: 'model-a',
            Body: 'Too stiff',
            Prompt: 'Bonjour le monde',
            ModelOutput: 'Hello world',
        });
        expect(JSON.parse(feedback.Conversation ?? '')).toEqual({
            mode: 'text',
            source: 'auto',
            detectedLanguage: 'fr',
            target: 'en',
            style: subject.style,
            isAlternative: false,
            isRewritten: true,
        });
    });

    it('cuts the comment to its limit', () => {
        const body = 'a'.repeat(FEEDBACK_BODY_MAX_LENGTH + 10);
        const feedback = getNegativeFeedback(
            subject,
            { category: 'wrong-meaning', body, includeText: false },
            metadata
        );

        expect(feedback.Body).toHaveLength(FEEDBACK_BODY_MAX_LENGTH);
    });
});

describe('getNegativeFeedback without the text', () => {
    it('sends neither the text nor its translation', () => {
        const feedback = getNegativeFeedback(
            subject,
            { category: 'unnatural', body: '', includeText: false },
            metadata
        );

        expect(feedback).not.toHaveProperty('Prompt');
        expect(feedback).not.toHaveProperty('ModelOutput');
        expect(feedback.Category).toBe('unnatural');
        expect(JSON.parse(feedback.Conversation ?? '')).toMatchObject({ target: 'en' });
    });
});

describe('feedback intro', () => {
    afterEach(() => window.localStorage.clear());

    it('is remembered once seen', () => {
        expect(hasSeenFeedbackIntro()).toBe(false);
        markFeedbackIntroSeen();
        expect(hasSeenFeedbackIntro()).toBe(true);
    });
});
