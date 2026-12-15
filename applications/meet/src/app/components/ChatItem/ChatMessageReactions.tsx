import { useLocalParticipant } from '@livekit/components-react';
import { c, msgid } from 'ttag';

import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import { useMeetSelector } from '@proton/meet/store/hooks';
import { selectChatMessageReactions } from '@proton/meet/store/slices/chatAndReactionsSlice';
import { selectParticipantDecryptedNameMap } from '@proton/meet/store/slices/participants/participantsSlice';
import { LUMO_SHORT_APP_NAME } from '@proton/shared/lib/constants';
import { useFlag } from '@proton/unleash/useFlag';
import clsx from '@proton/utils/clsx';

import { usePictureInPictureDocument } from '../../contexts/PictureInPictureDocumentContext';
import { getLumoEmojiName, parseLumoEmojiToken } from '../../utils/lumoEmojis/lumoEmojis';
import { LumoEmoji } from '../LumoEmoji/LumoEmoji';

import './ChatMessageReactions.scss';

const MAX_TOOLTIP_PARTICIPANTS = 50;

interface ChatMessageReactionsProps {
    messageId: string;
    messageAriaDescriptionId?: string;
    onReact: (emoji: string) => void;
}

export const ChatMessageReactions = ({ messageId, messageAriaDescriptionId, onReact }: ChatMessageReactionsProps) => {
    const reactions = useMeetSelector((state) => selectChatMessageReactions(state, messageId));
    const participantDecryptedNameMap = useMeetSelector(selectParticipantDecryptedNameMap);
    const { localParticipant } = useLocalParticipant();
    const isLumoEmojiReactionsEnabled = useFlag('MeetLumoEmojiQuickReactions');
    const pictureInPictureDocument = usePictureInPictureDocument();

    const entries = Object.entries(reactions);

    if (entries.length === 0) {
        return null;
    }

    return (
        <ul
            className="chat-message-reactions unstyled m-0 p-0 flex flex-wrap gap-1 mt-1"
            aria-label={c('Info').t`Reactions`}
        >
            {entries.map(([reaction, identities]) => {
                const lumoEmojiId = parseLumoEmojiToken(reaction);
                const emoji = lumoEmojiId ? getLumoEmojiName(lumoEmojiId) : reaction;
                const hasReacted = identities.includes(localParticipant.identity);
                // With Lumo reactions off, a received Lumo chip can still be removed (to keep toggles in sync) but not joined
                const canToggle = hasReacted || !lumoEmojiId || isLumoEmojiReactionsEnabled;
                const displayedParticipants = identities.slice(0, MAX_TOOLTIP_PARTICIPANTS);
                const hasMore = identities.length > MAX_TOOLTIP_PARTICIPANTS;

                const reactorNames = (
                    <span key="reactor-names">
                        {displayedParticipants.map((identity, index) => (
                            <span key={identity}>
                                {index > 0 && ', '}
                                <strong>
                                    <bdi>{participantDecryptedNameMap[identity] ?? identity}</bdi>
                                </strong>
                            </span>
                        ))}
                    </span>
                );

                // translator: {names} is a comma-separated list of bold participant display names, {emoji} is the reaction emoji character (e.g. 👍) or the name of a Lumo emoji (e.g. Cash)
                const tooltipContent = hasMore
                    ? c('Info').jt`${reactorNames} and others reacted with ${emoji}`
                    : c('Info').jt`${reactorNames} reacted with ${emoji}`;

                return (
                    <li key={reaction} className="flex">
                        <Tooltip
                            title={
                                canToggle ? (
                                    tooltipContent
                                ) : (
                                    <>
                                        {tooltipContent}
                                        <br />
                                        {
                                            // translator: {LUMO_SHORT_APP_NAME} is the app name, Lumo
                                            c('Info')
                                                .t`${LUMO_SHORT_APP_NAME} emoji reactions are not available to you yet`
                                        }
                                    </>
                                )
                            }
                            originalPlacement="top"
                            tooltipClassName="meet-tooltip bg-strong color-norm"
                            tooltipStyle={{ '--meet-tooltip-bg': 'var(--background-strong)' }}
                            ownerDocument={pictureInPictureDocument}
                        >
                            <button
                                type="button"
                                className={clsx(
                                    'chat-message-reaction-pill flex items-center gap-1',
                                    hasReacted && 'chat-message-reaction-pill--active'
                                )}
                                onClick={canToggle ? () => onReact(reaction) : undefined}
                                aria-pressed={hasReacted}
                                aria-disabled={!canToggle || undefined}
                                aria-describedby={messageAriaDescriptionId}
                                aria-label={
                                    hasReacted
                                        ? c('Action').ngettext(
                                              // translator: {emoji} is the reaction emoji character (e.g. 👍) or the name of a Lumo emoji (e.g. Cash), the number is how many people reacted with it
                                              msgid`Remove reaction ${emoji}, ${identities.length} reaction`,
                                              `Remove reaction ${emoji}, ${identities.length} reactions`,
                                              identities.length
                                          )
                                        : c('Action').ngettext(
                                              // translator: {emoji} is the reaction emoji character (e.g. 👍) or the name of a Lumo emoji (e.g. Cash), the number is how many people reacted with it
                                              msgid`React with ${emoji}, ${identities.length} reaction`,
                                              `React with ${emoji}, ${identities.length} reactions`,
                                              identities.length
                                          )
                                }
                            >
                                <span aria-hidden="true">
                                    {lumoEmojiId ? <LumoEmoji id={lumoEmojiId} showTitle={false} /> : reaction}
                                </span>
                                <span className="text-xs" aria-hidden="true">
                                    {identities.length}
                                </span>
                            </button>
                        </Tooltip>
                    </li>
                );
            })}
        </ul>
    );
};
