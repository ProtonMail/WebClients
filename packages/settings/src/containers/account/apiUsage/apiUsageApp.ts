import { APPS } from '@proton/shared/lib/constants';

/** The apps whose settings have an API usage page */
export type ApiUsageApp = typeof APPS.PROTONLUMO | typeof APPS.PROTONTRANSLATE;

/** Translate shows its usage in characters, estimated from the tokens; Lumo in tokens */
export const getShowsCharacters = (app: ApiUsageApp) => app === APPS.PROTONTRANSLATE;
