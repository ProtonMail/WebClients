import { createLumoWebClient } from './web';
import type { LumoWebEvent } from './web/types';

const askWithStatus = async (status: number, body: unknown = {}) => {
    const events: LumoWebEvent[] = [];
    const client = createLumoWebClient({
        encrypt: false,
        fetch: async () => new Response(JSON.stringify(body), { status }),
    });
    await client.ask([{ role: 'user', content: 'Hello' }], { onEvent: (event) => events.push(event) });
    return events;
};

describe('createLumoWebClient', () => {
    it.each([429, 503])('reports %i before the stream as rejected', async (status) => {
        expect(await askWithStatus(status)).toEqual([{ type: 'error', reason: 'rejected' }]);
    });

    it('reports the terminal code of an error body', async () => {
        const body = { error: { code: 'timeout', type: 'server_error' } };
        expect(await askWithStatus(500, body)).toEqual([{ type: 'error', reason: 'timeout' }]);
    });

    it('reports other failures as error', async () => {
        expect(await askWithStatus(500)).toEqual([{ type: 'error', reason: 'error' }]);
    });
});
