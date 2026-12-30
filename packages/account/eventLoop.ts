import { createAction } from '@reduxjs/toolkit';

import type { EventLoop } from '@proton/redux-shared-store-types/eventLoop';
import type { EventItemUpdate } from '@proton/shared/lib/helpers/updateCollection';

import type { AuthDeviceOutput, MemberAuthDeviceOutput } from './sso/device';

type AccountEventLoop = EventLoop & {
    AuthDevices?: EventItemUpdate<AuthDeviceOutput, 'AuthDevice'>[];
    MemberAuthDevices?: EventItemUpdate<MemberAuthDeviceOutput, 'MemberAuthDevice'>[];
};

export const serverEvent = createAction('server event', (payload: AccountEventLoop) => ({ payload }));
