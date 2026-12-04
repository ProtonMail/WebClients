import type { ContentBlock, TextBlock, ThinkingTimelineEvent, ToolCallBlock } from '../../../../../../types';

type PositionedTimelineEvent =
    | Extract<ThinkingTimelineEvent, { type: 'tool_call' }>
    | { type: 'reasoning'; content: string; beforeBlockIndex: number };

type TimelineStep = { type: 'reasoning'; content: string } | ToolCallBlock;
type AssistantRenderItem =
    | { type: 'steps'; key: string; steps: TimelineStep[] }
    | { type: 'text'; key: string; block: TextBlock };

/**
 * Interleaves visible assistant text with groups of reasoning and tool calls.
 * Reads reasoning positions against the original blocks, including blocks whose tool calls are hidden.
 */
export function buildAssistantRenderItems(
    blocks: readonly ContentBlock[],
    hiddenToolBlocks: ReadonlySet<ContentBlock>,
    timeline: readonly PositionedTimelineEvent[]
): AssistantRenderItem[] {
    const reasoningByPosition = new Map<number, TimelineStep[]>();
    for (const event of timeline) {
        if (event.type !== 'reasoning' || !event.content.trim()) continue;

        const steps = reasoningByPosition.get(event.beforeBlockIndex) ?? [];
        steps.push({ type: 'reasoning', content: event.content });
        reasoningByPosition.set(event.beforeBlockIndex, steps);
    }

    const items: AssistantRenderItem[] = [];
    let steps: TimelineStep[] = [];
    let thinkingKey = 'thinking-start';

    /** Emits the pending thinking group with a key tied to the preceding visible text. */
    const flushSteps = () => {
        if (steps.length) {
            items.push({ type: 'steps', key: thinkingKey, steps });
            steps = [];
        }
    };

    for (let index = 0; index <= blocks.length; index++) {
        const reasoning = reasoningByPosition.get(index);
        if (reasoning) steps.push(...reasoning);

        const block = blocks[index];
        if (block?.type === 'text' && block.content.trim()) {
            flushSteps();
            items.push({ type: 'text', key: `text-${index}`, block });
            thinkingKey = `thinking-after-${index}`;
        } else if (block?.type === 'tool_call' && !hiddenToolBlocks.has(block)) {
            steps.push(block);
        }
    }

    flushSteps();

    return items;
}

/**
 * Preserves valid stored boundaries and fills missing or invalid ones from the
 * next recorded call, or just after the final call if none follows. Plain
 * reasoning from replies without a timeline goes before the first block.
 */
export function withReasoningPositions(
    blocks: readonly ContentBlock[],
    timeline: readonly ThinkingTimelineEvent[] = [],
    legacyReasoning?: string
): PositionedTimelineEvent[] {
    if (!timeline.length) {
        return legacyReasoning?.trim() ? [{ type: 'reasoning', content: legacyReasoning, beforeBlockIndex: 0 }] : [];
    }

    const toolCallIndices = blocks.flatMap((block, index) => (block.type === 'tool_call' ? [index] : []));
    let nextToolIndex = (toolCallIndices.at(-1) ?? -1) + 1;
    const positionedTimeline: PositionedTimelineEvent[] = [];

    // Scan backward to find the next recorded call for each reasoning event.
    for (let index = timeline.length - 1; index >= 0; index--) {
        const event = timeline[index];
        if (event.type === 'tool_call') {
            nextToolIndex = toolCallIndices[event.toolCallIndex] ?? nextToolIndex;
            positionedTimeline.push(event);
        } else {
            const position = event.beforeBlockIndex;
            const beforeBlockIndex =
                position !== undefined && Number.isInteger(position) && position >= 0 && position <= blocks.length
                    ? position
                    : nextToolIndex;
            positionedTimeline.push({ ...event, beforeBlockIndex });
        }
    }

    return positionedTimeline.reverse();
}
