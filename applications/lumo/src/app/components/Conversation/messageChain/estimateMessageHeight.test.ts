import { type Message, Role } from '../../../types';
import { estimateMessageHeight, isLongTranscript } from './estimateMessageHeight';

const metrics = { lineHeight: 20, charactersPerLine: 72 };
const message: Message = {
    id: 'answer',
    conversationId: 'conversation',
    createdAt: '2026-12-10',
    role: Role.Assistant,
};

it('reserves 1.8 times the old 120-pixel placeholder for an unloaded body', () => {
    expect(estimateMessageHeight(message, metrics)).toBe(216);
    expect(estimateMessageHeight({ ...message, content: '' }, metrics)).toBe(84);
});

it('uses the minimum loaded height for local placeholders and failed replies', () => {
    expect(estimateMessageHeight({ ...message, placeholder: true }, metrics)).toBe(84);
    expect(estimateMessageHeight({ ...message, status: 'failed' }, metrics)).toBe(84);
});

it('counts line breaks and approximate wrapping without rendering Markdown', () => {
    expect(estimateMessageHeight({ ...message, content: 'a'.repeat(72) }, metrics)).toBe(84);
    expect(estimateMessageHeight({ ...message, content: 'a'.repeat(73) + '\n\nNext' }, metrics)).toBe(144);
});

it('updates the same message estimate for a narrower column or larger text', () => {
    const answer = { ...message, content: 'a'.repeat(72) };
    expect(estimateMessageHeight(answer, metrics)).toBe(84);
    expect(estimateMessageHeight(answer, { ...metrics, charactersPerLine: 24 })).toBe(124);
    expect(estimateMessageHeight(answer, { ...metrics, lineHeight: 30 })).toBe(94);
    expect(estimateMessageHeight(answer, metrics)).toBe(84);
});

it('uses structured text blocks once and skips tool payloads', () => {
    const longText = 'a'.repeat(10_000);
    expect(
        estimateMessageHeight(
            {
                ...message,
                content: longText,
                blocks: [
                    { type: 'text', content: 'First' },
                    { type: 'tool_call', content: longText },
                    { type: 'tool_result', content: longText },
                    { type: 'text', content: 'Second\nThird' },
                ],
            },
            metrics
        )
    ).toBe(124);
});

it('can virtualize one long message while leaving sixteen short ones fully rendered', () => {
    expect(isLongTranscript([{ ...message, content: 'A line\n'.repeat(300) }], metrics)).toBe(true);
    expect(
        isLongTranscript(
            Array.from({ length: 16 }, (_, index) => ({ ...message, id: String(index), content: 'Yes' })),
            metrics
        )
    ).toBe(false);
});

it('includes unloaded reservations in the transcript height', () => {
    const messages = Array.from({ length: 28 }, (_, index) => ({ ...message, id: String(index) }));
    expect(isLongTranscript(messages.slice(1), metrics)).toBe(false);
    expect(isLongTranscript(messages, metrics)).toBe(true);
});

it('waits for a streaming reply to finish but still estimates a newly sent prompt', () => {
    const longAnswer = { ...message, content: 'a\n'.repeat(300) };
    expect(isLongTranscript([longAnswer], metrics, true)).toBe(false);
    expect(isLongTranscript([{ ...longAnswer, status: 'succeeded' }], metrics, true)).toBe(true);
    expect(isLongTranscript([longAnswer], metrics)).toBe(true);
    expect(isLongTranscript([{ ...longAnswer, role: Role.User }], metrics, true)).toBe(true);
});

it('starts virtualizing at exactly 6000 estimated pixels', () => {
    const compactText = { ...metrics, lineHeight: 16 };
    expect(isLongTranscript([{ ...message, content: 'a\n'.repeat(369) }], compactText)).toBe(false);
    expect(isLongTranscript([{ ...message, content: 'a\n'.repeat(370) }], compactText)).toBe(true);
});
