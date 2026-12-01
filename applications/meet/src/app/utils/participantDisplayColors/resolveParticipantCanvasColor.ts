const resolvedColors = new Map<string, string>();

export const resolveParticipantCanvasColor = (profileColorClassName: string) => {
    const cached = resolvedColors.get(profileColorClassName);
    if (cached) {
        return cached;
    }

    const probe = document.createElement('span');
    probe.className = profileColorClassName;
    probe.hidden = true;
    document.body.appendChild(probe);
    const color = getComputedStyle(probe).backgroundColor;
    probe.remove();

    resolvedColors.set(profileColorClassName, color);
    return color;
};
