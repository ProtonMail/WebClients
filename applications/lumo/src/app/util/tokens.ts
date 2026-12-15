export { convertRefTokensToSpans } from '@proton/lumo-api-client/core/citations';

/**
 * Previously replaced <br> tags with spaces, but this caused bullet points
 * separated by <br> inside table cells to collapse into a single line.
 * <br> tags are now handled by the remarkBrToBreak remark plugin in the
 * markdown renderer, which converts them to proper AST break nodes.
 */
export function normalizeBrTags(markdown: string): string {
    return markdown;
}
