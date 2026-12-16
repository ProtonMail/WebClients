import { useState } from 'react';

import type { Meta, StoryObj } from '@storybook/react-webpack5';

import { Button } from '@proton/atoms/Button/Button';
import { type FilePickerModalOptions, type PickedFile, useFilePickerModal } from '@proton/drive/public/filePickerModal';
import {
    type FakeVolumeConfig,
    FakeDrivePhotosClient,
    createFakeDriveVolume,
    setDriveClientsForTest,
} from '@proton/drive/public/testing/fakeDrive';
import { type Device, DeviceType, MemberRole } from '@proton/drive/sdk';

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

// What the Drive serves, set from the controls of the story whose picker opens: the Docs page renders every story at once.
const fakeDriveSettings = { thumbnails: true, computers: true, sharedWithMe: true };

// Fake Drive data for every story, defined above: no server, no account, nothing saved.
const { drive } = createFakeDriveVolume(VOLUME);
drive.iterateThumbnails = async function* (uids: string[]) {
    for (const nodeUid of uids) {
        const node = await drive.getNode(nodeUid);
        yield fakeDriveSettings.thumbnails && node.mediaType?.startsWith('image/')
            ? { nodeUid, ok: true as const, thumbnail: await drawThumbnail(nodeUid) }
            : { nodeUid, ok: false as const, error: 'No thumbnail' };
    }
};
drive.iterateDevices = async function* () {
    yield* fakeDriveSettings.computers
        ? [createDevice('MacBook Pro', 'documents'), createDevice('Office PC', 'photos')]
        : [];
};
// The fake volume has no other users: what they shared lives in a folder of My files, which My files hides and
// Shared with me lists, as nodes the user is a viewer of.
const iterateFolderChildrenNodeUids = drive.iterateFolderChildrenNodeUids.bind(drive);
drive.iterateFolderChildrenNodeUids = async function* (...args) {
    for await (const uid of iterateFolderChildrenNodeUids(...args)) {
        if (uid !== SHARED_WITH_ME_FOLDER) {
            yield uid;
        }
    }
};
drive.iterateSharedWithMeNodeUids = async function* () {
    yield* fakeDriveSettings.sharedWithMe ? iterateFolderChildrenNodeUids(SHARED_WITH_ME_FOLDER) : [];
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

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Args = Omit<FilePickerModalOptions, 'onPick'> & {
    /** Story only: how long `onPick` runs, in milliseconds. Add shows a loader meanwhile. */
    pickDelayMs: number;
    /** Story only: `onPick` rejects, so the picker stays open and shows an error. */
    pickFails: boolean;
    /** Story only: images get a thumbnail. Without, every file shows its icon. */
    thumbnails: boolean;
    /** Story only: the Computers tab lists two computers. */
    computers: boolean;
    /** Story only: Shared with me lists a folder and files other users shared, as a viewer. */
    sharedWithMe: boolean;
};

const FilePickerStory = ({ pickDelayMs, pickFails, thumbnails, computers, sharedWithMe, ...options }: Args) => {
    const { filePickerModal, showFilePickerModal } = useFilePickerModal();
    const [picked, setPicked] = useState<PickedFile[]>([]);

    const onPick = async (files: PickedFile[], { signal }: { signal: AbortSignal }) => {
        await wait(pickDelayMs);
        if (signal.aborted) {
            return;
        }
        if (pickFails) {
            throw new Error('onPick failed, as the story asked');
        }
        setPicked(files);
    };

    return (
        <>
            <Button
                color="norm"
                onClick={() => {
                    Object.assign(fakeDriveSettings, { thumbnails, computers, sharedWithMe });
                    showFilePickerModal({ ...options, onPick });
                }}
            >
                Add files from Proton Drive
            </Button>
            {picked.length > 0 && (
                <ul className="mt-4">
                    {picked.map((file) => (
                        <li key={file.uid}>{file.name}</li>
                    ))}
                </ul>
            )}
            {filePickerModal}
        </>
    );
};

const meta: Meta<typeof FilePickerStory> = {
    title: 'Drive/FilePickerModal',
    component: FilePickerStory,
    argTypes: {
        title: { control: 'text', table: { category: 'Options' } },
        multiple: { control: 'boolean', table: { category: 'Options' } },
        maxItems: { control: { type: 'number', min: 1 }, table: { category: 'Options' } },
        accept: { control: 'object', table: { category: 'Options' } },
        pickDelayMs: { control: { type: 'range', min: 0, max: 5000, step: 250 }, table: { category: 'Story' } },
        pickFails: { control: 'boolean', table: { category: 'Story' } },
        thumbnails: { control: 'boolean', table: { category: 'Story' } },
        computers: { control: 'boolean', table: { category: 'Story' } },
        sharedWithMe: { control: 'boolean', table: { category: 'Story' } },
    },
    args: {
        multiple: true,
        pickDelayMs: 0,
        pickFails: false,
        thumbnails: true,
        computers: true,
        sharedWithMe: true,
    },
    parameters: {
        docs: {
            description: {
                component:
                    'The shared Drive file picker, `useFilePickerModal` from `@proton/drive/public/filePickerModal`, with fake Drive data: no server or account, the files and folders are defined in the story (`@proton/drive/public/testing/fakeDrive`). Each story page opens it; here, click the button. "Options" are the picker\'s own; "Story" controls how the fake Drive and `onPick` behave.',
            },
        },
    },
    // Each story's own page opens the picker. Not the Docs page, which renders every story: Storybook doesn't run
    // `play` there.
    play: async ({ canvas, userEvent }) => {
        await userEvent.click(canvas.getByRole('button', { name: 'Add files from Proton Drive' }));
    },
    tags: ['autodocs'],
};

export default meta;

type Story = StoryObj<typeof FilePickerStory>;

export const Default: Story = {};

export const SingleFile: Story = {
    args: { multiple: false },
};

export const MaxItems: Story = {
    args: { maxItems: 2 },
};

export const AcceptImagesOnly: Story = {
    args: { accept: ['image/*'] },
};

export const AcceptPdfAndImages: Story = {
    args: { accept: ['.pdf', 'image/*'] },
};

export const CustomTitle: Story = {
    args: { title: 'Attach from Proton Drive' },
};

export const SlowPick: Story = {
    args: { pickDelayMs: 3000 },
};

export const PickFails: Story = {
    args: { pickFails: true },
};

export const WithoutThumbnails: Story = {
    args: { thumbnails: false },
};
