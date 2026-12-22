import { configureStore } from '@reduxjs/toolkit';
import createSagaMiddleware from 'redux-saga';

import { itemEditMiddleware } from '@proton/pass/store/middleware/item-edit.middleware';
import reducer from '@proton/pass/store/reducers';
import { requestMiddleware } from '@proton/pass/store/request/middleware';
import { asyncRequestDispatcherFactory } from '@proton/pass/store/request/utils';

import { broadcastMiddleware } from './broadcast';
import { lockMiddleware } from './lock.middleware';
import { sshAgentMiddleware } from './ssh-agent.middleware';

export const sagaMiddleware = createSagaMiddleware();

const desktopMiddleware = DESKTOP_BUILD ? [sshAgentMiddleware] : [];

const configuredStore = configureStore({
    reducer,
    middleware: (mw) =>
        mw({
            serializableCheck: false,
            thunk: false,
            immutableCheck: false,
        }).concat(
            broadcastMiddleware,
            lockMiddleware,
            ...desktopMiddleware,
            requestMiddleware,
            itemEditMiddleware,
            sagaMiddleware
        ),
    devTools: ENV !== 'production',
});

type ConfiguredStore = typeof configuredStore;
type CustomStore = ConfiguredStore & { asyncDispatch: ReturnType<typeof asyncRequestDispatcherFactory> };

export const store = configuredStore as CustomStore;
store.asyncDispatch = asyncRequestDispatcherFactory(configuredStore.dispatch);
