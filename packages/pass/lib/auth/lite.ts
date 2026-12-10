import { pushForkSession } from '@proton/shared/lib/api/auth';
import { ForkSearchParameters } from '@proton/shared/lib/authentication/fork/constants';
import type { PushForkResponse } from '@proton/shared/lib/authentication/interface';
import { APPS, APPS_CONFIGURATION } from '@proton/shared/lib/constants';

import type { Api } from '../../types/api/api';

/** The lite app consumes the fork without decrypting a payload, so no key password is pushed.
 * Not independent: the checkout session ends with the Pass session instead of outliving it. */
export const requestLiteFork = async (api: Api): Promise<string> => {
    const { Selector } = await api<PushForkResponse>(
        pushForkSession({
            ChildClientID: APPS_CONFIGURATION[APPS.PROTONACCOUNTLITE].clientID,
            Independent: 0,
        })
    );

    return Selector;
};

/** Lite reads the selector from the hash, like any other fork consumption. */
export const withLiteForkSelector = (url: string, selector: string): string =>
    `${url}#${new URLSearchParams({ [ForkSearchParameters.Selector]: selector }).toString()}`;
