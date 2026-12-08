import type { APP_NAMES } from '@proton/shared/lib/constants';
import { getRequiresProtonAddressFromAdmin } from '@proton/shared/lib/keys/setupAddress';

import { ACCOUNT_PATHS } from '../../accountPaths';
import type { AuthSession } from '../authSession';
import type { Paths } from '../helper';
import { hasInterruption } from '../interruptions';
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
}: {
    session: AuthSession;
    app: APP_NAMES;
    paths: Paths;
}): LoginResult => {
    if (
        !session.data.User.Keys.length &&
        !session.loginPassword &&
        !hasInterruption(session, 'reauth') &&
        // Only told to ask its administrator, with no keys to create
        !getRequiresProtonAddressFromAdmin(app, session.data.User)
    ) {
        return { type: 'reauth', location: paths.reauth, payload: { session, reAuthType: 'default' } };
    }
    return { type: 'setup-address', location: ACCOUNT_PATHS.SETUP_ADDRESS, payload: { session, app } };
};
