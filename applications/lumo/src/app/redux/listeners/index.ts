import { createListenerMiddleware } from '@reduxjs/toolkit';

import { startAccountSessionsListener } from '@proton/account/accountSessions/listener';
import { bootstrapEvent } from '@proton/account/bootstrap/action';
import { startPersistListener } from '@proton/account/persist/listener';
import { startOffersDeliveryListener } from '@proton/offers-delivery/store/listener';
import { getPersistedState } from '@proton/redux-shared-store/persist';
import { startSharedListening } from '@proton/redux-shared-store/sharedListeners';
import { sharedPersistReducer } from '@proton/redux-shared-store/sharedReducers';
import { selectPersistModel } from '@proton/redux-utilities/creator';

import { startPlanPreviewListener, withRealAccountValues } from '../../features/dev/planPreview/planPreviewState';
import { lumoEventLoopListener } from '../eventLoop/listener';
import type { AppStartListening, LumoListener, LumoState } from '../store';
import type { LumoThunkArguments } from '../thunk';
import { startFeatureFlagsListeners } from './featureFlagsListener';
import { startFileNotesListeners } from './fileNotesListener';
import { startGenerationRecoveryListener } from './generationRecoveryListener';
import { startLumoUserSettingsListeners } from './lumoUserSettingsListener';
import { startPersonalizationListeners } from './personalizationListener';
import { startSkillsSyncListeners } from './skillsSyncListener';

const persistReducer: Partial<{ [key in keyof LumoState]: any }> = {
    ...sharedPersistReducer,
    sessions: selectPersistModel,
    contextFilters: selectPersistModel, // Persist context filters so they survive page reloads
    personalization: selectPersistModel, // Persist personalization settings
    featureFlags: selectPersistModel, // Persist feature flags
    lumoUserSettings: selectPersistModel, // Persist Lumo user settings
};

const getLumoPersistedState = (state: LumoState) => {
    // A plan preview from the debug pane is never persisted: the real account values are.
    return getPersistedState(withRealAccountValues(state), persistReducer);
};

export const start = (startListening: AppStartListening) => {
    startGenerationRecoveryListener(startListening);
    startSharedListening(startListening);
    startPersistListener(startListening, getLumoPersistedState);
    startPlanPreviewListener(startListening);
    startAccountSessionsListener(startListening);
    lumoEventLoopListener(startListening);
    startPersonalizationListeners(startListening);
    startFeatureFlagsListeners(startListening);
    startLumoUserSettingsListeners(startListening);
    startSkillsSyncListeners(startListening);
    startFileNotesListeners(startListening);
    startOffersDeliveryListener(startListening, { appReady: bootstrapEvent });
};

export const createLumoListenerMiddleware = ({ extra }: { extra: LumoThunkArguments }): LumoListener => {
    return createListenerMiddleware({ extra }) as LumoListener;
};
