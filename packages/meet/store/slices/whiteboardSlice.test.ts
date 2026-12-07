import { describe, expect, it } from 'vitest';

import {
    closeWhiteboard,
    dismissWhiteboardStartedNotice,
    openWhiteboard,
    remoteWhiteboardHoldersChanged,
    resetWhiteboard,
    whiteboardReducer,
} from './whiteboardSlice';

const reduceWhiteboard = whiteboardReducer.whiteboard;

const initialWhiteboard = reduceWhiteboard(undefined, { type: 'init' });

const holdersChanged = (holderIdentities: string[], isInitial = false) =>
    remoteWhiteboardHoldersChanged({ holderIdentities, isInitial });

describe('whiteboardSlice', () => {
    it('tells about the first participant who starts the board after we joined', () => {
        const nobody = reduceWhiteboard(initialWhiteboard, holdersChanged([], true));

        expect(reduceWhiteboard(nobody, holdersChanged(['marina']))).toEqual({
            isOpen: false,
            isStarted: true,
            startedBy: 'marina',
        });
    });

    it('does not tell about a board already started when we joined', () => {
        expect(reduceWhiteboard(initialWhiteboard, holdersChanged(['marina'], true))).toEqual({
            isOpen: false,
            isStarted: true,
            startedBy: null,
        });
    });

    it('does not tell about a board we started ourselves', () => {
        const held = reduceWhiteboard(initialWhiteboard, openWhiteboard());

        expect(reduceWhiteboard(held, holdersChanged(['marina'])).startedBy).toBeNull();
    });

    it('does not tell again when a second participant opens the board', () => {
        const started = reduceWhiteboard(initialWhiteboard, holdersChanged(['marina']));
        const dismissed = reduceWhiteboard(started, dismissWhiteboardStartedNotice());

        expect(reduceWhiteboard(dismissed, holdersChanged(['marina', 'noah'])).startedBy).toBeNull();
    });

    it('stays started once every holder has left', () => {
        const started = reduceWhiteboard(initialWhiteboard, holdersChanged(['marina']));

        expect(reduceWhiteboard(started, holdersChanged([])).isStarted).toBe(true);
    });

    it('stays started when we close the board', () => {
        const held = reduceWhiteboard(initialWhiteboard, openWhiteboard());

        expect(reduceWhiteboard(held, closeWhiteboard())).toEqual({
            isOpen: false,
            isStarted: true,
            startedBy: null,
        });
    });

    it('drops the notice once we open the board', () => {
        const started = reduceWhiteboard(initialWhiteboard, holdersChanged(['marina']));

        expect(reduceWhiteboard(started, openWhiteboard()).startedBy).toBeNull();
    });

    it('forgets the board when the meeting resets', () => {
        const started = reduceWhiteboard(initialWhiteboard, holdersChanged(['marina']));
        const held = reduceWhiteboard(started, openWhiteboard());

        expect(reduceWhiteboard(held, resetWhiteboard())).toEqual(initialWhiteboard);
    });
});
