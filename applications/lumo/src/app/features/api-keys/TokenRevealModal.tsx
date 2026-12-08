import { useState } from 'react';

import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import { Button } from '@proton/atoms/Button/Button';

import { LumoIcon } from '../../components/LumoIcon/LumoIcon';

export const TokenRevealModal = ({ token, onClose }: { token: string; onClose: () => void }) => {
    const { createNotification } = useNotifications();
    const [copied, setCopied] = useState(false);

    const handleCopy = async () => {
        try {
            await navigator.clipboard.writeText(token);
        } catch {
            createNotification({ type: 'error', text: c('collider_2025:Error').t`Could not copy to clipboard` });
            return;
        }
        setCopied(true);
        createNotification({ text: c('collider_2025: Notification').t`API key copied to clipboard` });
        setTimeout(() => setCopied(false), 2000);
    };

    return (
        <div className="api-keys-token-reveal fixed inset-0 flex items-center justify-center p-4">
            <div className="api-keys-token-reveal-overlay absolute inset-0" />
            <div
                className="api-keys-token-reveal-dialog relative overflow-hidden border radius-16 lumo-bg-panel-elevated"
                // eslint-disable-next-line jsx-a11y/prefer-tag-over-role -- a native <dialog> needs showModal(); the ModalTwo switch is a follow-up
                role="dialog"
                aria-modal="true"
                aria-labelledby="api-keys-token-reveal-title"
            >
                <div className="api-keys-token-reveal-header pt-6 pb-5 px-6 flex items-start justify-space-between gap-2">
                    <div className="flex items-center gap-3">
                        <div className="api-keys-token-reveal-icon flex shrink-0 items-center justify-center radius-12 lumo-color-control-brand-text lumo-bg-control-brand-fill">
                            <LumoIcon name="KeyRound" size={20} />
                        </div>
                        <div>
                            <h3
                                id="api-keys-token-reveal-title"
                                className="api-keys-token-reveal-title m-0 mb-1 lumo-title-medium lumo-color-glyph"
                            >
                                {c('collider_2025: Title').t`Your new API key`}
                            </h3>
                            <p className="api-keys-token-reveal-subtitle m-0 lumo-body-small lumo-color-glyph-mid">
                                {c('collider_2025: Description').t`Keep it safe — it won't be shown again`}
                            </p>
                        </div>
                    </div>
                    <Button icon shape="ghost" size="small" onClick={onClose} title={c('Action').t`Close`}>
                        <LumoIcon name="X" size={16} />
                    </Button>
                </div>

                <div className="pt-5 pb-6 px-6">
                    <div className="api-keys-token-warning py-2.5 flex items-center gap-2 mb-4 radius-12 lumo-label-small">
                        <LumoIcon name="CircleExclamationPoint" size={16} className="shrink-0" />
                        {c('collider_2025: Warning').t`This is the only time you'll see this key. Copy it now.`}
                    </div>

                    {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
                    <div
                        className="api-keys-token-box relative mb-4 border radius-12 lumo-bg-control-fill-mid"
                        onClick={handleCopy}
                    >
                        <span className="api-keys-token-text pr-8 block lumo-color-glyph">{token}</span>
                        <span
                            className={`api-keys-token-copied absolute ${copied ? 'api-keys-token-copied--visible' : ''} lumo-label-small`}
                        >
                            {c('collider_2025: Status').t`Copied!`}
                        </span>
                    </div>

                    <div className="flex flex-row gap-2">
                        <Button color="weak" className="flex-1" onClick={onClose}>
                            {c('Action').t`Close`}
                        </Button>

                        <Button color="norm" className="flex-1" onClick={handleCopy} autoFocus>
                            {c('Action').t`Copy API key`}
                        </Button>
                    </div>
                </div>
            </div>
        </div>
    );
};
