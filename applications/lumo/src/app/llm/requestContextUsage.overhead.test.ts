import { getToolResultReaderTools } from '@proton/lumo-api-client/core/tool-result-pruning';
import type { ChatCompletionsRequest } from '@proton/lumo-api-client/core/types';

import { Role } from '../types';
import { estimateChatCompletionsRequestTokens, estimateRequestContextUsage } from './requestContextUsage';
import { countTokens } from './tokenizer';
import { TOOL_RESULT_PRUNING_EXCLUDED_TOOLS } from './toolResultPruning';

it('reserves the server system prompt even when the client sends no turns or tools', () => {
    expect(estimateRequestContextUsage([])).toEqual({
        conversationTokens: 0,
        toolCallTokens: 0,
        instructionTokens: 4_000,
        fileTokens: 0,
        usedTokens: 4_000,
    });
});

it('adds client instructions and history on top of the server system prompt once', () => {
    expect(
        estimateRequestContextUsage([
            { role: Role.System, content: 'Be brief.' },
            { role: Role.User, content: 'Question' },
        ])
    ).toEqual({
        conversationTokens: 2,
        toolCallTokens: 0,
        instructionTokens: 4_003,
        fileTokens: 0,
        usedTokens: 4_005,
    });
});

it('estimates the pruned wire content, tool definitions and image parts', () => {
    const request: ChatCompletionsRequest = {
        model: 'lumo-lite',
        stream: true,
        messages: [
            { role: 'tool', content: 'hidden' },
            {
                role: 'user',
                content: [
                    { type: 'text', text: 'abcd' },
                    { type: 'image_url', image_url: { url: 'data:image/png;base64,image' } },
                ],
            },
        ],
        tools: [{ name: 'web_search' }],
    };
    expect(estimateChatCompletionsRequestTokens(request)).toBe(6_009);
});

it.each([
    { name: 'unavailable connector', tool: 'unavailable', canExecute: false },
    { name: 'knowledge lookup', tool: 'read_knowledge', canExecute: true },
])('keeps the full cost of an old $name result', ({ tool, canExecute }) => {
    const turns = ['old', 'one', 'two', 'three', 'four'].flatMap((id) => [
        { role: Role.ToolCall, content: JSON.stringify({ id, name: tool, arguments: {} }) },
        { role: Role.ToolResult, content: id === 'old' ? 'x'.repeat(100_000) : id },
    ]);
    const usage = estimateRequestContextUsage(turns, [], {
        executor: { canExecute: (name) => canExecute && name === tool },
        excludedTools: TOOL_RESULT_PRUNING_EXCLUDED_TOOLS,
    });
    expect(usage).toEqual(estimateRequestContextUsage(turns));
    expect(usage.toolCallTokens).toBeGreaterThan(25_000);
});

it('counts the replacement reader schema once when a native reader is available', () => {
    const nativeReader = {
        type: 'function' as const,
        function: { name: 'tool_results__read', description: 'Native reader definition', parameters: {} },
    };
    const usage = estimateRequestContextUsage([], [nativeReader], { executor: { canExecute: () => true } });
    expect(usage).toEqual({
        conversationTokens: 0,
        fileTokens: 0,
        instructionTokens: 4_000,
        toolCallTokens: countTokens(JSON.stringify(getToolResultReaderTools(false, { canExecute: () => true }))),
        usedTokens: 4_000 + countTokens(JSON.stringify(getToolResultReaderTools(false, { canExecute: () => true }))),
    });
});
