import type { AssistantFeedback, HappinessRating } from '@proton/shared/lib/api/feedback';

import { getLumoScopedStorageKey } from './lumoScopedLocalStorage';

export interface HappinessPromptConfig {
    survey: string;
    surveyArm: string;
    oneIn: number;
    cooldownHours: number;
    maxPrompts: number;
    periodHours: number;
}

export const DEFAULT_HAPPINESS_PROMPT_CONFIG = {
    oneIn: 100,
    cooldownHours: 3,
    maxPrompts: 1,
    periodHours: 24,
};

const STORAGE_KEY = 'lumo-happiness-prompt';
const HOUR_MS = 60 * 60 * 1000;
const evaluatedMessages = new Set<string>();
const CONFIG_FIELDS = new Set(['survey', 'surveyArm', 'oneIn', 'cooldownHours', 'maxPrompts', 'periodHours']);

const isSurveyLabel = (value: unknown): value is string => {
    return typeof value === 'string' && value.trim().length > 0 && value.length <= 100;
};

export const parseHappinessPromptConfig = (payload?: string): HappinessPromptConfig | undefined => {
    if (payload === undefined) {
        return undefined;
    }
    try {
        const value: unknown = JSON.parse(payload);
        if (typeof value !== 'object' || value === null || Array.isArray(value)) {
            return undefined;
        }
        const settings = value as Record<string, unknown>;
        if (Object.keys(settings).some((key) => !CONFIG_FIELDS.has(key))) {
            return undefined;
        }
        const { survey, surveyArm } = settings;
        const { oneIn, cooldownHours, maxPrompts, periodHours } = {
            ...DEFAULT_HAPPINESS_PROMPT_CONFIG,
            ...settings,
        };
        if (
            !isSurveyLabel(survey) ||
            !isSurveyLabel(surveyArm) ||
            typeof oneIn !== 'number' ||
            !Number.isInteger(oneIn) ||
            oneIn < 1 ||
            typeof maxPrompts !== 'number' ||
            !Number.isInteger(maxPrompts) ||
            maxPrompts < 1 ||
            typeof cooldownHours !== 'number' ||
            !Number.isFinite(cooldownHours) ||
            cooldownHours < 0 ||
            typeof periodHours !== 'number' ||
            !Number.isFinite(periodHours) ||
            periodHours <= 0
        ) {
            return undefined;
        }
        return { survey, surveyArm, oneIn, cooldownHours, maxPrompts, periodHours };
    } catch {
        return undefined;
    }
};

export const claimHappinessPrompt = async (
    messageId: string,
    enabled: boolean,
    config: HappinessPromptConfig,
    now = Date.now(),
    random = Math.random,
    canShowPrompt = () => true
): Promise<boolean> => {
    const storageKey = getLumoScopedStorageKey(STORAGE_KEY);
    const messageKey = `${storageKey}:${messageId}`;
    if (evaluatedMessages.has(messageKey)) {
        return false;
    }
    evaluatedMessages.add(messageKey);
    if (!enabled) {
        return false;
    }

    const claim = () => {
        if (!canShowPrompt()) {
            return false;
        }
        try {
            const raw = localStorage.getItem(storageKey);
            const stored: unknown = raw === null ? [] : JSON.parse(raw);
            if (
                !Array.isArray(stored) ||
                stored.some((time) => typeof time !== 'number' || !Number.isFinite(time) || time < 0)
            ) {
                return false;
            }
            const retentionHours = Math.max(config.periodHours, config.cooldownHours);
            const timestamps: number[] = stored.filter((time: number) => time > now - retentionHours * HOUR_MS);
            if (timestamps.some((time) => now - time < config.cooldownHours * HOUR_MS)) {
                return false;
            }
            const recentCount = timestamps.filter((time) => time > now - config.periodHours * HOUR_MS).length;
            if (recentCount >= config.maxPrompts || random() >= 1 / config.oneIn) {
                return false;
            }
            localStorage.setItem(storageKey, JSON.stringify([...timestamps, now]));
            return true;
        } catch {
            return false;
        }
    };

    if (navigator.locks?.request) {
        return navigator.locks.request(storageKey, claim);
    }
    return claim();
};

export const getHappinessSentiment = (rating: HappinessRating): AssistantFeedback['Sentiment'] => {
    if (rating <= 2) {
        return 'Negative';
    }
    if (rating === 3) {
        return 'Neutral';
    }
    return 'Positive';
};
