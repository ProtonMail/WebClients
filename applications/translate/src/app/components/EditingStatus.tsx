import { c, msgid } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';

import type { usePartEditor } from './PartEditor';

interface Props {
    editor: Pick<ReturnType<typeof usePartEditor>, 'applying' | 'commentCount' | 'applyComments'>;
    /** What the reader can do, when nothing is happening */
    hint: string;
    /** Shown with a loader while the changes are being made */
    updatingLabel?: string;
    isUpdating?: boolean;
    error?: string;
}

/** The line under an editable document: the work under way, an error, the comments to apply, or a hint. */
export const EditingStatus = ({ editor, hint, updatingLabel, isUpdating = false, error }: Props) => {
    if (editor.applying || isUpdating) {
        return (
            <output className="mr-auto flex flex-nowrap items-center gap-2 lumo-body-small lumo-color-glyph-mid">
                <CircleLoader size="small" className="shrink-0" />
                {editor.applying || !updatingLabel ? c('Info').t`Applying the comments…` : updatingLabel}
            </output>
        );
    }
    if (error) {
        return (
            <p className="mr-auto m-0 lumo-body-small lumo-color-signal-danger" role="alert">
                {error}
            </p>
        );
    }
    const count = editor.commentCount;
    if (count) {
        return (
            <span className="mr-auto flex flex-nowrap items-center gap-2 lumo-body-small lumo-color-glyph-mid">
                {c('Info').ngettext(msgid`${count} comment`, `${count} comments`, count)}
                <Button size="small" color="norm" shape="outline" onClick={editor.applyComments}>
                    {c('Action').t`Apply`}
                </Button>
            </span>
        );
    }
    return <span className="mr-auto lumo-body-small lumo-color-glyph-mid">{hint}</span>;
};
