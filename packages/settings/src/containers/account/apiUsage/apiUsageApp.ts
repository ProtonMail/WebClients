import { isLumoApiUsage, isTranslateUsage, priceTranslateUsage } from '@proton/lumo-usage/productUsage';
import type { UsageEntry } from '@proton/lumo-usage/usage';
import { APPS } from '@proton/shared/lib/constants';

/** The apps whose settings have an API usage page */
export type ApiUsageApp = typeof APPS.PROTONLUMO | typeof APPS.PROTONTRANSLATE;

/**
 * The usage of the page's product, priced: Translate's calls on Translate's page, the Lumo API's own on Lumo's.
 * Lumo and Translate are recorded and billed together, and picked apart here.
 */
export const getAppUsage = <Entry extends UsageEntry>(entries: Entry[], app: ApiUsageApp): Entry[] =>
    app === APPS.PROTONTRANSLATE
        ? entries.filter(isTranslateUsage).map(priceTranslateUsage)
        : entries.filter(isLumoApiUsage);
