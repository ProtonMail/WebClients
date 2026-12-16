import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import type { PromptProps } from '@proton/components/components/prompt/Prompt';
import Prompt from '@proton/components/components/prompt/Prompt';

interface Props extends Omit<PromptProps, 'title' | 'buttons' | 'children'> {
    isEditing: boolean;
    name: string;
    servers: string[];
    serverCount: number;
    access: string;
    loading?: boolean;
    onBack: () => void;
    onConfirm?: () => void;
}

export const ReviewGatewayModal = ({
    isEditing,
    name,
    servers,
    serverCount,
    access,
    loading,
    onBack,
    onConfirm,
    ...rest
}: Props) => (
    <Prompt
        {...rest}
        title={isEditing ? c('Title').t`Review changes` : c('Title').t`Review new gateway`}
        buttons={[
            <Button color="norm" onClick={onConfirm} disabled={!onConfirm} loading={loading}>
                {isEditing ? c('Action').t`Save changes` : c('Action').t`Create gateway`}
            </Button>,
            <Button onClick={onBack} disabled={loading}>{c('Action').t`Back`}</Button>,
        ]}
    >
        <dl className="m-0 flex flex-column flex-nowrap gap-4">
            <div className="flex flex-column flex-nowrap gap-1">
                <dt className="text-sm text-uppercase color-weak">{c('Label').t`Gateway name`}</dt>
                <dd className="m-0">{name}</dd>
            </div>
            <div className="flex flex-column flex-nowrap gap-1">
                <dt className="text-sm text-uppercase color-weak">
                    {c('Label').t`Dedicated servers (${serverCount})`}
                </dt>
                <dd className="m-0">
                    {servers.length ? (
                        <ul className="unstyled m-0">
                            {servers.map((server) => (
                                <li key={server}>{server}</li>
                            ))}
                        </ul>
                    ) : (
                        <span className="color-weak">{c('Info').t`No servers selected`}</span>
                    )}
                </dd>
            </div>
            <div className="flex flex-column flex-nowrap gap-1">
                <dt className="text-sm text-uppercase color-weak">{
                    // translator: "Apply to" is a label on 1 line followed, on a new line, by a list of users or "All users in the organization"
                    c('Label').t`Apply to`
                }</dt>
                <dd className="m-0">{access}</dd>
            </div>
        </dl>
    </Prompt>
);
