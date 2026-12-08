import { createPreAuthKTVerifier } from '@proton/key-transparency/shared/createPreAuthKTVerifier';
import { getAllAddresses } from '@proton/shared/lib/api/addresses';
import { getUser } from '@proton/shared/lib/authentication/getUser';
import { sendPasswordChangeMessageToTabs } from '@proton/shared/lib/authentication/passwordChangeMessage';
import { persistSession } from '@proton/shared/lib/authentication/persistedSessionHelper';
import type { APP_NAMES } from '@proton/shared/lib/constants';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import type { KeyTransparencyActivation } from '@proton/shared/lib/interfaces/KeyTransparency';
import { type AddressGenerationPayload, handleAddressGeneration } from '@proton/shared/lib/keys/setupAddress';

import type { AuthSession } from '../authSession';

/**
 * Creates the Proton address the sign-in's app needs, as the private app's address setup does, and returns the session
 * to sign in with again. An account without keys gets them now, protected by the login password, so its session is
 * saved again with the new key password; `persistSession` keeps the session's ephemeral flag.
 */
export const createAddress = async ({
    api,
    session,
    app,
    payload,
    ktActivation,
}: {
    /** The session's API. */
    api: Api;
    session: AuthSession;
    app: APP_NAMES;
    payload: Omit<AddressGenerationPayload, 'preAuthKTVerify'>;
    ktActivation: KeyTransparencyActivation;
}): Promise<AuthSession> => {
    const { User: user, localID, UID, persistedSession } = session.data;
    const addresses = await getAllAddresses(api);
    const { preAuthKTVerify, preAuthKTCommit } = createPreAuthKTVerifier(ktActivation);

    const keyPassword = await handleAddressGeneration({
        ...payload,
        preAuthKTVerify,
        api,
        productParam: app,
        user,
        addresses,
    });
    const User = await getUser(api);
    let data = { ...session.data, User };
    // The new keys are protected by a new key password, which the saved session needs to unlock them. Saved again with
    // the same local ID and UID, so it keeps its ephemeral flag
    if (payload.setup.mode === 'setup') {
        data = await persistSession({
            User,
            LocalID: localID,
            UID,
            persistent: persistedSession.persistent,
            trusted: persistedSession.trusted,
            source: persistedSession.source,
            keyPassword,
            clearKeyPassword: payload.setup.loginPassword,
            api,
        });
        // Other tabs with this session open would otherwise keep its old key password
        sendPasswordChangeMessageToTabs({ localID, status: true });
    }
    await preAuthKTCommit(user.ID, api);
    return { ...session, data };
};
