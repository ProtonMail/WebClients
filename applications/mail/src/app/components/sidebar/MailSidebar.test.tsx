// @vitest-environment jsdom
// jsdom kept: happy-dom returns hex colours where the test expects rgb()
import { act, fireEvent, getAllByText, getByText, queryByText, screen } from '@testing-library/react';
import { addDays, subDays } from 'date-fns';
import loudRejection from 'loud-rejection';
import type { MockedFunction } from 'vitest';

import { useRetentionPolicies } from '@proton/account/retentionPolicies/hooks';
import { getModelState } from '@proton/account/testing/getModelState';
import { useUserSettings } from '@proton/account/userSettings/hooks';
import useEventManager from '@proton/components/hooks/useEventManager';
import { IcCircleFilled } from '@proton/icons/icons/IcCircleFilled';
import { IcFolder } from '@proton/icons/icons/IcFolder';
import { IcFolders } from '@proton/icons/icons/IcFolders';
import { conversationCountsActions } from '@proton/mail/store/counts/conversationCountsSlice';
import { SessionAccessTypeFlag } from '@proton/shared/lib/authentication/sessionAccessType';
import { APPS, LABEL_TYPE, MAILBOX_LABEL_IDS } from '@proton/shared/lib/constants';
import { removeItem, setItem } from '@proton/shared/lib/helpers/storage';
import { CHECKLIST_DISPLAY_TYPE, ChecklistKey } from '@proton/shared/lib/interfaces/Checklist';
import type { Folder } from '@proton/shared/lib/interfaces/Folder';
import type { Label } from '@proton/shared/lib/interfaces/Label';
import { buildUser } from '@proton/shared/testing/buildUser';
import { useFlag } from '@proton/unleash/useFlag';
import noop from '@proton/utils/noop';
import range from '@proton/utils/range';

import type { OnboardingChecklistContext } from '../../containers/onboardingChecklist/provider/GetStartedChecklistProvider';
import * as GetStartedChecklistProviderModule from '../../containers/onboardingChecklist/provider/GetStartedChecklistProvider';
import { assertFocus, assertIconComponent } from '../../helpers/tests/assertion';
import { minimalCache } from '../../helpers/tests/cache';
import { clearAll, getDropdown } from '../../helpers/tests/helper';
import { mailTestRender } from '../../helpers/tests/render';
import { SYSTEM_FOLDER_SECTION } from '../../hooks/useMoveSystemFolders';
import { useBYOEInboxCleanupSpotlight } from '../view/NewsletterSubscription/Spotlight/useBYOEInboxCleanupSpotlight';
import MailSidebar from './MailSidebar';

vi.mock('../../../../CHANGELOG.md', () => 'ProtonMail Changelog');

// The real hook needs the Easy Switch store, which the test render doesn't provide
vi.mock('../view/NewsletterSubscription/Spotlight/useBYOEInboxCleanupSpotlight', () => ({
    useBYOEInboxCleanupSpotlight: vi.fn(),
}));
const mockedUseBYOEInboxCleanupSpotlight = vi.mocked(useBYOEInboxCleanupSpotlight);
const mockOnBYOESpotlightDisplayed = vi.fn();
const mockOnBYOESpotlightClose = vi.fn();
const mockOnBYOESpotlightOpenMailingLists = vi.fn();
const mockBYOESpotlight = (shouldShowSpotlight: boolean, isNewToMailingLists = true) => {
    mockedUseBYOEInboxCleanupSpotlight.mockReturnValue({
        shouldShowSpotlight,
        isNewToMailingLists,
        onDisplayed: mockOnBYOESpotlightDisplayed,
        onClose: mockOnBYOESpotlightClose,
        onOpenMailingLists: mockOnBYOESpotlightOpenMailingLists,
    });
};

beforeEach(() => {
    mockBYOESpotlight(false);
});

vi.mock('@proton/account/userSettings/hooks');
const mockedUserSettings = useUserSettings as MockedFunction<any>;

vi.mock('@proton/account/retentionPolicies/hooks');
const mockedUseRetentionPolicies = useRetentionPolicies as MockedFunction<any>;

vi.mock('../../containers/onboardingChecklist/provider/GetStartedChecklistProvider', async () => ({
    __esModule: true,
    ...(await vi.importActual('../../containers/onboardingChecklist/provider/GetStartedChecklistProvider')),
    useGetStartedChecklist: vi.fn(),
}));

loudRejection();

const mockUseFlag = useFlag as MockedFunction<typeof useFlag>;

const folder = { ID: 'folder1', Type: LABEL_TYPE.MESSAGE_FOLDER, Name: 'folder1' } as Folder;
const subfolder = { ID: 'folder2', Type: LABEL_TYPE.MESSAGE_FOLDER, Name: 'folder2', ParentID: folder.ID } as Folder;
const label = { ID: 'label1', Type: LABEL_TYPE.MESSAGE_LABEL, Name: 'label1', Color: '#ff0000' } as Label;
const systemFolders = [
    {
        ID: MAILBOX_LABEL_IDS.INBOX,
        Name: 'inbox',
        Path: 'inbox',
        Type: LABEL_TYPE.SYSTEM_FOLDER,
        Order: 1,
        Display: SYSTEM_FOLDER_SECTION.MAIN,
    },
    {
        ID: MAILBOX_LABEL_IDS.SCHEDULED,
        Name: 'all scheduled',
        Path: 'all scheduled',
        Type: LABEL_TYPE.SYSTEM_FOLDER,
        Order: 3,
        Display: SYSTEM_FOLDER_SECTION.MAIN,
    },
    {
        ID: MAILBOX_LABEL_IDS.DRAFTS,
        Name: 'drafts',
        Path: 'drafts',
        Type: LABEL_TYPE.SYSTEM_FOLDER,
        Order: 4,
        Display: SYSTEM_FOLDER_SECTION.MAIN,
    },
    {
        ID: MAILBOX_LABEL_IDS.SENT,
        Name: 'sent',
        Path: 'sent',
        Type: LABEL_TYPE.SYSTEM_FOLDER,
        Order: 5,
        Display: SYSTEM_FOLDER_SECTION.MAIN,
    },
    {
        ID: MAILBOX_LABEL_IDS.SOFT_DELETED,
        Name: 'deleted',
        Path: 'deleted',
        Type: LABEL_TYPE.SYSTEM_FOLDER,
        Order: 10,
        Display: SYSTEM_FOLDER_SECTION.MORE,
    },
    {
        ID: MAILBOX_LABEL_IDS.ALL_MAIL,
        Name: 'all mail',
        Path: 'all mail',
        Type: LABEL_TYPE.SYSTEM_FOLDER,
        Order: 11,
        Display: SYSTEM_FOLDER_SECTION.MAIN,
    },
] as Label[];
const inboxMessages = { LabelID: MAILBOX_LABEL_IDS.INBOX, Unread: 3, Total: 20 };
const allMailMessages = { LabelID: MAILBOX_LABEL_IDS.ALL_MAIL, Unread: 10000, Total: 10001 };
const scheduledMessages = { LabelID: MAILBOX_LABEL_IDS.SCHEDULED, Unread: 1, Total: 4 };
const folderMessages = { LabelID: folder.ID, Unread: 1, Total: 2 };
const labelMessages = { LabelID: label.ID, Unread: 2, Total: 3 };

describe('MailSidebar', () => {
    let mockedUseGetStartedChecklist: MockedFunction<typeof GetStartedChecklistProviderModule.useGetStartedChecklist>;

    beforeEach(() => {
        mockedUseGetStartedChecklist = vi.mocked(GetStartedChecklistProviderModule.useGetStartedChecklist);
        mockedUserSettings.mockReturnValue([{}]);
        mockedUseRetentionPolicies.mockReturnValue([[], false]);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    const setupTest = () => {
        // open the more section otherwise it's closed by default
        setItem('item-display-more-items', 'true');

        minimalCache();

        mockedUseGetStartedChecklist.mockReturnValue({
            displayState: CHECKLIST_DISPLAY_TYPE.FULL,
            items: new Set(),
        } as OnboardingChecklistContext);
    };

    const setup = async () => {
        minimalCache();
        mockedUseGetStartedChecklist.mockReturnValue({
            displayState: CHECKLIST_DISPLAY_TYPE.FULL,
            items: new Set(),
        } as OnboardingChecklistContext);

        const view = await mailTestRender(<MailSidebar />);

        return { ...view };
    };

    afterEach(() => {
        clearAll();
        // We need to remove the item from the localStorage otherwise it will keep the previous state
        removeItem('item-display-folders');
        removeItem('item-display-labels');
    });

    it('should redirect on inbox when click on logo', async () => {
        const { history } = await setup();
        const logo = screen.getByTestId('main-logo') as HTMLAnchorElement;
        fireEvent.click(logo);

        expect(history.length).toBe(1);
        expect(history.location.pathname).toBe('/inbox');
    });

    it('should open app dropdown', async () => {
        setupTest();
        await mailTestRender(<MailSidebar />, {
            preloadedState: {
                userAvailableApps: getModelState([
                    APPS.PROTONMAIL,
                    APPS.PROTONCALENDAR,
                    APPS.PROTONVPN_SETTINGS,
                    APPS.PROTONDRIVE,
                ]),
            },
        });

        const appsButton = screen.getByTitle('Proton applications');
        fireEvent.click(appsButton);

        const dropdown = await getDropdown();

        getAllByText(dropdown, 'Proton Mail');
        getAllByText(dropdown, 'Proton Calendar');
        getAllByText(dropdown, 'Proton Drive');
        getAllByText(dropdown, 'Proton VPN');
    });

    it('should show Deleted folder for admin user', async () => {
        mockUseFlag.mockImplementation((flag) => {
            if (flag === 'DataRetentionPolicy') {
                return true;
            }
            return false;
        });

        mockedUseRetentionPolicies.mockReturnValue([[{ id: '1', name: 'Test Policy' }], false]);

        setupTest();

        await mailTestRender(<MailSidebar />, {
            preloadedState: {
                user: getModelState(buildUser({ ID: undefined, isAdmin: true })),
                categories: getModelState(systemFolders),
            },
        });

        const deletedFolder = screen.getByTestId('navigation-link:deleted');
        expect(deletedFolder).toBeInTheDocument();
        expect(deletedFolder.textContent).toBe('Deleted');
    });

    it('should show Deleted folder for signed in as admin user', async () => {
        mockUseFlag.mockImplementation((flag) => {
            if (flag === 'DataRetentionPolicy') {
                return true;
            }
            return false;
        });

        mockedUseRetentionPolicies.mockReturnValue([[{ id: '1', name: 'Test Policy' }], false]);

        setupTest();
        await mailTestRender(<MailSidebar />, {
            preloadedState: {
                user: getModelState(
                    buildUser({ ID: undefined, isAdmin: false, accessTypeMask: SessionAccessTypeFlag.AdminAccess })
                ),
                categories: getModelState(systemFolders),
            },
        });

        const deletedFolder = screen.getByTestId('navigation-link:deleted');
        expect(deletedFolder).toBeInTheDocument();
        expect(deletedFolder.textContent).toBe('Deleted');
    });

    it('should not show Deleted folder for non-admin user', async () => {
        mockUseFlag.mockImplementation((flag) => {
            if (flag === 'DataRetentionPolicy') {
                return true;
            }
            return false;
        });

        setupTest();

        await mailTestRender(<MailSidebar />, {
            preloadedState: {
                user: getModelState(buildUser({ ID: undefined, isAdmin: false })),
                categories: getModelState(systemFolders),
            },
        });

        const deletedFolder = screen.queryByTestId('navigation-link:deleted');
        expect(deletedFolder).toBeNull();
    });

    it('should not show Deleted folder for admin user when no retention policies exist', async () => {
        mockUseFlag.mockImplementation((flag) => {
            if (flag === 'DataRetentionPolicy') {
                return true;
            }
            return false;
        });

        mockedUseRetentionPolicies.mockReturnValue([[], false]);

        setupTest();

        await mailTestRender(<MailSidebar />, {
            preloadedState: {
                user: getModelState(buildUser({ ID: undefined, isAdmin: true })),
                categories: getModelState(systemFolders),
            },
        });

        const deletedFolder = screen.queryByTestId('navigation-link:deleted');
        expect(deletedFolder).toBeNull();
    });

    it('should show folder tree', async () => {
        setupTest();

        await mailTestRender(<MailSidebar />, {
            preloadedState: {
                categories: getModelState([folder, subfolder]),
            },
        });

        const folderElement = screen.getByTestId(`navigation-link:${folder.ID}`);
        const folderIcon = folderElement.querySelector('svg:not(.navigation-icon--expand)');

        expect(folderElement.textContent).toContain(folder.Name);
        assertIconComponent(folderIcon, IcFolders);

        const subfolderElement = screen.getByTestId(`navigation-link:${subfolder.ID}`);
        const subfolderIcon = subfolderElement.querySelector('svg');

        expect(subfolderElement.textContent).toContain(subfolder.Name);
        assertIconComponent(subfolderIcon, IcFolder);

        const collapseButton = folderElement.querySelector('button');

        if (collapseButton) {
            fireEvent.click(collapseButton);
        }

        expect(screen.queryByTestId(`sidebar-item-${subfolder.ID}`)).toBeNull();
    });

    it('should show label list', async () => {
        setupTest();

        await mailTestRender(<MailSidebar />, {
            preloadedState: {
                categories: getModelState([label]),
            },
        });

        const labelElement = screen.getByTestId(`navigation-link:${label.ID}`);
        const labelIcon = labelElement.querySelector('svg');

        expect(labelElement.textContent).toContain(label.Name);
        assertIconComponent(labelIcon, IcCircleFilled);
        expect(labelIcon?.style.color).toBe('rgb(255, 0, 0)');
    });

    it('should show unread counters', async () => {
        setupTest();

        await mailTestRender(<MailSidebar />, {
            preloadedState: {
                categories: getModelState([folder, label, ...systemFolders]),
                conversationCounts: getModelState([inboxMessages, allMailMessages, folderMessages, labelMessages]),
            },
        });

        const inboxElement = screen.getByTestId(`navigation-link:inbox`);
        const allMailElement = screen.getByTestId(`navigation-link:all-mail`);
        const folderElement = screen.getByTestId(`navigation-link:${folder.ID}`);
        const labelElement = screen.getByTestId(`navigation-link:${label.ID}`);

        const inBoxLocationAside = inboxElement.querySelector('.navigation-counter-item');
        const allMailLocationAside = allMailElement.querySelector('.navigation-counter-item');
        const folderLocationAside = folderElement.querySelector('.navigation-counter-item');
        const labelLocationAside = labelElement.querySelector('.navigation-counter-item');

        expect(inBoxLocationAside?.innerHTML).toBe(`${inboxMessages.Unread}`);
        expect(allMailLocationAside?.innerHTML).toBe('9999+');
        expect(folderLocationAside?.innerHTML).toBe(`${folderMessages.Unread}`);
        expect(labelLocationAside?.innerHTML).toBe(`${labelMessages.Unread}`);
    });

    it('should navigate to the label on click', async () => {
        setupTest();

        const { history } = await mailTestRender(<MailSidebar />, {
            preloadedState: {
                categories: getModelState([folder]),
            },
        });

        const folderElement = screen.getByTestId(`navigation-link:${folder.ID}`);

        expect(history.location.pathname).toBe('/inbox');

        fireEvent.click(folderElement);

        expect(history.location.pathname).toBe(`/${folder.ID}`);
    });

    it('should navigate to the inbox folder and set it as active', async () => {
        setupTest();

        const { history } = await mailTestRender(<MailSidebar />, {
            preloadedState: {
                categories: getModelState([...systemFolders]),
            },
        });

        const folderElement = screen.getByTestId(`navigation-link:drafts`);
        const inboxFolderElement = screen.getByTestId(`navigation-link:inbox`);

        expect(history.location.pathname).toBe('/inbox');

        fireEvent.click(folderElement);

        expect(history.location.pathname).toBe(`/drafts`);

        fireEvent.click(inboxFolderElement);

        expect(inboxFolderElement).toHaveClass('navigation-link active');

        expect(history.location.pathname).toBe('/inbox');
    });

    it('should call event manager on click if already on label', async () => {
        setupTest();

        const { history } = await mailTestRender(<MailSidebar />, {
            preloadedState: {
                categories: getModelState([folder]),
            },
        });

        const folderElement = screen.getByTestId(`navigation-link:${folder.ID}`);

        // Click on the label to be redirected in it
        fireEvent.click(folderElement);

        // Check if we are in the label
        expect(history.location.pathname).toBe(`/${folder.ID}`);

        // Click again on the label to trigger the event manager
        fireEvent.click(folderElement);

        expect(useEventManager.call).toHaveBeenCalled();
    });

    it('should be updated when counters are updated', async () => {
        setupTest();

        const { store } = await mailTestRender(<MailSidebar />, {
            preloadedState: {
                categories: getModelState(systemFolders),
                conversationCounts: getModelState([inboxMessages]),
            },
        });

        const inboxElement = screen.getByTestId('navigation-link:inbox');

        const inBoxLocationAside = inboxElement.querySelector('.navigation-counter-item');
        expect(inBoxLocationAside?.innerHTML).toBe(`${inboxMessages.Unread}`);

        const inboxMessagesUpdated = { LabelID: '0', Unread: 7, Total: 21 };

        act(() => {
            store.dispatch(conversationCountsActions.set([inboxMessagesUpdated]));
        });

        expect(inBoxLocationAside?.innerHTML).toBe(`${inboxMessagesUpdated.Unread}`);
    });

    it('should not show scheduled sidebar item when feature flag is disabled', async () => {
        setupTest();

        await mailTestRender(<MailSidebar />, {
            preloadedState: {
                categories: getModelState(systemFolders),
                conversationCounts: getModelState([scheduledMessages]),
            },
        });

        expect(screen.queryByTestId(`Scheduled`)).toBeNull();
    });

    it('should show scheduled sidebar item if scheduled messages', async () => {
        setupTest();

        await mailTestRender(<MailSidebar />, {
            preloadedState: {
                categories: getModelState(systemFolders),
                conversationCounts: getModelState([scheduledMessages]),
            },
        });

        const scheduledLocationAside = screen.getByTestId(`navigation-link:unread-count`);

        // We have two navigation counters for scheduled messages, one to display the number of scheduled messages and one for unread scheduled messages
        expect(scheduledLocationAside.innerHTML).toBe(`${scheduledMessages.Total}`);
    });

    it('should not show scheduled sidebar item without scheduled messages', async () => {
        setupTest();

        await mailTestRender(<MailSidebar />);
        expect(screen.queryByTestId(`Scheduled`)).toBeNull();
    });

    describe('Sidebar hotkeys', () => {
        it('should navigate with the arrow keys', async () => {
            setupTest();

            const { container } = await mailTestRender(<MailSidebar />, {
                preloadedState: {
                    categories: getModelState([label, folder, ...systemFolders]),
                },
            });

            const sidebar = container.querySelector('nav > div') as HTMLDivElement;
            const More = screen.getByTitle('Less'); // When opened, it becomes "LESS"
            const Folders = screen.getByTitle('Folders');
            const Labels = screen.getByTitle('Labels');

            const Inbox = screen.getByTestId('navigation-link:inbox');
            const Drafts = screen.getByTestId('navigation-link:drafts');
            const Folder = screen.getByTestId(`navigation-link:${folder.ID}`);
            const Label = screen.getByTestId(`navigation-link:${label.ID}`);

            const down = () => fireEvent.keyDown(sidebar, { key: 'ArrowDown' });
            const up = () => fireEvent.keyDown(sidebar, { key: 'ArrowUp' });
            const ctrlDown = () => fireEvent.keyDown(sidebar, { key: 'ArrowDown', ctrlKey: true });
            const ctrlUp = () => fireEvent.keyDown(sidebar, { key: 'ArrowUp', ctrlKey: true });

            down();
            assertFocus(Inbox);
            down();
            assertFocus(Drafts);
            range(0, 3).forEach(down);
            assertFocus(More);
            down();
            down();
            assertFocus(Folders);
            down();
            assertFocus(Folder);
            down();
            assertFocus(Labels);
            down();
            assertFocus(Label);

            up();
            assertFocus(Labels);
            up();
            assertFocus(Folder);
            up();
            assertFocus(Folders);
            range(0, 10).forEach(up);
            assertFocus(Inbox);

            ctrlDown();
            assertFocus(Label);
            ctrlUp();
            assertFocus(Inbox);
        });

        it('should navigate to list with right key', async () => {
            setupTest();

            const TestComponent = () => {
                return (
                    <>
                        <MailSidebar />
                        <div data-shortcut-target="item-container" tabIndex={-1}>
                            test
                        </div>
                    </>
                );
            };

            const { container } = await mailTestRender(<TestComponent />, {
                preloadedState: {
                    categories: getModelState([label, folder]),
                },
            });

            const sidebar = container.querySelector('nav > div') as HTMLDivElement;

            fireEvent.keyDown(sidebar, { key: 'ArrowRight' });

            const target = document.querySelector('[data-shortcut-target="item-container"]');

            assertFocus(target);
        });
    });

    describe('Mailing lists spotlight after a BYOE import', () => {
        const getMailingListsItem = () => {
            return screen.getByTestId('navigation-link:views/newsletters');
        };

        it('shows someone new to Mailing lists the spotlight copy and a New badge while the spotlight shows', async () => {
            mockBYOESpotlight(true);
            await setup();

            screen.getByText('Meet Mailing lists');
            screen.getByText(
                'Your Gmail newsletters are now grouped by sender, away from your personal mail. Read, keep or stop them in one place.'
            );
            screen.getByRole('button', { name: 'Open Mailing lists' });
            screen.getByTestId('spotlight-inner-close-button');
            expect(getByText(getMailingListsItem(), 'New')).toBeInTheDocument();
        });

        it('tells someone who has opened Mailing lists before about their Gmail newsletters, with no New badge', async () => {
            mockBYOESpotlight(true, false);
            await setup();

            screen.getByText('Your Gmail newsletters are here');
            screen.getByText(
                "We've added the newsletters from your Gmail import to Mailing lists, grouped by sender. Read, keep or stop them in one place."
            );
            screen.getByRole('button', { name: 'Open Mailing lists' });
            expect(screen.queryByText('Meet Mailing lists')).toBeNull();
            expect(queryByText(getMailingListsItem(), 'New')).toBeNull();
        });

        it('says Mailing lists even when the item is called Newsletters', async () => {
            const previousUseFlag = mockUseFlag.getMockImplementation();
            mockUseFlag.mockImplementation((flag) => {
                return flag === 'CategoryViewDisabled';
            });
            mockBYOESpotlight(true);

            try {
                await setup();

                expect(getMailingListsItem()).toHaveTextContent('Newsletters');
                screen.getByText('Meet Mailing lists');
                screen.getByRole('button', { name: 'Open Mailing lists' });
            } finally {
                if (previousUseFlag) {
                    mockUseFlag.mockImplementation(previousUseFlag);
                } else {
                    mockUseFlag.mockReset();
                }
            }
        });

        it('Open Mailing lists opens Mailing lists and tells the BYOE hook, which closes the spotlight', async () => {
            mockBYOESpotlight(true);
            const { history } = await setup();

            fireEvent.click(screen.getByRole('button', { name: 'Open Mailing lists' }));

            expect(history.location.pathname).toBe('/views/newsletters');
            expect(mockOnBYOESpotlightOpenMailingLists).toHaveBeenCalledTimes(1);
        });

        it('clicking the item tells the BYOE hook Mailing lists was opened, which closes the spotlight', async () => {
            mockBYOESpotlight(true);
            await setup();

            fireEvent.click(getMailingListsItem());

            expect(mockOnBYOESpotlightOpenMailingLists).toHaveBeenCalledTimes(1);
        });

        it('showing the spotlight tells the BYOE hook it was displayed', async () => {
            mockBYOESpotlight(true);
            await setup();

            expect(mockOnBYOESpotlightDisplayed).toHaveBeenCalledTimes(1);
        });

        it('the close button closes the BYOE spotlight', async () => {
            mockBYOESpotlight(true);
            await setup();

            fireEvent.click(screen.getByTestId('spotlight-inner-close-button'));

            expect(mockOnBYOESpotlightClose).toHaveBeenCalledTimes(1);
        });

        it("no badge when the spotlight isn't showing", async () => {
            await setup();

            expect(queryByText(getMailingListsItem(), 'New')).toBeNull();
        });

        it("clicking the item doesn't dismiss a spotlight that isn't showing yet", async () => {
            await setup();

            fireEvent.click(getMailingListsItem());

            expect(mockOnBYOESpotlightClose).not.toHaveBeenCalled();
            expect(mockOnBYOESpotlightOpenMailingLists).not.toHaveBeenCalled();
        });
    });
});

describe('Sidebar checklist display', () => {
    let mockedUseGetStartedChecklist: MockedFunction<typeof GetStartedChecklistProviderModule.useGetStartedChecklist>;

    beforeEach(() => {
        minimalCache();
        mockedUseGetStartedChecklist = vi.mocked(GetStartedChecklistProviderModule.useGetStartedChecklist);
        mockedUserSettings.mockReturnValue([{ Checklists: ['get-started-checklist'] }]);
        mockedUseRetentionPolicies.mockReturnValue([[], false]);
    });

    it('Should display the checklist if state is reduced', async () => {
        mockedUseGetStartedChecklist.mockReturnValue({
            createdAt: new Date(),
            expiresAt: addDays(new Date(), 10),
            canDisplayChecklist: true,
            displayState: CHECKLIST_DISPLAY_TYPE.REDUCED,
            items: new Set(),
            itemsToComplete: [
                ChecklistKey.AccountLogin,
                ChecklistKey.Import,
                ChecklistKey.ProtectInbox,
                ChecklistKey.MobileApp,
            ],
        } as OnboardingChecklistContext);

        await mailTestRender(<MailSidebar />);
        screen.getByTestId('onboarding-checklist');
    });

    it('Should not display the checklist if state is full', async () => {
        mockedUseGetStartedChecklist.mockReturnValue({
            displayState: CHECKLIST_DISPLAY_TYPE.FULL,
            items: new Set(),
            expiresAt: addDays(new Date(), 10),
            canDisplayChecklist: true,
            itemsToComplete: [
                ChecklistKey.AccountLogin,
                ChecklistKey.Import,
                ChecklistKey.ProtectInbox,
                ChecklistKey.MobileApp,
            ],
        } as OnboardingChecklistContext);

        await mailTestRender(<MailSidebar />);
        const checklistWrapper = screen.queryByTestId('onboarding-checklist');

        expect(checklistWrapper).toBeNull();
    });

    it('Should not display the checklist if state is hidden', async () => {
        mockedUseGetStartedChecklist.mockReturnValue({
            displayState: CHECKLIST_DISPLAY_TYPE.HIDDEN,
            items: new Set(),
            expiresAt: addDays(new Date(), 10),
            canDisplayChecklist: true,
            itemsToComplete: [
                ChecklistKey.AccountLogin,
                ChecklistKey.Import,
                ChecklistKey.ProtectInbox,
                ChecklistKey.MobileApp,
            ],
        } as OnboardingChecklistContext);

        await mailTestRender(<MailSidebar />);
        const checklistWrapper = screen.queryByTestId('onboarding-checklist');

        expect(checklistWrapper).toBeNull();
    });

    it('Should hide the checklist when pressing the cross button in the sidebar', async () => {
        vi.useFakeTimers().setSystemTime(new Date('2024-12-01'));

        const mockedChangeDisplay = vi.fn();
        const nowDate = new Date();

        mockedUseGetStartedChecklist.mockReturnValue({
            displayState: CHECKLIST_DISPLAY_TYPE.REDUCED,
            items: new Set(),
            changeChecklistDisplay: mockedChangeDisplay,
            createdAt: subDays(nowDate, 19),
            // List should be expired
            expiresAt: subDays(nowDate, 1),
            canDisplayChecklist: true,
            isChecklistFinished: false,
            isUserPaid: false,
            loading: false,
            markItemsAsDone: vi.fn(),
            userWasRewarded: false,
            daysBeforeExpire: 0,
            hasExpired: true,
            itemsToComplete: [
                ChecklistKey.AccountLogin,
                ChecklistKey.Import,
                ChecklistKey.ProtectInbox,
                ChecklistKey.MobileApp,
            ],
            setByoeFlowInProgress: noop,
            byoeFlowInProgress: false,
            checklistType: undefined,
        } as OnboardingChecklistContext);

        await mailTestRender(<MailSidebar />);

        const closeButton = screen.getByTestId('onboarding-checklist-header-hide-button');
        fireEvent.click(closeButton);
        expect(mockedChangeDisplay).toHaveBeenCalledWith(CHECKLIST_DISPLAY_TYPE.HIDDEN);

        vi.clearAllTimers();
    });
});
