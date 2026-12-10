import { c } from 'ttag';
import { fromPromise } from 'xstate';

import type { APP_NAMES } from '@proton/shared/lib/constants';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import type { KeyTransparencyActivation } from '@proton/shared/lib/interfaces/KeyTransparency';

import type { AuthSession } from '../authSession';
import type { GenerateAddressSubmitPayload } from './GenerateAddressContent';
import { type AddressGeneration, getAddressGenerationSetup } from './addressGeneration';
import { createAddress } from './createAddress';

export interface SetupAddressServices {
    /** The session's API. */
    api: Api;
    /** Loads the crypto worker before the address's keys are made. */
    preSubmit: () => Promise<void>;
    getKtActivation: () => Promise<KeyTransparencyActivation>;
    /** Hands the session with its new address back to the sign-in, which goes on. */
    complete: (session: AuthSession) => Promise<unknown>;
}

export const createSetupAddressActors = ({ api, preSubmit, getKtActivation, complete }: SetupAddressServices) => ({
    loadGeneration: fromPromise<AddressGeneration, AuthSession>(async ({ input: session }) => {
        const generation = await getAddressGenerationSetup({
            user: session.data.User,
            api,
            loginPassword: session.loginPassword,
            keyPassword: session.data.keyPassword,
        });
        // Its password prompt needs the private app's user. A session without keys confirms its password in the
        // reauth first, which keeps it, so only one that re-authenticated with its identity provider, or whose
        // reauth was kept across an upgrade, gets here
        if (generation.setup.mode === 'ask') {
            throw new Error(c('Error').t`Sign in again to create your address`);
        }
        return generation;
    }),
    createAddress: fromPromise<
        AuthSession,
        { session: AuthSession; app: APP_NAMES; payload: GenerateAddressSubmitPayload }
    >(async ({ input }) => {
        await preSubmit();
        return createAddress({ api, ...input, ktActivation: await getKtActivation() });
    }),
    complete: fromPromise<unknown, AuthSession>(({ input }) => complete(input)),
});

export type SetupAddressActors = ReturnType<typeof createSetupAddressActors>;
