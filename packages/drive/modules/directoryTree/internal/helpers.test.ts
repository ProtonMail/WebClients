import { sendErrorReport } from '../../../legacy/errorHandling';
import type { NodeEntity, ProtonDriveClient } from '../../../sdk';
import { MemberRole, NodeType } from '../../../sdk';
import { findEffectiveRole, getFoldersToReloadByDepth, makeTreeItemId } from './helpers';
import type { TreeStoreItem } from './types';

vi.mock('../../../legacy/errorHandling');

const createMockNode = (
    directRole: MemberRole,
    parentUid?: string | null,
    overrides?: Partial<NodeEntity>
): NodeEntity =>
    ({
        uid: 'test-uid',
        parentUid: parentUid ?? null,
        directRole,
        name: { ok: true, value: 'Test Node' },
        ...overrides,
    }) as NodeEntity;

describe('findEffectiveRole', () => {
    describe('early return for Admin role', () => {
        it('should return Admin immediately if node has Admin role', async () => {
            const mockDrive = {} as ProtonDriveClient;
            const node = createMockNode(MemberRole.Admin, 'parent-1');

            const result = await findEffectiveRole(mockDrive, node);

            expect(result).toBe(MemberRole.Admin);
        });
    });

    describe('root nodes without parent', () => {
        it('should return directRole when node has no parent', async () => {
            const mockDrive = {} as ProtonDriveClient;
            const node = createMockNode(MemberRole.Editor, null);

            const result = await findEffectiveRole(mockDrive, node);

            expect(result).toBe(MemberRole.Editor);
        });
    });

    describe('traversing parent hierarchy', () => {
        it('should load the parent hierarchy when parent exists', async () => {
            const parentNode = createMockNode(MemberRole.Editor, null);
            const childNode = createMockNode(MemberRole.Viewer, 'parent-1');

            const mockDrive = {
                getNodeHierarchy: vi.fn().mockResolvedValue([parentNode]),
            } as unknown as ProtonDriveClient;

            const result = await findEffectiveRole(mockDrive, childNode);

            expect(mockDrive.getNodeHierarchy).toHaveBeenCalledWith('parent-1');
            expect(result).toBe(MemberRole.Editor);
        });

        it('should look at every ancestor to find highest role', async () => {
            const rootNode = createMockNode(MemberRole.Admin, null);
            const parentNode = createMockNode(MemberRole.Editor, 'root-1');
            const childNode = createMockNode(MemberRole.Viewer, 'parent-1');

            const mockDrive = {
                getNodeHierarchy: vi.fn().mockResolvedValue([rootNode, parentNode]),
            } as unknown as ProtonDriveClient;

            const result = await findEffectiveRole(mockDrive, childNode);

            expect(result).toBe(MemberRole.Admin);
        });

        it('should propagate an error when the hierarchy cannot be loaded', async () => {
            const childNode = createMockNode(MemberRole.Viewer, 'parent-1');
            const error = new Error('Permission denied');

            const mockDrive = {
                getNodeHierarchy: vi.fn().mockRejectedValue(error),
            } as unknown as ProtonDriveClient;

            await expect(findEffectiveRole(mockDrive, childNode)).rejects.toBe(error);
        });
    });

    describe('role comparison logic', () => {
        it.each([
            [MemberRole.Editor, MemberRole.Viewer, MemberRole.Editor],
            [MemberRole.Viewer, MemberRole.Editor, MemberRole.Editor],
            [MemberRole.Inherited, MemberRole.Editor, MemberRole.Editor],
            [MemberRole.Inherited, MemberRole.Viewer, MemberRole.Viewer],
        ])('should combine parent %s and child %s into %s', async (parentRole, childRole, expected) => {
            const parentNode = createMockNode(parentRole, null);
            const childNode = createMockNode(childRole, 'parent-1');

            const mockDrive = {
                getNodeHierarchy: vi.fn().mockResolvedValue([parentNode]),
            } as unknown as ProtonDriveClient;

            const result = await findEffectiveRole(mockDrive, childNode);

            expect(result).toBe(expected);
        });
    });

    it('should report an error and fall back to Viewer when every role is Inherited', async () => {
        const parentNode = createMockNode(MemberRole.Inherited, null);
        const childNode = createMockNode(MemberRole.Inherited, 'parent-1');

        const mockDrive = {
            getNodeHierarchy: vi.fn().mockResolvedValue([parentNode]),
        } as unknown as ProtonDriveClient;

        const result = await findEffectiveRole(mockDrive, childNode);

        expect(result).toBe(MemberRole.Viewer);
        expect(sendErrorReport).toHaveBeenCalledTimes(1);
    });

    describe('nodes with name errors', () => {
        it('should work with nodes that have name errors (previously degraded nodes)', async () => {
            const parentNode = createMockNode(MemberRole.Editor, null, {
                name: { ok: false, error: new Error('Encrypted') },
            });
            const childNode = createMockNode(MemberRole.Viewer, 'parent-1', {
                name: { ok: false, error: new Error('Encrypted') },
            });

            const mockDrive = {
                getNodeHierarchy: vi.fn().mockResolvedValue([parentNode]),
            } as unknown as ProtonDriveClient;

            const result = await findEffectiveRole(mockDrive, childNode);

            expect(mockDrive.getNodeHierarchy).toHaveBeenCalledWith('parent-1');
            expect(result).toBe(MemberRole.Editor);
        });
    });

    describe('complex hierarchies', () => {
        it('should find highest role in deep hierarchy with a single hierarchy call', async () => {
            const level3Node = createMockNode(MemberRole.Admin, null);
            const level2Node = createMockNode(MemberRole.Editor, 'level-3');
            const level1Node = createMockNode(MemberRole.Viewer, 'level-2');
            const level0Node = createMockNode(MemberRole.Inherited, 'level-1');

            const mockDrive = {
                getNode: vi.fn(),
                getNodeHierarchy: vi.fn().mockResolvedValue([level3Node, level2Node, level1Node]),
            } as unknown as ProtonDriveClient;

            const result = await findEffectiveRole(mockDrive, level0Node);

            expect(mockDrive.getNodeHierarchy).toHaveBeenCalledTimes(1);
            expect(mockDrive.getNodeHierarchy).toHaveBeenCalledWith('level-1');
            expect(mockDrive.getNode).not.toHaveBeenCalled();
            expect(result).toBe(MemberRole.Admin);
        });
    });
});

describe('getFoldersToReloadByDepth', () => {
    const SCOPE_ID = 'scope';

    const createItem = (
        nodeUid: string,
        parentUid: string | null,
        overrides?: Partial<TreeStoreItem>
    ): TreeStoreItem => ({
        nodeUid,
        parentUid,
        treeItemId: makeTreeItemId(parentUid, nodeUid),
        name: nodeUid,
        type: NodeType.Folder,
        expandable: true,
        isSharedWithMe: false,
        treeEventScopeId: SCOPE_ID,
        ...overrides,
    });

    const toMaps = (items: TreeStoreItem[], expandedUids: string[]) => ({
        items: new Map(items.map((item) => [item.nodeUid, item])),
        expandedTreeIds: new Map(
            items.filter((item) => expandedUids.includes(item.nodeUid)).map((item) => [item.treeItemId, true])
        ),
    });

    it('should list parents before their children, including collapsed ancestors of expanded folders', () => {
        const { items, expandedTreeIds } = toMaps(
            [createItem('root', null), createItem('a', 'root'), createItem('b', 'a'), createItem('c', 'root')],
            ['root', 'b']
        );

        expect(getFoldersToReloadByDepth(items, expandedTreeIds, SCOPE_ID)).toEqual([['root'], ['a'], ['b']]);
    });

    it('should only list folders of the scope', () => {
        const { items, expandedTreeIds } = toMaps(
            [
                createItem('section', null, { treeEventScopeId: undefined }),
                createItem('a', 'section'),
                createItem('other', 'section', { treeEventScopeId: 'other-scope' }),
            ],
            ['section', 'a', 'other']
        );

        expect(getFoldersToReloadByDepth(items, expandedTreeIds, SCOPE_ID)).toEqual([['a']]);
    });

    it('should skip folders whose parent is not in the tree anymore', () => {
        const { items, expandedTreeIds } = toMaps(
            [createItem('root', null), createItem('orphan', 'removed')],
            ['root', 'orphan']
        );

        expect(getFoldersToReloadByDepth(items, expandedTreeIds, SCOPE_ID)).toEqual([['root']]);
    });

    it('should keep a directly shared folder whose parent is not in the tree', () => {
        const { items, expandedTreeIds } = toMaps(
            [createItem('shared', 'not-loaded', { isSharedWithMe: true }), createItem('child', 'shared')],
            ['shared', 'child']
        );

        expect(getFoldersToReloadByDepth(items, expandedTreeIds, SCOPE_ID)).toEqual([['shared'], ['child']]);
    });
});
