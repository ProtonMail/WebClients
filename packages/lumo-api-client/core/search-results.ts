/**
 * Result shape shared by the search-style server tools: `web_search` and `proton_info` (a web search
 * restricted to Proton domains).
 */
export interface SearchResult {
    title: string;
    url: string;
    description: string;
    snippets?: string[];
    ref?: number;
}

export interface SearchResults {
    results: SearchResult[];
    total_count?: number;
}

export const SEARCH_RESULT_TOOLS = ['web_search', 'proton_info'] as const;

export type SearchResultTool = (typeof SEARCH_RESULT_TOOLS)[number];

export const isSearchResultTool = (name: string | undefined): name is SearchResultTool =>
    !!name && (SEARCH_RESULT_TOOLS as readonly string[]).includes(name);

const hasUrl = <T>(item: T): item is T & { url: string } =>
    typeof item === 'object' && item !== null && 'url' in item && typeof item.url === 'string' && item.url !== '';

const PROTON_INFO_ENTRY = /^- (.+?) \((https?:\/\/[^\s)]+)\)\s*$/;
const MAX_DESCRIPTION_LENGTH = 240;

/** First prose paragraph of an article excerpt, without markdown headings or page chrome. */
const summarize = (excerpt: string, title: string) => {
    const paragraph = excerpt
        .split(/\n\s*\n/)
        .map((block) => {
            // A paragraph ends where a list or heading starts, even without a blank line.
            const lines = block.split('\n');
            const end = lines.findIndex((line, i) => i > 0 && /^\s*([-*#]|\d+\\?\.)\s/.test(line));
            return (end === -1 ? lines : lines.slice(0, end)).join(' ').replace(/\s+/g, ' ').trim();
        })
        .find(
            (block) =>
                block.length > 40 &&
                !block.startsWith('#') &&
                !/^\d+\\?\./.test(block) &&
                !block.startsWith('<!--') &&
                !block.includes(title)
        );
    if (!paragraph) {
        return '';
    }
    const text = paragraph
        .replace(/\\([\\`*_.#-])/g, '$1')
        .replace(/[`*_]/g, '')
        .replace(/\[\.\.\.\]/g, '…');
    return text.length > MAX_DESCRIPTION_LENGTH ? `${text.slice(0, MAX_DESCRIPTION_LENGTH).trimEnd()}…` : text;
};

/**
 * `proton_info` returns `{ type: 'ProtonInfo', result }`, where `result` is a text listing:
 *
 *     query: …
 *     total_count: 2
 *     - Article title | Proton (https://proton.me/support/…)
 *       description: <article excerpt, over several lines>
 *
 * Excerpts contain their own `- ` bullets, so an entry starts only on a line that ends with its URL.
 */
const parseProtonInfoListing = (listing: string): SearchResults => {
    const results: SearchResult[] = [];
    let current: { title: string; url: string; lines: string[] } | undefined;

    const flush = () => {
        if (current) {
            const excerpt = current.lines.join('\n').replace(/^\s*description:\s*/, '');
            results.push({ title: current.title, url: current.url, description: summarize(excerpt, current.title) });
        }
    };

    for (const line of listing.split('\n')) {
        const entry = line.match(PROTON_INFO_ENTRY);
        if (entry) {
            flush();
            current = { title: entry[1].replace(/\s*\|\s*Proton$/, '').trim(), url: entry[2], lines: [] };
        } else if (current) {
            current.lines.push(line);
        }
    }
    flush();

    const totalCount = Number(listing.match(/^total_count:\s*(\d+)/m)?.[1]);
    return { results, ...(Number.isFinite(totalCount) ? { total_count: totalCount } : {}) };
};

/** Parses a `web_search` or `proton_info` tool result, dropping entries without a URL. */
export const parseSearchResults = (result: string): SearchResults | null => {
    try {
        const parsed = JSON.parse(result);
        if (parsed?.results && Array.isArray(parsed.results)) {
            return { ...parsed, results: parsed.results.filter(hasUrl) } as SearchResults;
        }
        if (parsed?.type === 'ProtonInfo' && typeof parsed.result === 'string') {
            return parseProtonInfoListing(parsed.result);
        }
    } catch {
        // Not valid JSON or not a search result
    }
    return null;
};
