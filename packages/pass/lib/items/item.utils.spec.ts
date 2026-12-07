import { CCFieldType } from '@protontech/autofill/types';
import type { Mock } from 'vitest';

import { omit } from '@proton/shared/lib/helpers/object';

import { MAX_ITEM_NAME_LENGTH } from '../../constants';
import type { Draft } from '../../store/reducers/drafts';
import type { IndexedByShareIdAndItemId, ItemRevision, LoginItem, SelectedItem } from '../../types/data/items';
import { AutofillMode, CardType } from '../../types/protobuf';
import type { CCItemData } from '../../types/worker/data';
import { createTestItem } from '../../utils/tests/fixtures/items';
import { UNIX_DAY, UNIX_MONTH, UNIX_WEEK } from '../../utils/time/constants';
import { getEpoch } from '../../utils/time/epoch';
import { itemBuilder } from './item.builder';
import {
    cloneItemName,
    filterItemsByFolderIds,
    filterItemsByShareId,
    filterItemsByType,
    filterItemsByUserIdentifier,
    flattenItemsByShareId,
    getItemEntityID,
    getItemKey,
    getItemRevisionKey,
    getItemTOTPUri,
    getSanitizedUserIdentifiers,
    interpolateRecentItems,
    intoAutofillableCCItem,
    intoIdentityItemPreview,
    intoLoginItemPreview,
    intoSelectedItem,
    intoUserIdentifier,
    isDefaultSortFilter,
    matchDraftsForShare,
    smartCloneItemName,
    sortItems,
} from './item.utils';

vi.mock('../../utils/time/epoch', async () => ({
    ...(await vi.importActual('../../utils/time/epoch')),
    getEpoch: vi.fn(),
}));

describe('Item utils', () => {
    describe('getItemKey', () => {
        test('should return the correct key string', () => {
            const input = createTestItem('login', { shareId: 'share123', itemId: 'item456', revision: 789 });
            const result = getItemKey(input);
            expect(result).toBe('share123::item456');
        });
    });

    describe('getItemKeyRevision', () => {
        test('should return the correct key string', () => {
            const input = createTestItem('login', { shareId: 'share123', itemId: 'item456', revision: 1 });
            const result = getItemRevisionKey(input);
            expect(result).toBe('share123::item456::1');
        });
    });

    describe('intoSelectedItem', () => {
        test('should return the correct `SelectedItem` object', () => {
            const input = createTestItem('login', { shareId: 'share123', itemId: 'item456', revision: 789 });
            const expected: SelectedItem = { shareId: 'share123', itemId: 'item456' };
            const result = intoSelectedItem(input);
            expect(result).toStrictEqual(expected);
        });
    });

    describe('getItemEntityID', () => {
        test('should return the correct optimistic ID for optimistic payloads', () => {
            const input = { optimisticId: 'optimistic123', shareId: 'share123' };
            const result = getItemEntityID(input);
            expect(result).toBe('share123::optimistic123');
        });

        test('should return the correct optimistic ID for non-optimistic payloads', () => {
            const input = { itemId: 'item456', shareId: 'share123' };
            const result = getItemEntityID(input);
            expect(result).toBe('share123::item456');
        });

        test('should prioritize `optimisticId` over `itemId`', () => {
            const input = { optimisticId: 'optimistic123', itemId: 'item456', shareId: 'share123' };
            const result = getItemEntityID(input);
            expect(result).toBe('share123::optimistic123');
        });
    });

    describe('flattenItemsByShareId', () => {
        test('should return a flat array of `ItemRevision` objects', () => {
            const revisions = [
                createTestItem('login', { shareId: 'share123', itemId: 'item1', revision: 1 }),
                createTestItem('login', { shareId: 'share123', itemId: 'item2', revision: 2 }),
                createTestItem('login', { shareId: 'share456', itemId: 'item3', revision: 3 }),
            ];

            const input: IndexedByShareIdAndItemId<ItemRevision> = {
                share123: { item1: revisions[0], item2: revisions[1] },
                share456: { item3: revisions[2] },
            };

            const result = flattenItemsByShareId(input);
            expect(result).toEqual(revisions);
        });

        test('should return an empty array if no items are present', () => {
            const input = {};
            const result = flattenItemsByShareId(input);
            expect(result).toEqual([]);
        });
    });

    describe('interpolateRecentItems', () => {
        test('should interpolate items into correct date clusters', () => {
            const now = 1000000000;
            (getEpoch as Mock).mockReturnValue(now);

            const items = [
                createTestItem('login', {
                    shareId: 'share1',
                    itemId: 'item1',
                    revision: 1,
                    modifyTime: now - UNIX_DAY / 2,
                }),
                createTestItem('login', {
                    shareId: 'share2',
                    itemId: 'item2',
                    revision: 2,
                    modifyTime: now - UNIX_DAY * 3,
                }),
                createTestItem('login', {
                    shareId: 'share3',
                    itemId: 'item3',
                    revision: 3,
                    modifyTime: now - UNIX_WEEK * 2 + UNIX_DAY,
                }),
                createTestItem('login', {
                    shareId: 'share4',
                    itemId: 'item4',
                    revision: 4,
                    modifyTime: now - UNIX_MONTH,
                }),
            ];

            const expectedClusters = [
                { label: 'Today', boundary: now - UNIX_DAY },
                { label: 'In the past week', boundary: now - UNIX_WEEK },
                { label: 'Last 2 weeks', boundary: now - UNIX_WEEK * 2 },
                { label: 'Last month', boundary: now - UNIX_MONTH },
            ];

            expect(interpolateRecentItems(items)(true)).toEqual({
                interpolation: [
                    { type: 'interpolation', cluster: expectedClusters[0] },
                    { type: 'entry', entry: items[0] },
                    { type: 'entry', entry: items[1] },
                    { type: 'entry', entry: items[2] },
                    { type: 'entry', entry: items[3] },
                ],
                interpolationIndexes: [0],
                interpolated: true,
                clusters: expectedClusters,
            });
        });

        test('should return all items in fallback cluster if `shouldInterpolate` is false', () => {
            const now = 1000000000;
            (getEpoch as Mock).mockReturnValue(now);

            const items = [
                createTestItem('login', {
                    shareId: 'share1',
                    itemId: 'item1',
                    revision: 1,
                    modifyTime: now - UNIX_DAY,
                }),
            ];

            expect(interpolateRecentItems(items)(false)).toEqual({
                interpolation: [{ type: 'entry', entry: items[0] }],
                interpolationIndexes: [],
                interpolated: false,
                clusters: [],
            });
        });
    });

    describe('filterItemsByShareId', () => {
        test('should return all items if `shareId` is not defined', () => {
            const items = [
                createTestItem('login', { shareId: 'share1', itemId: 'item1', revision: 1 }),
                createTestItem('login', { shareId: 'share2', itemId: 'item2', revision: 2 }),
            ];

            expect(filterItemsByShareId()(items)).toEqual(items);
        });

        test('should filter items by `shareId`', () => {
            const items = [
                createTestItem('login', { shareId: 'share1', itemId: 'item1', revision: 1 }),
                createTestItem('login', { shareId: 'share2', itemId: 'item2', revision: 2 }),
            ];

            expect(filterItemsByShareId('share1')(items)).toEqual([items[0]]);
        });
    });

    describe('filterItemsByFolderIds', () => {
        const items = [
            createTestItem('login', { itemId: 'item1', folderId: 'folder1' }),
            createTestItem('login', { itemId: 'item2', folderId: 'subfolder1' }),
            createTestItem('login', { itemId: 'item3', folderId: null }),
        ];

        test('should only display items directly in the selected folder and not subfolders', () => {
            expect(filterItemsByFolderIds(new Set(['folder1']))(items)).toEqual([items[0]]);
        });

        test('should display the items of every folder in the set', () => {
            expect(filterItemsByFolderIds(new Set(['folder1', 'subfolder1']))(items)).toEqual([items[0], items[1]]);
        });

        test('should only display items at the vault root when `folderId` is `null`', () => {
            expect(filterItemsByFolderIds(new Set([null]))(items)).toEqual([items[2]]);
        });
    });

    describe('filterItemsByType', () => {
        test('should return all items if `itemType` is not defined', () => {
            const items = [
                createTestItem('login', {
                    shareId: 'share1',
                    itemId: 'item1',
                    revision: 1,
                    data: itemBuilder('login').data,
                }),
                createTestItem('note', {
                    shareId: 'share2',
                    itemId: 'item2',
                    revision: 2,
                    data: itemBuilder('note').data,
                }),
            ];

            expect(filterItemsByType()(items)).toEqual(items);
        });

        test('should filter items by `itemType`', () => {
            const items = [
                createTestItem('login', {
                    shareId: 'share1',
                    itemId: 'item1',
                    revision: 1,
                    data: itemBuilder('login').data,
                }),
                createTestItem('note', {
                    shareId: 'share2',
                    itemId: 'item2',
                    revision: 2,
                    data: itemBuilder('note').data,
                }),
            ];

            expect(filterItemsByType('login')(items)).toEqual([items[0]]);
        });
    });

    describe('filterItemsByUserIdentifier', () => {
        test('should filter items by user identifier', () => {
            const login1 = itemBuilder('login');
            login1.get('content').set('itemEmail', 'user@example.com');

            const login2 = itemBuilder('login');
            login2.get('content').set('itemEmail', 'other@example.com');

            const items = [
                createTestItem('login', {
                    shareId: 'share1',
                    itemId: 'item1',
                    revision: 1,
                    data: login1.data,
                }),
                createTestItem('login', {
                    shareId: 'share2',
                    itemId: 'item2',
                    revision: 2,
                    data: login2.data,
                }),
            ] as LoginItem[];

            expect(filterItemsByUserIdentifier('user@example.com')(items)).toEqual([items[0]]);
        });

        test('should count a login saved with another case of the address', () => {
            const login = itemBuilder('login');
            login.get('content').set('itemEmail', 'User@Example.com');

            const items = [
                createTestItem('login', { shareId: 'share1', itemId: 'item1', revision: 1, data: login.data }),
            ] as LoginItem[];

            expect(filterItemsByUserIdentifier('user@example.com')(items)).toEqual([items[0]]);
        });

        test('should return an empty array if no items match the user identifier', () => {
            const login1 = itemBuilder('login');
            login1.get('content').set('itemEmail', 'other@example.com');

            const login2 = itemBuilder('login');
            login2.get('content').set('itemEmail', 'another@example.com');

            const items = [
                createTestItem('login', {
                    shareId: 'share1',
                    itemId: 'item1',
                    revision: 1,
                    data: login1.data,
                }),
                createTestItem('login', {
                    shareId: 'share2',
                    itemId: 'item2',
                    revision: 2,
                    data: login2.data,
                }),
            ] as LoginItem[];

            expect(filterItemsByUserIdentifier('user@example.com')(items)).toEqual([]);
        });
    });

    describe('sortItems', () => {
        const items = [
            createTestItem('login', {
                shareId: 'share1',
                itemId: 'item1',
                revision: 1,
                createTime: 1000,
                modifyTime: 2000,
            }),
            createTestItem('login', {
                shareId: 'share2',
                itemId: 'item2',
                revision: 2,
                createTime: 2000,
                modifyTime: 3000,
            }),
            createTestItem('login', {
                shareId: 'share3',
                itemId: 'item3',
                revision: 3,
                createTime: 3000,
                modifyTime: 1000,
            }),
        ];

        test('should sort items by createTimeASC', () => {
            const sortedItems = sortItems('createTimeASC')(items);
            expect(sortedItems.map((item) => item.itemId)).toEqual(['item1', 'item2', 'item3']);
        });

        test('should sort items by createTimeDESC', () => {
            const sortedItems = sortItems('createTimeDESC')(items);
            expect(sortedItems.map((item) => item.itemId)).toEqual(['item3', 'item2', 'item1']);
        });

        test('should sort items by most recent (lastUseTime or modifyTime)', () => {
            const sortedItems = sortItems('recent')(items);
            expect(sortedItems.map((item) => item.itemId)).toEqual(['item2', 'item1', 'item3']);
        });

        test('should sort items by relevant using the recent order (no search context)', () => {
            const sortedItems = sortItems('relevant')(items);
            expect(sortedItems.map((item) => item.itemId)).toEqual(['item2', 'item1', 'item3']);
        });

        test('should sort items by titleASC', () => {
            const login1 = itemBuilder('login');
            login1.get('metadata').set('name', 'Zebra');

            const login2 = itemBuilder('login');
            login2.get('metadata').set('name', 'Apple');

            const login3 = itemBuilder('login');
            login3.get('metadata').set('name', 'Mango');

            const itemsWithTitles = [
                createTestItem('login', { shareId: 'share1', itemId: 'item1', revision: 1, data: login1.data }),
                createTestItem('login', { shareId: 'share2', itemId: 'item2', revision: 2, data: login2.data }),
                createTestItem('login', { shareId: 'share3', itemId: 'item3', revision: 3, data: login3.data }),
            ];
            const sortedItems = sortItems('titleASC')(itemsWithTitles);
            expect(sortedItems.map((item) => item.data.metadata.name)).toEqual(['Apple', 'Mango', 'Zebra']);
        });
    });

    describe('isDefaultSortFilter', () => {
        test('relevant is the default while searching', () => {
            expect(isDefaultSortFilter('relevant', true)).toBe(true);
            expect(isDefaultSortFilter('recent', true)).toBe(false);
            expect(isDefaultSortFilter('titleASC', true)).toBe(false);
        });

        test('relevant shows as recent and both are the default without a search', () => {
            expect(isDefaultSortFilter('relevant', false)).toBe(true);
            expect(isDefaultSortFilter('recent', false)).toBe(true);
            expect(isDefaultSortFilter('createTimeDESC', false)).toBe(false);
        });
    });

    describe('matchDraftsForShare', () => {
        const drafts: Draft[] = [
            { mode: 'edit', shareId: 'share1', itemId: 'item1', revision: 1, formData: null },
            { mode: 'edit', shareId: 'share2', itemId: 'item2', revision: 2, formData: null },
            { mode: 'edit', shareId: 'share1', itemId: 'item3', revision: 3, formData: null },
        ];

        test('should filter drafts by `shareId` only', () => {
            const filteredDrafts = matchDraftsForShare(drafts, 'share1');
            expect(filteredDrafts).toEqual([drafts[0], drafts[2]]);
        });

        test('should filter drafts by `shareId` and `itemIds`', () => {
            const filteredDrafts = matchDraftsForShare(drafts, 'share1', ['item1']);
            expect(filteredDrafts).toEqual([drafts[0]]);
        });
    });

    describe('intoUserIdentifier', () => {
        const login = itemBuilder('login');

        test('should return username if not empty', () => {
            login.get('content').set('itemUsername', 'username').set('itemEmail', 'email@example.com');
            const item = createTestItem('login', { data: login.data }) as LoginItem;
            expect(intoUserIdentifier(item)).toBe('username');
        });

        test('should return email if username is empty', () => {
            login.get('content').set('itemUsername', '').set('itemEmail', 'email@example.com');
            const item = createTestItem('login', { data: login.data }) as LoginItem;
            expect(intoUserIdentifier(item)).toBe('email@example.com');
        });
    });

    describe('intoLoginItemPreview', () => {
        const login = itemBuilder('login');
        login
            .get('content')
            .set('autofillUrls', [{ url: 'https://example.com', mode: AutofillMode.Default }])
            .set('itemUsername', 'username');
        login.get('metadata').set('name', 'My Login');

        const item = createTestItem('login', {
            shareId: 'share1',
            itemId: 'item1',
            data: login.data,
        }) as LoginItem;

        test('should convert an item to a LoginItemPreview', () => {
            expect(intoLoginItemPreview(item)).toStrictEqual({
                itemId: 'item1',
                shareId: 'share1',
                name: 'My Login',
                userIdentifier: 'username',
                url: 'https://example.com',
            });
        });

        test('should not surface a `Never`-mode url as the preview url', () => {
            const loginWithBlocker = itemBuilder('login');
            loginWithBlocker
                .get('content')
                .set('autofillUrls', [
                    { url: 'https://blocked.example.com', mode: AutofillMode.Never },
                    { url: 'https://real.example.com', mode: AutofillMode.Exact },
                ])
                .set('itemUsername', 'username');
            loginWithBlocker.get('metadata').set('name', 'My Login');

            const itemWithBlocker = createTestItem('login', {
                shareId: 'share1',
                itemId: 'item1',
                data: loginWithBlocker.data,
            }) as LoginItem;

            expect(intoLoginItemPreview(itemWithBlocker).url).toEqual('https://real.example.com');
        });

        test('should return undefined url if only a `Never` entry is present', () => {
            const loginOnlyBlocked = itemBuilder('login');
            loginOnlyBlocked
                .get('content')
                .set('autofillUrls', [{ url: 'https://blocked.example.com', mode: AutofillMode.Never }])
                .set('itemUsername', 'username');
            loginOnlyBlocked.get('metadata').set('name', 'My Login');

            const itemOnlyBlocked = createTestItem('login', {
                shareId: 'share1',
                itemId: 'item1',
                data: loginOnlyBlocked.data,
            }) as LoginItem;

            expect(intoLoginItemPreview(itemOnlyBlocked).url).toBeUndefined();
        });
    });

    describe('intoIdentityItemPreview', () => {
        const identity = itemBuilder('identity');
        identity.get('content').set('fullName', 'John Doe');
        identity.get('metadata').set('name', 'My Identity');

        const item = createTestItem('identity', {
            shareId: 'share1',
            itemId: 'item1',
            data: identity.data,
        }) as ItemRevision<'identity'>;

        test('should convert an item to an IdentityItemPreview', () => {
            expect(intoIdentityItemPreview(item)).toStrictEqual({
                itemId: 'item1',
                shareId: 'share1',
                name: 'My Identity',
                fullName: 'John Doe',
            });
        });
    });

    describe('getSanitizedUserIdentifiers', () => {
        test.each([
            [
                'valid email & empty username',
                { itemEmail: 'test@proton.me', itemUsername: '' },
                { email: 'test@proton.me', username: '' },
            ],
            [
                'valid email & invalid username email',
                { itemEmail: 'test@proton.me', itemUsername: 'username' },
                { email: 'test@proton.me', username: 'username' },
            ],
            [
                'valid email & valid username email',
                { itemEmail: 'test@proton.me', itemUsername: 'test@proton.me' },
                { email: 'test@proton.me', username: 'test@proton.me' },
            ],
            [
                'invalid email & empty username',
                { itemEmail: 'invalid-email', itemUsername: '' },
                { email: '', username: 'invalid-email' },
            ],
            [
                'invalid email & valid username email',
                { itemEmail: 'invalid-email', itemUsername: 'test@proton.me' },
                { email: 'test@proton.me', username: 'invalid-email' },
            ],
            [
                'empty email & valid username email',
                { itemEmail: '', itemUsername: 'valid@example.com' },
                { email: 'valid@example.com', username: '' },
            ],
            [
                'empty email & invalid username email',
                { itemEmail: '', itemUsername: 'invalid-email' },
                { email: '', username: 'invalid-email' },
            ],
            [
                'empty email & valid username email',
                { itemEmail: '', itemUsername: 'valid@proton.me' },
                { email: 'valid@proton.me', username: '' },
            ],
            ['empty email, empty username', { itemEmail: '', itemUsername: '' }, { email: '', username: '' }],
        ])('should handle %s correctly', async (_, input, expected) => {
            const result = await getSanitizedUserIdentifiers(input);
            expect(result).toEqual(expected);
        });
    });

    describe('`smartCloneItemName`', () => {
        test('Should append "copy" suffix', () => {
            expect(smartCloneItemName('Test item')).toEqual('Test item (copy)');
            expect(smartCloneItemName('Тест элемент')).toEqual('Тест элемент (copy)');
            expect(smartCloneItemName('テストアイテム')).toEqual('テストアイテム (copy)');
            expect(smartCloneItemName('🔍 Test 🧪 Item 📝')).toEqual('🔍 Test 🧪 Item 📝 (copy)');
            expect(smartCloneItemName('')).toEqual(' (copy)');
            expect(smartCloneItemName('   ')).toEqual(' (copy)');
        });

        test('Should preserve `MAX_ITEM_NAME_LENGTH`', () => {
            const name = '0'.repeat(MAX_ITEM_NAME_LENGTH);
            expect(smartCloneItemName(name)).toEqual(`${name.slice(0, -7)} (copy)`);
        });

        test('Should count copies correctly', () => {
            expect(smartCloneItemName('Test item (copy)')).toEqual('Test item (copy 2)');
            expect(smartCloneItemName('Test item (copy 2)')).toEqual('Test item (copy 3)');
            expect(smartCloneItemName('Test item (copy 2874)')).toEqual('Test item (copy 2875)');
            expect(smartCloneItemName('test(copy)')).toEqual('test (copy 2)');
            expect(smartCloneItemName('Test (copy 999999999999999999)')).toEqual('Test (copy 1000000000000000000)');
            expect(smartCloneItemName('Test item (copy) (copy)')).toEqual('Test item (copy) (copy 2)');
        });
    });

    describe('`cloneItemName`', () => {
        test('Should append "copy" suffix', () => {
            expect(cloneItemName('Test item')).toEqual('Test item (copy)');
            expect(cloneItemName('Тест элемент')).toEqual('Тест элемент (copy)');
            expect(cloneItemName('テストアイテム')).toEqual('テストアイテム (copy)');
            expect(cloneItemName('🔍 Test 🧪 Item 📝')).toEqual('🔍 Test 🧪 Item 📝 (copy)');
            expect(cloneItemName('')).toEqual(' (copy)');
            expect(cloneItemName('   ')).toEqual('    (copy)');
        });

        test('Should preserve `MAX_ITEM_NAME_LENGTH`', () => {
            const name = '0'.repeat(MAX_ITEM_NAME_LENGTH);
            expect(cloneItemName(name)).toEqual(`${name.slice(0, -7)} (copy)`);
        });

        test('Should always append "(copy)" without counting', () => {
            expect(cloneItemName('Test item (copy)')).toEqual('Test item (copy) (copy)');
            expect(cloneItemName('Test item (copy 2)')).toEqual('Test item (copy 2) (copy)');
            expect(cloneItemName('Test item (copy 2874)')).toEqual('Test item (copy 2874) (copy)');
            expect(cloneItemName('test(copy)')).toEqual('test(copy) (copy)');
        });
    });

    describe('`intoAutofillableCCItem`', () => {
        const ccItem: CCItemData = {
            cardholderName: 'John Doe',
            number: '4111111111111111',
            verificationNumber: '123',
            expirationDate: '12/25',
            cardType: CardType.Unspecified,
            pin: '3445',
        };

        test('should always remove pin field and return all other fields for same-origin', () => {
            const result = intoAutofillableCCItem(ccItem, new Set(), false);
            expect(result.pin).toBeUndefined();
            expect(result).toEqual(omit(ccItem, ['pin']));
        });

        test('should strip sensitive fields for cross-origin requests', () => {
            const result = intoAutofillableCCItem(ccItem, new Set(), true);
            expect(result.number).toBeUndefined();
            expect(result.verificationNumber).toBeUndefined();
            expect(result.pin).toBeUndefined();
        });

        test('should remove fields that are already autofilled', () => {
            const autofilled = new Set([CCFieldType.NUMBER, CCFieldType.CSC]);
            const result = intoAutofillableCCItem(ccItem, autofilled, false);
            expect(result.number).toBeUndefined();
            expect(result.verificationNumber).toBeUndefined();
        });
    });

    describe('getItemTOTPUri', () => {
        test('should return undefined when item has no TOTP URI and no extra TOTP fields', () => {
            const login = itemBuilder('login');
            const item = createTestItem('login', { data: login.data });
            expect(getItemTOTPUri(item)).toBeUndefined();
        });

        test('should return top-level TOTP URI when it is set', () => {
            const totpUri = 'otpauth://totp/Example?secret=AAAA&issuer=Example';
            const login = itemBuilder('login');
            login.get('content').set('totpUri', totpUri);
            const item = createTestItem('login', { data: login.data });
            expect(getItemTOTPUri(item)).toBe(totpUri);
        });

        test('should return extra field TOTP URI when top-level TOTP URI is empty', () => {
            const totpUri = 'otpauth://totp/Example?secret=AAAA&issuer=Example';
            const login = itemBuilder('login');
            login.set('extraFields', [{ fieldName: '2FA', type: 'totp', data: { totpUri } }]);
            const item = createTestItem('login', { data: login.data });
            expect(getItemTOTPUri(item)).toBe(totpUri);
        });

        test('should prefer top-level TOTP URI over extra field TOTP URI when both exist', () => {
            const topLevelTotpUri = 'otpauth://totp/TopLevel?secret=AAAA';
            const extraFieldTotpUri = 'otpauth://totp/ExtraField?secret=BBBB';
            const login = itemBuilder('login');
            login.get('content').set('totpUri', topLevelTotpUri);
            login.set('extraFields', [{ fieldName: '2FA', type: 'totp', data: { totpUri: extraFieldTotpUri } }]);
            const item = createTestItem('login', { data: login.data });
            expect(getItemTOTPUri(item)).toBe(topLevelTotpUri);
        });
    });
});
