import { useContext } from 'react';

import { ApiContext } from '@proton/app-context/apiContext';

import { GuestDriveApiContext } from '../../contexts/GuestDriveApiContext';
import { useInitDrive } from '../../hooks/useInitDrive';
import { useTrashExpiredChatAttachments } from '../../hooks/useTrashExpiredChatAttachments';

const DriveInitializer = () => {
    useInitDrive();
    useTrashExpiredChatAttachments();

    return null;
};

export const InitDrive = () => {
    const guestDriveApi = useContext(GuestDriveApiContext);

    if (!guestDriveApi) {
        return <DriveInitializer />;
    }

    return (
        <ApiContext.Provider value={guestDriveApi}>
            <DriveInitializer />
        </ApiContext.Provider>
    );
};
