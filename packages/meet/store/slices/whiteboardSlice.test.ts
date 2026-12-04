import { describe, expect, it } from 'vitest';

import {
    closeWhiteboard,
    openWhiteboard,
    resetWhiteboard,
    setIsRemoteWhiteboardOpen,
    whiteboardReducer,
} from './whiteboardSlice';

const reduceWhiteboard = whiteboardReducer.whiteboard;

const initialWhiteboard = reduceWhiteboard(undefined, { type: 'init' });

describe('whiteboardSlice', () => {
    it('keeps the board open when the last remote holder leaves', () => {
        const following = reduceWhiteboard(initialWhiteboard, setIsRemoteWhiteboardOpen(true));
        const held = reduceWhiteboard(following, openWhiteboard());

        expect(reduceWhiteboard(held, setIsRemoteWhiteboardOpen(false))).toEqual({
            isRemoteWhiteboardOpen: false,
            isOpen: true,
        });
    });

    it('keeps the remote holder on close', () => {
        const following = reduceWhiteboard(initialWhiteboard, setIsRemoteWhiteboardOpen(true));
        const held = reduceWhiteboard(following, openWhiteboard());

        expect(reduceWhiteboard(held, closeWhiteboard())).toEqual({ isRemoteWhiteboardOpen: true, isOpen: false });
    });

    it('resets to no board', () => {
        const following = reduceWhiteboard(initialWhiteboard, setIsRemoteWhiteboardOpen(true));
        const held = reduceWhiteboard(following, openWhiteboard());

        expect(reduceWhiteboard(held, resetWhiteboard())).toEqual({ isRemoteWhiteboardOpen: false, isOpen: false });
    });
});
