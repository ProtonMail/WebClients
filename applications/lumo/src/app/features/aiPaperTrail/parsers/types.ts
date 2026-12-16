export type PaperTrailSource = 'chatgpt' | 'claude';

export interface NormalizedUserPrompt {
    text: string;
    /** Epoch seconds, when available. */
    createdAt?: number;
}

export interface NormalizedConversation {
    title: string;
    /** User-authored prompts only, in chronological order. Assistant replies are discarded. */
    userPrompts: NormalizedUserPrompt[];
    /** Epoch seconds, when available. */
    createdAt?: number;
}

export interface NormalizedExport {
    source: PaperTrailSource;
    conversations: NormalizedConversation[];
}

export interface ClaudeManifestDownload {
    filename: string;
    url: string;
}

export type PaperTrailUpload =
    | { kind: 'conversations'; exportData: NormalizedExport }
    | { kind: 'claude-manifest'; downloads: ClaudeManifestDownload[] };

/** Thrown when an upload cannot be recognised or parsed as a supported AI export. */
export class PaperTrailParseError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'PaperTrailParseError';
    }
}
