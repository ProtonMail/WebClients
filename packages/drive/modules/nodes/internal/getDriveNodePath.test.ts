import { getDriveNodePath } from './getDriveNodePath';

describe('getDriveNodePath', () => {
    it('builds the path of a node from its UID', () => {
        expect(getDriveNodePath('volume-id~link-id')).toBe('/n/volume-id~link-id');
    });
});
