import { getBYOEErrorPrompt } from './getBYOEErrorPrompt';

describe('getBYOEErrorPrompt', () => {
    it('explains that Workspace accounts are not supported and only offers Done', () => {
        expect(getBYOEErrorPrompt({ type: 'unsupported-account' })).toEqual({
            title: "Google Workspace isn't supported",
            body: 'This Gmail is a Google Workspace account. You can only connect a personal Gmail address at the moment.',
            primary: { label: 'Done', action: { type: 'close' } },
        });
    });

    it('offers to reconnect or cancel for a disconnected address', () => {
        expect(getBYOEErrorPrompt({ type: 'previously-connected', addressID: 'address-id' })).toMatchObject({
            title: 'Reconnect this Gmail?',
            primary: { label: 'Reconnect', action: { type: 'reconnect' } },
            secondary: { label: 'Cancel', action: { type: 'close' } },
        });
    });
});
