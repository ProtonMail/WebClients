import { useEffect, useState } from 'react';

const getWidth = (element: Element) => element.getBoundingClientRect().width;

export const useFittingTextVariant = () => {
    const [row, setRow] = useState<HTMLElement | null>(null);
    const [button, setButton] = useState<HTMLElement | null>(null);
    const [textVariants, setTextVariants] = useState<HTMLElement | null>(null);
    const [textVariantIndex, setTextVariantIndex] = useState(0);

    useEffect(() => {
        if (!row || !button || !textVariants) {
            return;
        }
        const observer = new ResizeObserver(() => {
            const availableWidth = getWidth(row) - getWidth(button) - parseFloat(getComputedStyle(row).columnGap);
            const textWidths = Array.from(textVariants.children, getWidth);
            const fittingIndex = textWidths.findIndex((width) => width <= availableWidth);
            setTextVariantIndex(fittingIndex === -1 ? textWidths.length - 1 : fittingIndex);
        });
        observer.observe(row);
        observer.observe(button);
        observer.observe(textVariants);
        return () => observer.disconnect();
    }, [row, button, textVariants]);

    return { rowRef: setRow, buttonRef: setButton, textVariantsRef: setTextVariants, textVariantIndex };
};
