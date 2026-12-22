import { useSelector } from '../store/hooks';
import { selectAvailableApps, selectHasFetchedAvailableApps } from './index';

/**
 * The apps the user can switch to, in app switcher order, as the API last listed them. None until it first answers.
 * They're fetched at bootstrap, and refreshed with fetchAvailableApps.
 */
export const useAvailableApps = () => useSelector(selectAvailableApps);

/** False while the available apps are the ones restored from the cache of an earlier page load */
export const useHasFetchedAvailableApps = () => useSelector(selectHasFetchedAvailableApps);
