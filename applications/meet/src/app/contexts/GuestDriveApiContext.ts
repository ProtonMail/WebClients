import { createContext } from 'react';

import type { Api } from '@proton/shared/lib/interfaces/Api';

/**
 * The guest's api without the guest session. Drive rejects a public link auth sent on the guest's session,
 * so the guest's Drive client sends none and the SDK adds the public link session it gets back.
 */
export const GuestDriveApiContext = createContext<Api | undefined>(undefined);
