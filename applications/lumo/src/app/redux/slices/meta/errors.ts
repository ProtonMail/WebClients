import { type PayloadAction, createSelector, createSlice } from '@reduxjs/toolkit';

import { HARD_LIMIT_EXCEEDED_CODE } from '../../../constants/limits';
import type { ActionParams, ConversationId, LUMO_API_ERRORS, LUMO_USER_TYPE, SpaceId } from '../../../types';
import { deleteConversation } from '../core/conversations';
import { deleteAllSpacesSuccess } from '../core/spaces';

// Base error interface for consistent error structure
interface BaseError {
    errorTitle: string;
    errorMessage: string;
    timestamp: number;
    errorType: LUMO_API_ERRORS;
}

// Specific error types
export interface ConversationError {
    conversationId: ConversationId;
    errorTitle: string;
    errorMessage: string;
    errorType: LUMO_API_ERRORS;
    actionParams?: ActionParams;
}

export interface TierError extends BaseError {
    userType: LUMO_USER_TYPE;
}

export type ResourceLimitType = 'messages' | 'assets' | 'conversations' | 'spaces';

export interface ResourceLimitError {
    id: string;
    resource: ResourceLimitType;
    limit: number;
    conversationId?: ConversationId;
    spaceId?: SpaceId;
    serverMessage?: string;
    /** `Code` from the backend response body. */
    code?: number;
    timestamp: number;
}

/**
 * Whether a limit error means the conversation is full, as opposed to any other 422 on the
 * messages endpoint. Only this one locks the conversation.
 */
export const isConversationMessageLimitError = (
    error: Pick<ResourceLimitError, 'resource' | 'conversationId' | 'code'>
): error is Pick<ResourceLimitError, 'resource' | 'code'> & { conversationId: ConversationId } =>
    error.resource === 'messages' && !!error.conversationId && error.code === HARD_LIMIT_EXCEEDED_CODE;

/**
 * Raised when the master key could not be recovered from any existing envelope (typically a
 * password reset without a data-recovery method, which permanently destroys the old keys) and a
 * fresh master key was minted so the app stays usable. Surfaced once as a dismissible toast —
 * unlike `MasterKeyBanner`, which blocks on a genuine, ongoing failure, this is informational: the
 * user is back up and running, but their pre-reset data is unrecoverable.
 */
interface DataLossWarning {
    id: string;
    timestamp: number;
}

export type DebugLimitOverride = 'approaching' | 'at' | null;

export interface DebugLimitOverrideState {
    override: DebugLimitOverride;
    conversationId?: ConversationId;
    spaceId?: SpaceId;
}

// State interface
interface ErrorState {
    conversationErrors: Record<ConversationId, ConversationError[]>;
    tierErrors: TierError[];
    resourceLimitErrors: ResourceLimitError[];
    /**
     * Conversations the server refused new messages for. Unlike `resourceLimitErrors` (toasts that
     * are dismissed once shown), this sticks so the composer stays locked even when the local message
     * count is below the limit. Persisted to `LocalFlagsDb` by the `messageLimit` saga, and dropped
     * when the conversation is deleted.
     */
    messageLimitReachedConversations: Record<ConversationId, true>;
    dataLossWarnings: DataLossWarning[];
    /** True once a write to IndexedDB has failed in this session; `useLocalSaveFailedNotification` shows a toast. */
    localSaveFailed: boolean;
    // Dev-only: lets the Debug View force the resource-limit banner state.
    debugLimitOverrides: Record<ResourceLimitType, DebugLimitOverrideState>;
}

const initialState: ErrorState = {
    conversationErrors: {},
    tierErrors: [],
    resourceLimitErrors: [],
    messageLimitReachedConversations: {},
    dataLossWarnings: [],
    localSaveFailed: false,
    debugLimitOverrides: {
        messages: { override: null },
        assets: { override: null },
        conversations: { override: null },
        spaces: { override: null },
    },
};

const errorsSlice = createSlice({
    name: 'errors',
    initialState,
    reducers: {
        addConversationError: (state, action: PayloadAction<Omit<ConversationError, 'timestamp'>>) => {
            const error = {
                ...action.payload,
                timestamp: Date.now(),
            };

            if (!state.conversationErrors[error.conversationId]) {
                state.conversationErrors[error.conversationId] = [];
            }
            state.conversationErrors[error.conversationId]!.push(error);
        },

        addTierError: (state, action: PayloadAction<Omit<TierError, 'timestamp'>>) => {
            const error = {
                ...action.payload,
                timestamp: Date.now(),
            };
            state.tierErrors.push(error);
        },

        clearConversationErrors: (state, action: PayloadAction<ConversationId>) => {
            delete state.conversationErrors[action.payload];
        },

        dismissConversationError: (
            state,
            action: PayloadAction<{
                conversationId: ConversationId;
                index: number;
            }>
        ) => {
            const { conversationId, index } = action.payload;
            if (state.conversationErrors[conversationId]) {
                state.conversationErrors[conversationId].splice(index, 1);
                if (state.conversationErrors[conversationId].length === 0) {
                    delete state.conversationErrors[conversationId];
                }
            }
        },

        clearTierErrors: (state) => {
            state.tierErrors = [];
        },

        addResourceLimitError: (state, action: PayloadAction<Omit<ResourceLimitError, 'id' | 'timestamp'>>) => {
            if (isConversationMessageLimitError(action.payload)) {
                state.messageLimitReachedConversations[action.payload.conversationId] = true;
            }
            // Deduplicate: if there's already a recent error for this resource, don't pile them up.
            const now = Date.now();
            const existing = state.resourceLimitErrors.find(
                (e) =>
                    e.resource === action.payload.resource &&
                    e.conversationId === action.payload.conversationId &&
                    e.spaceId === action.payload.spaceId &&
                    now - e.timestamp < 5000
            );
            if (existing) return;
            state.resourceLimitErrors.push({
                ...action.payload,
                id: `${action.payload.resource}-${now}-${Math.random().toString(36).slice(2, 8)}`,
                timestamp: now,
            });
        },

        dismissResourceLimitError: (state, action: PayloadAction<string>) => {
            state.resourceLimitErrors = state.resourceLimitErrors.filter((e) => e.id !== action.payload);
        },

        hydrateMessageLimitReached: (state, action: PayloadAction<ConversationId[]>) => {
            for (const conversationId of action.payload) {
                state.messageLimitReachedConversations[conversationId] = true;
            }
        },

        clearMessageLimitReached: (state, action: PayloadAction<ConversationId>) => {
            delete state.messageLimitReachedConversations[action.payload];
        },

        addDataLossWarning: (state) => {
            state.dataLossWarnings.push({
                id: crypto.randomUUID(),
                timestamp: Date.now(),
            });
        },

        dismissDataLossWarning: (state, action: PayloadAction<string>) => {
            state.dataLossWarnings = state.dataLossWarnings.filter((w) => w.id !== action.payload);
        },

        setLocalSaveFailed: (state) => {
            state.localSaveFailed = true;
        },

        setDebugLimitOverride: (
            state,
            action: PayloadAction<{
                resource: ResourceLimitType;
                override: DebugLimitOverride;
                conversationId?: ConversationId;
                spaceId?: SpaceId;
            }>
        ) => {
            state.debugLimitOverrides[action.payload.resource] = {
                override: action.payload.override,
                conversationId: action.payload.override ? action.payload.conversationId : undefined,
                spaceId: action.payload.override ? action.payload.spaceId : undefined,
            };
        },

        clearAllDebugLimitOverrides: (state) => {
            state.debugLimitOverrides = {
                messages: { override: null },
                assets: { override: null },
                conversations: { override: null },
                spaces: { override: null },
            };
        },
    },
    extraReducers: (builder) => {
        builder
            .addCase(deleteConversation, (state, action) => {
                delete state.messageLimitReachedConversations[action.payload];
            })
            .addCase(deleteAllSpacesSuccess, (state) => {
                state.messageLimitReachedConversations = {};
            });
    },
});

export const {
    addConversationError,
    addTierError,
    clearConversationErrors,
    dismissConversationError,
    clearTierErrors,
    addResourceLimitError,
    dismissResourceLimitError,
    hydrateMessageLimitReached,
    clearMessageLimitReached,
    addDataLossWarning,
    dismissDataLossWarning,
    setLocalSaveFailed,
    setDebugLimitOverride,
    clearAllDebugLimitOverrides,
} = errorsSlice.actions;

// Selectors
const selectErrorsState = (state: { errors: ErrorState }) => state.errors;

export const selectConversationErrors = createSelector(
    [selectErrorsState, (_state, conversationId: ConversationId) => conversationId],
    (errorsState, conversationId) => errorsState.conversationErrors[conversationId] || []
);

export const selectTierErrors = createSelector([selectErrorsState], (errorsState) => errorsState.tierErrors);

export const selectHasTierErrors = createSelector(
    [selectErrorsState],
    (errorsState) => errorsState.tierErrors.length > 0
);

export const selectResourceLimitErrors = createSelector(
    [selectErrorsState],
    (errorsState) => errorsState.resourceLimitErrors
);

export const selectIsMessageLimitReached =
    (conversationId: ConversationId | null | undefined) =>
    (state: { errors: ErrorState }): boolean =>
        Boolean(conversationId && state.errors.messageLimitReachedConversations[conversationId]);

export const selectDataLossWarnings = createSelector(
    [selectErrorsState],
    (errorsState) => errorsState.dataLossWarnings
);

export const selectDebugLimitOverride =
    (resource: ResourceLimitType) =>
    (state: { errors: ErrorState }): DebugLimitOverrideState =>
        state.errors.debugLimitOverrides[resource];

export const selectAllDebugLimitOverrides = createSelector(
    [selectErrorsState],
    (errorsState) => errorsState.debugLimitOverrides
);

export default errorsSlice.reducer;
