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
