import { render, screen } from '@testing-library/react';

import { useFolders, useLabels } from '@proton/mail/store/labels/hooks';
import { useMailSettings } from '@proton/mail/store/mailSettings/hooks';
import { LABEL_TYPE, MAILBOX_LABEL_IDS } from '@proton/shared/lib/constants';
import type { Label } from '@proton/shared/lib/interfaces/Label';
import { DEFAULT_MAIL_SETTINGS } from '@proton/shared/lib/mail/mailSettings';

import { useMailSelector } from '../../../store/hooks';
import MoveButtons from './MoveButtons';

const labelID = 'labelID';
const folderID = 'folderID';

vi.mock('@proton/mail/store/mailSettings/hooks');
vi.mocked(useMailSettings).mockReturnValue([DEFAULT_MAIL_SETTINGS, false]);

vi.mock('@proton/mail/store/labels/hooks');
vi.mocked(useFolders).mockReturnValue([[], false]);
vi.mocked(useLabels).mockReturnValue([[], false]);

vi.mock('../../../store/hooks');
const mockUseMailSelector = vi.mocked(useMailSelector);

const getProps = () => {
    return {
        isExtraTiny: false,
        isNarrow: false,
        isTiny: false,
        selectedIDs: ['randomID'],
        onMove: vi.fn(),
        onDelete: vi.fn(),
    };
};

const renderMoveButtons = (labelID: string) => {
    mockUseMailSelector.mockReturnValue(labelID);
    return render(<MoveButtons {...getProps()} />);
};

describe('MoveButtons', () => {
    afterEach(() => {
        vi.clearAllMocks();
    });

    const assertTrashArchiveSpam = () => {
        screen.getByText('Move to trash');
        screen.getByText('Move to archive');
        screen.getByText('Move to spam');

        expect(screen.queryByText('Move to inbox')).toBeNull();
        expect(screen.queryByText('Move to inbox (not spam)')).toBeNull();
        expect(screen.queryByText('Delete permanently')).toBeNull();
    };

    it('should display trash, archive and spam actions in Inbox', () => {
        renderMoveButtons(MAILBOX_LABEL_IDS.INBOX);

        assertTrashArchiveSpam();
    });

    it('should display trash, archive and spam actions in Starred', () => {
        renderMoveButtons(MAILBOX_LABEL_IDS.STARRED);

        assertTrashArchiveSpam();
    });

    it('should display trash, inbox, archive and spam actions in All Mail', () => {
        renderMoveButtons(MAILBOX_LABEL_IDS.ALL_MAIL);

        screen.getByText('Move to trash');
        screen.getByText('Move to inbox');
        screen.getByText('Move to archive');
        screen.getByText('Move to spam');
        expect(screen.queryByText('Delete permanently')).toBeNull();
    });

    it('should display trash, archive and spam actions in a custom folder', () => {
        vi.mocked(useLabels).mockReturnValue([[{ ID: folderID, Type: LABEL_TYPE.MESSAGE_FOLDER } as Label], false]);
        renderMoveButtons(folderID);

        assertTrashArchiveSpam();
    });

    it('should display trash, archive and spam actions in a custom label', () => {
        vi.mocked(useLabels).mockReturnValue([[{ ID: labelID, Type: LABEL_TYPE.MESSAGE_LABEL } as Label], false]);
        renderMoveButtons(labelID);

        assertTrashArchiveSpam();
    });

    const assertTrashArchiveDelete = (labelID: string) => {
        renderMoveButtons(labelID);

        screen.getByText('Move to trash');
        screen.getByText('Move to archive');
        screen.getByText('Delete permanently');

        expect(screen.queryByText('Move to inbox')).toBeNull();
        expect(screen.queryByText('Move to inbox (not spam)')).toBeNull();
        expect(screen.queryByText('Move to spam')).toBeNull();
    };

    it('should display trash, archive and delete actions in Drafts', () => {
        assertTrashArchiveDelete(MAILBOX_LABEL_IDS.DRAFTS);
    });

    it('should display trash, archive and delete actions in All Drafts', () => {
        assertTrashArchiveDelete(MAILBOX_LABEL_IDS.ALL_DRAFTS);
    });

    it('should display trash, archive and delete actions in Sent', () => {
        assertTrashArchiveDelete(MAILBOX_LABEL_IDS.SENT);
    });

    it('should display trash, archive and delete actions in All Sent', () => {
        assertTrashArchiveDelete(MAILBOX_LABEL_IDS.ALL_SENT);
    });

    it('should display trash and archive actions in Scheduled', async () => {
        renderMoveButtons(MAILBOX_LABEL_IDS.SCHEDULED);

        // Actions displayed
        screen.getByText('Move to trash');
        screen.getByText('Move to archive');

        // Actions not displayed
        expect(screen.queryByText('Move to inbox')).toBeNull();
        expect(screen.queryByText('Move to inbox (not spam)')).toBeNull();
        expect(screen.queryByText('Delete permanently')).toBeNull();
        expect(screen.queryByText('Move to spam')).toBeNull();
    });

    it('should display trash, inbox and spam actions in Archive', async () => {
        renderMoveButtons(MAILBOX_LABEL_IDS.ARCHIVE);

        // Actions displayed
        screen.getByText('Move to trash');
        screen.getByText('Move to inbox');
        screen.getByText('Move to spam');

        // Actions not displayed
        expect(screen.queryByText('Move to archive')).toBeNull();
        expect(screen.queryByText('Move to inbox (not spam)')).toBeNull();
        expect(screen.queryByText('Delete permanently')).toBeNull();
    });

    it('should display trash, nospam and delete actions in Spam', async () => {
        renderMoveButtons(MAILBOX_LABEL_IDS.SPAM);

        // Actions displayed
        screen.getByText('Move to trash');
        screen.getByText('Move to inbox (not spam)');
        screen.getByText('Delete permanently');

        // Actions not displayed
        expect(screen.queryByText('Move to inbox')).toBeNull();
        expect(screen.queryByText('Move to archive')).toBeNull();
        expect(screen.queryByText('Move to spam')).toBeNull();
    });

    it('should display inbox, archive and delete actions in Trash', async () => {
        renderMoveButtons(MAILBOX_LABEL_IDS.TRASH);

        // Actions displayed
        screen.getByText('Move to inbox');
        screen.getByText('Move to archive');
        screen.getByText('Delete permanently');

        // Actions not displayed
        expect(screen.queryByText('Move to trash')).toBeNull();
        expect(screen.queryByText('Move to inbox (not spam)')).toBeNull();
        expect(screen.queryByText('Move to spam')).toBeNull();
    });
});
