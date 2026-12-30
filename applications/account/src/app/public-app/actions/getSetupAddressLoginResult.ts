import { getRequiresProtonAddressFromAdmin } from '@proton/account/addresses/setupAddress';
import type { APP_NAMES } from '@proton/shared/lib/constants';

import { ACCOUNT_PATHS } from '../../accountPaths';
import type { AuthInterruption, AuthSession } from '../authSession';
import type { Paths } from '../helper';
import type { LoginResult } from './interface';

/**
 * Asks for the Proton address the app needs, in the sign-in. An account without keys gets them with its login
 * password, so a session that doesn't have it in memory, such as one picked in the account switcher, confirms it
 * first in the reauth, which keeps it.
 */
export const getSetupAddressLoginResult = ({
    session,
    app,
    paths,
    completedInterruptions,
}: {
    session: AuthSession;
    app: APP_NAMES;
    paths: Paths;
    /** What the session already went through in this sign-in */
    completedInterruptions: AuthInterruption[];
}): LoginResult => {
    if (
        !session.data.User.Keys.length &&
        !session.loginPassword &&
        !completedInterruptions.includes('reauth') &&
        // Only told to ask its administrator, with no keys to create
        !getRequiresProtonAddressFromAdmin(app, session.data.User)
    ) {
        return { type: 'reauth', location: paths.reauth, payload: { session, reAuthType: 'default' } };
    }
    return { type: 'setup-address', location: ACCOUNT_PATHS.SETUP_ADDRESS, payload: { session, app } };
};
