import { attachmentLoadingStateReducer } from './attachmentLoadingState';
import composerActionsReducer from './composerActions';
import contextFiltersReducer from './contextFilters';
import { conversationPullStateReducer } from './conversationPullState';
import attachmentsReducer from './core/attachments';
import conversationsReducer from './core/conversations';
import credentialsReducer from './core/credentials';
import idMapReducer from './core/idmap';
import messagesReducer from './core/messages';
import spacesReducer from './core/spaces';
import featureFlagsReducer from './featureFlags';
import ghostChatReducer from './ghostChat';
import guestMigrationReducer from './guestMigration';
import lumoUserSettingsReducer from './lumoUserSettings';
import { messageLoadFailuresReducer } from './messageLoadFailures';
import eligibilityStatusReducer from './meta/eligibilityStatus';
import errorsReducer from './meta/errors';
import initializationReducer from './meta/initialization';
import { remainingInvitesReducer } from './meta/remainingInvites';
import personalizationReducer from './personalization';
import skillsReducer from './skills';

export const lumoReducers = {
    composerActions: composerActionsReducer,
    spaces: spacesReducer,
    conversations: conversationsReducer,
    messages: messagesReducer,
    attachments: attachmentsReducer,
    attachmentLoadingState: attachmentLoadingStateReducer,
    conversationPullState: conversationPullStateReducer,
    messageLoadFailures: messageLoadFailuresReducer,
    credentials: credentialsReducer,
    idmap: idMapReducer,
    eligibilityStatus: eligibilityStatusReducer,
    errors: errorsReducer,
    contextFilters: contextFiltersReducer,
    ghostChat: ghostChatReducer,
    guestMigration: guestMigrationReducer,
    personalization: personalizationReducer,
    featureFlags: featureFlagsReducer,
    lumoUserSettings: lumoUserSettingsReducer,
    skills: skillsReducer,
    initialization: initializationReducer,
    ...remainingInvitesReducer,
};
