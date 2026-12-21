import type { UsageEntry } from './usage';

/** The client type the backend records for calls through the Translate API */
export const TRANSLATE_API_CLIENT_TYPE = 'api_translate';

/** Translate API models are named `translate`, or start with `translate-` for later variants */
const isTranslateModel = (model: string) => model === 'translate' || model.startsWith('translate-');

type UsageKey = Pick<UsageEntry, 'ClientType' | 'Model'>;

/**
 * Whether a usage entry is from the Translate API. It's told apart by its client type, and by its model for calls
 * recorded before the backend had that client type.
 */
export const isTranslateUsage = ({ ClientType, Model }: UsageKey) =>
    ClientType === TRANSLATE_API_CLIENT_TYPE || isTranslateModel(Model);

/** Whether a usage entry is from the Lumo API itself: API calls, apart from those to the Translate API */
export const isLumoApiUsage = (entry: UsageKey) => entry.ClientType === 'api' && !isTranslateUsage(entry);

/**
 * The Translate API is billed in tokens, but people think of translated text in characters, so Translate's usage is
 * shown in characters, estimated from the tokens. How many characters a token holds depends on the language and the
 * text, so this can't be exact: it takes 3 rather than the 4 to 5 often quoted, so the estimate leans low rather than
 * overstating how much text was translated.
 */
export const ESTIMATED_CHARACTERS_PER_TOKEN = 3;

export const estimateCharacters = (tokens: number) => Math.round(tokens * ESTIMATED_CHARACTERS_PER_TOKEN);

/** A day of the usage chart, its token counts turned into estimated characters. Its cost stays as it is. */
export const toEstimatedCharacterDay = <Day extends { date: string; cost?: number | null }>(day: Day): Day =>
    Object.fromEntries(
        Object.entries(day).map(([key, value]) =>
            key.endsWith('Tokens') && typeof value === 'number' ? [key, estimateCharacters(value)] : [key, value]
        )
    ) as Day;
