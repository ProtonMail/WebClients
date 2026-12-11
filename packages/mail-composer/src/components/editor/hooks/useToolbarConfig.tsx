import { useCallback, useState } from 'react';

import useIsMounted from '@proton/hooks/useIsMounted';

import type { ToolbarConfig } from '../helpers/getToolbarConfig';
import { getToolbarConfig } from '../helpers/getToolbarConfig';
import type { EditorMetadata, SetEditorToolbarConfig } from '../interface';
import type { ModalDefaultFontProps, ModalImageProps, ModalLinkProps } from './interface';

interface Props {
    showModalLink: (options: ModalLinkProps) => void;
    showModalImage: (options: ModalImageProps) => void;
    showModalDefaultFont: (options: ModalDefaultFontProps) => void;
    onChangeMetadata: ((metadataChange: Partial<EditorMetadata>) => void) | undefined;
    onAddAttachments: ((files: File[]) => void) | undefined;
}

const useToolbarConfig = (props: Props): [ToolbarConfig | undefined, SetEditorToolbarConfig] => {
    const [toolbarConfig, setToolbarConfig] = useState<ToolbarConfig>();
    const isMounted = useIsMounted();

    const setConfigCallback = useCallback<SetEditorToolbarConfig>(
        (editorInstance) => {
            const options = {
                ...props,
                onAfterToolbarAction: () => {
                    if (!isMounted()) {
                        return;
                    }
                    void getToolbarConfig(editorInstance, options).then((nextToolbarConfig) => {
                        if (!isMounted()) {
                            return;
                        }
                        setToolbarConfig(nextToolbarConfig);
                    });
                },
            };

            void getToolbarConfig(editorInstance, options).then((toolbarConfig) => {
                if (!isMounted()) {
                    return;
                }
                setToolbarConfig(toolbarConfig);
            });
        },
        [props, isMounted]
    );

    return [toolbarConfig, setConfigCallback];
};

export default useToolbarConfig;
