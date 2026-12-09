import { useEffect, useState } from 'react';

import type { ProtonDriveClient } from '@protontech/drive-sdk';
import { screen } from '@testing-library/react';

import { FakeDriveClient, createMockNodeEntity } from '../..';
import { getDrive, useDrive } from '../../../../sdk';
import { getBusDriver } from '../../../busDriver';
import { renderWithDrive } from './renderWithDrive';

const NODE_UID = 'volume~node';

const useNodeName = (loadNodeName: () => Promise<string>) => {
    const [name, setName] = useState('');
    useEffect(() => {
        loadNodeName()
            .then(setName)
            .catch((error: unknown) => setName(`error: ${error}`));
    }, [loadNodeName]);
    return name;
};

const nameOf = async (drive: ProtonDriveClient) => {
    const node = await drive.getNode(NODE_UID);
    return node.name.ok ? node.name.value : '';
};

function NodeNameFromHook() {
    const { drive } = useDrive();
    const [loadNodeName] = useState(() => () => nameOf(drive));
    return <span>{useNodeName(loadNodeName)}</span>;
}

function NodeNameFromGetter() {
    const [loadNodeName] = useState(() => () => nameOf(getDrive()));
    return <span>{useNodeName(loadNodeName)}</span>;
}

const createDriveWithNode = () => {
    const drive = new FakeDriveClient();
    drive.getNode = async (nodeUid) =>
        createMockNodeEntity({ uid: String(nodeUid), name: { ok: true, value: 'report.pdf' } });
    return drive;
};

describe('renderWithDrive', () => {
    it('serves the injected client to components that use useDrive', async () => {
        renderWithDrive(<NodeNameFromHook />, { drive: createDriveWithNode() });

        expect(await screen.findByText('report.pdf')).toBeInTheDocument();
    });

    it('serves the injected client to code that uses getDrive', async () => {
        const drive = createDriveWithNode();

        renderWithDrive(<NodeNameFromGetter />, { drive });

        expect(await screen.findByText('report.pdf')).toBeInTheDocument();
        expect(getDrive()).toBe(drive);
    });

    it('fails loudly when a client method is not stubbed', async () => {
        renderWithDrive(<NodeNameFromGetter />);

        // The SDK retries a failed request once after 1 second before giving up.
        expect(
            await screen.findByText(/httpClient\.fetchJson was reached in a test/, undefined, { timeout: 3000 })
        ).toBeInTheDocument();
    });

    it('gives each render a fresh BusDriver', () => {
        const previous = getBusDriver();

        renderWithDrive(<span />);

        expect(getBusDriver()).not.toBe(previous);
    });
});
