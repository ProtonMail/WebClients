import { getMessageBlocks, hasArtifactAction } from '../../../messageHelpers';
import { type Message, type MessageId, isManualArtifactEditMessage } from '../../../types';
import { Role } from '../../../types-api';
import {
    CREATE_ARTIFACT_TOOL_NAME,
    getCompleteArtifactBlocksKey,
    parseCompleteArtifactToolCall,
} from './createArtifactTool';
import type { ArtifactType, ParsedArtifact } from './parseArtifacts';

/** What produced a version: a chat prompt, a select-and-ask edit, or the user editing it by hand. */
type ArtifactVersionSource = 'prompt' | 'inline-edit' | 'manual-edit';

export interface ArtifactVersion {
    positionInMessage?: number;
    messageId: MessageId;
    content: string;
    /** The artifact's title as of this version (titles can change between revisions). */
    title?: string;
    language?: string;
    createdAt: string;
    source: ArtifactVersionSource;
    /** The user's request behind a model version (chat message or inline instruction), on one line. */
    promptExcerpt?: string;
    /** True while the source message is still generating — promoted to finalized on message finish. */
    provisional?: boolean;
}

interface ArtifactRegistryEntry {
    id: string;
    type: ArtifactType;
    title: string;
    language?: string;
    versions: ArtifactVersion[];
}

export type ArtifactRegistry = Record<string, ArtifactRegistryEntry>;

// Artifacts are created via the create_artifact tool call, carried in message.blocks.
// Keyed by id: a single message can call create_artifact more than once for the same id (e.g. the
// model retrying/self-correcting within one reply) — that should collapse to one version for this
// message, not one version per call, or the panel's version history would show phantom
// intermediate attempts the user never actually saw settle.
function getToolCallArtifacts(message: Message): ParsedArtifact[] {
    const artifacts = new Map<string, ParsedArtifact>();
    for (const block of getMessageBlocks(message)) {
        if (block.type !== 'tool_call') {
            continue;
        }
        const parsed = block.toolCall as { name?: string; arguments?: unknown } | undefined;
        if (parsed?.name !== CREATE_ARTIFACT_TOOL_NAME || typeof parsed.arguments !== 'object' || !parsed.arguments) {
            continue;
        }
        const artifact = parseCompleteArtifactToolCall(parsed.arguments as Record<string, unknown>);
        if (artifact) {
            artifacts.set(artifact.id, artifact);
        }
    }
    return Array.from(artifacts.values());
}

function getParsedArtifacts(message: Message): ParsedArtifact[] {
    return getToolCallArtifacts(message);
}

// Long enough to recognise a request in the version history; the UI truncates it further.
const MAX_PROMPT_EXCERPT_LENGTH = 160;

const toPromptExcerpt = (text: string | undefined): string | undefined => {
    const singleLine = (text ?? '').replace(/\s+/g, ' ').trim();
    if (!singleLine) {
        return undefined;
    }
    return singleLine.slice(0, MAX_PROMPT_EXCERPT_LENGTH);
};

const indexMessagesById = (linearChain: Message[]): Map<MessageId, Message> => {
    return new Map(
        linearChain.map((message) => {
            return [message.id, message];
        })
    );
};

/** Where a version came from and what the user asked for, read from the message that produced it. */
function getVersionOrigin(
    message: Message,
    messagesById: Map<MessageId, Message>
): Pick<ArtifactVersion, 'source' | 'promptExcerpt'> {
    if (isManualArtifactEditMessage(message)) {
        return { source: 'manual-edit' };
    }

    const parent = message.parentId ? messagesById.get(message.parentId) : undefined;
    if (!parent || parent.role !== Role.User) {
        return { source: 'prompt' };
    }

    if (hasArtifactAction(parent)) {
        // The parent's content is the generated instruction prompt; the user's own words are here.
        return { source: 'inline-edit', promptExcerpt: toPromptExcerpt(parent.artifactAction.userInstruction) };
    }

    return { source: 'prompt', promptExcerpt: toPromptExcerpt(parent.content) };
}

/**
 * Walks a conversation's linear message chain and builds a registry of artifacts by id,
 * accumulating one version per finalized assistant message that reuses that id, plus one
 * version per manual-edit message (the user directly editing the artifact, no LLM involved).
 */
export function buildArtifactRegistry(linearChain: Message[]): ArtifactRegistry {
    const registry: ArtifactRegistry = {};
    const messagesById = indexMessagesById(linearChain);

    for (const message of linearChain) {
        // Note: no `!message.content` shortcut here — a message can carry an artifact via a
        // create_artifact tool-call block with no surrounding prose at all (empty `content`).
        const isFinalizedAssistant = message.role === Role.Assistant && message.status !== undefined;
        if (!isFinalizedAssistant && !isManualArtifactEditMessage(message)) {
            continue;
        }

        for (const [positionInMessage, artifact] of getParsedArtifacts(message).entries()) {
            const entry = registry[artifact.id];
            const version: ArtifactVersion = {
                positionInMessage,
                messageId: message.id,
                content: artifact.content,
                title: artifact.title,
                language: artifact.language,
                createdAt: message.createdAt,
                ...getVersionOrigin(message, messagesById),
            };

            if (entry) {
                entry.title = artifact.title;
                entry.type = artifact.type;
                entry.language = artifact.language;
                entry.versions.push(version);
            } else {
                registry[artifact.id] = {
                    id: artifact.id,
                    type: artifact.type,
                    title: artifact.title,
                    language: artifact.language,
                    versions: [version],
                };
            }
        }
    }

    return registry;
}

/** Returns the version index produced by `messageId`, or null if not registered yet. */
export function getArtifactVersionIndexForMessage(
    registry: ArtifactRegistry,
    artifactId: string,
    messageId: MessageId
): number | null {
    const entry = registry[artifactId];
    if (!entry) {
        return null;
    }
    const index = entry.versions.findIndex((version) => {
        return version.messageId === messageId;
    });
    if (index === -1) {
        return null;
    }
    return index;
}

function cloneRegistry(registry: ArtifactRegistry): ArtifactRegistry {
    const cloned: ArtifactRegistry = {};

    for (const [id, entry] of Object.entries(registry)) {
        cloned[id] = {
            ...entry,
            versions: entry.versions.map((version) => {
                return { ...version };
            }),
        };
    }

    return cloned;
}

/**
 * Stable fingerprint of complete create_artifact tool calls on in-flight assistant messages.
 * Used to recompute the provisional overlay only when a tool call lands or changes — not on every prose token.
 */
export function getInFlightArtifactFingerprint(linearChain: Message[]): string {
    const parts: string[] = [];

    for (const message of linearChain) {
        if (message.role !== Role.Assistant || message.status !== undefined) {
            continue;
        }
        const fingerprint = getCompleteArtifactBlocksKey(getMessageBlocks(message));
        if (fingerprint) {
            parts.push(`${message.id}:${fingerprint}`);
        }
    }

    return parts.join('|');
}

/**
 * Overlays provisional versions from in-flight assistant messages onto a finalized registry.
 * Provisional versions are replaced in-place when the same messageId is seen again; they
 * drop automatically once the message finalizes (and is picked up by `buildArtifactRegistry`).
 */
export function mergeProvisionalArtifactRegistry(
    finalizedRegistry: ArtifactRegistry,
    linearChain: Message[]
): ArtifactRegistry {
    const merged = cloneRegistry(finalizedRegistry);
    const messagesById = indexMessagesById(linearChain);

    for (const message of linearChain) {
        if (message.role !== Role.Assistant || message.status !== undefined) {
            continue;
        }

        for (const artifact of getParsedArtifacts(message)) {
            const version: ArtifactVersion = {
                messageId: message.id,
                content: artifact.content,
                title: artifact.title,
                language: artifact.language,
                createdAt: message.createdAt,
                ...getVersionOrigin(message, messagesById),
                provisional: true,
            };

            const existingEntry = merged[artifact.id];
            if (existingEntry) {
                const existingIndex = existingEntry.versions.findIndex((entry) => {
                    return entry.messageId === message.id;
                });
                existingEntry.title = artifact.title;
                existingEntry.type = artifact.type;
                existingEntry.language = artifact.language;
                if (existingIndex === -1) {
                    existingEntry.versions.push(version);
                } else {
                    existingEntry.versions[existingIndex] = version;
                }
            } else {
                merged[artifact.id] = {
                    id: artifact.id,
                    type: artifact.type,
                    title: artifact.title,
                    language: artifact.language,
                    versions: [version],
                };
            }
        }
    }

    return merged;
}

export function isArtifactVersionProvisional(
    registry: ArtifactRegistry,
    artifactId: string,
    versionIndex: number
): boolean {
    const version = registry[artifactId]?.versions[versionIndex];
    if (!version) {
        return false;
    }
    return version.provisional === true;
}
