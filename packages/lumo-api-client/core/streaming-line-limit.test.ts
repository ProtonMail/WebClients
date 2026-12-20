import { describe, expect, it } from 'vitest';

import { StreamProcessor } from './streaming';

describe('StreamProcessor line limit', () => {
    it('ends the stream when a line grows past the limit without ending', () => {
        const processor = new StreamProcessor('message', 10);
        expect(() => processor.processChunk('data: 123')).not.toThrow();
        expect(() => processor.processChunk('456789')).toThrow('longer than allowed');
    });

    it('accepts long input split into lines under the limit, and has no limit by default', () => {
        const limited = new StreamProcessor('message', 10);
        expect(() => limited.processChunk('a\n'.repeat(1000))).not.toThrow();
        expect(() => new StreamProcessor('message').processChunk('x'.repeat(100_000))).not.toThrow();
    });
});
