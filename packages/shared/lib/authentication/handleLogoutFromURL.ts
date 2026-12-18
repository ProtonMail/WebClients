import noop from '@proton/utils/noop';

import { revoke } from '../api/auth';
import { getSilentApi, getUIDApi } from '../api/helpers/customConfig';
import type { Api } from '../interfaces/Api';
import { removeDeviceRecovery } from '../recoveryFile/storage';
import { type PersistedSession, SessionSource } from './SessionInterface';
import { parseLogoutURL } from './logoutUrl';
import { findPersistedSessionByAccessType, findPersistedSessionByLocalID } from './persistedSessionHelper';
import { getPersistedSessions, removePersistedSession } from './persistedSessionStorage';

export const clearSession = ({
    session,
    api,
    revokeSession,
}: {
    session: PersistedSession;
    api: Api;
    revokeSession?: boolean;
}) => {
    const revoked = revokeSession ? getSilentApi(getUIDApi(session.UID, api))(revoke()).catch(noop) : undefined;
    return Promise.all([revoked, removePersistedSession(session).catch(noop)]);
};

/** Signs out of the sessions in a logout URL. Resolves, once they're signed out, with where the app asked to go back to. */
export const handleLogoutFromURL = async ({ api }: { api: Api }) => {
    const params = parseLogoutURL(new URL(window.location.href));

    if (!params.logout) {
        return;
    }

    // Replaces the entry rather than adding one: Back would otherwise land on the fragment and be sent on again
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}`);

    if (params.clearDeviceRecoveryData) {
        params.sessions.forEach(({ id }) => {
            removeDeviceRecovery(id);
        });
    }

    // Sessions are revoked through the API in the case the user is signing out of all sessions (which is new
    // functionality introduced in the in-app account switcher.
    // Otherwise, it is guaranteed that the session has already been revoked in the private app itself.
    // It would be possible to do all the time, but it would trigger unnecessary 401's.
    const revokeSession = params.type === 'all';

    const silentApi = getSilentApi(api);
    const persistedSessions = getPersistedSessions();
    const clearedSessions = params.sessions.map((user) => {
        // Ignore oauth sessions, they are only used in BEX.
        // This is to avoid signing out the oauth session if the same user has signed out with srp.
        const source = [SessionSource.Proton, SessionSource.Saml];
        const session =
            user.localID !== undefined
                ? findPersistedSessionByLocalID({
                      persistedSessions,
                      localID: user.localID,
                      UserID: user.id,
                      source,
                  })
                : // TODO: Drop once all apps are deployed to only send local id
                  findPersistedSessionByAccessType({
                      persistedSessions,
                      UserID: user.id,
                      accessType: user.accessType,
                      source,
                  });
        if (session) {
            return clearSession({ session, api: silentApi, revokeSession });
        }
    });
    await Promise.all(clearedSessions);
    return params.returnUrl;
};
