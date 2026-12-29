import { TRANSLATE_API_CREDITS_PER_MILLION_CHARACTERS } from './apiTokenPricing';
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
 * The Translate API bills the characters of the texts sent to translate, and reports them as the input tokens of its
 * usage, with no output or cached input (Slim-API's `TranslationBilling`). So a Translate usage entry's input tokens
 * are its characters, exactly.
 */
export const getTranslatedCharacters = ({ InputTokens, CachedInputTokens = 0 }: UsageEntry) =>
    InputTokens + CachedInputTokens;

/**
 * A Translate usage entry with its cost. The ledger reports none until it has a rate for the Translate model, so the
 * cost is then worked out from the published price: credits per million characters are micro-credits per character.
 */
export const priceTranslateUsage = <Entry extends UsageEntry>(entry: Entry): Entry =>
    entry.CostMicros === null
        ? { ...entry, CostMicros: getTranslatedCharacters(entry) * TRANSLATE_API_CREDITS_PER_MILLION_CHARACTERS }
        : entry;
