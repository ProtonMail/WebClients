import { isRoomMetadataFlagSet } from './isRoomMetadataFlagSet';

describe('isRoomMetadataFlagSet', () => {
    it('is set only when the key is true', () => {
        expect(isRoomMetadataFlagSet('{"whiteboard_disabled":true}', 'whiteboard_disabled')).toBe(true);
        expect(isRoomMetadataFlagSet('{"whiteboard_disabled":false}', 'whiteboard_disabled')).toBe(false);
        expect(isRoomMetadataFlagSet('{"whiteboard_disabled":"true"}', 'whiteboard_disabled')).toBe(false);
    });

    it('reads only its own key among the others', () => {
        const metadata = '{"captions_disabled":true,"whiteboard_disabled":false}';

        expect(isRoomMetadataFlagSet(metadata, 'captions_disabled')).toBe(true);
        expect(isRoomMetadataFlagSet(metadata, 'whiteboard_disabled')).toBe(false);
    });

    it('is not set without metadata or without the key', () => {
        expect(isRoomMetadataFlagSet(undefined, 'whiteboard_disabled')).toBe(false);
        expect(isRoomMetadataFlagSet('', 'whiteboard_disabled')).toBe(false);
        expect(isRoomMetadataFlagSet('{"captions_disabled":true}', 'whiteboard_disabled')).toBe(false);
    });

    it('is not set when the metadata is not a JSON object', () => {
        expect(isRoomMetadataFlagSet('not json', 'whiteboard_disabled')).toBe(false);
        expect(isRoomMetadataFlagSet('null', 'whiteboard_disabled')).toBe(false);
        expect(isRoomMetadataFlagSet('true', 'whiteboard_disabled')).toBe(false);
    });
});
