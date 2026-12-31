import { Role } from '../../../types';
import { convertConversationToJson } from './convertConversationToJson';
import { convertConversationToMarkdown } from './convertConversationToMarkdown';
import { makeMessage, testBaseConversation, toMessageMap } from './exportConversation.fixtures';

describe('convertConversationToMarkdown', () => {
    it('uses a display heading in Markdown and preserves the empty title in JSON', () => {
        const conversation = { ...testBaseConversation, title: '' };
        expect(convertConversationToMarkdown(conversation, {})).toBe('New chat\n========');
        expect(JSON.parse(convertConversationToJson(conversation, {})).title).toBe('');
    });

    it('renders a sample conversation as markdown', () => {
        const messages = toMessageMap([
            makeMessage({ id: 'msg-1', createdAt: '2026-01-01T00:00:10.000Z', role: Role.User, content: 'Hi there' }),
            makeMessage({
                id: 'msg-2',
                createdAt: '2026-01-01T00:00:20.000Z',
                role: Role.ToolCall,
                content: '{"tool":"search"}',
            }),
        ]);
        const result = convertConversationToMarkdown(testBaseConversation, messages);

        expect(result).toMatchInlineSnapshot(`
            "Test Conversation
            =================

            **USER:**
            Hi there

            **TOOL_CALL:**
            {"tool":"search"}"
        `);
    });

    it('preserves separate prose paragraphs in Markdown and JSON exports', () => {
        const reply = makeMessage({
            role: Role.Assistant,
            blocks: [
                { type: 'text', content: 'Now Paris.' },
                { type: 'text', content: ' It’ll be warmer.' },
            ],
            thinkingTimeline: [{ type: 'reasoning', content: 'Compare cities.', timestamp: 1, beforeBlockIndex: 1 }],
        });
        const messages = toMessageMap([reply]);
        const prose = 'Now Paris.\n\n It’ll be warmer.';

        expect(convertConversationToMarkdown(testBaseConversation, messages)).toContain(prose);
        const json = JSON.parse(convertConversationToJson(testBaseConversation, messages));
        expect(json.mapping[reply.id].message.content.parts).toEqual([prose]);
    });

    it('orders messages chronologically regardless of map iteration order', () => {
        const messages = [
            makeMessage({ id: 'msg-oldest', createdAt: '2026-01-01T00:00:30.000Z', content: 'oldest' }),
            makeMessage({ id: 'msg-newest', createdAt: '2026-01-01T00:05:00.000Z', content: 'newest' }),
            makeMessage({ id: 'msg-middle', createdAt: '2026-01-01T00:02:00.000Z', content: 'middle' }),
        ];
        const result = convertConversationToMarkdown(testBaseConversation, toMessageMap(messages));

        expect(result.indexOf('oldest')).toBeLessThan(result.indexOf('middle'));
        expect(result.indexOf('middle')).toBeLessThan(result.indexOf('newest'));
    });

    it('excludes placeholder messages', () => {
        const messages = [
            makeMessage({ id: 'msg-1', createdAt: '2026-01-01T00:00:10.000Z', content: 'kept' }),
            makeMessage({ id: 'msg-2', createdAt: '2026-01-01T00:00:20.000Z', content: 'dropped', placeholder: true }),
        ];
        const result = convertConversationToMarkdown(testBaseConversation, toMessageMap(messages));

        expect(result).toContain('kept');
        expect(result).not.toContain('dropped');
    });
});
