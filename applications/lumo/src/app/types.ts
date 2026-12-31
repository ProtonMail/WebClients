import type { ToolImage, ToolResultReference } from '@proton/lumo-api-client/core/client-tools';
import type { ScheduleDefinition, ScheduleRun } from '@proton/lumo-api-client/core/desktop-schedules';
import type { AnswerNowPrompt } from '@proton/lumo-api-client/types-api';

import { type ArtifactType, isArtifactType } from './components/Conversation/artifact/parseArtifacts';
import { deriveDataEncryptionKey } from './crypto';
import type { Base64, EncryptedData } from './crypto/encryptedData';
import type { AesGcmCryptoKey } from './crypto/types';
import type { ScheduleDetails } from './features/schedules/types';
import type { ModelTier } from './providers/modelTierConstants';
import type { ScheduleOutcome } from './services/schedules/types';
import {
    type GenerationResponseMessage,
    IMAGE_ASPECT_RATIOS,
    type ImageAspectRatio,
    Role,
    type WireTurn,
} from './types-api';

export { IMAGE_ASPECT_RATIOS };
export type { ImageAspectRatio };

// *** Turn aliases ***
// Include client-owned tool image metadata; it is removed before wire serialization.
export type Turn = WireTurn & { toolImages?: ToolImage[]; resultReference?: ToolResultReference };
export { Role };

export { isOldEncryptedData } from './crypto/encryptedData';
export type { AdString, Base64, EncryptedData } from './crypto/encryptedData';

// *** Various string aliases ***

// *** Ids ***
type Uuid = string;
export type SpaceId = Uuid;
export type ConversationId = Uuid;
export type MessageId = Uuid;
export type AttachmentId = Uuid;
export type RequestId = Uuid;

export const isRemoteId = (value: unknown): value is MessageId => typeof value === 'string' && value.length > 0;

// *** Status ***
export type Status = 'succeeded' | 'failed';

export type Encrypted = {
    encrypted: EncryptedData; // JSON-encoded "priv" part of Message/Conversation/Space/Attachment, encrypted with spaceKey
};
export type Shallow = {
    encrypted?: undefined; // means the `encrypted` field is NOT present (or set to undefined)
};

// *** Space ***

export type SpacePub<T extends SpaceType = SpaceType> = {
    id: SpaceId;
    spaceType: T;
    createdAt: string; // date
    updatedAt: string; // date - last modification time (for sorting)
};

export type LinkedDriveFolder = {
    folderId: string; // Drive folder nodeId
    folderName: string;
    folderPath: string;
};

/**
 * Space kind on the wire (e.g. default, project, code session, schedule). Numeric values must stay aligned with
 * the backend enum. Do not renumber locally.
 */
export const enum SpaceType {
    Default = 0,
    Project = 1,
    Schedule = 3,
}

/** Which other chats knowledge lookup may search: none, the same project's, or all of them. */
export type ChatSearchReach = 'none' | 'project' | 'all';

export type ProjectSpacePriv = {
    // Project metadata (optional - only for spaces used as projects)
    projectName?: string;
    projectInstructions?: string;
    projectIcon?: string; // Icon identifier for the project (e.g., 'health', 'finance', 'legal')
    // Linked Drive folder (optional - only for projects with linked Drive folders)
    linkedDriveFolder?: LinkedDriveFolder;
    // Knowledge lookup reach for this project's chats; unset follows the user's settings
    chatSearch?: ChatSearchReach;
    searchOtherProjects?: boolean;
    // When set, chats outside this project never search its chats or files
    isPrivate?: boolean;
};

type SimpleSpacePriv = {};

export type ScheduleSpacePriv = {
    schedule: ScheduleDetails;
    /** Timing revision and resolved one-off timestamp used by desktop execution. */
    scheduleDefinition?: ScheduleDefinition;
};

export type SpacePriv = ProjectSpacePriv | SimpleSpacePriv | ScheduleSpacePriv;

export type ProjectSpace = SpacePub<SpaceType.Project> & ProjectSpacePriv;
type SimpleSpace = SpacePub<SpaceType.Default> & SimpleSpacePriv;
export type ScheduleSpace = SpacePub<SpaceType.Schedule> & ScheduleSpacePriv;

export type SpaceKeyClear = {
    spaceKey: Base64; // type: HkdfCryptoKey
};

export type SpaceKeyEnc = {
    wrappedSpaceKey: Base64; // AES-KW(SpaceKeyClear.spaceKey, masterKey)
};

export type NonDeleted = { deleted?: false | undefined };
export type Deleted = { deleted: true };
type WithSpaceKey = SpaceKeyEnc;
type WithoutSpaceKey = { wrappedSpaceKey?: never };
type MaybeSpaceKey = (NonDeleted & WithSpaceKey) | (Deleted & WithoutSpaceKey);
type LocalFlagsForSpace = Omit<LocalFlags, 'deleted'>;

export type Space = (ProjectSpace | SimpleSpace | ScheduleSpace) & SpaceKeyClear;
export type SerializedSpace = SpacePub & Partial<Encrypted> & MaybeSpaceKey & LocalFlagsForSpace;
export type SerializedSpaceMap = Record<SpaceId, SerializedSpace>;

export function isScheduleSpace(value: unknown): value is ScheduleSpace & SpaceKeyClear {
    if (typeof value !== 'object' || value === null) return false;
    const space = value as { spaceType?: SpaceType; schedule?: ScheduleSpacePriv['schedule'] };
    return (
        space.spaceType === SpaceType.Schedule &&
        !!space.schedule &&
        typeof space.schedule.name === 'string' &&
        typeof space.schedule.instructions === 'string' &&
        !!space.schedule.recurrenceRule
    );
}

export function isSpaceType(value: unknown): value is SpaceType {
    return value === SpaceType.Default || value === SpaceType.Project || value === SpaceType.Schedule;
}

function getSpacePriv(s: Space): SpacePriv {
    switch (s.spaceType) {
        case SpaceType.Project: {
            const {
                projectName,
                projectInstructions,
                projectIcon,
                linkedDriveFolder,
                chatSearch,
                searchOtherProjects,
                isPrivate,
            } = s;
            return {
                projectName,
                projectInstructions,
                projectIcon,
                linkedDriveFolder,
                chatSearch,
                searchOtherProjects,
                isPrivate,
            };
        }
        case SpaceType.Default:
            return {};
        case SpaceType.Schedule:
            if (!isScheduleSpace(s)) throw new Error('Invalid schedule space');
            return { schedule: s.schedule, ...(s.scheduleDefinition && { scheduleDefinition: s.scheduleDefinition }) };
        default:
            throw new Error('Unsupported space type');
    }
}

export function getSpacePub(s: SpacePub): SpacePub {
    const { id, spaceType, createdAt, updatedAt } = s;
    return { id, spaceType, createdAt, updatedAt };
}

function getSpaceKeyClear(s: SpaceKeyClear): SpaceKeyClear {
    const { spaceKey } = s;
    return { spaceKey };
}

export function splitSpace(s: Space): {
    spacePriv: SpacePriv;
    spacePub: SpacePub;
    spaceKeyClear: SpaceKeyClear;
} {
    return {
        spacePriv: getSpacePriv(s),
        spacePub: getSpacePub(s),
        spaceKeyClear: getSpaceKeyClear(s),
    };
}

export function cleanSpace(space: Space): Space {
    const { spacePub, spacePriv, spaceKeyClear } = splitSpace(space);
    return { ...spacePub, ...spacePriv, ...spaceKeyClear } as Space;
}

// Helper to extract project and drive folder information from a space
type ProjectInfoLinked = {
    space: Space;
    project: ProjectSpace;
    linkedDriveFolder: LinkedDriveFolder;
    isLinked: true;
};

type ProjectInfoNotLinked = {
    space: Space;
    project: ProjectSpace | undefined;
    linkedDriveFolder: undefined;
    isLinked: false;
};

type ProjectInfo = ProjectInfoLinked | ProjectInfoNotLinked;

export function cleanSerializedSpace(space: SerializedSpace): SerializedSpace {
    const { id, spaceType, createdAt, updatedAt, encrypted, wrappedSpaceKey, dirty, deleted } = space;

    // For deleted spaces, we ensure wrappedSpaceKey is not included
    if (deleted === true) {
        return {
            id,
            spaceType,
            createdAt,
            updatedAt,
            ...(encrypted && { encrypted }),
            deleted: true,
            ...(dirty ? { dirty: true } : {}),
        };
    }

    // For active spaces, we require wrappedSpaceKey
    return {
        id,
        spaceType,
        createdAt,
        updatedAt,
        ...(encrypted && { encrypted }),
        wrappedSpaceKey,
        ...(dirty ? { dirty: true } : {}),
    };
}

export async function getSpaceDek(s: SpaceKeyClear): Promise<AesGcmCryptoKey> {
    const spaceKeyBytes = Uint8Array.fromBase64(s.spaceKey);
    return deriveDataEncryptionKey(spaceKeyBytes);
}

export function getProjectInfo(space: Space | undefined): ProjectInfo | Partial<ProjectInfo>;
export function getProjectInfo(space: Space): ProjectInfo;
export function getProjectInfo(space: undefined): Partial<ProjectInfo>;
export function getProjectInfo(space: Space | undefined): Partial<ProjectInfo> {
    if (space === undefined) {
        return {
            space: undefined,
            project: undefined,
            linkedDriveFolder: undefined,
            isLinked: false,
        } satisfies Partial<ProjectInfo>;
    }
    const project = space.spaceType === SpaceType.Project ? (space satisfies ProjectSpace) : undefined;
    const linkedDriveFolder = project?.linkedDriveFolder;

    if (project !== undefined && linkedDriveFolder !== undefined) {
        return {
            space,
            project: project,
            linkedDriveFolder,
            isLinked: true,
        } satisfies ProjectInfo;
    }

    return {
        space,
        project,
        linkedDriveFolder: undefined,
        isLinked: false,
    } satisfies ProjectInfo;
}

// *** Message ***

// Content block types for structured message content
export type TextBlock = {
    type: 'text';
    content: string; // Markdown
    sequence?: number; // Optional sequence number for ordering
};

export type ToolCallBlock = {
    type: 'tool_call';
    content: string; // JSON string (for serialization/prepareRequest)
    toolCall?: unknown; // Parsed JSON (for easy access, may be invalid/unknown)
    sequence?: number; // Optional sequence number for ordering
};

export type ToolResultBlock = {
    type: 'tool_result';
    toolImages?: ToolImage[];
    resultReference?: ToolResultReference;
    content: string; // JSON string (for serialization/prepareRequest)
    toolResult?: unknown; // Parsed JSON (for easy access, may be invalid/unknown)
    tool_call_id?: string; // OpenAI tool_call id linking result to its call
    meta?: {
        settings: string;
    };
    sequence?: number; // Optional sequence number for ordering
};

export type ContentBlock = TextBlock | ToolCallBlock | ToolResultBlock;

export type MessagePub = {
    id: MessageId; // uuid
    createdAt: string; // date
    role: Role;
    parentId?: MessageId;
    conversationId: ConversationId;
    placeholder?: boolean;
    status?: Status;
};

export type ThinkingTimelineEvent =
    | { type: 'reasoning'; timestamp: number; content: string; beforeBlockIndex?: number }
    | { type: 'tool_call'; timestamp: number; toolCallIndex: number };

type ReasoningChunk = {
    content: string;
    sequence: number; // The count from token_data message
};

// *** Context compaction ***

export type CompactionStrategyName =
    | 'clear_tool_results'
    | 'drop_tool_pairs'
    | 'strip_context'
    | 'drop_old_rounds'
    | 'llm_summary';

export type CompactionStats = {
    tokensBefore: number; // Estimated tokens of the summarized region before compaction
    tokensAfter: number; // Estimated tokens of the produced summary
    tokensRemoved: number; // Estimated reduction of the next request's size, files and deduplication included
    summarizedMessageCount: number; // Messages collapsed into the summary
    keptMessageCount: number; // Recent messages preserved verbatim
    clearedToolResultCount: number; // Tool results cleared/dropped during reduction
    appliedStrategies: CompactionStrategyName[]; // Strategies that ran, in order
    usedLlmSummary: boolean; // Whether the final LLM summarization step was needed
    /** Structured audit trail for trust: which files/tools left active context. */
    audit?: CompactionAudit;
};

export type CompactionAudit = {
    /** Files referenced in the summarized region that no longer count toward context. */
    removedFiles: string[];
    /** Tool names whose results were replaced with a placeholder. */
    clearedTools: string[];
    /** Tool names whose call/result pairs were removed entirely. */
    droppedTools: string[];
};

/**
 * Metadata stamped on a "compaction boundary" message. The boundary marks the
 * point where the conversation context was branched: everything in
 * `summarizedMessageIds` is replaced by `summary` for all subsequent model
 * requests, while `keptMessageIds` are forwarded verbatim. The original
 * messages remain in the tree for display/history.
 */
export type CompactionMeta = {
    // 'compacting' while the engine runs, 'done' once the summary is ready.
    // Absent on older persisted boundaries, which are always considered done.
    status?: 'compacting' | 'done';
    summary: string;
    summarizedMessageIds: MessageId[];
    keptMessageIds: MessageId[];
    stats: CompactionStats;
    createdAt: string; // ISO date
};

export type ArtifactActionKind = 'explain' | 'improve' | 'edit';

// The type is derived from this list so the two can't drift: a field missing here fails
// `isMessagePriv`, and the message is dropped when the conversation is loaded.
const DECK_SELECTION_FIELDS = [
    'title',
    'subtitle',
    'bullet',
    'left',
    'right',
    'quote',
    'attribution',
    'takeaway',
    'missingData',
    'notes',
] as const;

export type DeckSelectionField = (typeof DECK_SELECTION_FIELDS)[number];

/** One deck field a selection on a JSON slide deck touches (D19). */
export type DeckSelectionPart = {
    /** 1-based number of the deck slide (a split slide's parts share it). */
    slide: number;
    field: DeckSelectionField;
    /** 1-based number in the slide's bullets, or in the column for `field: 'left' | 'right'`. */
    bullet?: number;
    /** The field's whole text in the deck. */
    text: string;
    /** The part of it that was selected. */
    selected: string;
};

function isDeckSelectionPart(value: unknown): value is DeckSelectionPart {
    if (typeof value !== 'object' || value === null) {
        return false;
    }
    const part = value as DeckSelectionPart;
    return (
        typeof part.slide === 'number' &&
        (DECK_SELECTION_FIELDS as readonly string[]).includes(part.field) &&
        (part.bullet === undefined || typeof part.bullet === 'number') &&
        typeof part.text === 'string' &&
        typeof part.selected === 'string'
    );
}

/** UI metadata for artifact panel selection actions (Explain / Improve / Edit). */
export type ArtifactActionMeta = {
    kind: ArtifactActionKind;
    artifactId: string;
    artifactTitle: string;
    artifactType: ArtifactType;
    selection: string;
    /** Present for document edits — the user's freeform change instruction. */
    userInstruction?: string;
    /** Present for JSON slide decks: where in the deck the selection is. */
    deckSelection?: DeckSelectionPart[];
};

export function isArtifactActionMeta(value: unknown): value is ArtifactActionMeta {
    if (typeof value !== 'object' || value === null) {
        return false;
    }
    const meta = value as ArtifactActionMeta;
    return (
        (meta.kind === 'explain' || meta.kind === 'improve' || meta.kind === 'edit') &&
        typeof meta.artifactId === 'string' &&
        typeof meta.artifactTitle === 'string' &&
        isArtifactType(meta.artifactType) &&
        typeof meta.selection === 'string' &&
        (meta.userInstruction === undefined || typeof meta.userInstruction === 'string') &&
        (meta.deckSelection === undefined ||
            (Array.isArray(meta.deckSelection) && meta.deckSelection.every(isDeckSelectionPart)))
    );
}

/**
 * Metadata stamped on a message that represents the user directly (manually) editing an
 * artifact's content, as opposed to `ArtifactActionMeta` (AI-mediated explain/improve/edit).
 * A message carrying this is a version-bearing, non-generating "manual edit" message: it
 * contributes a version to the artifact registry but never triggers an assistant reply.
 */
type ArtifactManualEditMeta = {
    artifactId: string;
    artifactTitle: string;
    artifactType: ArtifactType;
};

function isArtifactManualEditMeta(value: unknown): value is ArtifactManualEditMeta {
    if (typeof value !== 'object' || value === null) {
        return false;
    }
    const meta = value as ArtifactManualEditMeta;
    return (
        typeof meta.artifactId === 'string' &&
        typeof meta.artifactTitle === 'string' &&
        isArtifactType(meta.artifactType)
    );
}

/** Encrypted attachment metadata for a Lumo artifact persisted as a GeneratedDoc space asset. */
export type GeneratedArtifactAssetMeta = {
    conversationId: ConversationId;
    artifactId: string;
    artifactType: ArtifactType;
    artifactTitle: string;
};

function isGeneratedArtifactAssetMeta(value: unknown): value is GeneratedArtifactAssetMeta {
    if (typeof value !== 'object' || value === null) {
        return false;
    }
    const meta = value as GeneratedArtifactAssetMeta;
    return (
        typeof meta.conversationId === 'string' &&
        typeof meta.artifactId === 'string' &&
        typeof meta.artifactTitle === 'string' &&
        isArtifactType(meta.artifactType)
    );
}

/** Points at the current GeneratedDoc asset row for one artifact slug in a conversation. */
export type ArtifactAssetPointer = {
    attachmentId: AttachmentId;
    syncedMessageId: MessageId;
};

/** One submitted question answer, stored independently of the question's input type. */
export interface QuestionAnswer {
    /** The id of the question that was answered. */
    questionId: string;
    /** The title of the question that was answered. */
    title: string;
    /** Submitted answer values. Single-choice answers are stored as a one-item array. */
    answers?: string[];
    /** Whether the user left this question unanswered. */
    skipped?: boolean;
}

function isQuestionAnswers(value: unknown): value is QuestionAnswer[] {
    return (
        Array.isArray(value) &&
        value.length > 0 &&
        value.every((item: unknown) => {
            if (typeof item !== 'object' || item === null) return false;
            const answer = item as QuestionAnswer;
            return (
                typeof answer.questionId === 'string' &&
                typeof answer.title === 'string' &&
                (answer.answers === undefined ||
                    (Array.isArray(answer.answers) &&
                        answer.answers.every((value: unknown) => typeof value === 'string'))) &&
                (answer.skipped === undefined || typeof answer.skipped === 'boolean')
            );
        })
    );
}

/** User response to a schedule draft, attached to the user's message. */
export interface CreateScheduleToolResponse {
    scheduleId?: SpaceId;
    name: string;
    metadataLabel?: string;
    cancelled?: boolean;
}

function isCreateScheduleToolResponse(value: any): value is CreateScheduleToolResponse {
    return (
        typeof value === 'object' &&
        value !== null &&
        (value.scheduleId === undefined || typeof value.scheduleId === 'string') &&
        typeof value.name === 'string' &&
        (value.metadataLabel === undefined || typeof value.metadataLabel === 'string') &&
        (value.cancelled === undefined || typeof value.cancelled === 'boolean')
    );
}

export type MessagePriv = {
    // Legacy fields (kept for backward compatibility)
    context?: string;
    attachments?: ShallowAttachment[]; // with empty .data and .markdown; full payloads are in IndexedDB
    contextFiles?: AttachmentId[]; // Files that were used in LLM context for this response

    // Content v1: could not have more than one tool call, and cannot interleave content and tools
    content?: string; // User-visible message string (as markdown)
    toolCall?: string; // Stringified JSON from backend
    toolResult?: string; // Stringified JSON from backend

    // Content v2: message content and tool calls are now interleaved in a clear sequence `blocks`,
    // making other fields (`content`, `toolCall`, `toolResult`) legacy.
    blocks?: ContentBlock[];

    // Reasoning: Model's internal thinking process (extended thinking models)
    reasoning?: string; // Legacy: concatenated reasoning
    reasoningChunks?: ReasoningChunk[]; // New: reasoning with sequence numbers for proper interleaving

    // Thinking timeline: events showing when reasoning/tool calls happened
    thinkingTimeline?: ThinkingTimelineEvent[];

    /** The user stopped this response before generation finished. */
    stoppedByUser?: boolean;

    // Suggested follow-up questions from the model
    suggestedQuestions?: string[];

    /** Model id/hash that served this response (from SSE `model` field). */
    modelID?: string;

    /** Model id sent in the chat request, including response mode, e.g. `lumo-max (thinking)`. */
    requestedModel?: string;

    // Context compaction boundary. When set, this message is a "compaction marker"
    // rather than ordinary content: it records how the conversation was condensed
    // and is rendered as a divider in the UI. See CompactionMeta.
    compaction?: CompactionMeta;

    /** When set, the user message was sent from the artifact panel selection UI. */
    artifactAction?: ArtifactActionMeta;

    /** Structured question-card answers; content still carries the plain-text model input. */
    askUserQuestionsToolResponse?: QuestionAnswer[];

    /** Schedule draft response; content carries the plain-text model input. */
    createScheduleToolResponse?: CreateScheduleToolResponse;

    /** Reserved for explicit create-artifact mode (phase 2). Not used for loading state. */
    artifactCreateModeActive?: boolean;

    /** Artifact id the user was viewing (latest version) in the panel when this message was sent. */
    artifactRevisionTargetId?: string;

    /**
     * When set, this is a synthetic, non-generating message representing the user manually
     * editing an artifact's content directly (not via the LLM). Rendered as a clickable
     * timeline marker rather than a normal bubble. See ArtifactManualEditMeta.
     */
    artifactManualEdit?: ArtifactManualEditMeta;

    // Exact token usage reported by the backend for the request that produced this
    // (assistant) message. Used to anchor context-size estimates on real numbers
    // instead of the local ~4-chars/token approximation. Absent on older messages
    // and on requests where the backend did not report usage. See MessageUsage.
    usage?: MessageUsage;
};

/**
 * Backend-reported token usage for the request that produced an assistant message.
 *
 * `promptTokens`/`completionTokens`/`totalTokens` come verbatim from the SSE
 * `usage` chunk (exact, server-tokenized).
 * `ctxFilesTokenEstimate` is our own estimate of the file attachments that were active
 * in that request.
 * If we want to estimate the token count for a new request, but the user changes the
 * files that are active in the conversation, we can subtract the estimated token count
 * for the files in the previous context data, and add the estimated token count for the
 * current files.
 * If the attached files are the same, the token count is exact, if they change,
 * the estimate differs depending on the accuracy of our estimate of the changed files.
 *
 * The version number is here so we can bump it when we change the way we estimate the
 * token count for files, to avoid under or overestimating the token count for a message.
 *
 * All fields are optional: store
 * whatever the backend provided without assuming completeness.
 */
export type MessageUsage = {
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
    ctxFilesTokenEstimate?: number;
    // This has a version number, because if we change the way we estimate the token count for files,
    // we cannot use persisted estimates calculated with the old logic.
    tokenEstimateVersion?: number;
};

type MessageExtra = { answerNowPrompt?: AnswerNowPrompt };

export type Message = MessagePub & MessagePriv & MessageExtra;
export type SerializedMessage = MessagePub & Partial<Encrypted> & LocalFlags;
export type SerializedMessageMap = Record<MessageId, SerializedMessage>;

export function isTextBlock(block: any): block is TextBlock {
    return typeof block === 'object' && block !== null && block.type === 'text' && typeof block.content === 'string';
}

export function isToolCallBlock(block: any): block is ToolCallBlock {
    return (
        typeof block === 'object' && block !== null && block.type === 'tool_call' && typeof block.content === 'string'
    );
}

export function isToolResultBlock(block: any): block is ToolResultBlock {
    return (
        typeof block === 'object' && block !== null && block.type === 'tool_result' && typeof block.content === 'string'
    );
}

function isContentBlock(value: any): value is ContentBlock {
    return isTextBlock(value) || isToolCallBlock(value) || isToolResultBlock(value);
}

export function isMessagePriv(value: any): value is MessagePriv {
    // oxfmt-ignore
    return (
        typeof value === 'object' &&
        value !== null &&
        (value.content === undefined || typeof value.content === 'string') &&
        (value.context === undefined || typeof value.context === 'string') &&
        (value.attachments === undefined || (Array.isArray(value.attachments) && value.attachments.every((a: unknown) => isShallowAttachment(a)))) &&
        (value.toolCall === undefined || typeof value.toolCall === 'string') &&
        (value.toolResult === undefined || typeof value.toolResult === 'string') &&
        (value.contextFiles === undefined || (Array.isArray(value.contextFiles) && value.contextFiles.every((id: unknown) => typeof id === 'string'))) &&
        (value.blocks === undefined || (Array.isArray(value.blocks) && value.blocks.every(isContentBlock))) &&
        (value.reasoning === undefined || typeof value.reasoning === 'string') &&
        (value.reasoningChunks === undefined || Array.isArray(value.reasoningChunks)) &&
        (value.thinkingTimeline === undefined || Array.isArray(value.thinkingTimeline)) &&
        (value.stoppedByUser === undefined || typeof value.stoppedByUser === 'boolean') &&
        (value.suggestedQuestions === undefined || Array.isArray(value.suggestedQuestions)) &&
        (value.modelID === undefined || typeof value.modelID === 'string') &&
        (value.requestedModel === undefined || typeof value.requestedModel === 'string') &&
        (value.compaction === undefined || (typeof value.compaction === 'object' && value.compaction !== null)) &&
        (value.usage === undefined || (typeof value.usage === 'object' && value.usage !== null)) &&
        (value.artifactAction === undefined || isArtifactActionMeta(value.artifactAction)) &&
        (value.askUserQuestionsToolResponse === undefined || isQuestionAnswers(value.askUserQuestionsToolResponse)) &&
        (value.createScheduleToolResponse === undefined || isCreateScheduleToolResponse(value.createScheduleToolResponse)) &&
        (value.artifactCreateModeActive === undefined || typeof value.artifactCreateModeActive === 'boolean') &&
        (value.artifactRevisionTargetId === undefined || typeof value.artifactRevisionTargetId === 'string') &&
        (value.artifactManualEdit === undefined || isArtifactManualEditMeta(value.artifactManualEdit))
    );
}

export function getMessagePub(message: MessagePub): MessagePub {
    const { id, createdAt, role, parentId, conversationId, placeholder, status } = message;
    return { id, createdAt, role, parentId, conversationId, placeholder, status };
}

export function getMessagePriv(m: MessagePriv): MessagePriv {
    const {
        content,
        context,
        attachments,
        toolCall,
        toolResult,
        contextFiles,
        blocks,
        reasoning,
        reasoningChunks,
        thinkingTimeline,
        stoppedByUser,
        suggestedQuestions,
        modelID,
        requestedModel,
        compaction,
        artifactAction,
        askUserQuestionsToolResponse,
        createScheduleToolResponse,
        artifactCreateModeActive,
        artifactRevisionTargetId,
        artifactManualEdit,
        usage,
    } = m;
    return {
        content,
        context,
        attachments,
        toolCall,
        toolResult,
        contextFiles,
        blocks,
        reasoning,
        reasoningChunks,
        thinkingTimeline,
        stoppedByUser,
        suggestedQuestions,
        modelID,
        requestedModel,
        compaction,
        artifactAction,
        askUserQuestionsToolResponse,
        createScheduleToolResponse,
        artifactCreateModeActive,
        artifactRevisionTargetId,
        artifactManualEdit,
        usage,
    };
}

export function isCompactionMessage(message: MessagePriv): boolean {
    return message.compaction !== undefined;
}

/** Question-card submissions use their own renderer while remaining ordinary user turns for the model. */
export function isQuestionAnswerMessage(
    message: MessagePriv
): message is MessagePriv & { askUserQuestionsToolResponse: QuestionAnswer[] } {
    return message.askUserQuestionsToolResponse !== undefined;
}

/** Schedule responses have a dedicated UI while remaining ordinary user turns for the model. */
export function isCreateScheduleResponseMessage(
    message: MessagePriv
): message is MessagePriv & { createScheduleToolResponse: CreateScheduleToolResponse } {
    return message.createScheduleToolResponse !== undefined;
}

export function isManualArtifactEditMessage(message: MessagePriv): boolean {
    return message.artifactManualEdit !== undefined;
}

export function cleanMessage(message: Message): Message {
    const {
        id,
        createdAt,
        role,
        parentId,
        conversationId,
        placeholder,
        status,
        content,
        context,
        attachments,
        toolCall,
        toolResult,
        contextFiles,
        blocks,
        reasoning,
        reasoningChunks,
        thinkingTimeline,
        suggestedQuestions,
        modelID,
        requestedModel,
        compaction,
        artifactAction,
        askUserQuestionsToolResponse,
        createScheduleToolResponse,
        artifactCreateModeActive,
        artifactRevisionTargetId,
        artifactManualEdit,
        answerNowPrompt,
        usage,
    } = message;
    return {
        id,
        createdAt,
        role,
        ...(parentId !== undefined && { parentId }),
        conversationId,
        ...(placeholder !== undefined && { placeholder }),
        ...(status !== undefined && { status }),
        ...(content !== undefined && { content }),
        ...(context !== undefined && { context }),
        ...(attachments !== undefined && { attachments: attachments.map(cleanAttachment) }),
        ...(toolCall !== undefined && { toolCall }),
        ...(toolResult !== undefined && { toolResult }),
        ...(contextFiles !== undefined && { contextFiles }),
        ...(blocks !== undefined && { blocks }),
        ...(reasoning !== undefined && { reasoning }),
        ...(reasoningChunks !== undefined && { reasoningChunks }),
        ...(thinkingTimeline !== undefined && { thinkingTimeline }),
        ...(suggestedQuestions !== undefined && { suggestedQuestions }),
        ...(modelID !== undefined && { modelID }),
        ...(requestedModel !== undefined && { requestedModel }),
        ...(compaction !== undefined && { compaction }),
        ...(artifactAction !== undefined && { artifactAction }),
        ...(askUserQuestionsToolResponse !== undefined && { askUserQuestionsToolResponse }),
        ...(createScheduleToolResponse !== undefined && { createScheduleToolResponse }),
        ...(artifactCreateModeActive !== undefined && { artifactCreateModeActive }),
        ...(artifactRevisionTargetId !== undefined && { artifactRevisionTargetId }),
        ...(artifactManualEdit !== undefined && { artifactManualEdit }),
        ...(answerNowPrompt !== undefined && { answerNowPrompt }),
        ...(usage !== undefined && { usage }),
    };
}

export function cleanSerializedMessage(message: SerializedMessage): SerializedMessage {
    const { id, createdAt, role, parentId, conversationId, placeholder, status, encrypted, dirty, deleted } = message;
    return {
        id,
        createdAt,
        role,
        ...(parentId !== undefined && { parentId }),
        conversationId,
        ...(placeholder && { placeholder }),
        ...(status !== undefined && { status }),
        ...(encrypted && { encrypted }),
        ...(dirty && { dirty }),
        ...(deleted && { deleted }),
    };
}

export function cleanSerializedAttachment(attachment: SerializedAttachment): SerializedAttachment {
    const { id, spaceId, mimeType, uploadedAt, rawBytes, processing, error, encrypted, dirty, deleted } = attachment;
    return {
        id,
        ...(spaceId !== undefined && { spaceId }),
        ...(mimeType !== undefined && { mimeType }),
        uploadedAt,
        ...(rawBytes !== undefined && { rawBytes }),
        ...(processing && { processing: true }),
        ...(error && { error: true }),
        ...(encrypted ? { encrypted } : {}),
        ...(dirty && { dirty: true }),
        ...(deleted && { deleted: true }),
    };
}

export function isEmptyMessagePriv(value: MessagePriv): boolean {
    return (
        value.content === undefined &&
        value.context === undefined &&
        value.attachments === undefined &&
        value.toolCall === undefined &&
        value.toolResult === undefined &&
        value.contextFiles === undefined &&
        (value.blocks === undefined || value.blocks.length === 0) &&
        value.reasoning === undefined &&
        value.reasoningChunks === undefined &&
        value.thinkingTimeline === undefined &&
        value.stoppedByUser === undefined &&
        value.suggestedQuestions === undefined &&
        value.modelID === undefined &&
        value.requestedModel === undefined &&
        value.compaction === undefined &&
        value.artifactAction === undefined &&
        value.askUserQuestionsToolResponse === undefined &&
        value.createScheduleToolResponse === undefined &&
        value.artifactCreateModeActive === undefined &&
        value.artifactRevisionTargetId === undefined &&
        value.usage === undefined
    );
}

export enum ConversationStatus {
    GENERATING = 'generating',
    COMPLETED = 'completed', // default
}

// *** Conversation ***

export type ConversationPub = {
    id: ConversationId;
    spaceId: SpaceId;
    createdAt: string; // date
    updatedAt: string; // date - last modification time (for sorting)
    starred?: boolean;
};

type ScheduleRunMetadata = {
    run: ScheduleRun;
    status: 'running' | ScheduleOutcome;
    finishedAt?: string;
    /** Messages belonging to the original execution, excluding later chat replies. */
    messageIds: string[];
    promptMessageId?: string;
};

export type ConversationPriv = {
    title: string;
    scheduleRun?: ScheduleRunMetadata;
    modelTier?: ModelTier;
    answerNowUsed?: boolean;
    agentId?: string; // id of an active custom agent (see LumoUserSettings.customAgents)
    // Per-conversation override of LumoUserSettings.automaticArtifactCreation, set from the composer
    // tool menu. Undefined means the conversation follows the global default.
    artifactCreation?: boolean;
    /** Latest synced GeneratedDoc asset per artifact id (model slug) in this chat. */
    artifactAssets?: Record<string, ArtifactAssetPointer>;
};

export type LocalFlags = {
    dirty?: boolean; // indicates persistence worker needs to sync it remotely
    deleted?: boolean; // indicates resource is soft-deleted locally (may or may not be persisted on server)
};

type ConversationExtra = {
    status?: ConversationStatus;
    ghost?: boolean; // Mark conversations as ghost mode (transient)
};

export type Conversation = ConversationPub & ConversationPriv & ConversationExtra;
export type SerializedConversation = ConversationPub & Encrypted & LocalFlags;
export type DeletedConversation = Omit<SerializedConversation, 'encrypted'> & Deleted;
export type SerializedConversationMap = Record<ConversationId, SerializedConversation>;

export function isConversationPriv(value: any): value is ConversationPriv {
    return typeof value === 'object' && value !== null && typeof value.title === 'string';
}

export function getConversationPub(c: ConversationPub): ConversationPub {
    const { id, spaceId, createdAt, updatedAt, starred } = c;
    return { id, spaceId, createdAt, updatedAt, starred };
}

export function getConversationPriv(c: ConversationPriv): ConversationPriv {
    const { title, modelTier, answerNowUsed, agentId, artifactCreation, artifactAssets, scheduleRun } = c;
    return {
        title,
        ...(scheduleRun !== undefined && { scheduleRun }),
        ...(modelTier !== undefined && { modelTier }),
        ...(answerNowUsed !== undefined && { answerNowUsed }),
        ...(agentId && { agentId }),
        // Explicit `false` is meaningful (the user turned creation off for this chat), so don't drop it.
        ...(artifactCreation !== undefined && { artifactCreation }),
        ...(artifactAssets !== undefined && { artifactAssets }),
    };
}

export function splitConversation(c: Conversation): {
    conversationPriv: ConversationPriv;
    conversationPub: ConversationPub;
} {
    return {
        conversationPriv: getConversationPriv(c),
        conversationPub: getConversationPub(c),
    };
}

export function cleanConversation(conversation: Conversation): Conversation {
    const {
        id,
        spaceId,
        createdAt,
        updatedAt,
        title,
        modelTier,
        answerNowUsed,
        agentId,
        artifactCreation,
        artifactAssets,
        scheduleRun,
        starred,
        status,
        ghost,
    } = conversation;
    return {
        id,
        spaceId,
        createdAt,
        updatedAt,
        title,
        ...(scheduleRun !== undefined && { scheduleRun }),
        ...(modelTier !== undefined && { modelTier }),
        ...(answerNowUsed !== undefined && { answerNowUsed }),
        ...(agentId && { agentId }),
        ...(artifactCreation !== undefined && { artifactCreation }),
        ...(artifactAssets !== undefined && { artifactAssets }),
        ...(starred && { starred: true }),
        // `status` is local-only, so a conversation coming back from the server never carries one.
        // Defaulting it to COMPLETED invented a "generation finished" that never happened.
        ...(status && { status }),
        ...(ghost && { ghost: true }),
    };
}

export function cleanSerializedConversation(conversation: SerializedConversation): SerializedConversation {
    const { id, spaceId, createdAt, updatedAt, starred, encrypted, dirty, deleted } = conversation;
    return {
        id,
        spaceId,
        createdAt,
        updatedAt,
        ...(starred && { starred: true }),
        encrypted,
        ...(dirty && { dirty: true }),
        ...(deleted && { deleted: true }),
    };
}

// *** Attachment ***

// An attachment has a strong association with a space, which owns it. Additionally, it can be weakly linked
// to one or more messages within that space, meaning it's loosely connected and can be arbitrarily attached
// or detached from messages without affecting its primary ownership.
//
// Various parts of an attachment can be encrypted. The key for these operations is the space key.

// This represents small metadata about the file that isn't encrypted.
export type AttachmentPub = {
    id: AttachmentId;
    // Space ID: in terms of data model, the space owns the attachment.
    // Note: An attachment with undefined space id is called a "provisional attachment" in this codebase.
    //       It means it was recently attached to the composer and is ready to be sent along with the message.
    //       After sending, this spaceId field is set, reflecting it's no longer a hanging, temporary resource.
    spaceId?: SpaceId;
    uploadedAt: string;
    mimeType?: string;
    rawBytes?: number; // size of original binary as sent by user
    processing?: boolean; // not meant to be persisted
    error?: boolean; // not meant to be persisted
    // Auto-retrieved from Drive index via RAG (not manually uploaded)
    autoRetrieved?: boolean;
    // Source Drive node ID (for auto-retrieved attachments)
    driveNodeId?: string;
    // Relevance score for auto-retrieved attachments (0-1 normalized, 1 = most relevant)
    relevanceScore?: number;
    // Chunk-related fields for large documents split into sections
    isChunk?: boolean; // Whether this attachment represents a section of a larger document
    chunkTitle?: string; // Section title or context for this chunk
    // Ephemeral attachment bound to a sent message (e.g. @mentioned Drive file).
    // Kept in Redux after send so follow-up turns can resolve file content.
    conversationContext?: boolean;
};

// This is represents the sensitive data in its decrypted form.
export type AttachmentPriv = {
    filename: string;
    data?: Uint8Array<ArrayBuffer>; // original binary as sent by user, or HD reduction of image
    markdown?: string; // after conversion
    errorMessage?: string; // detailed error message for processing failures
    truncated?: boolean; // indicates if the file content was truncated for context limits
    originalRowCount?: number; // original number of rows in CSV/Excel files
    processedRowCount?: number; // number of rows actually processed
    tokenCount?: number; // cached token count for LLM context size calculation
    imagePreview?: Uint8Array<ArrayBuffer>; // if the attachment is an image: small definition image for preview
    role?: 'user' | 'assistant'; // source of attachment, defaults to 'user' for backward compatibility
    generatedArtifactAsset?: GeneratedArtifactAssetMeta;
};

/** A rendered PDF page (1-based page number), already reduced for the model. */
export type PdfPageImage = {
    page: number;
    data: Uint8Array<ArrayBuffer>;
};

function isPdfPageImage(value: any): value is PdfPageImage {
    return (
        typeof value === 'object' && value !== null && Number.isInteger(value.page) && value.data instanceof Uint8Array
    );
}

// This contains metadata as well as the complete blob data.
// It is a decrypted version of what will ultimately go into IndexedDB
// Held in memory only, never part of the encrypted payload (see AttachmentPriv): the rendered pages of a PDF,
// sent to the model next to `markdown`. They are cheap to render again from `data`, so they are not persisted.
type AttachmentInMemory = {
    pageImages?: PdfPageImage[];
};
export type Attachment = AttachmentPub & AttachmentPriv & AttachmentInMemory;
// `imagePreview` is a Uint8Array (non-serializable) and is excluded so shallow attachments stored
// in Redux/message state stay serializable. The full preview lives in the attachmentDataCache.
export type ShallowAttachment = Omit<Attachment, 'data' | 'markdown' | 'imagePreview' | 'pageImages'>;

// This is how objects are serialized into both IndexedDB and the remote persistence API.
// The Encrypted part reflects AttachmentPriv and thus contains "heavy" fields like the data blob
export type SerializedAttachment = AttachmentPub & Partial<Encrypted> & LocalFlags;
export type SerializedAttachmentMap = Record<AttachmentId, SerializedAttachment>;

function isAttachmentPub(value: any): value is AttachmentPub {
    // oxfmt-ignore
    return (
        typeof value === 'object' &&
        value !== null &&
        typeof value.id === 'string' &&
        (value.spaceId === undefined || typeof value.spaceId === 'string') &&
        (value.mimeType === undefined || typeof value.mimeType === 'string') &&
        typeof value.uploadedAt === 'string' &&
        (value.rawBytes === undefined || typeof value.rawBytes === 'number') &&
        (value.processing === undefined || typeof value.processing === 'boolean') &&
        (value.error === undefined || typeof value.error === 'boolean') &&
        (value.autoRetrieved === undefined || typeof value.autoRetrieved === 'boolean') &&
        (value.driveNodeId === undefined || typeof value.driveNodeId === 'string') &&
        (value.relevanceScore === undefined || typeof value.relevanceScore === 'number') &&
        (value.isChunk === undefined || typeof value.isChunk === 'boolean') &&
        (value.chunkTitle === undefined || typeof value.chunkTitle === 'string') &&
        (value.conversationContext === undefined || typeof value.conversationContext === 'boolean')
    );
}

export function isAttachmentPriv(value: any): value is AttachmentPriv {
    // oxfmt-ignore
    return (
        typeof value === 'object' &&
        value !== null &&
        (value.filename === undefined || typeof value.filename === 'string') &&
        (value.data === undefined || value.data instanceof Uint8Array) &&
        (value.markdown === undefined || typeof value.markdown === 'string') &&
        (value.errorMessage === undefined || typeof value.errorMessage === 'string') &&
        (value.truncated === undefined || typeof value.truncated === 'boolean') &&
        (value.originalRowCount === undefined || typeof value.originalRowCount === 'number') &&
        (value.processedRowCount === undefined || typeof value.processedRowCount === 'number') &&
        (value.imagePreview === undefined || value.imagePreview instanceof Uint8Array) &&
        (value.tokenCount === undefined || typeof value.tokenCount === 'number') &&
        (value.role === undefined || value.role === 'user' || value.role === 'assistant') &&
        (value.generatedArtifactAsset === undefined || isGeneratedArtifactAssetMeta(value.generatedArtifactAsset))
    );
}

function isAttachmentInMemory(value: any): value is AttachmentInMemory {
    return (
        value.pageImages === undefined || (Array.isArray(value.pageImages) && value.pageImages.every(isPdfPageImage))
    );
}

export function isAttachment(value: any): value is Attachment {
    return isAttachmentPub(value) && isAttachmentPriv(value) && isAttachmentInMemory(value);
}

export function isShallowAttachment(value: any): value is ShallowAttachment {
    return (
        isAttachment(value) &&
        value.data === undefined &&
        value.markdown === undefined &&
        value.imagePreview === undefined &&
        value.pageImages === undefined
    );
}

export function getAttachmentPub(attachment: AttachmentPub): AttachmentPub {
    const {
        id,
        spaceId,
        mimeType,
        uploadedAt,
        rawBytes,
        processing,
        error,
        autoRetrieved,
        driveNodeId,
        relevanceScore,
    } = attachment;
    return {
        id,
        spaceId,
        mimeType,
        uploadedAt,
        rawBytes,
        processing,
        error,
        autoRetrieved,
        driveNodeId,
        relevanceScore,
    };
}

export function getAttachmentPriv(m: AttachmentPriv): AttachmentPriv {
    const {
        filename,
        data,
        markdown,
        errorMessage,
        truncated,
        originalRowCount,
        processedRowCount,
        tokenCount,
        imagePreview,
        role,
        generatedArtifactAsset,
    } = m;
    return {
        filename,
        data,
        markdown,
        errorMessage,
        truncated,
        originalRowCount,
        processedRowCount,
        tokenCount,
        imagePreview,
        role,
        ...(generatedArtifactAsset !== undefined && { generatedArtifactAsset }),
    };
}

export function splitAttachment(m: Attachment): {
    attachmentPriv: AttachmentPriv;
    attachmentPub: AttachmentPub;
} {
    return {
        attachmentPriv: getAttachmentPriv(m),
        attachmentPub: getAttachmentPub(m),
    };
}

export function cleanAttachment(attachment: Attachment): Attachment {
    const {
        id,
        spaceId,
        mimeType,
        uploadedAt,
        rawBytes,
        processing,
        error,
        autoRetrieved,
        driveNodeId,
        relevanceScore,
        isChunk,
        chunkTitle,
        filename,
        // Note: `data` and `imagePreview` (Uint8Array) are intentionally excluded from cleaned attachments
        // to prevent non-serializable binary blobs from being stored in Redux state.
        // These are stored in the attachmentDataCache instead and retrieved when needed.
        markdown,
        errorMessage,
        truncated,
        originalRowCount,
        processedRowCount,
        tokenCount,
        role,
        generatedArtifactAsset,
    } = attachment;
    return {
        id,
        ...(spaceId !== undefined && { spaceId }),
        ...(mimeType !== undefined && { mimeType }),
        uploadedAt,
        ...(rawBytes !== undefined && { rawBytes }),
        ...(processing && { processing: true }),
        ...(error && { error: true }),
        ...(autoRetrieved !== undefined && { autoRetrieved }),
        ...(driveNodeId !== undefined && { driveNodeId }),
        ...(relevanceScore !== undefined && { relevanceScore }),
        ...(isChunk !== undefined && { isChunk }),
        ...(chunkTitle !== undefined && { chunkTitle }),
        filename,
        // data and imagePreview are intentionally NOT included - see comment above
        ...(markdown !== undefined && { markdown }),
        ...(errorMessage !== undefined && { errorMessage }),
        ...(truncated !== undefined && { truncated }),
        ...(originalRowCount !== undefined && { originalRowCount }),
        ...(processedRowCount !== undefined && { processedRowCount }),
        ...(tokenCount !== undefined && { tokenCount }),
        ...(role !== undefined && { role }),
        ...(generatedArtifactAsset !== undefined && { generatedArtifactAsset }),
    };
}

// *** Actions ***

export type EditConversation = {
    id: ConversationId;
    spaceId: SpaceId;
    title: string;
    persist: boolean;
};

export type UpdateConversationStatusAction = {
    id: ConversationId;
    status: ConversationStatus;
};

export type ChunkAction = {
    messageId: MessageId;
    content: string;
    sequence?: number; // Optional sequence number for ordering (used for reasoning)
};

export type FinishMessageAction = {
    messageId: MessageId;
    conversationId: ConversationId;
    spaceId: SpaceId;
    content: string;
    status: Status;
    role: Role;
    modelID?: string;
    requestedModel?: string;
    stoppedByUser?: boolean;
};

// *** Credentials ***

/**
 * The master key is fetched and decrypted off the render gate, so consumers have to be able to tell
 * "not yet" from "never". A single `Base64` conflated three states — absent because we are still
 * booting, absent because the user is not eligible, and absent because the load failed — and every
 * consumer's `if (!masterKey)` was ambiguous between them.
 *
 * `loading` is the initial state and is the only one that is worth waiting on; see
 * `redux/sagas/masterKey.ts`.
 */
/** Decrypted AES master keys keyed by their server-side master key ID. */
type MasterKeysById = Record<string, Base64>;

export type MasterKeysBundle = {
    primaryMasterKeyId: string;
    primaryMasterKey: Base64;
    masterKeys: MasterKeysById;
};

type MasterKeyFailureReason = 'undecryptable_envelopes' | 'no_primary_envelope' | 'unknown';

export type MasterKeyFailure = {
    message: string;
    reason: MasterKeyFailureReason;
};

export type MasterKeyState =
    | { status: 'loading' }
    | { status: 'ready'; primaryMasterKeyId: string; primaryMasterKey: Base64; masterKeys: MasterKeysById }
    | { status: 'ineligible' }
    | { status: 'failed'; message: string; reason: MasterKeyFailureReason };

export type Credentials = {
    masterKeyState: MasterKeyState;
};

export type MasterKey = {
    id: string;
    isLatest: boolean;
    version: number;
    createdAt: string;
    masterKey: Base64;
};

// *** Misc ***

export type SiblingInfo = {
    idx: number;
    count: number;
    onPrev: () => void;
    onNext: () => void;
};

export type ProtonApiResponse = {
    Code: number;
    Conversation?: unknown;
    Space?: unknown;
    Spaces?: unknown;
    Message?: unknown;
    Asset?: unknown;
    MasterKeys?: unknown;
};

export enum LUMO_ELIGIBILITY {
    Eligible = 0,
    OnWaitlist = 1,
    NotOnWaitlist = 2,
}

export function isProtonApiResponse(value: any): value is ProtonApiResponse {
    return typeof value === 'object' && value !== null && typeof value.Code === 'number';
}

export enum LUMO_USER_TYPE {
    GUEST = 'GUEST',
    FREE = 'FREE',
    PAID = 'PAID',
}

export enum LUMO_API_ERRORS {
    CONTEXT_WINDOW_EXCEEDED = 'ContextWindow',
    HIGH_DEMAND = 'HighDemand',
    RATE_LIMIT = 'RateLimit',
    CREDITS_EXHAUSTED = 'CreditsExhausted', // The organization's Lumo credits are spent, an admin has to add more
    GENERATION_ERROR = 'GenerationError', // This is a catch-all for any error that occurs during generation
    TIER_LIMIT = 'TierLimit', //not implemented yet for free and paid tiers - BE needs to be updated
    GENERATION_REJECTED = 'GenerationRejected',
    HARMFUL_CONTENT = 'HarmfulContent',
    STREAM_DISCONNECTED = 'StreamDisconnected', // When the server closes the stream prematurely after queuing
    // Backend-enforced resource limits (HTTP 422)
    MESSAGE_LIMIT_REACHED = 'MessageLimitReached',
    ASSET_LIMIT_REACHED = 'AssetLimitReached',
    CONVERSATION_LIMIT_REACHED = 'ConversationLimitReached',
    SPACE_LIMIT_REACHED = 'SpaceLimitReached',
    // File upload errors surfaced to the native composer
    DUPLICATE_FILE = 'DuplicateFile',
    UNSUPPORTED_FILE = 'UnsupportedFile',
    // Generic fallback
    UNKNOWN = 'Unknown',
}

export type RetryStrategy = 'simple' | 'try_again' | 'add_details' | 'more_concise' | 'think_longer' | 'custom';

export type ImageGenerationOptions = {
    aspectRatio?: ImageAspectRatio;
};

// TODO this type should be refactored in a union like:
//    ({ type: 'send', ... } | { type: 'edit', ... }) | { type: 'regenerate' } & { ...common... }
export interface ActionParams {
    actionType: 'send' | 'edit' | 'regenerate';
    newMessageContent?: string;
    originalMessage?: Message;
    isWebSearchButtonToggled: boolean;
    retryStrategy?: RetryStrategy;
    customRetryInstructions?: string;
    imageOptions?: ImageGenerationOptions;
    artifactAction?: ArtifactActionMeta;
    /** Structured question-card answers; content still carries the plain-text model input. */
    askUserQuestionsToolResponse?: QuestionAnswer[];
    /** Schedule draft response; content carries the plain-text model input. */
    createScheduleToolResponse?: CreateScheduleToolResponse;
    artifactRevisionTargetId?: string;
    /** True when the message was auto-sent from a ?q= URL parameter. */
    isFromQueryParam?: boolean;
}

export interface ErrorContext {
    actionType: string;
    conversationId?: ConversationId;
    actionParams: ActionParams;
}

export interface GenerationError {
    type: LUMO_API_ERRORS;
    conversationId: ConversationId;
    originalMessage: GenerationResponseMessage;
    actionParams?: ActionParams;
}

export enum ComposerMode {
    NEW_CONVERSATION = 'new-conversation',
    CONVERSATION = 'conversation',
    GALLERY = 'gallery',
    PROJECT = 'project',
}
