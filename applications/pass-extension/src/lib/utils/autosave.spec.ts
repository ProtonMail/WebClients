import type { RelatedLoginMatch, RelatedLoginPreview } from '@proton/pass/types/worker/autosave';

import { getRelatedMatchDimension } from './autosave';

const facebookLogin = (match: RelatedLoginMatch): RelatedLoginPreview => ({
    itemId: 'itemId',
    shareId: 'shareId',
    name: 'Facebook',
    userIdentifier: 'john@proton.me',
    match,
});

const onRelatedWebsite = () => facebookLogin('related_website');
const withoutWebsite = () => facebookLogin('no_website');

describe('getRelatedMatchDimension', () => {
    test('should be `related_website` when every login is on a related website', () => {
        expect(getRelatedMatchDimension([onRelatedWebsite(), onRelatedWebsite()])).toEqual('related_website');
    });

    test('should be `no_website` when every login has no website', () => {
        expect(getRelatedMatchDimension([withoutWebsite()])).toEqual('no_website');
    });

    test('should be `both` when the logins mix both cases', () => {
        expect(getRelatedMatchDimension([withoutWebsite(), onRelatedWebsite()])).toEqual('both');
    });
});
