import { revoke } from '@proton/shared/lib/api/auth';
import type { PersistedSession } from '@proton/shared/lib/authentication/SessionInterface';
import { removePersistedSession } from '@proton/shared/lib/authentication/persistedSessionStorage';
import { withUIDHeaders } from '@proton/shared/lib/fetch/headers';
import type { Api } from '@proton/shared/lib/interfaces/Api';

import type { LoginResult } from '../actions/interface';

/**
 * The other app has its session, the desktop code expired, or the app isn't available to the user; a failed push keeps
 * going, so a reload can retry it
 */
export const getIsSignInForAnotherAppOver = (result: LoginResult) =>
    result.type === 'auth-ext' ||
    (result.type === 'auth-desktop' && result.payload.result.type !== 'error') ||
    (result.type === 'app-switcher' && result.payload.error?.type === 'unsupported-app');

// An SSO sign-in's device stays: it may be one the browser already trusted, and the API ends an ephemeral one
const getRevokeConfig = (UID: string) => ({ ...withUIDHeaders(UID, revoke()), silence: true });

/**
 * Signs out of an ephemeral session once the app has its own. It stays in the browser when the API can't be reached,
 * unused, until the API ends it.
 */
export const signOutEphemeralSession = async (api: Api, persistedSession: PersistedSession) => {
    await api(getRevokeConfig(persistedSession.UID));
    await removePersistedSession(persistedSession);
};
