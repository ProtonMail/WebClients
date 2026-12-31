/* eslint-disable no-duplicate-imports */
/* Types for the lumo-api-client library.
 *
 * This file contains:
 * 1. Library-internal types (config, callbacks, interceptors)
 * 2. Re-exports from types-api.ts (backend API types)
 * 3. Re-exports from types.ts (app-wide types)
 *
 * Most types are re-exported to avoid breaking existing imports within the library.
 */
import type { AesGcmCryptoKey } from '../crypto/types';
import type { Base64, RequestId, Status } from '../types';
import {
    type ChatCompletionsFeatureFlags,
    type ChatCompletionsFunctionTool,
    type ChatCompletionsRequest,
    type ChatCompletionsTranslateLabel,
    type ChatEndpointGenerationRequest,
    type Decrypted,
    type DecryptedImageDataMessage,
    type DecryptedServerToolCallMessage,
    type DecryptedServerToolResultMessage,
    type DecryptedTokenDataMessage,
    type DoneMessage,
    type Encrypted,
    type EncryptedImageDataMessage,
    type EncryptedServerToolCallMessage,
    type EncryptedServerToolResultMessage,
    type EncryptedTokenDataMessage,
    type EncryptedWireTurn,
    type ErrorMessage,
    type GenerationResponseMessage,
    type GenerationResponseMessageDecrypted,
    type GenerationTarget,
    type HarmfulMessage,
    type ImageAspectRatio,
    type ImageDataMessage,
    type IngestingMessage,
    type LumoApiGenerationRequest,
    type LumoClientType,
    type LumoCompletionTarget,
    type ModelMessage,
    type QueuedMessage,
    type RejectedMessage,
    type RequestableGenerationTarget,
    type ResponseFormat,
    Role,
    type ServerToolCallMessage,
    type ServerToolResultMessage,
    type TimeoutMessage,
    type TokenDataMessage,
    type ToolName,
    type WireImage,
    type WireTurn,
} from '../types-api';
import {
    isDecrypted,
    isDecryptedImageDataMessage,
    isDecryptedServerToolCallMessage,
    isDecryptedServerToolResultMessage,
    isDecryptedTokenDataMessage,
    isDoneMessage,
    isEncrypted,
    isEncryptedImageDataMessage,
    isEncryptedServerToolCallMessage,
    isEncryptedServerToolResultMessage,
    isEncryptedTokenDataMessage,
    isErrorMessage,
    isGenerationResponseMessage,
    isGenerationTarget,
    isHarmfulMessage,
    isImageDataMessage,
    isIngestingMessage,
    isQueuedMessage,
    isRejectedMessage,
    isServerToolCallMessage,
    isServerToolResultMessage,
    isTimeoutMessage,
    isTokenDataMessage,
} from '../types-api';
import type {
    ClientToolExecutor,
    ClientToolResult,
    PendingClientToolCall,
    ToolFileProcessor,
    ToolImage,
    ToolResultReference,
} from './client-tools';
import type { GenerationRecovery, GenerationRecoveryState } from './recovery';

// Re-export types with aliases
export {
    type ChatCompletionsFunctionTool,
    type ChatCompletionsRequest,
    type ChatEndpointGenerationRequest,
    type Decrypted,
    type DecryptedImageDataMessage,
    type DecryptedServerToolCallMessage,
    type DecryptedServerToolResultMessage,
    type DecryptedTokenDataMessage,
    type DoneMessage,
    type Encrypted,
    type EncryptedImageDataMessage,
    type EncryptedServerToolCallMessage,
    type EncryptedServerToolResultMessage,
    type EncryptedTokenDataMessage,
    type ErrorMessage,
    type GenerationResponseMessage,
    type GenerationResponseMessageDecrypted,
    type GenerationTarget,
    type HarmfulMessage,
    type ImageAspectRatio,
    type ImageDataMessage,
    type IngestingMessage,
    type LumoApiGenerationRequest,
    type LumoCompletionTarget,
    type ModelMessage,
    type QueuedMessage,
    type RejectedMessage,
    type RequestableGenerationTarget,
    type ResponseFormat,
    Role,
    type ServerToolCallMessage,
    type ServerToolResultMessage,
    type TimeoutMessage,
    type TokenDataMessage,
    type ToolName,
    type WireImage,
};
export type EncryptedTurn = EncryptedWireTurn;
export type Turn = WireTurn & { toolImages?: ToolImage[]; resultReference?: ToolResultReference };

// Re-export functions with aliases
export {
    isDecrypted,
    isDecryptedImageDataMessage,
    isDecryptedServerToolCallMessage,
    isDecryptedServerToolResultMessage,
    isDecryptedTokenDataMessage,
    isDoneMessage,
    isEncrypted,
    isEncryptedImageDataMessage,
    isEncryptedServerToolCallMessage,
    isEncryptedServerToolResultMessage,
    isEncryptedTokenDataMessage,
    isErrorMessage,
    isGenerationResponseMessage,
    isGenerationTarget,
    isHarmfulMessage,
    isImageDataMessage,
    isIngestingMessage,
    isQueuedMessage,
    isRejectedMessage,
    isServerToolCallMessage,
    isServerToolResultMessage,
    isTimeoutMessage,
    isTokenDataMessage,
};

export type { Base64, RequestId, Status };

export type { AesGcmCryptoKey };

export type { ClientToolExecutor, ClientToolResult, PendingClientToolCall };

// *** Library-internal types (lumo-api-client only) ***

// Configuration interfaces
export interface LumoApiClientConfig {
    enableU2LEncryption: boolean;
    enableSmoothing: boolean;
    endpoint: string;
    lumoPubKey: string;
    externalTools: ToolName[];
    imageTools: ToolName[];
    /** When true and no `clientToolExecutor` is supplied, registers the Lumo Desktop bridge executor. */
    enableDesktopTools: boolean;
    /**
     * With U2L encryption on, end the stream with an error when a text chunk arrives unencrypted or fails to
     * decrypt, instead of showing the first and dropping the second. Off by default: turn it on only where the
     * backend is known to encrypt every text chunk of the requests made (Translate, which uses no tools).
     */
    requireEncryptedResponses?: boolean;
    /**
     * Ends the stream with an error when one line of the server-sent events grows longer than this many characters
     * without ending. No limit by default: Lumo's lines can carry generated images.
     */
    maxResponseLineLength?: number;
    /** Reuse the product's attachment conversions for tool-read files. */
    processToolFile?: ToolFileProcessor;
    interceptors: {
        request?: RequestInterceptor[];
        response?: ResponseInterceptor[];
    };
}

// Callback types
/** Emitted locally after client execution; not accepted by the server stream parser. */
export type ClientToolResultMessage = {
    type: 'client_tool_result';
    content: string;
    images?: ToolImage[];
    resultReference?: ToolResultReference;
};
export type ChunkCallback = (message: GenerationResponseMessage | ClientToolResultMessage) => Promise<void> | void;
export type FinishCallback = (status: Status) => Promise<void> | void;
export type RecordRequestCallback = (body: ChatCompletionsRequest) => void;

// Options interface -
export interface AssistantCallOptions {
    recovery?: GenerationRecovery;
    resume?: GenerationRecoveryState;
    chunkCallback?: ChunkCallback;
    finishCallback?: FinishCallback;
    signal?: AbortSignal;
    enableExternalTools?: boolean;
    enableImageTools?: boolean;
    enableReasoning?: boolean;
    enableAnswerNow?: boolean;
    modelTier?: 'auto' | 'lumo-lite' | 'lumo-max' | 'apertus-15' | 'lumo-preview';
    enableSuggestedQuestions?: boolean;
    /** Auto-register the Lumo Desktop bridge executor when no `clientToolExecutor` is supplied. Default: false. */
    enableDesktopTools?: boolean;
    requestKey?: AesGcmCryptoKey;
    requestId?: RequestId;
    generateTitle?: boolean;
    autoGenerateEncryption?: boolean;
    imageAspectRatio?: ImageAspectRatio;
    /**
     * OpenAI structured-outputs response format. When set, the model's streamed output for the
     * main message is constrained to the given JSON schema (title/suggested-question generation
     * is unaffected).
     */
    responseFormat?: ResponseFormat;
    /**
     * Client-defined function tools (OpenAI shape) advertised on the wire alongside any server
     * tools. The model emits `delta.tool_calls` against these; a {@link ClientToolExecutor}
     * runs them and feeds results back as tool turns. Omit execution by leaving
     * `clientToolExecutor` unset — the stream still emits tool_call chunks for an external loop.
     */
    clientTools?: ChatCompletionsFunctionTool[];
    /**
     * Built-in server-side tools (e.g. `web_search`) to advertise alongside `clientTools`. The
     * backend runs these worker-side and folds the result back into the same stream.
     */
    serverTools?: ToolName[];
    /**
     * Product-supplied executor for client-side tool calls. When set (or when `enableDesktopTools`
     * auto-registers the desktop bridge), `callAssistant` runs a multi-round loop. Implement
     * human-in-the-loop approval inside `execute()` before running mutation handlers.
     */
    clientToolExecutor?: ClientToolExecutor;
    /** Hide older large client tool results in model requests and allow bounded retrieval. */
    enableToolResultPruning?: boolean;
    /** Tools whose results must not be copied into independently persisted retrieval results. */
    toolResultPruningExcludedTools?: string[];
    /**
     * Receives the main message's request body in plaintext, before U2L encryption, once per round (client-tool
     * loops send several). It never carries `request_key`/`request_id`. Title and suggested-question requests
     * don't trigger it.
     */
    recordRequestCallback?: RecordRequestCallback;
    /** Lumo Unleash toggles; forwarded on the wire as `lumo.feature_flags`. */
    featureFlags?: ChatCompletionsFeatureFlags;
    /** Sent as `lumo.client_type` on every generation of the call. Defaults to `LumoDesktop` inside the desktop shell, otherwise `Frontend`. */
    clientType?: LumoClientType;
    /** Sent as `lumo.translate` on the main message only. */
    translate?: ChatCompletionsTranslateLabel;
}

export interface AssistantCallResult {
    status: Status;
    /** The chain as sent on the last round, client-tool exchanges included; the closing answer is not in it. */
    turns: Turn[];
    /** Only what this call added: the closing answer included, blank assistant padding left out. */
    producedTurns: Turn[];
    /**
     * Whether the last round's stream ended with the server's own terminal marker. False when it was cut short: the
     * connection closed early, the generation was stopped, or the server never sent it. The `done` chunk given to
     * `chunkCallback` is always sent, so it doesn't tell. Optional for results made outside this client, such as mocks:
     * only `true` means complete.
     */
    isComplete?: boolean;
}

/**
 * Request interceptor function type
 */
export interface RequestInterceptor {
    /**
     * Called before the request is sent
     * @param request - The request being sent
     * @param context - Additional context about the request
     * @returns Modified request or the original request
     */
    onRequest?: (
        request: LumoApiGenerationRequest,
        context: RequestContext
    ) => Promise<LumoApiGenerationRequest> | LumoApiGenerationRequest;

    /**
     * Called if the request fails before being sent
     * @param error - The error that occurred
     * @param context - Additional context about the request
     */
    onRequestError?: (error: Error, context: RequestContext) => Promise<void> | void;
}

/**
 * Response interceptor function type
 */
export interface ResponseInterceptor {
    /**
     * Called when a response chunk is received
     * @param chunk - The response chunk
     * @param context - Additional context about the response
     * @returns Modified chunk or the original chunk
     */
    onResponseChunk?: (
        chunk: GenerationResponseMessage,
        context: ResponseContext
    ) => Promise<GenerationResponseMessage> | GenerationResponseMessage;

    /**
     * Called when the response is complete
     * @param status - The final status
     * @param context - Additional context about the response
     */
    onResponseComplete?: (status: Status, context: ResponseContext) => Promise<void> | void;

    /**
     * Called if the response fails
     * @param error - The error that occurred
     * @param context - Additional context about the response
     */
    onResponseError?: (error: Error, context: ResponseContext) => Promise<void> | void;
}

/**
 * Context provided to request interceptors
 */
export interface RequestContext {
    requestId: string;
    timestamp: number;
    endpoint: string;
    enableU2LEncryption: boolean;
    enableExternalTools: boolean;
    metadata?: Record<string, any>;
}

/**
 * Context provided to response interceptors
 */
export interface ResponseContext extends RequestContext {
    startTime: number;
    chunkCount: number;
    totalContentLength: number;
}
