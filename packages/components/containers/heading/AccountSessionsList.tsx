import { c } from 'ttag';

import { Scroll } from '@proton/atoms/Scroll/Scroll';
import { AccessType } from '@proton/shared/lib/authentication/accessType';
import type { ActiveSessionLite } from '@proton/shared/lib/authentication/persistedSessionHelper';
import { getSessionDisplayData } from '@proton/shared/lib/authentication/sessionDisplay';
import clsx from '@proton/utils/clsx';

export interface AccountSessionsListProps {
    sessions: ActiveSessionLite[];
    sessionOptions?: {
        path?: string;
        target?: '_blank' | '_self';
    };
}

const AccountSessionsList = ({ sessions, sessionOptions }: AccountSessionsListProps) => {
    const [, ...sessionsExceptSelf] = sessions;
    return (
        <div className="flex overflow-hidden">
            <div className="w-full max-h-custom" style={{ '--max-h-custom': '14em' }}>
                <Scroll>
                    <ul className="unstyled my-0 text-sm" data-testid="sessions:other-accounts">
                        {sessionsExceptSelf.map((session) => {
                            const sessionDisplayData = getSessionDisplayData(session);
                            return (
                                <li className="unstyled my-0" key={sessionDisplayData.localID}>
                                    <a
                                        href={`${sessionDisplayData.path}${sessionOptions?.path || ''}`}
                                        type="button"
                                        target={sessionOptions?.target || '_self'}
                                        className="color-inherit px-4 py-1.5 flex gap-2 items-start items-center w-full text-left relative interactive-pseudo-inset text-no-decoration"
                                    >
                                        <span
                                            className={clsx(
                                                'text-sm rounded p-1 inline-block relative shrink-0 user-initials flex items-center justify-center',
                                                'border'
                                            )}
                                            aria-hidden="true"
                                        >
                                            <span className="m-auto">{sessionDisplayData.initials}</span>
                                        </span>

                                        <div className="flex-1 mt-custom">
                                            <div className="text-ellipsis">
                                                <span data-testid="sessions:item-username">
                                                    {sessionDisplayData.name}
                                                </span>
                                                {sessionDisplayData.accessType === AccessType.AdminAccess && (
                                                    <span className="color-weak">
                                                        {' - '}
                                                        {c('Info').t`Member`}
                                                    </span>
                                                )}
                                                {sessionDisplayData.accessType === AccessType.EmergencyAccess && (
                                                    <span className="color-weak">
                                                        {' - '}
                                                        {c('emergency_access').t`Trusted contact`}
                                                    </span>
                                                )}
                                            </div>
                                            {sessionDisplayData.showEmail && (
                                                <div
                                                    className="text-ellipsis color-weak"
                                                    data-testid="sessions:item-email"
                                                >
                                                    {sessionDisplayData.email}
                                                </div>
                                            )}
                                        </div>
                                    </a>
                                </li>
                            );
                        })}
                    </ul>
                </Scroll>
            </div>
        </div>
    );
};

export default AccountSessionsList;
