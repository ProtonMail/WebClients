import { c } from 'ttag';

import {
    HARD_LIMIT_EXCEEDED_CODE,
    MAX_ASSETS_PER_SPACE,
    MAX_CONVERSATIONS_PER_SPACE,
    MAX_MESSAGES_PER_CONVERSATION,
    MAX_SPACES_PER_USER,
} from '../../constants/limits';
import { useLumoPlan } from '../../providers/LumoPlanProvider';
import { useLumoDispatch, useLumoSelector } from '../../redux/hooks';
import type { DebugLimitOverride } from '../../redux/slices/meta/errors';
import {
    addResourceLimitError,
    clearAllDebugLimitOverrides,
    clearMessageLimitReached,
    selectAllDebugLimitOverrides,
    selectIsMessageLimitReached,
    setDebugLimitOverride,
} from '../../redux/slices/meta/errors';
import { isNativeComposerBridgeAvailable, onLimitReachedError } from '../../remote/nativeComposerBridgeHelpers';
import { handleGenerationError } from '../../services/errors/errorHandling';
import {
    type FileAnalysisLimitNotice,
    type FileAnalysisShortfall,
    clearFileAnalysisLimitNotice,
    setDebugStagedFileAnalysisShortfall,
    setFileAnalysisLimitNotice,
    useDebugStagedFileAnalysisShortfall,
    useFileAnalysisLimitNotice,
} from '../../services/fileAnalysisAllowance';
import type { DebugMaxModelOverride } from '../../services/usageLimitsStore';
import {
    getRemainingForModelTier,
    setDebugMaxModelOverride,
    setDebugImageLimitExhausted,
    setDebugModelLimitsExhausted,
    useDebugImageLimitExhausted,
    useDebugMaxModelOverride,
    useDebugModelLimitsExhausted,
    useRemainingLimits,
} from '../../services/usageLimitsStore';
import type { ConversationId, SpaceId } from '../../types';
import { LUMO_API_ERRORS } from '../../types';

/** off → limit reached → high load → off. */
const nextMaxModelOverride = (current: DebugMaxModelOverride | null): DebugMaxModelOverride | null => {
    switch (current) {
        case null:
            return 'unavailable_limit_reached';
        case 'unavailable_limit_reached':
            return 'unavailable_high_load';
        default:
            return null;
    }
};

const overrideLabel = (override: DebugLimitOverride) => {
    if (override === 'approaching') return 'APPROACHING';
    if (override === 'at') return 'AT LIMIT';
    return 'off';
};

type Resource = 'messages' | 'assets' | 'conversations' | 'spaces';

/** What the large-file upsell previews show: a file that needs more Lite questions than are left. */
const SAMPLE_FILE_SHORTFALL: FileAnalysisShortfall = { fileNames: ['large-report.pdf'], needed: 12, remaining: 3 };

interface NotificationsTabProps {
    currentConversationId: ConversationId | undefined;
    currentSpaceId: SpaceId | undefined;
}

export const NotificationsTab = ({ currentConversationId, currentSpaceId }: NotificationsTabProps) => {
    const dispatch = useLumoDispatch();
    const debugOverrides = useLumoSelector(selectAllDebugLimitOverrides);
    const isCurrentConversationLocked = useLumoSelector(selectIsMessageLimitReached(currentConversationId));
    const { lumoUserType } = useLumoPlan();
    const debugMaxOverride = useDebugMaxModelOverride();
    const debugModelLimitsExhausted = useDebugModelLimitsExhausted();
    const debugImageLimitExhausted = useDebugImageLimitExhausted();
    const remainingLimits = useRemainingLimits();
    const remainingMax = getRemainingForModelTier('lumo-max', remainingLimits);
    const debugStagedShortfall = useDebugStagedFileAnalysisShortfall();
    const fileAnalysisNotice = useFileAnalysisLimitNotice(currentConversationId);

    const showFileAnalysisNotice = (stage: FileAnalysisLimitNotice['stage']) => {
        if (currentConversationId) {
            setFileAnalysisLimitNotice(currentConversationId, SAMPLE_FILE_SHORTFALL, stage);
        }
    };

    const clearFileAnalysisPreviews = () => {
        setDebugStagedFileAnalysisShortfall(undefined);
        if (currentConversationId) {
            clearFileAnalysisLimitNotice(currentConversationId);
        }
    };

    const triggerLimitError = (resource: Resource, limit: number) => {
        dispatch(
            addResourceLimitError({
                resource,
                limit,
                serverMessage: `[debug] Simulated 422 from backend for ${resource}`,
            })
        );
    };

    const simulateServerMessageLimit = () => {
        if (!currentConversationId) {
            return;
        }
        dispatch(
            addResourceLimitError({
                resource: 'messages',
                limit: MAX_MESSAGES_PER_CONVERSATION,
                conversationId: currentConversationId,
                code: HARD_LIMIT_EXCEEDED_CODE,
                serverMessage: '[debug] Simulated 422 from backend for messages',
            })
        );
    };

    const unlockCurrentConversation = () => {
        if (currentConversationId) {
            dispatch(clearMessageLimitReached(currentConversationId));
        }
    };

    const triggerNativeBridgeLimit = (resource: Resource, limit: number) => {
        onLimitReachedError({
            resource,
            limit,
            message: `[debug] Direct native bridge test for ${resource}`,
        });
        if (!isNativeComposerBridgeAvailable()) {
            console.info(
                '[DebugView] Native composer bridge unavailable. The call was a no-op — check DevTools under a mobile wrapper to see the event reach native.'
            );
        }
    };

    const cycleOverride = (resource: Resource, current: DebugLimitOverride) => {
        const next: DebugLimitOverride = current === null ? 'approaching' : current === 'approaching' ? 'at' : null;
        dispatch(
            setDebugLimitOverride({
                resource,
                override: next,
                conversationId: resource === 'messages' ? currentConversationId : undefined,
                spaceId: resource === 'assets' ? currentSpaceId : undefined,
            })
        );
    };

    const triggerGenerationError = (errorType: LUMO_API_ERRORS) => {
        if (!currentConversationId) {
            console.warn('[DebugView] No current conversation ID available for generation error');
            return;
        }

        dispatch(
            handleGenerationError(
                {
                    type: errorType,
                    conversationId: currentConversationId,
                    originalMessage: { type: 'error' } as any,
                    actionParams: {
                        actionType: 'send',
                        isWebSearchButtonToggled: false,
                    } as any,
                },
                lumoUserType
            )
        );
    };

    return (
        <div className="debug-view-tab-panel">
            <div className="debug-view-header gap-1.5 mb-3 lumo-title-small lumo-color-glyph-brand-text">
                <span className="debug-view-header-icon">🚧</span>
                {c('lumo: Debug View').t`Resource limit notifications`}
            </div>
            <div className="debug-view-actions gap-2">
                <button
                    className="debug-view-btn debug-view-btn--secondary px-3 py-2 lumo-label-small"
                    onClick={() => triggerLimitError('messages', MAX_MESSAGES_PER_CONVERSATION)}
                >
                    💬 {c('lumo: Debug View').t`Trigger messages limit`}
                </button>
                <button
                    className="debug-view-btn debug-view-btn--secondary px-3 py-2 lumo-label-small"
                    onClick={() => triggerLimitError('assets', MAX_ASSETS_PER_SPACE)}
                >
                    📎 {c('lumo: Debug View').t`Trigger assets limit`}
                </button>
                <button
                    className="debug-view-btn debug-view-btn--secondary px-3 py-2 lumo-label-small"
                    onClick={() => triggerLimitError('conversations', MAX_CONVERSATIONS_PER_SPACE)}
                >
                    🗂️ {c('lumo: Debug View').t`Trigger conversations limit`}
                </button>
                <button
                    className="debug-view-btn debug-view-btn--secondary px-3 py-2 lumo-label-small"
                    onClick={() => triggerLimitError('spaces', MAX_SPACES_PER_USER)}
                >
                    🌌 {c('lumo: Debug View').t`Trigger spaces limit`}
                </button>
                <div className="debug-view-hint">
                    {c('lumo: Debug View')
                        .t`Dispatches a simulated 422 limit error, which will be surfaced by the in-app notifier.`}
                </div>
            </div>

            <div className="debug-view-header gap-1.5 my-3 lumo-title-small lumo-color-glyph-brand-text">
                <span className="debug-view-header-icon">🔒</span>
                {c('lumo: Debug View').t`Server message limit (current chat)`}
            </div>
            <div className="debug-view-row mb-1.5">
                <span className="debug-view-label lumo-color-glyph-mid">{c('lumo: Debug View').t`Locked`}</span>
                <span
                    className={`debug-view-value lumo-label-small ${isCurrentConversationLocked ? 'debug-view-value--danger' : ''}`}
                >
                    {isCurrentConversationLocked ? c('lumo: Debug View').t`Yes` : c('lumo: Debug View').t`No`}
                </span>
            </div>
            <div className="debug-view-actions gap-2">
                <button
                    className="debug-view-btn debug-view-btn--secondary px-3 py-2 lumo-label-small"
                    onClick={simulateServerMessageLimit}
                    disabled={!currentConversationId || isCurrentConversationLocked}
                >
                    💬 {c('lumo: Debug View').t`Simulate server rejection`}
                </button>
                <button
                    className="debug-view-btn debug-view-btn--secondary px-3 py-2 lumo-label-small"
                    onClick={unlockCurrentConversation}
                    disabled={!isCurrentConversationLocked}
                >
                    🔓 {c('lumo: Debug View').t`Unlock`}
                </button>
                <div className="debug-view-hint">
                    {currentConversationId
                        ? c('lumo: Debug View')
                              .t`Behaves as if the backend refused a message for this chat: shows the toast, replaces the composer with "Start new chat", and saves the lock to IndexedDB so it survives a reload. Unlock removes it from both.`
                        : c('lumo: Debug View').t`Open a conversation to simulate the server message limit.`}
                </div>
            </div>

            <div className="debug-view-header gap-1.5 my-3 lumo-title-small lumo-color-glyph-brand-text">
                <span className="debug-view-header-icon">📱</span>
                {c('lumo: Debug View').t`Native bridge: onLimitReachedError`}
            </div>
            <div className="debug-view-actions gap-2">
                <button
                    className="debug-view-btn debug-view-btn--secondary px-3 py-2 lumo-label-small"
                    onClick={() => triggerNativeBridgeLimit('messages', MAX_MESSAGES_PER_CONVERSATION)}
                >
                    💬 {c('lumo: Debug View').t`Send messages limit to native`}
                </button>
                <button
                    className="debug-view-btn debug-view-btn--secondary px-3 py-2 lumo-label-small"
                    onClick={() => triggerNativeBridgeLimit('assets', MAX_ASSETS_PER_SPACE)}
                >
                    📎 {c('lumo: Debug View').t`Send assets limit to native`}
                </button>
                <button
                    className="debug-view-btn debug-view-btn--secondary px-3 py-2 lumo-label-small"
                    onClick={() => triggerNativeBridgeLimit('conversations', MAX_CONVERSATIONS_PER_SPACE)}
                >
                    🗂️ {c('lumo: Debug View').t`Send conversations limit to native`}
                </button>
                <button
                    className="debug-view-btn debug-view-btn--secondary px-3 py-2 lumo-label-small"
                    onClick={() => triggerNativeBridgeLimit('spaces', MAX_SPACES_PER_USER)}
                >
                    🌌 {c('lumo: Debug View').t`Send spaces limit to native`}
                </button>
                <div className="debug-view-hint">
                    {isNativeComposerBridgeAvailable()
                        ? c('lumo: Debug View')
                              .t`Calls NativeComposerApi.onLimitReachedError directly (skips the toast flow).`
                        : c('lumo: Debug View')
                              .t`Native composer bridge not detected — calls will be logged but no-op. Open the app inside the iOS/Android wrapper to exercise the bridge.`}
                </div>
            </div>

            <div className="debug-view-header gap-1.5 my-3 lumo-title-small lumo-color-glyph-brand-text">
                <span className="debug-view-header-icon">📏</span>
                {c('lumo: Debug View').t`Composer limit banner preview`}
            </div>
            <div className="debug-view-actions gap-2">
                <button
                    className="debug-view-btn debug-view-btn--secondary px-3 py-2 lumo-label-small"
                    onClick={() => cycleOverride('messages', debugOverrides.messages.override)}
                >
                    💬 {c('lumo: Debug View').t`Messages`}: {overrideLabel(debugOverrides.messages.override)}
                </button>
                <button
                    className="debug-view-btn debug-view-btn--secondary px-3 py-2 lumo-label-small"
                    onClick={() => cycleOverride('assets', debugOverrides.assets.override)}
                >
                    📎 {c('lumo: Debug View').t`Assets`}: {overrideLabel(debugOverrides.assets.override)}
                </button>
                <button
                    className="debug-view-btn debug-view-btn--secondary px-3 py-2 lumo-label-small"
                    onClick={() => dispatch(clearAllDebugLimitOverrides())}
                >
                    🧹 {c('lumo: Debug View').t`Clear overrides`}
                </button>
                <div className="debug-view-hint">
                    {c('lumo: Debug View')
                        .t`Forces the inline composer banner into "approaching" or "at limit" state so you can preview it in any context.`}
                </div>
            </div>

            <div className="debug-view-header gap-1.5 my-3 lumo-title-small lumo-color-glyph-brand-text">
                <span className="debug-view-header-icon">📅</span>
                {c('lumo: Debug View').t`Weekly chat limit upsell`}
            </div>
            <div className="debug-view-actions gap-2">
                <button
                    className="debug-view-btn debug-view-btn--secondary px-3 py-2 lumo-label-small"
                    onClick={() => setDebugModelLimitsExhausted(!debugModelLimitsExhausted)}
                >
                    🪫 {c('lumo: Debug View').t`Weekly limit upsell`}:{' '}
                    {debugModelLimitsExhausted ? c('lumo: Debug View').t`on` : c('lumo: Debug View').t`off`}
                </button>
                <div className="debug-view-hint">
                    {c('lumo: Debug View')
                        .t`Forces Lite and Max pools to zero so you can preview the model-limit UpsellCard above the composer. Hidden for Plus accounts. Persists across reloads until switched off.`}
                </div>
                <button
                    className="debug-view-btn debug-view-btn--secondary px-3 py-2 lumo-label-small"
                    onClick={() => setDebugImageLimitExhausted(!debugImageLimitExhausted)}
                >
                    🖼️ {c('lumo: Debug View').t`Image limit upsell`}:{' '}
                    {debugImageLimitExhausted ? c('lumo: Debug View').t`on` : c('lumo: Debug View').t`off`}
                </button>
                <div className="debug-view-hint">
                    {c('lumo: Debug View')
                        .t`Forces the image pool to zero so you can preview the image limit notice. Persists across reloads until switched off.`}
                </div>
            </div>

            <div className="debug-view-header gap-1.5 my-3 lumo-title-small lumo-color-glyph-brand-text">
                <span className="debug-view-header-icon">📄</span>
                {c('lumo: Debug View').t`Large file upsell`}
            </div>
            <div className="debug-view-actions gap-2">
                <button
                    className="debug-view-btn debug-view-btn--secondary px-3 py-2 lumo-label-small"
                    onClick={() =>
                        setDebugStagedFileAnalysisShortfall(debugStagedShortfall ? undefined : SAMPLE_FILE_SHORTFALL)
                    }
                >
                    📎 {c('lumo: Debug View').t`Composer card`}:{' '}
                    {debugStagedShortfall ? c('lumo: Debug View').t`on` : c('lumo: Debug View').t`off`}
                </button>
                <button
                    className="debug-view-btn debug-view-btn--secondary px-3 py-2 lumo-label-small"
                    onClick={() => showFileAnalysisNotice('stopped')}
                    disabled={!currentConversationId}
                >
                    ✋ {c('lumo: Debug View').t`Show in chat: send stopped`}
                </button>
                <button
                    className="debug-view-btn debug-view-btn--secondary px-3 py-2 lumo-label-small"
                    onClick={() => showFileAnalysisNotice('skipped')}
                    disabled={!currentConversationId}
                >
                    💬 {c('lumo: Debug View').t`Show in chat: answered without reading`}
                </button>
                <button
                    className="debug-view-btn debug-view-btn--secondary px-3 py-2 lumo-label-small"
                    onClick={clearFileAnalysisPreviews}
                    disabled={!debugStagedShortfall && !fileAnalysisNotice}
                >
                    🧹 {c('lumo: Debug View').t`Clear`}
                </button>
                <div className="debug-view-hint">
                    {c('lumo: Debug View')
                        .t`Previews the "Upgrade to work with larger files" card with a sample file. Composer card: shown above the composer as when a large file is attached, and Send is held back while it is on. In chat: the card under the conversation, for a send stopped before reading or a reply given without reading the whole file (open a conversation first). Hidden for Plus accounts. Not persisted.`}
                </div>
            </div>

            <div className="debug-view-header gap-1.5 my-3 lumo-title-small lumo-color-glyph-brand-text">
                <span className="debug-view-header-icon">🧠</span>
                {c('lumo: Debug View').t`Model usage limits`}
            </div>
            <div className="debug-view-actions gap-2">
                <button
                    className="debug-view-btn debug-view-btn--secondary px-3 py-2 lumo-label-small"
                    onClick={() => setDebugMaxModelOverride(nextMaxModelOverride(debugMaxOverride))}
                >
                    🚫 {c('lumo: Debug View').t`Max model availability`}: {debugMaxOverride ?? 'available'}
                </button>
                <div className="debug-view-hint">
                    {c('lumo: Debug View')
                        .t`Forces either unavailable state, without burning a real quota or waiting for a flag rollout. "unavailable_limit_reached" pins the Max pool to 0 remaining, exactly as the backend would after the weekly cap; "unavailable_high_load" switches off the availability flag. Both disable the Max row in the picker, fall the selection back to Lite, and push maxModelAvailability to native. Persists across reloads until switched off.`}
                </div>
                <div className="debug-view-hint">
                    {c('lumo: Debug View').t`Remaining (Max)`}: {remainingMax === undefined ? '—' : remainingMax}
                </div>
            </div>

            <div className="debug-view-header gap-1.5 my-3 lumo-title-small lumo-color-glyph-brand-text">
                <span className="debug-view-header-icon">⚠️</span>
                {c('lumo: Debug View').t`Generation errors`}
            </div>
            <div className="debug-view-actions gap-2">
                <button
                    className="debug-view-btn debug-view-btn--secondary px-3 py-2 lumo-label-small"
                    onClick={() => triggerGenerationError(LUMO_API_ERRORS.GENERATION_REJECTED)}
                    disabled={!currentConversationId}
                >
                    🚦 {c('lumo: Debug View').t`Trigger generation rejected`}
                </button>
                <button
                    className="debug-view-btn debug-view-btn--secondary px-3 py-2 lumo-label-small"
                    onClick={() => triggerGenerationError(LUMO_API_ERRORS.HIGH_DEMAND)}
                    disabled={!currentConversationId}
                >
                    🚌 {c('lumo: Debug View').t`Trigger high demand`}
                </button>
                <button
                    className="debug-view-btn debug-view-btn--secondary px-3 py-2 lumo-label-small"
                    onClick={() => triggerGenerationError(LUMO_API_ERRORS.HARMFUL_CONTENT)}
                    disabled={!currentConversationId}
                >
                    🛡️ {c('lumo: Debug View').t`Trigger harmful content`}
                </button>
                <button
                    className="debug-view-btn debug-view-btn--secondary px-3 py-2 lumo-label-small"
                    onClick={() => triggerGenerationError(LUMO_API_ERRORS.STREAM_DISCONNECTED)}
                    disabled={!currentConversationId}
                >
                    🔌 {c('lumo: Debug View').t`Trigger stream disconnected`}
                </button>
                <div className="debug-view-hint">
                    {currentConversationId
                        ? c('lumo: Debug View')
                              .t`Triggers generation error messages with tier-specific messaging. User type: ${lumoUserType}`
                        : c('lumo: Debug View').t`Open a conversation to enable generation error testing.`}
                </div>
            </div>
        </div>
    );
};
