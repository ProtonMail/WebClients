import type { ChangeEvent } from 'react';
import { useCallback, useEffect, useState } from 'react';

import debounce from 'lodash/debounce';
import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { FileInput } from '@proton/atoms/FileInput/FileInput';
import { Form } from '@proton/atoms/Form/Form';
import { InputField } from '@proton/atoms/InputField/InputField';
import { Label } from '@proton/atoms/Label/Label';
import ModalTwo from '@proton/components/components/modalTwo/Modal';
import ModalTwoContent from '@proton/components/components/modalTwo/ModalContent';
import ModalTwoFooter from '@proton/components/components/modalTwo/ModalFooter';
import ModalTwoHeader from '@proton/components/components/modalTwo/ModalHeader';
import { isValidHttpUrl } from '@proton/shared/lib/helpers/url';
import generateUID from '@proton/utils/generateUID';

enum ImageState {
    Initial = 0,
    Loading = 1,
    Error = 2,
    Ok = 3,
}

interface Props {
    onAddUrl?: (url: string) => void;
    onAddImages?: (files: File[]) => void;
    onClose?: () => void;
}

const InsertImageModal = ({ onAddUrl, onAddImages, onClose, ...rest }: Props) => {
    const [uid] = useState(generateUID('editor-image-modal'));
    const [imageSrc, setImageSrc] = useState<string>();
    const [imageState, setImageState] = useState(ImageState.Initial);
    const [isImageLoading, setIsImageLoading] = useState(false);

    const handleSuccess = () => {
        setImageState(ImageState.Ok);
        setIsImageLoading(false);
    };
    const handleError = () => {
        setImageState(ImageState.Error);
        setIsImageLoading(false);
    };

    // Check if the image url is valid
    const checkImageUrl = (url: string) => {
        if (!isValidHttpUrl(url)) {
            setImageState(ImageState.Error);
        } else {
            setIsImageLoading(true);
            const image = new Image();
            image.onload = () => handleSuccess();
            image.onerror = () => handleError();
            image.src = url;
        }
    };

    const debouncedCheckImage = useCallback(
        debounce((url) => {
            checkImageUrl(url);
        }, 200),
        []
    );

    useEffect(() => {
        if (imageSrc) {
            debouncedCheckImage(imageSrc);
        }
    }, [imageSrc]);

    const handleChange = async (event: ChangeEvent<HTMLInputElement>) => {
        setImageSrc(event.target.value);
    };

    const handleSubmit = () => {
        onAddUrl?.(imageSrc as string);
        onClose?.();
    };

    const handleAddFiles = ({ currentTarget: { files } }: ChangeEvent<HTMLInputElement>) => {
        if (files?.length) {
            onAddImages?.(Array.from(files));
            onClose?.();
        }
    };

    return (
        <ModalTwo size="large" as={Form} onSubmit={handleSubmit} onClose={onClose} {...rest}>
            <ModalTwoHeader title={c('Info').t`Insert image`} onSubmit={handleSubmit} />
            <ModalTwoContent>
                <div className="mb-4">
                    <div className="flex flex-nowrap flex-column md:flex-row">
                        <Label htmlFor={`editor-image-address-${uid}`}>{c('Info').t`Add image URL`}</Label>
                        <div className="md:flex-1">
                            <InputField
                                id={`editor-image-address-${uid}`}
                                type="text"
                                autoComplete="off"
                                placeholder={c('Info').t`Image URL`}
                                error={imageState === ImageState.Error ? c('Info').t`Not a valid URL` : undefined}
                                onChange={handleChange}
                                assistContainerClassName={imageState === ImageState.Error ? undefined : 'hidden'}
                                data-testid="insert-image:url"
                                autoFocus
                            />
                        </div>
                    </div>
                </div>
                <div className="flex flex-nowrap mb-4 flex-column md:flex-row">
                    <Label htmlFor={`editor-image-upload-${uid}`}>{c('Info').t`Upload picture`}</Label>
                    <div className="md:flex-1" data-testid="insert-image:upload">
                        <FileInput
                            id={`editor-image-upload-${uid}`}
                            className="inline-flex relative items-center"
                            icon
                            multiple
                            onChange={handleAddFiles}
                        >
                            {c('Action').t`Upload picture`}
                        </FileInput>
                    </div>
                </div>
            </ModalTwoContent>
            <ModalTwoFooter>
                <Button type="reset" data-testid="insert-image:cancel" onClick={onClose}>{c('Action')
                    .t`Cancel`}</Button>
                <Button
                    color="norm"
                    type="submit"
                    disabled={imageState !== ImageState.Ok}
                    data-testid="insert-image:save"
                    loading={isImageLoading}
                >
                    {c('Action').t`Save`}
                </Button>
            </ModalTwoFooter>
        </ModalTwo>
    );
};

export default InsertImageModal;
