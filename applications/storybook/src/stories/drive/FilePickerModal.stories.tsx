import { type ReactElement, useState } from 'react';

import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { Button } from '@proton/atoms/Button/Button';
import { useCopyItemsModal } from '@proton/drive/public/copyItemsModal';
import {
    type FilePickerModalOptions,
    type PickedFile,
    useDrivePickerModal,
} from '@proton/drive/public/drivePickerModal';
import { useMoveItemsModal } from '@proton/drive/public/moveItemsModal';
import {
    type FakeVolumeConfig,
    FakeDrivePhotosClient,
    MoveCopyPickerProvider,
    createFakeDriveVolume,
    setDriveClientsForTest,
} from '@proton/drive/public/testing/fakeDrive';
import { type Device, DeviceType, MemberRole, NodeType } from '@proton/drive/sdk';

const image = (name: string) => ({ name, mime: 'image/jpeg', content: { type: 'size' as const, size: '2MB' } });
const pdf = (name: string) => ({ name, mime: 'application/pdf', content: { type: 'size' as const, size: '120KB' } });

const VOLUME: FakeVolumeConfig = {
    documents: {
        name: 'Documents',
        children: {
            invoices: {
                name: 'Invoices',
                children: { january: pdf('Invoice January.pdf'), february: pdf('Invoice February.pdf') },
            },
            contract: pdf('Contract.pdf'),
            notes: { name: 'Meeting notes', mime: 'application/vnd.proton.doc' },
        },
    },
    photos: {
        name: 'Photos',
        children: Object.fromEntries(
            Array.from({ length: 30 }, (_, index) => [`photo${index}`, image(`Holidays ${index + 1}.jpg`)])
        ),
    },
    empty: { name: 'Empty folder', children: {} },
    report: pdf('Annual report.pdf'),
    budget: { name: 'Budget', mime: 'application/vnd.proton.sheet' },
    readme: { name: 'README.txt', mime: 'text/plain', content: { type: 'text', value: 'Hello' } },
    cover: image('Cover.jpg'),
    // What other users shared with me: hidden from My files, listed by Shared with me (see below).
    sharedWithMe: {
        name: 'Shared with me',
        children: {
            team: {
                name: 'Team folder',
                children: { roadmap: pdf('Roadmap.pdf'), offsite: image('Team offsite.jpg') },
            },
            brief: pdf('Project brief.pdf'),
            logo: image('Logo.jpg'),
            plan: { name: 'Launch plan', mime: 'application/vnd.proton.doc' },
        },
    },
};

const SHARED_WITH_ME_FOLDER = 'volume~sharedWithMe';

/** A JPEG thumbnail drawn for `seed`: a diagonal gradient, its hue taken from the seed, so each image looks different. */
const drawThumbnail = async (seed: string) => {
    const hue = [...seed].reduce((sum, char) => sum + char.charCodeAt(0) * 37, 0) % 360;
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const context = canvas.getContext('2d');
    if (!context) {
        throw new Error('No 2D canvas');
    }
    const gradient = context.createLinearGradient(0, 0, 256, 256);
    gradient.addColorStop(0, `hsl(${hue} 70% 65%)`);
    gradient.addColorStop(1, `hsl(${(hue + 60) % 360} 70% 35%)`);
    context.fillStyle = gradient;
    context.fillRect(0, 0, 256, 256);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg'));
    if (!blob) {
        throw new Error('Could not draw the thumbnail');
    }
    return new Uint8Array(await blob.arrayBuffer());
};

/**
 * A computer, as the SDK lists it. Its root folder is one of My files' folders (`volume~<key>`): the fake volume has no
 * folders of its own for computers.
 */
const createDevice = (name: string, rootFolderKey: string): Device => ({
    uid: `device-${name}`,
    type: DeviceType.MacOS,
    name: { ok: true, value: name },
    rootFolderUid: `volume~${rootFolderKey}`,
    creationTime: new Date('2026-01-01T00:00:00Z'),
    shareId: `device-share-${name}`,
});

// Fake Drive data, defined above: no server, no account, nothing saved.
const { drive } = createFakeDriveVolume(VOLUME);
drive.iterateThumbnails = async function* (uids: string[]) {
    for (const nodeUid of uids) {
        const node = await drive.getNode(nodeUid);
        yield node.mediaType?.startsWith('image/')
            ? { nodeUid, ok: true as const, thumbnail: await drawThumbnail(nodeUid) }
            : { nodeUid, ok: false as const, error: 'No thumbnail' };
    }
};
drive.iterateDevices = async function* () {
    yield* [createDevice('MacBook Pro', 'documents'), createDevice('Office PC', 'photos')];
};
// Predates the volume's `sharedWithMe`, which a new story should use: here what others shared lives in a folder of
// My files, which My files hides and Shared with me lists, as nodes the user is a viewer of.
const iterateFolderChildrenNodeUids = drive.iterateFolderChildrenNodeUids.bind(drive);
drive.iterateFolderChildrenNodeUids = async function* (...args) {
    for await (const uid of iterateFolderChildrenNodeUids(...args)) {
        if (uid !== SHARED_WITH_ME_FOLDER) {
            yield uid;
        }
    }
};
drive.iterateSharedWithMeNodeUids = async function* () {
    yield* iterateFolderChildrenNodeUids(SHARED_WITH_ME_FOLDER);
};
const iterateNodes = drive.iterateNodes.bind(drive);
drive.iterateNodes = async function* (...args) {
    for await (const node of iterateNodes(...args)) {
        yield 'parentUid' in node && node.parentUid === SHARED_WITH_ME_FOLDER
            ? ({
                  ...node,
                  membership: { role: MemberRole.Viewer, inviteTime: new Date('2026-01-01T00:00:00Z') },
              } as typeof node)
            : node;
    }
};
setDriveClientsForTest({ drive, photos: new FakeDrivePhotosClient() });

const DEFAULT_TITLE = 'Add files from Proton Drive';

const FilePickerStory = (options: FilePickerModalOptions) => {
    const { drivePickerModal, showDrivePickerModal } = useDrivePickerModal();
    const [picked, setPicked] = useState<PickedFile[]>([]);

    return (
        <>
            <Button
                color="norm"
                onClick={() =>
                    showDrivePickerModal({
                        ...options,
                        drive,
                        mode: 'file',
                        onPick: (files, pickOptions) => {
                            setPicked(files);
                            return options.onPick(files, pickOptions);
                        },
                    })
                }
            >
                {DEFAULT_TITLE}
            </Button>
            {picked.length > 0 && (
                <ul className="mt-4">
                    {picked.map((file) => (
                        <li key={file.uid}>{file.name}</li>
                    ))}
                </ul>
            )}
            {drivePickerModal}
        </>
    );
};

/** The code a host app writes for the current controls: the hook, not the story component. */
const getHookSource = ({ title, multiple, maxItems, accept }: Partial<FilePickerModalOptions>) => {
    const options = [
        'drive,',
        "mode: 'file',",
        title && title !== DEFAULT_TITLE && `title: ${JSON.stringify(title)},`,
        multiple === false && 'multiple: false,',
        maxItems !== undefined && `maxItems: ${maxItems},`,
        accept?.length && `accept: ${JSON.stringify(accept).replaceAll('"', "'")},`,
        'onPick: async (files, { signal }) => {',
        '    await attach(files, { signal });',
        '},',
    ]
        .filter(Boolean)
        .map((line) => `    ${line}`)
        .join('\n');
    return `import { useDrivePickerModal } from '@proton/drive/public/drivePickerModal';

const { drivePickerModal, showDrivePickerModal } = useDrivePickerModal();

showDrivePickerModal({
${options}
});

return <>{drivePickerModal}</>;`;
};

const meta: Meta<typeof FilePickerStory> = {
    title: 'Drive/DrivePickerModal',
    component: FilePickerStory,
    argTypes: {
        title: {
            control: 'text',
            description: 'Modal title.',
            table: { defaultValue: { summary: DEFAULT_TITLE } },
        },
        multiple: {
            control: 'boolean',
            description: 'Allow picking several files. `false` replaces the selection on each pick.',
            table: { defaultValue: { summary: 'true' } },
        },
        maxItems: {
            control: { type: 'number', min: 1 },
            description: 'The most files the user can pick, when `multiple` is on. The footer shows "Up to N".',
            table: { defaultValue: { summary: 'none' } },
        },
        accept: {
            control: 'object',
            description:
                'Like the `accept` attribute of a file input: `.pdf`, `application/pdf`, `image/*`. Other files stay listed, dimmed, with "Not supported". All files are accepted when empty.',
            table: { defaultValue: { summary: '[]' } },
        },
        onPick: {
            action: 'onPick',
            description:
                '`(files, { signal }) => void | Promise<void>`. Required. Gets the picked files on Add. While a returned promise runs, Add shows a loader; the picker closes once it resolves, stays open with an error if it rejects. `signal` aborts if the user closes the picker meanwhile.',
        },
    },
    // The picker's defaults, so the controls show them. `onPick` calls are logged in the Actions panel.
    args: {
        title: DEFAULT_TITLE,
        multiple: true,
        accept: [],
    },
    parameters: {
        docs: {
            description: {
                component:
                    'The shared Drive file picker, `useDrivePickerModal` from `@proton/drive/public/drivePickerModal`, with fake Drive data: no server or account, the files and folders are defined in the story (`@proton/drive/public/testing/fakeDrive`). Click the button to open it, and change its options with the controls.',
            },
            source: {
                language: 'tsx',
                transform: (_code: string, { args }: { args: Partial<FilePickerModalOptions> }) => getHookSource(args),
            },
        },
    },
    tags: ['autodocs'],
};

export default meta;

type Story = StoryObj<typeof FilePickerStory>;

export const Default: Story = {};

const DestinationStory = () => {
    const { drivePickerModal, showDrivePickerModal } = useDrivePickerModal();
    const [destination, setDestination] = useState<string>();
    return (
        <>
            <Button
                color="norm"
                onClick={() =>
                    showDrivePickerModal({ drive, mode: 'folder', onPick: ({ name }) => setDestination(name) })
                }
            >
                Save to folder
            </Button>
            {destination && <p>Selected folder: {destination}</p>}
            {drivePickerModal}
        </>
    );
};

export const Destination: Story = {
    render: () => <DestinationStory />,
    parameters: {
        controls: { disable: true },
        docs: {
            source: {
                transform: () =>
                    "showDrivePickerModal({ drive, mode: 'folder', onPick: ({ uid, name }) => save(uid, name) });",
            },
        },
    },
};

/** Folder mode, as Move uses it: `useMoveItemsModal` from `@proton/drive/public/moveItemsModal`. */
const MoveStory = ({ nodeUids }: { nodeUids: string[] }) => {
    const { moveItemsModal, showMoveItemsModal } = useMoveItemsModal();
    return (
        <>
            <Button color="norm" onClick={() => showMoveItemsModal({ drive, nodeUids })}>
                Move to folder
            </Button>
            {moveItemsModal}
        </>
    );
};

/** Folder mode, as Copy uses it: `useCopyItemsModal` from `@proton/drive/public/copyItemsModal`. */
const CopyStory = ({ items }: { items: { uid: string; name: string; type: NodeType }[] }) => {
    const { copyModal, showCopyItemsModal } = useCopyItemsModal();
    return (
        <>
            <Button color="norm" onClick={() => showCopyItemsModal({ drive, itemsToCopy: items })}>
                Copy to folder
            </Button>
            {copyModal}
        </>
    );
};

const folderModeStory = (button: string, render: () => ReactElement, description: string): Story => ({
    render: () => <MoveCopyPickerProvider>{render()}</MoveCopyPickerProvider>,
    play: async ({ canvas, userEvent }) => {
        await userEvent.click(canvas.getByRole('button', { name: button }));
    },
    parameters: { controls: { disable: true }, docs: { description: { story: description } } },
});

export const FolderModeMove = folderModeStory(
    'Move to folder',
    () => <MoveStory nodeUids={['volume~documents.contract']} />,
    'Moves Contract.pdf: opens in Documents, its folder, which "Move here" refuses ("Already in this folder"). A move stays in the items\' location, so there are no location tabs. New folder creates a folder and opens it. The move really happens in the fake Drive until the page reloads.'
);

export const FolderModeMoveFromSeveralFolders = folderModeStory(
    'Move to folder',
    () => <MoveStory nodeUids={['volume~report', 'volume~documents.invoices']} />,
    "Moves items from two folders, as from search results: opens at the root of My files. Documents no longer lists Invoices: a folder can't go into itself."
);

export const FolderModeCopy = folderModeStory(
    'Copy to folder',
    () => <CopyStory items={[{ uid: 'volume~documents.contract', name: 'Contract.pdf', type: NodeType.File }]} />,
    'Copies Contract.pdf: opens in Documents, where "Copy here" makes "Contract (1).pdf". A copy can go to any folder the user can write to, so every location is offered; in Shared with me, Team folder is view only, and "Copy here" refuses it. The copy really happens in the fake Drive until the page reloads.'
);
