import { MemberRole, NodeType } from '@proton/drive/sdk';

import { getOpenInDocsInfo } from '../../../../utils/docs/openInDocs';
import type { SearchResultItemUI } from '../store';
import { createActionsItemChecker } from './actionsItemChecker';

vi.mock('../../../../utils/docs/openInDocs', async () => ({
    ...(await vi.importActual('../../../../utils/docs/openInDocs')),
    getOpenInDocsInfo: vi.fn(),
}));

const mockedGetOpenInDocsInfo = vi.mocked(getOpenInDocsInfo);

const createItem = (overrides: Partial<SearchResultItemUI> = {}): SearchResultItemUI => ({
    nodeUid: 'uid-1',
    parentUid: 'parent-uid',
    name: 'file.txt',
    type: NodeType.File,
    role: MemberRole.Editor,
    size: 1024,
    mediaType: 'text/plain',
    activeRevisionUid: undefined,
    modificationTime: new Date(),
    location: '/My files',
    haveSignatureIssues: false,
    ...overrides,
});

describe('createActionsItemChecker', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockedGetOpenInDocsInfo.mockReturnValue(undefined);
    });

    describe('empty items', () => {
        it('should return multi-item checker with all flags disabled', () => {
            const result = createActionsItemChecker([], 'toolbar');

            expect(result).toEqual({
                canEdit: true,
                canDownload: false,
                canDelete: false,
                canMove: false,
                canShare: false,
                canGoToParent: false,
                canShowRevisions: false,
                canPreview: false,
                canRename: false,
                canShowDetails: false,
                canOpenInDocs: false,
                hasAtLeastOneSelectedItem: false,
            });
        });
    });

    describe('single item', () => {
        it('should allow rename and show details', () => {
            const result = createActionsItemChecker([createItem()], 'toolbar');

            expect(result.canRename).toBe(true);
            expect(result.canShowDetails).toBe(true);
        });

        it('should set firstItemUid', () => {
            const result = createActionsItemChecker([createItem({ nodeUid: 'my-uid' })], 'toolbar');

            expect(result).toHaveProperty('firstItemUid', 'my-uid');
        });

        it('should allow download and delete', () => {
            const result = createActionsItemChecker([createItem()], 'toolbar');

            expect(result.canDownload).toBe(true);
            expect(result.canDelete).toBe(true);
            expect(result.hasAtLeastOneSelectedItem).toBe(true);
        });

        describe('canEdit', () => {
            it('should be true for Editor role', () => {
                const result = createActionsItemChecker([createItem({ role: MemberRole.Editor })], 'toolbar');
                expect(result.canEdit).toBe(true);
            });

            it('should be true for Admin role', () => {
                const result = createActionsItemChecker([createItem({ role: MemberRole.Admin })], 'toolbar');
                expect(result.canEdit).toBe(true);
            });

            it('should be false for Viewer role', () => {
                const result = createActionsItemChecker([createItem({ role: MemberRole.Viewer })], 'toolbar');
                expect(result.canEdit).toBe(false);
            });
        });

        describe('canPreview', () => {
            it('should be true when preview is available', () => {
                const result = createActionsItemChecker([createItem({ mediaType: 'image/png', size: 500 })], 'toolbar');
                expect(result.canPreview).toBe(true);
            });

            it('should be false when preview is not available', () => {
                const result = createActionsItemChecker(
                    [createItem({ mediaType: 'no-preview-mime-type/ext', size: 500 })],
                    'toolbar'
                );

                expect(result.canPreview).toBe(false);
            });

            it('should be false when mediaType is undefined', () => {
                const result = createActionsItemChecker([createItem({ mediaType: undefined })], 'toolbar');

                expect(result.canPreview).toBe(false);
            });
        });

        describe('canOpenInDocs', () => {
            it('should be true for native documents', () => {
                const docsInfo = { type: 'document' as const, isNative: true };
                mockedGetOpenInDocsInfo.mockReturnValue(docsInfo);

                const result = createActionsItemChecker([createItem({ role: MemberRole.Viewer })], 'toolbar');

                expect(result.canOpenInDocs).toBe(true);
                expect(result).toHaveProperty('openInDocsInfo', docsInfo);
            });

            it('should be true for non-native documents when user can edit', () => {
                const docsInfo = { type: 'document' as const, isNative: false };
                mockedGetOpenInDocsInfo.mockReturnValue(docsInfo);

                const result = createActionsItemChecker([createItem({ role: MemberRole.Editor })], 'toolbar');

                expect(result.canOpenInDocs).toBe(true);
                expect(result).toHaveProperty('openInDocsInfo', docsInfo);
            });

            it('should be false for non-native documents when user cannot edit', () => {
                const docsInfo = { type: 'document' as const, isNative: false };
                mockedGetOpenInDocsInfo.mockReturnValue(docsInfo);

                const result = createActionsItemChecker([createItem({ role: MemberRole.Viewer })], 'toolbar');

                expect(result.canOpenInDocs).toBe(false);
            });

            it('should be false when getOpenInDocsInfo returns undefined', () => {
                mockedGetOpenInDocsInfo.mockReturnValue(undefined);

                const result = createActionsItemChecker([createItem()], 'toolbar');

                expect(result.canOpenInDocs).toBe(false);
            });

            it('should not check docs info when mediaType is undefined', () => {
                const result = createActionsItemChecker([createItem({ mediaType: undefined })], 'toolbar');

                expect(mockedGetOpenInDocsInfo).not.toHaveBeenCalled();
                expect(result.canOpenInDocs).toBe(false);
            });
        });

        describe('canShare', () => {
            it('should be true for Admin role and firstItemUid should be defined', () => {
                const result = createActionsItemChecker(
                    [createItem({ nodeUid: 'share-uid', role: MemberRole.Admin })],
                    'toolbar'
                );
                expect(result.canShare).toBe(true);
                expect(result).toHaveProperty('firstItemUid', 'share-uid');
            });

            it('should be false for Editor role', () => {
                const result = createActionsItemChecker([createItem({ role: MemberRole.Editor })], 'toolbar');
                expect(result.canShare).toBe(false);
            });

            it('should be false for Viewer role', () => {
                const result = createActionsItemChecker([createItem({ role: MemberRole.Viewer })], 'toolbar');
                expect(result.canShare).toBe(false);
            });
        });

        describe('canGoToParent', () => {
            it('should be true when parentUid is defined and buttonType is contextMenu', () => {
                const result = createActionsItemChecker([createItem({ parentUid: 'parent-uid' })], 'contextMenu');

                expect(result.canGoToParent).toBe(true);
                expect(result).toHaveProperty('parentNodeUid', 'parent-uid');
            });

            it('should be false when parentUid is defined but buttonType is toolbar', () => {
                const result = createActionsItemChecker([createItem({ parentUid: 'parent-uid' })], 'toolbar');

                expect(result.canGoToParent).toBe(false);
                expect(result).not.toHaveProperty('parentNodeUid');
            });

            it('should be false when parentUid is undefined', () => {
                const result = createActionsItemChecker([createItem({ parentUid: undefined })], 'contextMenu');

                expect(result.canGoToParent).toBe(false);
                expect(result).not.toHaveProperty('parentNodeUid');
            });
        });

        describe('canShowRevisions', () => {
            it('should be true when file, editor, and buttonType is contextMenu', () => {
                const result = createActionsItemChecker(
                    [createItem({ type: NodeType.File, role: MemberRole.Editor })],
                    'contextMenu'
                );

                expect(result.canShowRevisions).toBe(true);
                expect(result).toHaveProperty('revisionNodeUid', 'uid-1');
            });

            it('should be false when file, editor, but buttonType is toolbar', () => {
                const result = createActionsItemChecker(
                    [createItem({ type: NodeType.File, role: MemberRole.Editor })],
                    'toolbar'
                );

                expect(result.canShowRevisions).toBe(false);
            });

            it('should be false when folder, editor, and buttonType is contextMenu', () => {
                const result = createActionsItemChecker(
                    [createItem({ type: NodeType.Folder, role: MemberRole.Editor })],
                    'contextMenu'
                );

                expect(result.canShowRevisions).toBe(false);
            });

            it('should be false when file, viewer, and buttonType is contextMenu', () => {
                const result = createActionsItemChecker(
                    [createItem({ type: NodeType.File, role: MemberRole.Viewer })],
                    'contextMenu'
                );

                expect(result.canShowRevisions).toBe(false);
            });
        });

        describe('canMove', () => {
            it('should be true for Editor role', () => {
                const result = createActionsItemChecker([createItem({ role: MemberRole.Editor })], 'toolbar');
                expect(result.canMove).toBe(true);
            });

            it('should be true for Admin role', () => {
                const result = createActionsItemChecker([createItem({ role: MemberRole.Admin })], 'toolbar');
                expect(result.canMove).toBe(true);
            });

            it('should be false for Viewer role', () => {
                const result = createActionsItemChecker([createItem({ role: MemberRole.Viewer })], 'toolbar');
                expect(result.canMove).toBe(false);
            });

            it('should be true in both toolbar and contextMenu', () => {
                expect(createActionsItemChecker([createItem()], 'toolbar').canMove).toBe(true);
                expect(createActionsItemChecker([createItem()], 'contextMenu').canMove).toBe(true);
            });
        });
    });

    describe('multiple items', () => {
        it('should disable single-item actions', () => {
            const items = [createItem({ nodeUid: 'uid-1' }), createItem({ nodeUid: 'uid-2' })];
            const result = createActionsItemChecker(items, 'toolbar');

            expect(result.canPreview).toBe(false);
            expect(result.canRename).toBe(false);
            expect(result.canShowDetails).toBe(false);
            expect(result.canOpenInDocs).toBe(false);
            expect(result.canGoToParent).toBe(false);
            expect(result.canShowRevisions).toBe(false);
            expect(result.canShare).toBe(false);
            expect(result).not.toHaveProperty('firstItemUid');
            expect(result.canMove).toBe(true); // move is available for multi-selection with edit permission
        });

        it('should allow download and delete', () => {
            const items = [createItem({ nodeUid: 'uid-1' }), createItem({ nodeUid: 'uid-2' })];
            const result = createActionsItemChecker(items, 'toolbar');

            expect(result.canDownload).toBe(true);
            expect(result.canDelete).toBe(true);
            expect(result.hasAtLeastOneSelectedItem).toBe(true);
        });

        it('should allow edit when all items are editors', () => {
            const items = [
                createItem({ nodeUid: 'uid-1', role: MemberRole.Editor }),
                createItem({ nodeUid: 'uid-2', role: MemberRole.Admin }),
            ];
            const result = createActionsItemChecker(items, 'toolbar');

            expect(result.canEdit).toBe(true);
        });

        it('should disallow edit when any item is viewer', () => {
            const items = [
                createItem({ nodeUid: 'uid-1', role: MemberRole.Editor }),
                createItem({ nodeUid: 'uid-2', role: MemberRole.Viewer }),
            ];
            const result = createActionsItemChecker(items, 'toolbar');

            expect(result.canEdit).toBe(false);
        });
    });
});

it('offers preview for a video with missing metadata but excludes folders', () => {
    const item = createItem({ name: 'Holiday.mp4', mediaType: undefined });
    expect(createActionsItemChecker([item], 'toolbar').canPreview).toBe(true);
    expect(createActionsItemChecker([{ ...item, size: 10 ** 10 }], 'toolbar').canPreview).toBe(false);
    expect(createActionsItemChecker([{ ...item, type: NodeType.Folder }], 'contextMenu').canPreview).toBe(false);
});
