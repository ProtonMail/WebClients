import { useEffect, useRef } from 'react';

interface Props {
    picture: ImageBitmap;
    label: string;
    className?: string;
}

export const Picture = ({ picture, label, className }: Props) => {
    const ref = useRef<HTMLCanvasElement>(null);

    useEffect(() => {
        const canvas = ref.current;
        // A picture that was freed has no size, and can't be drawn any more.
        if (canvas && picture.width) {
            canvas.width = picture.width;
            canvas.height = picture.height;
            canvas.getContext('2d')?.drawImage(picture, 0, 0);
        }
    }, [picture]);

    // eslint-disable-next-line jsx-a11y/prefer-tag-over-role -- an <img> can't show an ImageBitmap
    return <canvas ref={ref} role="img" aria-label={label} className={className} />;
};
