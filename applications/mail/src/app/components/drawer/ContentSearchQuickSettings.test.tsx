import { fireEvent, render, screen } from '@testing-library/react';

import { useIndexedDBSupport } from '@proton/encrypted-search/useIndexedDBSupport';
import { isMobile } from '@proton/shared/lib/helpers/browser';
import { useFlag } from '@proton/unleash/useFlag';

import { useEncryptedSearchContext } from '../../containers/EncryptedSearchProvider';
import type { EncryptedSearchFunctionsMail } from '../../models/encryptedSearch';
import ContentSearchQuickSettings from './ContentSearchQuickSettings';

vi.mock('@proton/shared/lib/helpers/browser', async (importOriginal) => {
    const actual = await importOriginal<object>();
    return { ...actual, isMobile: vi.fn(() => false) };
});
vi.mock('@proton/unleash/useFlag', () => {
    return { useFlag: vi.fn() };
});
vi.mock('@proton/encrypted-search/useIndexedDBSupport', () => {
    return { useIndexedDBSupport: vi.fn() };
});
vi.mock('../../containers/EncryptedSearchProvider', () => {
    return { useEncryptedSearchContext: vi.fn() };
});

const toggleEncryptedSearch = vi.fn();
const pauseContentIndexing = vi.fn();

const mockContext = (
    esStatus: Partial<EncryptedSearchFunctionsMail['esStatus']>,
    { isContentSearchV2Active = true }: { isContentSearchV2Active?: boolean } = {}
) => {
    vi.mocked(useEncryptedSearchContext).mockReturnValue({
        isContentSearchV2Active,
        esStatus: {
            esEnabled: false,
            isEnablingContentSearch: false,
            isEnablingEncryptedSearch: false,
            isContentIndexingPaused: false,
            contentIndexingDone: false,
            isRefreshing: false,
            isDBLimited: false,
            lastContentTime: 0,
            ...esStatus,
        },
        esIndexingProgressState: {
            esProgress: 10,
            totalIndexingItems: 100,
            estimatedMinutes: 5,
            currentProgressValue: 10,
        },
        progressRecorderRef: { current: [10, 100] },
        toggleEncryptedSearch,
        pauseContentIndexing,
        enableContentSearch: vi.fn(),
    } as unknown as EncryptedSearchFunctionsMail);
};

const getToggle = () => {
    return screen.getByRole('checkbox', { name: /Search 2.0/ });
};

describe('ContentSearchQuickSettings', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(isMobile).mockReturnValue(false);
        vi.mocked(useFlag).mockImplementation((flag) => {
            return flag === 'MailWebSearchDialog';
        });
        vi.mocked(useIndexedDBSupport).mockReturnValue({ isSupported: true, error: null });
    });

    it('asks for confirmation when turning content search on for the first time on this device', () => {
        mockContext({});
        render(<ContentSearchQuickSettings />);

        expect(getToggle()).not.toBeChecked();
        expect(getToggle()).toBeEnabled();

        fireEvent.click(getToggle());
        expect(screen.getByRole('dialog', { name: 'Enable message content search' })).toBeInTheDocument();
        expect(toggleEncryptedSearch).not.toHaveBeenCalled();
    });

    it('shows the toggle as loading while the local database is prepared', () => {
        mockContext({ isEnablingEncryptedSearch: true });
        render(<ContentSearchQuickSettings />);

        expect(getToggle()).toBeChecked();
        expect(getToggle()).toBeDisabled();
    });

    it('shows content search as on during the download, which turning it off stops', () => {
        mockContext({ isEnablingContentSearch: true });
        render(<ContentSearchQuickSettings />);

        expect(getToggle()).toBeChecked();
        expect(getToggle()).toBeEnabled();
        expect(screen.getByText(/10 out of 100/)).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Pause' })).not.toBeInTheDocument();

        fireEvent.click(getToggle());
        expect(toggleEncryptedSearch).toHaveBeenCalled();
    });

    it('shows a download paused before as off, which turning on resumes', () => {
        mockContext({ isContentIndexingPaused: true });
        render(<ContentSearchQuickSettings />);

        expect(getToggle()).not.toBeChecked();
        expect(getToggle()).toBeEnabled();
        expect(screen.queryByRole('button', { name: 'Resume' })).not.toBeInTheDocument();

        fireEvent.click(getToggle());
        expect(toggleEncryptedSearch).toHaveBeenCalled();
    });

    it('keeps pause with content search v1, which only stops its download that way', () => {
        mockContext({ isEnablingContentSearch: true, esEnabled: true }, { isContentSearchV2Active: false });
        render(<ContentSearchQuickSettings />);

        expect(getToggle()).toBeChecked();
        expect(getToggle()).toBeDisabled();

        fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
        expect(pauseContentIndexing).toHaveBeenCalled();
    });

    it('turns content search off on this device once indexing is done', () => {
        mockContext({ contentIndexingDone: true, esEnabled: true });
        render(<ContentSearchQuickSettings />);

        expect(getToggle()).toBeChecked();
        expect(getToggle()).toBeEnabled();

        fireEvent.click(getToggle());
        expect(toggleEncryptedSearch).toHaveBeenCalled();
    });

    it('is not shown on mobile', () => {
        vi.mocked(isMobile).mockReturnValue(true);
        mockContext({});
        const { container } = render(<ContentSearchQuickSettings />);

        expect(container).toBeEmptyDOMElement();
    });

    it('is not shown without the search dialog, whose dropdown still has the setting', () => {
        vi.mocked(useFlag).mockReturnValue(false);
        mockContext({});
        const { container } = render(<ContentSearchQuickSettings />);

        expect(container).toBeEmptyDOMElement();
    });
});
