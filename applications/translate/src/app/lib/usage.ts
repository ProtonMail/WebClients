import { v4 as uuidv4 } from 'uuid';

import type { ChatCompletionsTranslateLabel } from '@proton/lumo-api-client/types-api';

/**
 * Sent with every Lumo request so the API counts it against the plan's Translate limits, not Lumo's. Requests that
 * share an id count once, and `characters` counts only the text being translated, not its context.
 */
export interface Usage {
    kind: ChatCompletionsTranslateLabel['kind'];
    id: string;
}

export const createUsage = (kind: Usage['kind']): Usage => ({ kind, id: uuidv4() });

export const countCharacters = (texts: string[]) => texts.reduce((count, text) => count + text.length, 0);
