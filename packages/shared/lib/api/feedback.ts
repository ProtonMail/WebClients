export type HappinessRating = 1 | 2 | 3 | 4 | 5;

export interface AssistantFeedback {
    Source?: 'HappinessPrompt';
    Rating?: HappinessRating;
    Survey?: string;
    SurveyArm?: string;
    Category: string;
    Sentiment: 'Positive' | 'Negative' | 'Neutral';
    Environment: 'Local' | 'Remote';
    ModelID?: string;
    RequestedModel?: string;
    HasGeneratedImages?: boolean;
    ToolsUsed?: string[];
    FeatureFlags?: Record<string, string>;
    Platform?: 'web' | 'ios' | 'android' | 'desktop' | 'unknown';
    NativeAppVersion?: string;
    AppVersion?: string;
    PromptTokens?: number;
    CompletionTokens?: number;
    ShareWithApertus?: boolean;
    Component: 'Mail' | 'Lumo' | 'Translate';
    Body: string;
    Prompt?: string;
    ModelOutput?: string;
    Conversation?: string;
}

export const sendAssistantFeedback = ({
    Source,
    Rating,
    Survey,
    SurveyArm,
    Category,
    Sentiment,
    Environment,
    ModelID,
    RequestedModel,
    HasGeneratedImages,
    ToolsUsed,
    FeatureFlags,
    Platform,
    NativeAppVersion,
    AppVersion,
    PromptTokens,
    CompletionTokens,
    ShareWithApertus,
    Body,
    Prompt,
    ModelOutput,
    Component,
    Conversation,
}: AssistantFeedback) => ({
    url: `ai/v1/feedback`,
    method: 'post',
    data: {
        Source,
        Rating,
        Survey,
        SurveyArm,
        Category,
        Sentiment,
        Environment,
        ModelID,
        RequestedModel,
        HasGeneratedImages,
        ToolsUsed,
        FeatureFlags,
        Platform,
        NativeAppVersion,
        AppVersion,
        PromptTokens,
        CompletionTokens,
        ShareWithApertus,
        Body,
        Prompt,
        ModelOutput,
        Component,
        Conversation,
    },
});
