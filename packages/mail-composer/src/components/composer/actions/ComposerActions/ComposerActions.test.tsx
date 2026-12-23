import { fireEvent, screen } from '@testing-library/react';

import useActiveBreakpoint from '@proton/components/hooks/useActiveBreakpoint';
import type { MessageState } from '@proton/mail-message/store/messages/messagesTypes';
import type { Attachment } from '@proton/shared/lib/interfaces/mail/Message';

import type { PendingUpload } from '../../../../attachments/uploadTypes';
import { composerTestMessageHost } from '../../../../test-helpers/messageHost';
import { composerTestRender } from '../../../../test-helpers/render';
import ComposerActions from './ComposerActions';

vi.mock('@proton/llm/lib/hooks/useAssistant', () => ({
    __esModule: true,
    useAssistant: vi.fn(() => ({
        initAssistant: vi.fn(),
        hasCompatibleHardware: false,
        hasCompatibleBrowser: false,
        openedAssistants: [],
        downloadPaused: false,
    })),
}));
vi.mock('@proton/components/hooks/useActiveBreakpoint');
const MockComposerMoreActions = vi.hoisted(() => {
    return vi.fn<(props: Record<string, unknown>) => null>(() => {
        return null;
    });
});
vi.mock('../ComposerMoreActions', () => ({
    __esModule: true,
    default: MockComposerMoreActions,
}));

const mockViewport = (isSmallViewport: boolean) => {
    vi.mocked(useActiveBreakpoint).mockReturnValue({
        viewportWidth: { '<=small': isSmallViewport },
    } as ReturnType<typeof useActiveBreakpoint>);
};

const openDriveFilePicker = vi.fn();

const offerDrivePicker = () => {
    vi.spyOn(composerTestMessageHost, 'useDriveFilePicker').mockReturnValue({ openDriveFilePicker });
};

interface SetupOptions {
    opening?: boolean;
    isPlainText?: boolean;
    message?: MessageState;
    pendingUploads?: PendingUpload[];
    onAddAttachments?: (files: File[]) => void;
}

const renderActions = ({
    opening = false,
    isPlainText = false,
    message = { localID: 'local-id', data: {} } as MessageState,
    pendingUploads = [],
    onAddAttachments = vi.fn(),
}: SetupOptions = {}) => {
    return (
        <ComposerActions
            composerID="composer-id"
            addressesBlurRef={{ current: vi.fn() }}
            attachmentTriggerRef={{ current: vi.fn() }}
            date={new Date(0)}
            editorActionsRef={{ current: undefined }}
            editorMetadata={{ isPlainText } as any}
            loadingScheduleCount={false}
            message={message}
            pendingUploads={pendingUploads}
            onAddAttachments={onAddAttachments}
            onChange={vi.fn()}
            onSwitchToPlainText={vi.fn()}
            onChangeFlag={vi.fn()}
            onDelete={vi.fn()}
            onExpiration={vi.fn()}
            onPassword={vi.fn()}
            onScheduleSendModal={vi.fn()}
            onScheduleSend={vi.fn()}
            canScheduleSend={false}
            onSend={vi.fn()}
            opening={opening}
            isSending={false}
            syncInProgress={false}
            showAssistantButton={false}
            onToggleAssistant={vi.fn()}
            isInert={false}
            onToggleToolbar={vi.fn()}
            displayToolbar={false}
        />
    );
};

const setup = async (options: SetupOptions = {}) => {
    return composerTestRender(renderActions(options));
};

const getDriveButton = () => screen.getByRole('button', { name: 'Attach from Proton Drive' });

describe('ComposerActions Drive button', () => {
    beforeEach(() => {
        mockViewport(false);
        offerDrivePicker();
    });

    afterEach(() => {
        vi.restoreAllMocks();
        vi.clearAllMocks();
    });

    it('shows the Drive button labelled Attach from Proton Drive right after the paperclip, and clicking it opens the picker', async () => {
        await setup();

        const driveButton = getDriveButton();
        const paperclip = screen
            .getByTestId('composer:attachment-button')
            .closest('.composer-attachments-button-wrapper');
        expect(paperclip?.nextElementSibling).toBe(driveButton);

        fireEvent.click(driveButton);

        expect(openDriveFilePicker).toHaveBeenCalledTimes(1);
    });

    it('shows no Drive button without an opener', async () => {
        vi.spyOn(composerTestMessageHost, 'useDriveFilePicker').mockReturnValue({});

        await setup();

        expect(screen.queryByTestId('composer:drive-attachment-button')).not.toBeInTheDocument();
    });

    it('disables the Drive button while the composer is opening', async () => {
        await setup({ opening: true });

        expect(getDriveButton()).toBeDisabled();
    });

    it('shows the Drive button right after the paperclip on a small viewport, and clicking it opens the picker', async () => {
        mockViewport(true);

        await setup();

        const driveButton = getDriveButton();
        const paperclip = screen
            .getByTestId('composer:attachment-button')
            .closest('.composer-attachments-button-wrapper');
        expect(paperclip?.nextElementSibling).toBe(driveButton);

        fireEvent.click(driveButton);

        expect(openDriveFilePicker).toHaveBeenCalledTimes(1);
    });

    it('shows the Drive button and opens the picker in plain text', async () => {
        await setup({ isPlainText: true });

        fireEvent.click(getDriveButton());

        expect(openDriveFilePicker).toHaveBeenCalledTimes(1);
    });
});

describe('ComposerActions Drive picker hook', () => {
    const messageWithAttachments = (sizes: number[]) => {
        const Attachments = sizes.map((Size) => ({ Size }) as Attachment);
        return { localID: 'local-id', data: { Attachments } } as MessageState;
    };

    const pendingUploadOfBytes = (bytes: number) => {
        return { file: new File(['x'.repeat(bytes)], 'uploading.txt') } as PendingUpload;
    };

    const lastComposerPassedToHook = () => {
        return vi.mocked(composerTestMessageHost.useDriveFilePicker).mock.lastCall![0];
    };

    beforeEach(() => {
        mockViewport(false);
        offerDrivePicker();
    });

    afterEach(() => {
        vi.restoreAllMocks();
        vi.clearAllMocks();
    });

    it("gets the usage of the attachments plus pending uploads, read when it's called", async () => {
        const message = messageWithAttachments([10, 20]);
        const { rerender } = await setup({ message });
        const { getAttachmentsUsage } = lastComposerPassedToHook();

        await rerender(renderActions({ message, pendingUploads: [pendingUploadOfBytes(5)] }));

        expect(getAttachmentsUsage()).toEqual({ count: 3, bytes: 35 });
    });

    it('adds files through onAddAttachments', async () => {
        const onAddAttachments = vi.fn();
        await setup({ onAddAttachments });
        const files = [new File(['a'], 'a.txt')];

        lastComposerPassedToHook().addAttachments(files);

        expect(onAddAttachments).toHaveBeenCalledWith(files);
    });
});
