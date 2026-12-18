// Set individual properties so the player also works in previews with style-src 'none'.
const paths = {
    play: 'M6 4.8Q6 3 7.6 4L20 11Q21.5 12 20 13L7.6 20Q6 21 6 19.2Z',
    pause: 'M7 5V19M17 5V19',
    sound: 'M3 9H7L12 5V19L7 15H3ZM16 9Q19 12 16 15M19 6Q25 12 19 18',
    muted: 'M3 9H7L12 5V19L7 15H3ZM16 10L21 15M21 10L16 15',
    expand: 'M4 9V4H9M15 4H20V9M20 15V20H15M9 20H4V15',
    collapse: 'M4 9H9V4M15 4V9H20M20 15H15V20M9 20V15H4',
    tracks: 'M4 4H20Q22 4 22 6V16Q22 18 20 18H12L7 21V18H4Q2 18 2 16V6Q2 4 4 4ZM6 10H13M16 10H18M6 14H8M11 14H18',
};

export function setIcon(control: HTMLElement, icon: keyof typeof paths, label: string, size = 20) {
    const pathData = paths[icon];
    if (control.title === label && control.firstElementChild?.firstElementChild?.getAttribute('d') === pathData) {
        return;
    }
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(svg.namespaceURI, 'path');
    path.setAttribute('d', pathData);
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    path.setAttribute('stroke-width', icon === 'pause' ? '4' : '1.8');
    path.setAttribute('fill', icon === 'play' ? 'currentColor' : 'none');
    svg.append(path);
    control.title = label;
    control.setAttribute('aria-label', label);
    control.replaceChildren(svg);
}

export function styleControl(control: HTMLElement, primary = false) {
    const backgroundColor = primary ? '#613ded' : 'transparent';
    Object.assign(control.style, {
        width: '36px',
        height: '36px',
        boxSizing: 'border-box',
        padding: '8px',
        cursor: 'pointer',
        border: '0',
        borderRadius: '50%',
        color: 'white',
        backgroundColor,
        backgroundImage: primary ? 'linear-gradient(140deg, #cdbfff80, transparent)' : 'none',
        lineHeight: '0',
        transition: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'none' : 'background-color 160ms',
    });
    control.onpointerenter = () => {
        control.style.backgroundColor = primary ? '#8065ff' : '#ffffff20';
    };
    control.onpointerleave = () => {
        control.style.backgroundColor = backgroundColor;
    };
}
