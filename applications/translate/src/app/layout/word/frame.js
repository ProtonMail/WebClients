/**
 * Plain JavaScript, because it is served as it is.
 *
 * It talks with the app over a channel of their own: it says it is ready, once, and the app answers with a port, which
 * carries every message after that. Nothing else in or around the frame can send or read them.
 *
 * The frame's page holds this twice: inline, and from the app's assets, as policies allow one or the other. The
 * first one to run does the work.
 */
if (!window.isWordFrame) {
    window.isWordFrame = true;

    const GAP = 8;
    const OPENABLE = /^(https?|mailto):/i;
    // As in the PDF book
    const STRIPS = 8;
    const TURN = 650;
    const MAX_SHEETS = 4;
    const SHEET_DELAY = 75;
    const MIN_SWIPE = 40;
    /** Characters of a paragraph that find it, and the page it is on */
    const CLUE_LENGTH = 40;
    /**
     * Paragraphs marked at once, at most: every paragraph not yet translated of the requests under way, which a document
     * of short paragraphs can have many of. Past that, the first ones are marked.
     */
    const MAX_MARKS = 200;
    /** Marks one after the other start their shine this much later, so that it runs down a part */
    const SHINE_STEP = 0.12;
    /** The shine starts again from the top after this many marks */
    const SHINE_MARKS = 12;

    /** 'list' or 'book' */
    let mode = 'list';
    let open = 0;
    /** The text of the first paragraph that isn't translated yet, which the book follows */
    let pending = '';
    /** The beginnings of the paragraphs being translated, which are marked as the PDF's are */
    let working = [];
    /** It stays when new pages come, with its marks. */
    const layer = document.createElement('div');
    layer.className = 'marks';
    layer.setAttribute('aria-hidden', 'true');
    /**
     * Each mark by the beginning of its paragraph. A mark stays on its paragraph while the others come and go: the
     * marks after a translated paragraph don't move up to take its place.
     */
    const marks = new Map();
    let texts = new Map();
    let clues = [];
    let height = 0;
    let report = '';
    /**
     * All pages of the book lie and turn at one size, that of the tallest one here or on the other side (`paper`, from
     * the app), so that nothing changes size as the pages turn.
     */
    let sizes = { width: 1, heights: [] };
    let paper = 0;
    /** New pages, and the page asked for meanwhile, wait for them. */
    let turning;
    let waiting;
    let editable = [];
    let active = -1;
    let hovered = -1;
    let partElements = new Map();
    const picks = document.createElement('div');
    picks.className = 'picks';
    picks.setAttribute('aria-hidden', 'true');
    let wanted;

    let port;
    const send = (message) => {
        if (port) {
            port.postMessage(message);
        }
    };

    const HTML = 'http://www.w3.org/1999/xhtml';
    const SVG = 'http://www.w3.org/2000/svg';
    const MATH = 'http://www.w3.org/1998/Math/MathML';
    /**
     * What pages are made of: what docx-preview writes for Word files (`pages.ts`), and the SVG pptx-svg writes for
     * slides (`slides/pages.ts`). Any other element is taken out and what it holds is kept, if it is allowed itself.
     */
    const ALLOWED = {
        [HTML]: new Set(
            'a article b br caption col colgroup del div em footer header i img ins li ol p s section small span strong style sub sup table tbody td tfoot th thead tr u ul wbr'.split(
                ' '
            )
        ),
        [SVG]: new Set(
            'a circle clipPath defs desc ellipse feBlend feColorMatrix feComponentTransfer feComposite feDropShadow feFlood feFuncA feFuncB feFuncG feFuncR feGaussianBlur feMerge feMergeNode feOffset filter foreignObject g image line linearGradient marker mask path pattern polygon polyline radialGradient rect stop svg symbol text textPath title tspan use'.split(
                ' '
            )
        ),
        [MATH]: new Set(
            'math menclose mfrac mi mn mo mover mpadded mphantom mroot mrow ms mspace msqrt mstyle msub msubsup msup mtable mtd mtext mtr munder munderover semantics'.split(
                ' '
            )
        ),
    };
    /** Elements taken out with all they hold: what runs, loads, navigates, asks for input or holds no page text */
    const DROPPED = new Set(
        'applet area audio base button canvas dialog embed form frame frameset head iframe input link map meta noembed noframes noscript object option picture plaintext portal script select source style template textarea title track video xmp'.split(
            ' '
        )
    );
    /** Attributes that load, navigate or submit something, which no page needs */
    const DROPPED_ATTRIBUTES = new Set(
        'action attributionsrc background cite codebase data download dynsrc form formaction http-equiv imagesizes imagesrcset longdesc lowsrc manifest ping popover popovertarget popovertargetaction poster srcdoc srcset target usemap xml:base'.split(
            ' '
        )
    );
    /** Where links may lead, and pictures come from: a place in the page, the web or mail, and data */
    const LOCAL = /^#/;
    const LINK = /^(#|https?:|mailto:)/i;
    const PICTURE = /^data:image\//i;
    /** CSS functions that load a picture from a string, without `url()` */
    const LOADING_FUNCTION = /(^|[^\w-])(-webkit-)?(image-set|image|cross-fade|element)\(/i;
    /** What a URL may begin with in CSS: a place in the page, or data */
    const LOCAL_URL = /^\s*['"]?\s*(#|data:)/i;

    /** A CSS value that could load something from elsewhere */
    const isLoading = (value) => {
        if (!value.includes('(')) {
            return false;
        }
        // An escape can spell `url(` in a way the checks below don't see.
        if (value.includes('\\') || LOADING_FUNCTION.test(value)) {
            return true;
        }
        const lower = value.toLowerCase();
        for (let at = lower.indexOf('url('); at >= 0; at = lower.indexOf('url(', at + 4)) {
            if (!LOCAL_URL.test(value.slice(at + 4, at + 260))) {
                return true;
            }
        }
        return false;
    };

    const cleanDeclarations = (style) => {
        Array.from(style).forEach((name) => {
            if (isLoading(style.getPropertyValue(name))) {
                style.removeProperty(name);
            }
        });
        // A shorthand with `var()` gives each of its longhands as an empty value, which the check above lets by: then
        // what the whole serialises to is checked, and nothing of it kept if it could still load.
        if (/var\(/i.test(style.cssText) && isLoading(style.cssText)) {
            style.cssText = '';
        }
    };

    /**
     * A style sheet with only what can't load anything from elsewhere: read by the browser's own CSS parser, so that
     * escapes and the like read as they will apply, and written back from what it read. `@import` never gets in.
     */
    const cleanStyleSheet = (text) => {
        let sheet;
        try {
            sheet = new CSSStyleSheet();
            sheet.replaceSync(text);
        } catch {
            return undefined;
        }
        // At every level: `@media`, `@supports` and `@layer` can hold any rule the sheet can.
        const cleanRules = (parent) => {
            for (let index = parent.cssRules.length - 1; index >= 0; index--) {
                const rule = parent.cssRules[index];
                // `@property` can give a custom property an initial value that loads, with no declaration to check.
                if (rule.type === CSSRule.IMPORT_RULE || rule.constructor?.name === 'CSSPropertyRule') {
                    parent.deleteRule(index);
                    continue;
                }
                if (rule.style) {
                    cleanDeclarations(rule.style);
                }
                if (rule.cssRules) {
                    cleanRules(rule);
                }
            }
        };
        cleanRules(sheet);
        return Array.from(sheet.cssRules, (rule) => rule.cssText).join('\n');
    };

    /** Keeps an attribute only if it can't run, load or navigate anything: links go through the app (`click`). */
    const cleanAttributes = (element) => {
        const kind = element.localName;
        Array.from(element.attributes).forEach((attribute) => {
            const name = attribute.name.toLowerCase();
            // Browsers skip spaces and control characters around a URL.
            const value = attribute.value.replace(/^[\u0000-\u0020]+/, '');
            let isKept = !name.startsWith('on') && !DROPPED_ATTRIBUTES.has(name);
            if (isKept && (name === 'href' || name === 'xlink:href' || name === 'src')) {
                if (kind === 'a') {
                    isKept = name !== 'src' && LINK.test(value);
                } else if (kind === 'img' || kind === 'image') {
                    isKept = PICTURE.test(value);
                } else {
                    isKept = name !== 'src' && LOCAL.test(value);
                }
            } else if (isKept && name === 'style') {
                if (isLoading(value) && element.style) {
                    cleanDeclarations(element.style);
                    element.setAttribute('style', element.style.cssText);
                } else {
                    isKept = !isLoading(value);
                }
            } else if (isKept && (name === 'name' || name === 'id') && kind === 'img') {
                // Named pictures would stand for the document's own properties, such as `document.body`.
                isKept = false;
            } else if (isKept) {
                isKept = !isLoading(value);
            }
            if (!isKept) {
                element.removeAttributeNode(attribute);
            }
        });
    };

    /** Without recursion, so that elements nested very deep don't run out of stack. */
    const clean = (root) => {
        const pending = Array.from(root.childNodes);
        const add = (nodes) => {
            for (const node of Array.from(nodes)) {
                pending.push(node);
            }
        };
        while (pending.length) {
            const node = pending.pop();
            if (node.nodeType === Node.TEXT_NODE) {
                continue;
            }
            if (node.nodeType !== Node.ELEMENT_NODE) {
                node.remove();
                continue;
            }
            const allowed = ALLOWED[node.namespaceURI];
            const name = node.localName;
            if (!allowed || !allowed.has(name)) {
                if (DROPPED.has(name.toLowerCase())) {
                    node.remove();
                } else {
                    const children = Array.from(node.childNodes);
                    children.forEach((child) => node.parentNode.insertBefore(child, node));
                    node.remove();
                    add(children);
                }
                continue;
            }
            if (name === 'style') {
                const text = cleanStyleSheet(node.textContent || '');
                if (text === undefined) {
                    node.remove();
                    continue;
                }
                node.textContent = text;
            }
            cleanAttributes(node);
            add(node.childNodes);
        }
    };

    const isCalm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const getWrapper = () => document.querySelector('body > .docx-wrapper');
    const getPages = () => {
        const wrapper = getWrapper();
        return wrapper ? Array.from(wrapper.children).filter((child) => child.localName === 'section') : [];
    };
    const squeeze = (text) => text.replace(/\s+/g, '');
    const findPage = (text) => {
        const clue = squeeze(text).slice(0, CLUE_LENGTH);
        return clue ? getPages().findIndex((page) => squeeze(page.textContent || '').includes(clue)) : -1;
    };

    const getText = (paragraph) => {
        let text = texts.get(paragraph);
        if (text === undefined) {
            text = squeeze(paragraph.textContent || '');
            texts.set(paragraph, text);
        }
        return text;
    };

    const placeMarks = () => {
        if (!layer.isConnected) {
            document.body.appendChild(layer);
        }
        // Paragraphs of Word pages, and the text boxes of slides, each with all its paragraphs
        const paragraphs = turning ? [] : Array.from(document.querySelectorAll('body > .docx-wrapper :is(p, text)'));
        const isAt = (each, clue) =>
            each.localName === 'p' ? getText(each).startsWith(clue) : getText(each).includes(clue);
        const used = new Set();
        const places = new Map();
        working.forEach(({ text, share }) => {
            const clue = squeeze(text).slice(0, CLUE_LENGTH);
            const paragraph = clue && paragraphs.find((each) => !used.has(each) && isAt(each, clue));
            const rect = paragraph ? paragraph.getBoundingClientRect() : undefined;
            if (rect && rect.width && rect.height) {
                used.add(paragraph);
                // Paragraphs that begin alike each keep a mark of their own
                let key = clue;
                for (let count = 2; places.has(key); count++) {
                    key = `${clue}#${count}`;
                }
                places.set(key, { rect, share: Math.min(Math.max(share, 0), 1) });
            }
        });
        marks.forEach((mark, key) => {
            if (!places.has(key)) {
                mark.remove();
                marks.delete(key);
            }
        });
        let added = 0;
        places.forEach(({ rect, share }, key) => {
            let mark = marks.get(key);
            if (!mark) {
                mark = layer.appendChild(document.createElement('div'));
                mark.className = 'marks__mark';
                // Marks that come together shine one after the other, down the part. Set once: changed later, the
                // shine would jump.
                mark.style.setProperty('--delay', `${(added++ % SHINE_MARKS) * SHINE_STEP}s`);
                marks.set(key, mark);
            }
            Object.assign(mark.style, {
                left: `${rect.left}px`,
                top: `${rect.top}px`,
                width: `${rect.width}px`,
                height: `${rect.height}px`,
            });
            mark.style.setProperty('--share', String(share));
        });
    };

    const findParts = () => {
        partElements.forEach((element) => element.removeAttribute('data-part'));
        partElements = new Map();
        if (turning || !editable.length) {
            return;
        }
        const paragraphs = Array.from(document.querySelectorAll('body > .docx-wrapper :is(p, text)'));
        const used = new Set();
        // Paragraphs by how they begin, and short ones by all they say, in the order of the pages: a lookup for most
        // parts, where trying every paragraph for every part took seconds for a document of many short paragraphs.
        const byStart = new Map();
        paragraphs.forEach((each) => {
            if (each.localName === 'p') {
                const key = getText(each).slice(0, CLUE_LENGTH);
                const list = byStart.get(key);
                if (list) {
                    list.push(each);
                } else {
                    byStart.set(key, [each]);
                }
            }
        });
        // How far each list is used, so that taking from it doesn't move what is left
        const next = new Map();
        const takeFirst = (clue) => {
            const list = byStart.get(clue);
            if (!list) {
                return undefined;
            }
            let at = next.get(clue) || 0;
            while (at < list.length && used.has(list[at])) {
                at++;
            }
            next.set(clue, at);
            return list[at];
        };
        editable.forEach(({ index, text }) => {
            const clue = squeeze(text).slice(0, CLUE_LENGTH);
            const paragraph =
                clue &&
                (takeFirst(clue) ||
                    paragraphs.find(
                        (each) =>
                            !used.has(each) &&
                            (each.localName === 'p' ? getText(each).startsWith(clue) : getText(each).includes(clue))
                    ));
            if (paragraph) {
                used.add(paragraph);
                paragraph.setAttribute('data-part', String(index));
                partElements.set(index, paragraph);
            }
        });
    };

    const placePicks = () => {
        if (!picks.isConnected) {
            document.body.appendChild(picks);
        }
        const boxes = [];
        if (!turning) {
            editable.forEach(({ index, isEdited, hasComment }) => {
                const states = [
                    index === active && 'is-active',
                    index === hovered && 'is-hovered',
                    isEdited && 'is-edited',
                    hasComment && 'is-commented',
                ].filter(Boolean);
                const element = partElements.get(index);
                const rect = states.length && element ? element.getBoundingClientRect() : undefined;
                if (rect && rect.width && rect.height) {
                    boxes.push({ rect, states });
                }
            });
        }
        picks.replaceChildren(
            ...boxes.map(({ rect, states }) => {
                const box = document.createElement('div');
                box.className = ['picks__part', ...states].join(' ');
                Object.assign(box.style, {
                    left: `${rect.left}px`,
                    top: `${rect.top}px`,
                    width: `${rect.width}px`,
                    height: `${rect.height}px`,
                });
                return box;
            })
        );
    };

    const placeClues = () => {
        const pages = getPages();
        if (!clues.length || !pages.length) {
            return;
        }
        const found = new Map();
        pages.forEach((page, number) => {
            page.querySelectorAll('p').forEach((paragraph) => {
                const key = getText(paragraph).slice(0, CLUE_LENGTH);
                if (key) {
                    const numbers = found.get(key);
                    if (numbers) {
                        numbers.push(number);
                    } else {
                        found.set(key, [number]);
                    }
                }
            });
        });
        // The first paragraph that begins so, or else the first page that has it, as for slides
        const pageTexts = pages.map((page) => squeeze(page.textContent || ''));
        const places = clues.map((clue) => {
            const key = squeeze(clue).slice(0, CLUE_LENGTH);
            const numbers = found.get(key);
            if (numbers && numbers.length) {
                return numbers.shift();
            }
            return key ? pageTexts.findIndex((text) => text.includes(key)) : -1;
        });
        clues = [];
        send({ type: 'places', pages: places });
    };

    const tell = () => {
        const pages = getPages();
        if (!pages.length) {
            return;
        }
        // The size of the paper, not of what is on it: a long translation can make a page longer.
        const shapes = pages.map((page) => {
            const style = getComputedStyle(page);
            return parseFloat(style.minHeight) / Math.max(1, parseFloat(style.width));
        });
        const isBook = pages.length > 1 && shapes.every((shape) => shape > 1.15 && Math.abs(shape - shapes[0]) < 0.03);
        const at = pending ? findPage(pending) : -1;
        const tallest = Math.ceil(Math.max(0, ...sizes.heights));
        const next = `${pages.length} ${isBook} ${at} ${tallest}`;
        if (next !== report) {
            report = next;
            send({ type: 'layout', count: pages.length, isBook, pending: at, tallest });
        }
    };

    const layOutList = (wrapper, pages) => {
        pages.forEach((page) => {
            page.style.display = '';
        });
        const width = Math.max(1, ...pages.map((page) => page.offsetWidth));
        const scale = document.documentElement.clientWidth / width;
        wrapper.style.width = `${width}px`;
        wrapper.style.transform = `scale(${scale})`;
        wrapper.style.setProperty('--gap', `${GAP / scale}px`);
        const next = Math.ceil(wrapper.offsetHeight * scale);
        if (next !== height) {
            height = next;
            send({ type: 'height', height });
        }
    };

    const measure = () => {
        const pages = getPages();
        sizes = {
            width: Math.max(1, ...pages.map((page) => page.offsetWidth)),
            heights: pages.map((page) => page.offsetHeight),
        };
    };

    const place = () => {
        const { clientWidth, clientHeight } = document.documentElement;
        const { width } = sizes;
        const tallest = Math.max(1, paper, ...sizes.heights);
        const scale = Math.min(clientWidth / width, clientHeight / tallest);
        return {
            scale,
            left: (clientWidth - width * scale) / 2,
            top: (clientHeight - tallest * scale) / 2,
            width,
            height: tallest,
        };
    };

    const showPage = (number) => {
        const wrapper = getWrapper();
        const pages = getPages();
        if (!wrapper || !pages[number]) {
            return undefined;
        }
        pages.forEach((page, index) => {
            page.style.display = index === number ? '' : 'none';
        });
        const box = place();
        wrapper.style.width = `${box.width}px`;
        wrapper.style.transform = `translate(${box.left}px, ${box.top}px) scale(${box.scale})`;
        return box;
    };

    const layOut = () => {
        const wrapper = getWrapper();
        const pages = getPages();
        if (!wrapper || !pages.length || turning) {
            return;
        }
        document.documentElement.classList.toggle('is-book', mode === 'book');
        if (mode === 'book') {
            open = Math.min(Math.max(open, 0), pages.length - 1);
            showPage(open);
        } else {
            layOutList(wrapper, pages);
        }
        placeMarks();
        placePicks();
    };

    /** A strip of a turning sheet, with the ones after it hanging on its edge */
    const makeStrip = (page, box, index) => {
        const strip = document.createElement('div');
        strip.className = 'book__strip';
        strip.style.setProperty('--strip', String(index));
        const face = document.createElement('div');
        face.className = 'book__face';
        const copy = document.createElement('div');
        copy.className = 'docx-wrapper';
        copy.style.width = `${box.width}px`;
        copy.style.transform = `translateX(${(-index * box.width * box.scale) / STRIPS}px) scale(${box.scale})`;
        const sheet = page.cloneNode(true);
        sheet.style.display = '';
        sheet.removeAttribute('id');
        copy.appendChild(sheet);
        face.appendChild(copy);
        const back = document.createElement('div');
        back.className = 'book__face book__face--back';
        strip.append(face, back);
        if (index + 1 < STRIPS) {
            strip.appendChild(makeStrip(page, box, index + 1));
        }
        return strip;
    };

    // Each needs the other.
    let draw;
    let turnTo;

    const finishTurn = (to, book) => {
        if (!turning || turning !== book) {
            return;
        }
        turning.remove();
        turning = undefined;
        open = to;
        if (waiting) {
            const message = waiting;
            waiting = undefined;
            draw(message);
        } else {
            layOut();
            tell();
        }
        if (wanted !== undefined && wanted !== open && mode === 'book') {
            const next = wanted;
            wanted = undefined;
            turnTo(next);
        }
        wanted = undefined;
    };

    turnTo = (to) => {
        const pages = getPages();
        const from = open;
        if (!pages[to] || to === from) {
            return;
        }
        if (isCalm()) {
            open = to;
            layOut();
            return;
        }
        const isBack = to < from;
        const count = Math.min(Math.abs(to - from), MAX_SHEETS);
        const sheets = Array.from({ length: count }, (_, index) => Math.min(from, to) + index);
        // From the bottom to the top: the first to turn on lies on top, and so does the last to turn back.
        const stack = (to > from ? sheets : sheets.reverse()).map((number, order) => ({ number, order }));
        if (!isBack) {
            stack.reverse();
        }
        // Turning on, the next page lies below. Turning back, the sheet comes down on the open page.
        const box = showPage(isBack ? from : to);
        if (!box) {
            return;
        }
        const book = document.createElement('div');
        book.className = 'book';
        book.setAttribute('aria-hidden', 'true');
        Object.assign(book.style, {
            left: `${box.left}px`,
            top: `${box.top}px`,
            width: `${box.width * box.scale}px`,
            height: `${box.height * box.scale}px`,
        });
        book.style.setProperty('--book-turn', `${TURN}ms`);
        const getHeight = (number) => `${(sizes.heights[number] || box.height) * box.scale}px`;
        const shade = document.createElement('div');
        shade.className = 'book__shade';
        shade.style.height = getHeight(isBack ? from : to);
        book.appendChild(shade);
        stack.forEach(({ number, order }) => {
            const sheet = document.createElement('div');
            sheet.className = isBack ? 'book__sheet book__sheet--back' : 'book__sheet';
            sheet.style.height = getHeight(number);
            sheet.style.setProperty('--book-delay', `${order * SHEET_DELAY}ms`);
            sheet.appendChild(makeStrip(pages[number], box, 0));
            if (order === stack.length - 1) {
                sheet.addEventListener('animationend', (event) => {
                    // Its strips have animations of their own.
                    if (event.target === sheet) {
                        finishTurn(to, book);
                    }
                });
                // Where animations don't run, as in a page that is hidden, the book still turns.
                setTimeout(() => finishTurn(to, book), TURN + order * SHEET_DELAY + 250);
            }
            book.appendChild(sheet);
        });
        turning = book;
        document.body.appendChild(book);
        placeMarks();
        placePicks();
    };

    const setView = (view, isTurned) => {
        if (!view) {
            return;
        }
        pending = typeof view.pending === 'string' ? view.pending : '';
        const nextPaper = Number.isFinite(view.paper) ? Math.max(0, view.paper) : 0;
        const isResized = nextPaper !== paper;
        paper = nextPaper;
        working = Array.isArray(view.working)
            ? view.working
                  .filter((entry) => entry && typeof entry.text === 'string' && Number.isFinite(entry.share))
                  .slice(0, MAX_MARKS)
            : [];
        const page = Number.isInteger(view.page) ? view.page : 0;
        const nextMode = view.mode === 'book' ? 'book' : 'list';
        if (nextMode !== mode) {
            mode = nextMode;
            open = page;
            height = 0;
            layOut();
        } else if (mode === 'book' && turning) {
            wanted = page;
        } else if (mode === 'book' && page !== open) {
            if (isTurned) {
                turnTo(page);
            } else {
                open = page;
                layOut();
            }
        } else if (isResized) {
            layOut();
        }
        tell();
        placeMarks();
        placePicks();
    };

    const observer = new ResizeObserver(layOut);

    draw = ({ html, background, accent, view }) => {
        if (typeof background === 'string' && CSS.supports('background-color', background)) {
            document.documentElement.style.backgroundColor = background;
        }
        if (typeof accent === 'string' && CSS.supports('color', accent)) {
            document.documentElement.style.setProperty('--accent', accent);
        }
        // Parsed apart and moved in: a parsed document runs nothing, and the policy of this one allows no inline
        // script either. With its body named, the styles at the start stay with the pages.
        const parsed = new DOMParser().parseFromString(`<!doctype html><body>${html}`, 'text/html');
        // Whatever the markup says, only what pages are made of comes in.
        clean(parsed.body);
        // A copy of the list, which moving the nodes would change under the loop
        const nodes = Array.from(parsed.body.childNodes);
        document.body.replaceChildren(...nodes.map((node) => document.adoptNode(node)));
        texts = new Map();
        const wrapper = getWrapper();
        observer.disconnect();
        if (wrapper) {
            observer.observe(wrapper);
        }
        report = '';
        height = 0;
        measure();
        if (view) {
            mode = view.mode === 'book' ? 'book' : 'list';
            open = Number.isInteger(view.page) ? view.page : open;
        }
        layOut();
        setView(view, false);
        placeClues();
        findParts();
        placePicks();
    };

    const receive = (message) => {
        if (message.type === 'pages' && typeof message.html === 'string') {
            if (turning) {
                waiting = message;
            } else {
                draw(message);
            }
        } else if (message.type === 'view') {
            setView(message.view, true);
        } else if (message.type === 'clues' && Array.isArray(message.clues)) {
            clues = message.clues.filter((clue) => typeof clue === 'string');
            placeClues();
        } else if (message.type === 'editable' && Array.isArray(message.parts)) {
            editable = message.parts.filter(
                (part) => part && Number.isInteger(part.index) && typeof part.text === 'string'
            );
            active = Number.isInteger(message.active) ? message.active : -1;
            findParts();
            placePicks();
        }
    };

    const takePort = (event) => {
        // The frame's address is a blob of the app, which has the app's origin.
        if (port || event.source !== window.parent || event.origin !== window.location.origin) {
            return;
        }
        const given = event.ports && event.ports[0];
        if (!given || !event.data || event.data.type !== 'port') {
            return;
        }
        port = given;
        window.removeEventListener('message', takePort);
        port.onmessage = (portEvent) => receive(portEvent.data || {});
    };
    window.addEventListener('message', takePort);

    window.addEventListener('resize', layOut);

    // A file dragged over the pages is for the app, which takes files anywhere in its window: drags over a frame don't
    // reach it, so the frame says so, and the app's layer then comes over the frame. A file dropped here before that
    // is handed to the app. The frame never opens a file itself.
    const hasFiles = (event) => Boolean(event.dataTransfer && Array.from(event.dataTransfer.types).includes('Files'));
    document.addEventListener('dragenter', (event) => {
        if (hasFiles(event)) {
            event.preventDefault();
            send({ type: 'file-drag' });
        }
    });
    document.addEventListener('dragover', (event) => {
        if (hasFiles(event)) {
            event.preventDefault();
        }
    });
    document.addEventListener('drop', (event) => {
        if (!hasFiles(event)) {
            return;
        }
        event.preventDefault();
        const files = Array.from(event.dataTransfer.files);
        if (files.length) {
            send({ type: 'file-drop', files });
        }
    });

    // Nothing in the frame navigates: links go through the app, which asks the reader first. Middle clicks, which
    // open links in a new tab, and forms, which none should be left to send, are stopped as well.
    const stop = (event) => event.preventDefault();
    window.addEventListener('auxclick', stop, true);
    window.addEventListener('submit', stop, true);
    window.addEventListener('dragstart', stop, true);
    window.addEventListener(
        'click',
        (event) => {
            event.preventDefault();
        },
        true
    );
    document.addEventListener('pointerover', (event) => {
        const part = event.target instanceof Element ? event.target.closest('[data-part]') : null;
        const index = part ? Number(part.getAttribute('data-part')) : -1;
        if (index !== hovered) {
            hovered = index;
            placePicks();
        }
    });
    document.addEventListener('pointerout', (event) => {
        if (!event.relatedTarget && hovered !== -1) {
            hovered = -1;
            placePicks();
        }
    });
    document.addEventListener('click', (event) => {
        const link = event.target instanceof Element ? event.target.closest('a') : null;
        if (!link) {
            const part = event.target instanceof Element ? event.target.closest('[data-part]') : null;
            if (part) {
                const { left, top, width, height } = part.getBoundingClientRect();
                send({
                    type: 'pick',
                    index: Number(part.getAttribute('data-part')),
                    rect: { left, top, width, height },
                });
            } else if (editable.length) {
                send({ type: 'pick', index: -1 });
            }
            return;
        }
        const href = (
            link.getAttribute('href') ||
            link.getAttributeNS('http://www.w3.org/1999/xlink', 'href') ||
            ''
        ).trim();
        if (href.startsWith('#')) {
            // A place in the document: the app goes there, because the frame itself doesn't scroll.
            let name = href.slice(1);
            try {
                name = decodeURIComponent(name);
            } catch {
                // A name with a stray `%` is looked for as it is.
            }
            const target = document.getElementById(name) || document.getElementsByName(name)[0];
            const page = target ? target.closest('section') : null;
            if (mode === 'book' && page) {
                send({ type: 'open', page: getPages().indexOf(page) });
            } else if (target) {
                send({ type: 'jump', top: Math.round(target.getBoundingClientRect().top) });
            }
        } else if (OPENABLE.test(href)) {
            send({ type: 'link', href });
        }
    });

    // While the reader is in the frame, the keys and swipes that turn the pages of the book come from here.
    document.addEventListener('keydown', (event) => {
        if (mode === 'book' && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
            send({ type: 'turn', step: event.key === 'ArrowRight' ? 1 : -1 });
        }
    });
    let touchStart;
    document.addEventListener(
        'touchstart',
        (event) => {
            touchStart = event.touches[0].clientX;
        },
        { passive: true }
    );
    document.addEventListener('touchend', (event) => {
        if (mode === 'book' && touchStart !== undefined) {
            const distance = event.changedTouches[0].clientX - touchStart;
            if (Math.abs(distance) > MIN_SWIPE) {
                send({ type: 'turn', step: distance < 0 ? 1 : -1 });
            }
        }
        touchStart = undefined;
    });

    // The only message that goes out without the channel, and it says nothing more.
    window.parent.postMessage({ type: 'ready' }, '*');
}
