import { fireEvent, render, screen, within } from '@testing-library/react';

import messagesReducer, {
    appendChunk,
    appendReasoning,
    setToolCall,
    setToolResult,
} from '../../../../../../redux/slices/core/messages';
import type { ContentBlock, Message } from '../../../../../../types';
import { Role } from '../../../../../../types';
import { prepareElementForCopy } from '../../../clipboard';
import { RenderBlocks } from './RenderBlocks';

vi.mock('../../../../../LumoMarkdown/LazyMarkdownComponents', () => ({
    LazyProgressiveMarkdownRenderer: ({ content }: { content: string }) => <p>{content}</p>,
}));

const message: Message = {
    id: 'm1',
    conversationId: 'c1',
    role: Role.Assistant,
    createdAt: '2026-01-01T00:00:00.000Z',
};

const londonCall = JSON.stringify({ id: 'london', name: 'weather', arguments: { location: { city: 'London' } } });
const parisCall = JSON.stringify({ id: 'paris', name: 'weather', arguments: { location: { city: 'Paris' } } });

/** Builds a reply that tests can rerender as stream events update the message. */
function renderTurn(message: Message, isGenerating: boolean, hiddenToolBlocks = new Set<ContentBlock>()) {
    return (
        <RenderBlocks
            blocks={message.blocks ?? []}
            hiddenToolBlocks={hiddenToolBlocks}
            message={message}
            isGenerating={isGenerating}
            isLastMessage
            handleLinkClick={vi.fn()}
            sourcesContainerRef={{ current: null }}
            messageContentContainerRef={{ current: null }}
            reasoning={message.reasoning}
        />
    );
}

it('keeps prose visible and each timeline expanded independently as late results arrive', () => {
    const first = [
        appendChunk({ messageId: 'm1', content: 'London first.' }),
        appendReasoning({ messageId: 'm1', content: 'Check London.' }),
        setToolCall({ messageId: 'm1', content: londonCall }),
    ].reduce(messagesReducer, { m1: message });

    const { rerender, container, unmount } = render(renderTurn(first.m1, true));
    const preamble = screen.getByText('London first.');
    const londonTimeline = screen.getByRole('button', { expanded: false });
    fireEvent.click(londonTimeline);

    const finished = [
        appendChunk({ messageId: 'm1', content: 'Now Paris.' }),
        appendReasoning({ messageId: 'm1', content: 'Check Paris.' }),
        setToolCall({ messageId: 'm1', content: parisCall }),
        setToolResult({ messageId: 'm1', callId: 'paris', content: '{"temperature":15,"location_name":"Paris"}' }),
        appendChunk({ messageId: 'm1', content: 'Paris will be 3°C warmer.' }),
        setToolResult({ messageId: 'm1', callId: 'london', content: '{"temperature":12,"location_name":"London"}' }),
    ].reduce(messagesReducer, first);
    rerender(renderTurn(finished.m1, false));
    const parisTimeline = screen.getByRole('button', { expanded: false });

    expect(screen.getByText('London first.')).toBe(preamble);
    expect(screen.getByRole('button', { expanded: true })).toBe(londonTimeline);
    const reply = container.firstElementChild!;
    expect(within(reply.children[1] as HTMLElement).getByText('12°C')).toBeTruthy();
    expect(within(reply.children[3] as HTMLElement).getByText('15°C')).toBeTruthy();
    expect(Array.from(reply.children).map((child) => child.textContent)).toEqual([
        'London first.',
        expect.stringContaining('12°C'),
        'Now Paris.',
        expect.stringContaining('15°C'),
        'Paris will be 3°C warmer.',
    ]);

    fireEvent.click(parisTimeline);
    expect(londonTimeline.getAttribute('aria-expanded')).toBe('true');
    expect(parisTimeline.getAttribute('aria-expanded')).toBe('true');

    unmount();
    const reloaded = render(renderTurn(JSON.parse(JSON.stringify(finished.m1)), false));
    expect(Array.from(reloaded.container.firstElementChild!.children).map((child) => child.textContent)).toEqual([
        'London first.',
        expect.stringContaining('12°C'),
        'Now Paris.',
        expect.stringContaining('15°C'),
        'Paris will be 3°C warmer.',
    ]);
});

it('uses original call indices for old reasoning even when an earlier call is hidden', () => {
    const hidden: ContentBlock = { type: 'tool_call', content: londonCall };
    const paris: ContentBlock = { type: 'tool_call', content: parisCall };
    render(
        renderTurn(
            {
                ...message,
                blocks: [hidden, { type: 'text', content: 'Now Paris.' }, paris],
                thinkingTimeline: [
                    { type: 'reasoning', content: 'Check Paris.', timestamp: 1 },
                    { type: 'tool_call', toolCallIndex: 1, timestamp: 2 },
                ],
            },
            false,
            new Set([hidden])
        )
    );

    fireEvent.click(screen.getByRole('button', { expanded: false }));
    expect(screen.getByText('Now Paris.').parentElement?.firstElementChild?.textContent).toBe('Now Paris.');
    expect(screen.getByText('Check Paris.')).toBeTruthy();
});

it('keeps a visible tool pending when a hidden tool has an untagged result', () => {
    const weather: ContentBlock = {
        type: 'tool_call',
        content: JSON.stringify({ name: 'weather', arguments: { location: { city: 'London' } } }),
    };
    const schedule: ContentBlock = { type: 'tool_call', content: '{"name":"create_schedule"}' };
    const scheduleResult: ContentBlock = { type: 'tool_result', content: '{"id":"draft-schedule"}' };

    render(
        renderTurn(
            { ...message, blocks: [weather, schedule, scheduleResult] },
            true,
            new Set([schedule, scheduleResult])
        )
    );

    fireEvent.click(screen.getByRole('button', { expanded: false }));
    expect(screen.getByText('Checking the weather...')).toBeTruthy();
});

it('keeps the latest unresolved tool active while later prose streams', () => {
    const pending = [
        setToolCall({ messageId: 'm1', content: londonCall }),
        appendChunk({ messageId: 'm1', content: 'I’ll compare the forecasts.' }),
    ].reduce(messagesReducer, { m1: message });
    const { rerender } = render(renderTurn(pending.m1, true));

    fireEvent.click(screen.getByRole('button', { expanded: false }));
    expect(screen.getByText('I’ll compare the forecasts.')).toBeTruthy();
    expect(screen.getByText('Checking the weather...')).toBeTruthy();

    const resolved = messagesReducer(
        pending,
        setToolResult({
            messageId: 'm1',
            callId: 'london',
            content: '{"temperature":12,"location_name":"London"}',
        })
    );
    rerender(renderTurn(resolved.m1, true));

    expect(screen.getAllByText('Checked the weather')).toHaveLength(2);
    expect(screen.queryByText('Checking the weather...')).toBeNull();
});

it('fills missing reasoning positions and preserves existing ones in the same timeline', () => {
    const { container } = render(
        renderTurn(
            {
                ...message,
                blocks: [
                    { type: 'text', content: 'London first.' },
                    { type: 'tool_call', content: londonCall },
                    { type: 'text', content: 'Now Paris.' },
                    { type: 'tool_call', content: parisCall },
                ],
                thinkingTimeline: [
                    { type: 'reasoning', content: 'Check London.', timestamp: 1, beforeBlockIndex: 0 },
                    { type: 'tool_call', toolCallIndex: 0, timestamp: 2 },
                    { type: 'reasoning', content: 'Check Paris.', timestamp: 3 },
                    { type: 'tool_call', toolCallIndex: 1, timestamp: 4 },
                ],
            },
            false
        )
    );

    for (const toggle of screen.getAllByRole('button', { expanded: false })) {
        fireEvent.click(toggle);
    }
    const reply = container.firstElementChild!;
    expect(Array.from(reply.children).map((child) => child.textContent)).toEqual([
        expect.stringContaining('Check London.'),
        'London first.',
        expect.stringContaining('Checked the weather'),
        'Now Paris.',
        expect.stringContaining('Check Paris.'),
    ]);
});

it('displays legacy plain reasoning before the prose', () => {
    const { container } = render(
        renderTurn({ ...message, reasoning: 'Older reasoning.', blocks: [{ type: 'text', content: 'Answer.' }] }, false)
    );

    fireEvent.click(screen.getByRole('button', { expanded: false }));
    const reply = container.firstElementChild!;
    expect(within(reply.children[0] as HTMLElement).getByText('Older reasoning.')).toBeTruthy();
    expect(reply.children[1].textContent).toBe('Answer.');
});

it('renders a reasoning-only interruption between two text blocks and omits it from rich copy', () => {
    const { container } = render(
        renderTurn(
            {
                ...message,
                blocks: [
                    { type: 'text', content: 'Now Paris.' },
                    { type: 'text', content: ' It’ll be warmer.' },
                ],
                thinkingTimeline: [
                    { type: 'reasoning', content: 'Compare cities.', timestamp: 1, beforeBlockIndex: 1 },
                ],
            },
            false
        )
    );

    fireEvent.click(screen.getByRole('button', { expanded: false }));
    const reply = container.firstElementChild as HTMLDivElement;
    expect(Array.from(reply.children).map((child) => child.textContent)).toEqual([
        'Now Paris.',
        expect.stringContaining('Compare cities.'),
        'It’ll be warmer.',
    ]);
    const copy = prepareElementForCopy(reply);
    expect(Array.from(copy.children).map((child) => child.textContent)).toEqual(['Now Paris.', 'It’ll be warmer.']);
});

it.each([
    { title: 'one URL', urls: ['https://example.com/first'], label: 'Read a web page', reasoningFirst: false },
    {
        title: 'two URLs',
        urls: ['https://example.com/first', 'https://example.com/second'],
        label: 'Read web pages',
        reasoningFirst: false,
    },
    { title: 'reasoning first', urls: ['https://example.com/first'], label: 'read a web page', reasoningFirst: true },
])('summarizes page reading and reasoning in timeline order for $title', ({ urls, label, reasoningFirst }) => {
    const reasoning = appendReasoning({ messageId: 'm1', content: 'Consider the page content.' });
    const readPages = [
        setToolCall({ messageId: 'm1', content: JSON.stringify({ name: 'web_extract', arguments: { urls } }) }),
        setToolResult({
            messageId: 'm1',
            content: JSON.stringify({ type: 'WebExtract', results: urls.map((url) => ({ url, title: 'Source' })) }),
        }),
    ];
    const actions = reasoningFirst ? [reasoning, ...readPages] : [...readPages, reasoning];
    const completed = actions.reduce(messagesReducer, { m1: message });

    render(renderTurn(completed.m1, false));
    const header = screen.getByRole('button', { expanded: false });
    const expected = reasoningFirst
        ? `(Thought this through|Worked through your question) and ${label}`
        : `${label} and (thought this through|worked through your question)`;
    expect(header.textContent).toMatch(new RegExp(`^${expected}$`));
});
