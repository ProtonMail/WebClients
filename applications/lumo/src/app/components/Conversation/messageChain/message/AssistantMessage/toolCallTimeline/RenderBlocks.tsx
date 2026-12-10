import { Suspense, lazy } from 'react';

import { c } from 'ttag';

import { LUMO_SHORT_APP_NAME } from '@proton/shared/lib/constants';

import { ASK_USER_QUESTIONS_TOOL_NAME } from '../../../../../../features/client-tools/askUserQuestionsTool/askUserQuestionsTool';
import {
    ANALYZE_FILE_TOOL_NAME,
    READ_KNOWLEDGE_TOOL_NAME,
    SEARCH_KNOWLEDGE_TOOL_NAME,
} from '../../../../../../features/client-tools/retrievalTool/schema';
import { READ_SKILL_FILE_TOOL_NAME, USE_SKILL_TOOL_NAME } from '../../../../../../features/skills/skillTool';
import type { NativeToolCallData } from '../../../../../../lib/toolCall/types';
import { tryParseToolCall, tryParseToolCallAnnouncement } from '../../../../../../lib/toolCall/types';
import { findToolResultForCall, getToolCallBlockId } from '../../../../../../messageHelpers';
import type { ContentBlock, Message, ToolCallBlock } from '../../../../../../types';
import { isToolCallBlock } from '../../../../../../types';
import StreamingMarkdownRenderer from '../../../../../LumoMarkdown/StreamingMarkdownRenderer';
import { getToolCallNameFromBlock } from '../../../../artifact/artifactGenerationState';
import { CREATE_ARTIFACT_TOOL_NAME } from '../../../../artifact/createArtifactTool';
import { parseToolCallBlock } from '../../toolCall/toolCallUtils';
import { ThinkingPath, type ThinkingStep } from './ThinkingPath';
import { WeatherToolResult, parseWeatherResult } from './WeatherToolResult';
import { buildAssistantRenderItems, withReasoningPositions } from './buildAssistantRenderItems';
import { collectFinanceComparisonItems } from './financeUtils';
import { getKnowledgeStepDetails } from './knowledgeStepDetails';

// Recharts (~341KB) lives only inside these two components. Lazy-load them so a finance
// chart is fetched on demand (when a stock/crypto tool result renders) instead of sitting
// on the conversation-view first-paint critical path.
const FinanceComparisonResult = lazy(() =>
    import('./FinanceComparisonResult').then((m) => ({ default: m.FinanceComparisonResult }))
);
const FinanceToolResult = lazy(() => import('./FinanceToolResult').then((m) => ({ default: m.FinanceToolResult })));

const TurndownServiceModule = require('turndown');
// Handle both CommonJS and ES module exports
const TurndownService = TurndownServiceModule.default || TurndownServiceModule;

interface RenderBlocksProps {
    blocks: ContentBlock[];
    hiddenToolBlocks: ReadonlySet<ContentBlock>;
    message: Message;
    isGenerating: boolean;
    isLastMessage: boolean;
    handleLinkClick: (e: React.MouseEvent<HTMLAnchorElement>, href: string) => void;
    sourcesContainerRef: React.MutableRefObject<HTMLDivElement | null>;
    messageContentContainerRef: React.MutableRefObject<HTMLDivElement | null>;
    reasoning?: string;
}

/**
 * Preprocesses content by converting HTML to Markdown if needed.
 * Sometimes the model replies in raw HTML which we need to convert.
 */
function preprocessContent(content: string | undefined): string {
    if (!content) return '';
    content = content.trim();
    if (
        content.startsWith('<div>') ||
        content.startsWith('<p>') ||
        content.endsWith('</div>') ||
        content.endsWith('</p>')
    ) {
        const turndownService = new TurndownService({
            headingStyle: 'atx',
            codeBlockStyle: 'fenced',
        });
        return turndownService.turndown(content);
    }
    return content;
}

function getToolCallArguments(block: ToolCallBlock): unknown {
    const parsed = block.toolCall as { arguments?: unknown } | undefined;
    if (parsed?.arguments !== undefined) {
        return parsed.arguments;
    }
    try {
        return (JSON.parse(block.content) as { arguments?: unknown }).arguments;
    } catch {
        return undefined;
    }
}

function createInProgressToolCallStep(content: string): ThinkingStep {
    return {
        type: 'tool_call',
        toolCall: tryParseToolCall(content) ?? tryParseToolCallAnnouncement(content) ?? { name: 'pending_tool' },
        isActive: true,
    };
}

/**
 * Convert a tool call block to timeline step data.
 */
function toToolCallStep(block: ToolCallBlock, allBlocks: ContentBlock[], isPending: boolean): ThinkingStep | null {
    const result = findToolResultForCall(allBlocks, block)?.content;
    const isInProgress = isPending && result === undefined;
    const toolCall = parseToolCallBlock(block);

    if (!toolCall) {
        const toolCallName = getToolCallNameFromBlock(block);
        if (
            toolCallName === SEARCH_KNOWLEDGE_TOOL_NAME ||
            toolCallName === READ_KNOWLEDGE_TOOL_NAME ||
            toolCallName === ANALYZE_FILE_TOOL_NAME
        ) {
            return {
                type: 'tool_call',
                toolCall: { name: toolCallName },
                isActive: isInProgress,
                knowledge: getKnowledgeStepDetails(
                    toolCallName,
                    getToolCallArguments(block),
                    result,
                    getToolCallBlockId(block)
                ),
            };
        }
        if (
            toolCallName === CREATE_ARTIFACT_TOOL_NAME ||
            toolCallName === ASK_USER_QUESTIONS_TOOL_NAME ||
            toolCallName === USE_SKILL_TOOL_NAME ||
            toolCallName === READ_SKILL_FILE_TOOL_NAME
        ) {
            return {
                type: 'tool_call',
                toolCall: { name: toolCallName },
                isActive: isInProgress,
            };
        }

        if (isInProgress) {
            return createInProgressToolCallStep(block.content);
        }
        try {
            const raw = JSON.parse(block.content) as { name?: string; arguments?: Record<string, unknown> };
            if (typeof raw.name === 'string' && raw.name.includes('__')) {
                const nativeToolCall: NativeToolCallData = {
                    name: raw.name as NativeToolCallData['name'],
                    arguments: raw.arguments ?? {},
                };
                return {
                    type: 'tool_call',
                    toolCall: nativeToolCall,
                    result,
                    isActive: false,
                };
            }
        } catch {
            // ignore malformed tool call payloads
        }
        return null;
    }

    return { type: 'tool_call', toolCall, result, isActive: isInProgress };
}

export const RenderBlocks = ({
    blocks,
    hiddenToolBlocks,
    message,
    isGenerating,
    isLastMessage,
    handleLinkClick,
    sourcesContainerRef,
    messageContentContainerRef,
    reasoning,
}: RenderBlocksProps) => {
    const isStreaming = isGenerating && isLastMessage && !message.stoppedByUser;
    // translator: Status shown when the user stops a response. ${LUMO_SHORT_APP_NAME} is the product name.
    const stoppedLabel = message.stoppedByUser
        ? c('collider_2025:Reasoning').t`You stopped ${LUMO_SHORT_APP_NAME}'s response`
        : undefined;
    const timeline = withReasoningPositions(blocks, message.thinkingTimeline, reasoning);
    const renderItems = buildAssistantRenderItems(blocks, hiddenToolBlocks, timeline);
    const lastItem = renderItems.at(-1);
    // Keep original positions for the timeline and exclude hidden results from tool matching.
    const visibleBlocks = hiddenToolBlocks.size > 0 ? blocks.filter((block) => !hiddenToolBlocks.has(block)) : blocks;
    const lastTool = visibleBlocks.findLast(isToolCallBlock);
    type RenderItem =
        | Extract<(typeof renderItems)[number], { type: 'text' }>
        | { type: 'steps'; key: string; steps: ThinkingStep[]; isThinking: boolean };
    const interleavedItems = renderItems.flatMap((item): RenderItem[] => {
        if (item.type === 'text') return [item];

        const isThinking = isStreaming && item === lastItem;
        const steps = item.steps.flatMap((step): ThinkingStep[] => {
            if (step.type === 'reasoning') {
                return [{ ...step, isActive: isThinking && step === item.steps.at(-1) }];
            }
            const toolStep = toToolCallStep(step, visibleBlocks, isStreaming && step === lastTool);
            return toolStep ? [toolStep] : [];
        });

        return steps.length ? [{ ...item, steps, isThinking }] : [];
    });

    if (
        interleavedItems.length === 0 &&
        isLastMessage &&
        !stoppedLabel &&
        (isGenerating || message.status === undefined)
    ) {
        interleavedItems.push({ type: 'steps', key: 'thinking-start', steps: [], isThinking: true });
    }
    const finalRenderItem = interleavedItems.at(-1);

    const globalFinanceItems = collectFinanceComparisonItems(visibleBlocks);
    const lastFinanceGroup = interleavedItems.findLast(
        (item) =>
            item.type === 'steps' &&
            item.steps.some(
                (step) =>
                    step.type === 'tool_call' &&
                    (step.toolCall.name === 'stock' || step.toolCall.name === 'cryptocurrency')
            )
    );

    return (
        <div ref={messageContentContainerRef}>
            {interleavedItems.map((item) => {
                if (item.type === 'steps') {
                    const weatherCards = item.steps.flatMap((step) => {
                        if (step.type !== 'tool_call' || step.toolCall.name !== 'weather' || !step.result) return [];
                        const data = parseWeatherResult(step.result);
                        return data ? [data] : [];
                    });
                    const hasFinanceCards = item === lastFinanceGroup && globalFinanceItems.length > 0;

                    return (
                        <div key={item.key} className="lumo-no-copy">
                            <ThinkingPath
                                steps={item.steps}
                                message={message}
                                isThinking={item.isThinking}
                                stoppedLabel={item === finalRenderItem ? stoppedLabel : undefined}
                                showThinkingTrace={isStreaming && item.isThinking}
                                handleLinkClick={handleLinkClick}
                            />
                            {hasFinanceCards && (
                                <Suspense fallback={null}>
                                    {globalFinanceItems.length >= 2 ? (
                                        <FinanceComparisonResult items={globalFinanceItems} />
                                    ) : (
                                        <FinanceToolResult data={globalFinanceItems[0].data} />
                                    )}
                                </Suspense>
                            )}
                            {weatherCards.map((data, i) => (
                                <WeatherToolResult key={i} data={data} />
                            ))}
                        </div>
                    );
                }

                return (
                    <StreamingMarkdownRenderer
                        key={item.key}
                        message={message}
                        content={preprocessContent(item.block.content)}
                        isStreaming={isStreaming && item === lastItem}
                        handleLinkClick={handleLinkClick}
                        toolCallResults={null}
                        sourcesContainerRef={sourcesContainerRef}
                    />
                );
            })}
            {stoppedLabel && finalRenderItem?.type !== 'steps' && (
                <output className="lumo-no-copy block px-1 py-2 lumo-body-small lumo-color-glyph-mid">
                    {stoppedLabel}
                </output>
            )}
        </div>
    );
};
