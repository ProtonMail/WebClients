import type { AutosaveRelatedMatch } from '@proton/pass/types/data/telemetry';
import type { RelatedLoginPreview } from '@proton/pass/types/worker/autosave';

export const getRelatedMatchDimension = (logins: RelatedLoginPreview[]): AutosaveRelatedMatch => {
    const noWebsite = logins.some(({ match }) => match === 'no_website');
    const relatedWebsite = logins.some(({ match }) => match === 'related_website');
    if (noWebsite && relatedWebsite) return 'both';
    return noWebsite ? 'no_website' : 'related_website';
};
