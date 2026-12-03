import { c } from 'ttag';

import type { MeetChatMessage } from '@proton/meet/types/types';

import { MessageSegments } from '../MessageSegments/MessageSegments';

interface Props {
    message: MeetChatMessage;
}

export const ChatMessageSnackbarBody = ({ message }: Props) => (
    <>
        <MessageSegments message={message.message} />
        {message.attachment && (
            <>
                {message.message && ' '}
                {c('Info').t`Sent a file`}
            </>
        )}
    </>
);
