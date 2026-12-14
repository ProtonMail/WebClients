import { telemetryBool } from '@proton/pass/lib/telemetry/utils';
import type { AutosavePromptTelemetryDimensions, AutosaveRelatedMatch } from '@proton/pass/types/data/telemetry';
import type { RelatedLoginPreview } from '@proton/pass/types/worker/autosave';
import { AutosaveMode } from '@proton/pass/types/worker/autosave';
import type { FormEntry } from '@proton/pass/types/worker/form';

export const getRelatedMatchDimension = (logins: RelatedLoginPreview[]): AutosaveRelatedMatch => {
    const noWebsite = logins.some(({ match }) => match === 'no_website');
    const relatedWebsite = logins.some(({ match }) => match === 'related_website');
    if (noWebsite && relatedWebsite) return 'both';
    return noWebsite ? 'no_website' : 'related_website';
};

/** `firstDisplay` is `0` when this prompt was already shown after submit: on an earlier page, or before a tab switch */
export const getAutosavePromptTelemetryDimensions = (
    { submittedAt, displayed = false }: FormEntry,
    mode: AutosaveMode
): AutosavePromptTelemetryDimensions => ({
    mode: mode === AutosaveMode.NEW ? 'new' : 'update',
    trigger: submittedAt === null ? 'password_generation' : 'submit',
    firstDisplay: telemetryBool(!displayed),
});
