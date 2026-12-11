import { EVENT_NOTIFIER_EVENTS_PATH, EVENT_NOTIFIER_EVENTS_URL } from '../api/eventNotifier';
import { getSecondLevelDomain, getUsesApiPathPrefix } from '../helpers/url';

const EVENT_NOTIFIER_SUBDOMAIN = 'event-notifier';

/**
 * Builds the SSE url of the event notifier, served on its own `event-notifier` subdomain of the
 * domain of the api (`https://event-notifier.proton.me/v1/events` for `https://mail.proton.me/api`).
 * The api url is either relative (`/api`, the usual web app setup) or absolute.
 *
 * It falls back to the same origin path under the api url when the dedicated domain is disabled,
 * or where there is no such subdomain (localhost, an IP address or a DoH domain).
 */
export const getEventNotifierUrl = ({
    apiUrl,
    origin,
    useDedicatedDomain,
}: {
    apiUrl: string;
    origin: string;
    useDedicatedDomain: boolean;
}) => {
    const url = new URL(apiUrl, origin);

    if (!useDedicatedDomain || getUsesApiPathPrefix(url)) {
        return new URL(`${apiUrl.replace(/\/+$/, '')}/${EVENT_NOTIFIER_EVENTS_URL}`, origin).toString();
    }

    url.hostname = `${EVENT_NOTIFIER_SUBDOMAIN}.${getSecondLevelDomain(url.hostname)}`;
    url.pathname = EVENT_NOTIFIER_EVENTS_PATH;
    url.search = '';
    url.hash = '';
    return url.toString();
};

/**
 * `EventSource` doesn't allow setting request headers, so the connection is authenticated with a
 * connection token passed as a query parameter instead, see `getEventNotifierConnectionToken`.
 */
export const getEventNotifierConnectionUrl = (url: string, connectionToken: string) => {
    const connectionUrl = new URL(url);
    connectionUrl.searchParams.set('ConnectionToken', connectionToken);
    return connectionUrl.toString();
};
