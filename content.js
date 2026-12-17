// Colour Contrast Inspector: the in-page inspector.
//
// background.js injects this file into every frame of the tab each time the
// inspector is turned on, then calls window.__contrastInspector.setActive().
// This file only sets itself up the first time it runs in a frame.
(() => {
  if (window.__contrastInspector) return;

  // ===========================================================================
  // Colours
  // ===========================================================================

  const WHITE = { r: 255, g: 255, b: 255, a: 1 };
  // Chrome's default page background when the page opts into a dark colour scheme.
  const DARK_CANVAS = { r: 18, g: 18, b: 18, a: 1 };

  // getComputedStyle keeps the colour space the author used (oklch(), lab(),
  // color(display-p3 …), …), so reading numbers out of the string is unreliable.
  // Painting the colour on a 1×1 canvas lets the browser convert it to sRGB.
  const colourCanvas = document.createElement("canvas");
  colourCanvas.width = colourCanvas.height = 1;
  const colourCtx = colourCanvas.getContext("2d", { willReadFrequently: true });
  const colourCache = new Map();

  // Computed colours put alpha either fourth in rgba(r, g, b, a) or after a
  // slash, e.g. oklch(l c h / a). The canvas only keeps 256 levels of alpha, so
  // alpha is read from the string and the canvas converts the opaque colour.
  const ALPHA_PATTERN = /^rgba\((.+),\s*([\d.]+)\)$|^(.+?)\s*\/\s*([\d.]+%?)\)$/;

  const splitAlpha = (str) => {
    const m = str.match(ALPHA_PATTERN);
    if (!m) return { opaque: str, alpha: 1 };
    if (m[1] !== undefined) return { opaque: `rgb(${m[1]})`, alpha: parseFloat(m[2]) };
    const alpha = m[4].endsWith("%") ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
    return { opaque: `${m[3]})`, alpha };
  };

  const parseColour = (str) => {
    let colour = colourCache.get(str);
    if (colour) return colour;
    const { opaque, alpha } = splitAlpha(str.trim());
    colourCtx.clearRect(0, 0, 1, 1);
    colourCtx.fillStyle = "rgba(0, 0, 0, 0)"; // stays transparent if the colour is invalid
    colourCtx.fillStyle = opaque;
    colourCtx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = colourCtx.getImageData(0, 0, 1, 1).data;
    colour = { r, g, b, a: a === 0 ? 0 : Math.min(Math.max(alpha, 0), 1) };
    colourCache.set(str, colour);
    return colour;
  };

  // Paint `top` over the opaque colour `bottom` at the given alpha (source-over).
  const blend = (top, bottom, alpha) => ({
    r: top.r * alpha + bottom.r * (1 - alpha),
    g: top.g * alpha + bottom.g * (1 - alpha),
    b: top.b * alpha + bottom.b * (1 - alpha),
    a: 1
  });

  const toHex = ({ r, g, b }) =>
    "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");

  const srgbToLinear = (v) => {
    v /= 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };

  const linearToSrgb = (v) => {
    v = Math.min(Math.max(v, 0), 1);
    return 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
  };

  // WCAG 2.2 relative luminance.
  const luminance = ({ r, g, b }) =>
    0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);

  const contrastRatio = (c1, c2) => {
    const l1 = luminance(c1);
    const l2 = luminance(c2);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  };

  // WCAG says thresholds must not be rounded: 4.499:1 fails AA. Rounding down
  // keeps the number shown consistent with the pass/fail verdict.
  const formatRatio = (ratio) => (Math.floor(ratio * 100) / 100).toFixed(2);

  // ===========================================================================
  // Suggesting a passing shade
  // ===========================================================================
  //
  // Keeps the colour's hue and chroma and only changes its lightness in OKLCH,
  // so the suggestion still looks like the same colour, just lighter or darker.

  const rgbToOklch = ({ r, g, b }) => {
    const [lr, lg, lb] = [r, g, b].map(srgbToLinear);
    const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
    const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
    const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
    const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
    const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
    const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    const C = Math.hypot(A, B);
    // Greys come out with a tiny chroma from rounding; keep them exactly grey.
    return C < 0.0005 ? { L, C: 0, h: 0 } : { L, C, h: Math.atan2(B, A) };
  };

  const oklchToLinearRgb = (L, C, h) => {
    const A = C * Math.cos(h);
    const B = C * Math.sin(h);
    const l = Math.pow(L + 0.3963377774 * A + 0.2158037573 * B, 3);
    const m = Math.pow(L - 0.1055613458 * A - 0.0638541728 * B, 3);
    const s = Math.pow(L - 0.0894841775 * A - 1.291485548 * B, 3);
    return [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s
    ];
  };

  const inGamut = (rgb) => rgb.every((v) => v >= -0.0001 && v <= 1.0001);

  // Converts to sRGB, lowering chroma when the colour is outside the sRGB gamut
  // (which keeps the hue, unlike clipping each channel).
  const oklchToRgb = (L, C, h) => {
    let rgb = oklchToLinearRgb(L, C, h);
    if (!inGamut(rgb)) {
      let lo = 0;
      let hi = C;
      for (let i = 0; i < 20; i++) {
        const mid = (lo + hi) / 2;
        if (inGamut(oklchToLinearRgb(L, mid, h))) lo = mid;
        else hi = mid;
      }
      rgb = oklchToLinearRgb(L, lo, h);
    }
    const [r, g, b] = rgb.map((v) => Math.round(linearToSrgb(v)));
    return { r, g, b, a: 1 };
  };

  // The nearest lighter or darker shade of `colour` that reaches `target`
  // against `other`, or null if no shade of it can.
  const findPassingShade = (colour, other, target) => {
    const { L, C, h } = rgbToOklch(colour);
    let best = null;
    for (const end of [0, 1]) {
      if (contrastRatio(oklchToRgb(end, C, h), other) < target) continue;
      // Contrast only rises from L towards `end` once it starts rising, so
      // bisect between a failing lightness and a passing one.
      let failing = L;
      let passing = end;
      for (let i = 0; i < 24; i++) {
        const mid = (failing + passing) / 2;
        if (contrastRatio(oklchToRgb(mid, C, h), other) >= target) passing = mid;
        else failing = mid;
      }
      // Rounding to 8-bit channels can land just under the target: step on.
      let shade = oklchToRgb(passing, C, h);
      for (let i = 0; i < 50 && contrastRatio(shade, other) < target; i++) {
        passing += end === 0 ? -0.002 : 0.002;
        shade = oklchToRgb(passing, C, h);
      }
      const ratio = contrastRatio(shade, other);
      const distance = Math.abs(passing - L);
      if (ratio >= target && (!best || distance < best.distance)) best = { colour: shade, ratio, distance };
    }
    return best && { colour: best.colour, ratio: best.ratio };
  };

  // ===========================================================================
  // Finding the text under the pointer
  // ===========================================================================

  const TEXT_INPUT_TYPES = new Set([
    "text", "search", "email", "url", "tel", "password", "number",
    "date", "datetime-local", "month", "week", "time",
    "submit", "button", "reset"
  ]);

  // Form fields draw their text internally, so there is no text node to find.
  const getFormFieldText = (el) => {
    if (el.localName === "select") {
      return el.selectedOptions.length ? { node: el, el, colourStyle: getComputedStyle(el) } : null;
    }
    if (el.localName === "input" && !TEXT_INPUT_TYPES.has(el.type)) return null;
    if (el.value) return { node: el, el, colourStyle: getComputedStyle(el) };
    if (el.placeholder) {
      return { node: el, el, colourStyle: getComputedStyle(el, "::placeholder"), isPlaceholder: true };
    }
    return null;
  };

  // `path` is the event's composedPath(), captured while the event was dispatched.
  const getTextUnderPointer = (path, x, y) => {
    const target = path[0];
    if (!(target instanceof Element) || (ui && path.includes(ui.host))) return null;

    if (target.matches("input, textarea, select")) return getFormFieldText(target);

    let node = null;
    if (document.caretPositionFromPoint) {
      const shadowRoots = path.filter((n) => n instanceof ShadowRoot);
      node = document.caretPositionFromPoint(x, y, { shadowRoots })?.offsetNode;
    } else if (document.caretRangeFromPoint) {
      node = document.caretRangeFromPoint(x, y)?.startContainer;
    }
    if (!node || node.nodeType !== Node.TEXT_NODE || !node.data.trim()) return null;

    // The caret APIs snap to the nearest text, even from padding or empty space,
    // so make sure the pointer is actually over this text's line boxes.
    const range = document.createRange();
    range.selectNodeContents(node);
    const isOverText = Array.from(range.getClientRects()).some(
      (rect) => x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom
    );
    if (!isOverText || !node.parentElement) return null;

    return { node, el: node.parentElement, colourStyle: getComputedStyle(node.parentElement) };
  };

  // ===========================================================================
  // Working out what is painted behind the text
  // ===========================================================================

  // Parent in the rendered (flattened) tree, crossing shadow DOM boundaries.
  const composedParent = (el) => {
    if (el.assignedSlot) return el.assignedSlot;
    if (el.parentElement) return el.parentElement;
    const root = el.getRootNode();
    return root instanceof ShadowRoot ? root.host : null;
  };

  // Ancestors (including `el`) with opacity < 1, outermost first. Each of these
  // is composited as a group, which matters for getting transparency right.
  const getOpacityGroups = (el) => {
    const groups = [];
    for (let curr = el; curr; curr = composedParent(curr)) {
      const opacity = parseFloat(settled(curr, getComputedStyle(curr), "opacity"));
      if (opacity < 1) groups.unshift({ el: curr, opacity });
    }
    return groups;
  };

  // drop-shadow() only paints outside the element's shape, so it doesn't count.
  const DROP_SHADOW = /drop-shadow\((?:[^()]|\([^()]*\))*\)/g;
  const hasColourEffect = (style) =>
    (style.filter !== "none" && style.filter.replace(DROP_SHADOW, "").trim() !== "") ||
    style.mixBlendMode !== "normal" ||
    style.backdropFilter !== "none";

  // Elements whose content we can't know the colour of.
  const MEDIA_ELEMENTS = new Set(["img", "video", "canvas", "svg", "iframe", "embed", "object"]);

  // Everything at the pointer from the text's element downwards, topmost first.
  const getPaintStack = (el, x, y) => {
    const root = el.getRootNode();
    const hits = (root.elementsFromPoint ? root : document).elementsFromPoint(x, y);
    const index = hits.indexOf(el);
    if (index !== -1) return hits.slice(index).filter((hit) => !ui || hit !== ui.host);

    // The element isn't hit-testable (e.g. pointer-events: none): fall back to its ancestors.
    const stack = [];
    for (let curr = el; curr; curr = composedParent(curr)) stack.push(curr);
    return stack;
  };

  // The browser paints the root element's background, or the body's if the
  // root has none, across the whole viewport, beneath everything else.
  const getPageBackground = () => {
    const html = document.documentElement;
    const htmlStyle = getComputedStyle(html);
    const hasOwnBackground = (style) =>
      parseColour(style.backgroundColor).a > 0 || style.backgroundImage !== "none";

    let el = html;
    let style = htmlStyle;
    if (!hasOwnBackground(htmlStyle) && document.body) {
      el = document.body;
      style = getComputedStyle(document.body);
    }

    const scheme = htmlStyle.colorScheme || "";
    const prefersDark = matchMedia("(prefers-color-scheme: dark)").matches;
    const isDark = scheme.includes("dark") && (!scheme.includes("light") || prefersDark);
    const base = isDark ? DARK_CANVAS : WHITE;

    const colour = parseColour(settled(el, style, "backgroundColor"));
    return {
      el,
      colour: blend(colour, base, colour.a),
      hasImage: style.backgroundImage !== "none"
    };
  };

  // Composite layers (bottom to top) over an opaque base colour. Each opacity
  // group is flattened and blended over whatever was beneath it at its opacity.
  const composite = (base, layers) => {
    let current = base;
    const openGroups = [];
    const closeGroup = () => {
      const group = openGroups.pop();
      current = blend(current, group.backdrop, group.opacity);
    };

    for (const layer of layers) {
      while (openGroups.length && !layer.groups.some((g) => g.el === openGroups.at(-1).el)) {
        closeGroup();
      }
      for (const group of layer.groups) {
        if (!openGroups.some((g) => g.el === group.el)) {
          openGroups.push({ ...group, backdrop: current });
        }
      }
      current = blend(layer.colour, current, layer.colour.a);
    }
    while (openGroups.length) closeGroup();
    return current;
  };

  // ===========================================================================
  // Colour transitions
  // ===========================================================================
  //
  // Hovering a link often starts a transition that fades its colours. Reading
  // the colours as they are now would give a value halfway through the fade,
  // so measurements use the value each transition is heading for instead.

  const runningTransitions = () =>
    typeof document.getAnimations === "function"
      ? document.getAnimations().filter((a) => "transitionProperty" in a && a.playState === "running")
      : [];

  const TRANSITION_KEYS = {
    "color": "color",
    "-webkit-text-fill-color": "webkitTextFillColor",
    "background-color": "backgroundColor",
    "opacity": "opacity",
    "border-top-color": "borderTopColor",
    "border-right-color": "borderRightColor",
    "border-bottom-color": "borderBottomColor",
    "border-left-color": "borderLeftColor",
    "fill": "fill",
    "stroke": "stroke"
  };

  // Map of element → { color, backgroundColor, … } end values, set while measuring.
  let transitionEnds = new Map();

  const collectTransitionEnds = () => {
    const ends = new Map();
    for (const anim of runningTransitions()) {
      const key = TRANSITION_KEYS[anim.transitionProperty];
      const target = anim.effect?.target;
      if (!key || !target || anim.effect.pseudoElement) continue;
      const end = anim.effect.getKeyframes().at(-1)?.[key];
      if (end === undefined) continue;
      if (!ends.has(target)) ends.set(target, {});
      ends.get(target)[key] = String(end);
    }
    return ends;
  };

  // The value `style[key]` of `el` will have once its transitions finish.
  const settled = (el, style, key) => transitionEnds.get(el)?.[key] ?? style[key];

  // Text colours are inherited, so the transition can be on an ancestor, such
  // as a link around a <span>. Follow the value up while it is inherited.
  const settledInherited = (el, style, key) => {
    const value = style[key];
    for (let curr = el; curr; curr = composedParent(curr)) {
      const end = transitionEnds.get(curr)?.[key];
      if (end !== undefined) return end;
      const parent = composedParent(curr);
      if (!parent || getComputedStyle(parent)[key] !== value) return value;
    }
    return value;
  };

  // `subject` names what's being measured: "The text", or "It" for a control or icon.
  const UNMEASURABLE = {
    image: (subject) => `${subject} sits over a background image or gradient.`,
    media: (subject) => `${subject} sits over an image, video or canvas.`,
    textFill: () => "The text is filled with an image or gradient.",
    effect: () => "A CSS filter or blend mode changes the colours.",
    svg: () => "SVG text isn't supported yet.",
    native: () => "The browser draws this control, so its colours can't be read."
  };

  const unmeasurable = (code, textColour = null, subject = "The text") =>
    ({ code, reason: UNMEASURABLE[code](subject), textColour });

  // Measurements read colours as they will be once running transitions end.
  const whileSettled = (fn) => {
    transitionEnds = collectTransitionEnds();
    try {
      return fn();
    } finally {
      transitionEnds = new Map();
    }
  };

  // Returns either { ratio, textPixel, bgPixel, … } or { code, reason, textColour }.
  const measure = (text, x, y) => whileSettled(() => measureText(text, x, y));

  // The text colour once any transition has finished.
  const settledTextColour = ({ el, colourStyle, isPlaceholder }) => {
    const fill = colourStyle.webkitTextFillColor;
    const colour = colourStyle.color;
    if (isPlaceholder) return fill || colour;
    const fillEnd = settledInherited(el, colourStyle, "webkitTextFillColor");
    if (fillEnd !== fill) return fillEnd;
    // -webkit-text-fill-color defaults to the color, and then follows it.
    return !fill || fill === colour ? settledInherited(el, colourStyle, "color") : fill;
  };

  // What is painted at (x, y) beneath something drawn by `el`: the page
  // background and the background layers above it (bottom to top), or a code
  // saying why that can't be known. The layers start at `from` (one of `el`'s
  // ancestors, or `el`), including its own background when `ownBackground` is true.
  const backdrop = (el, from, x, y, ownBackground) => {
    const page = getPageBackground();
    const layers = [];
    let code = null;

    // Walk down from `from` until something opaque hides everything below.
    const stack = getPaintStack(from, x, y);
    for (const layerEl of ownBackground ? stack : stack.slice(1)) {
      if (layerEl === document.documentElement || layerEl === page.el) continue;
      const layerStyle = getComputedStyle(layerEl);
      const groups = getOpacityGroups(layerEl);

      if (hasColourEffect(layerStyle)) code ??= "effect";
      if (layerStyle.backgroundImage !== "none") code ??= "image";
      if (layerEl !== el && layerEl !== from && MEDIA_ELEMENTS.has(layerEl.localName)) code ??= "media";
      if (code) break;

      const colour = parseColour(settled(layerEl, layerStyle, "backgroundColor"));
      if (colour.a > 0) layers.unshift({ colour, groups });
      if (colour.a === 1 && groups.length === 0) break;
    }

    if (!code && layers.length === 0 && page.hasImage) code = "image";
    if (!code) {
      for (let curr = el; curr; curr = composedParent(curr)) {
        if (hasColourEffect(getComputedStyle(curr))) {
          code = "effect";
          break;
        }
      }
    }
    return { code, page, layers };
  };

  // A colour drawn by `el` (with `groups`, its opacity groups) over a backdrop,
  // as both are rendered.
  const over = (colour, groups, { page, layers }) => {
    const bgPixel = composite(page.colour, layers);
    const pixel = composite(page.colour, [...layers, { colour, groups }]);
    return { pixel, bgPixel, ratio: contrastRatio(pixel, bgPixel) };
  };

  const measureText = (text, x, y) => {
    const { el } = text;
    if (el instanceof SVGElement) return unmeasurable("svg");

    const style = getComputedStyle(el);
    if (style.backgroundClip === "text" || style.webkitBackgroundClip === "text") {
      return unmeasurable("textFill");
    }

    const rawText = parseColour(settledTextColour(text));
    const textGroups = getOpacityGroups(el);
    // The text colour with its own alpha and any opacity around it, for when
    // the background is unknown and has to be picked by the user.
    const textColour = {
      ...rawText,
      a: textGroups.reduce((alpha, g) => alpha * g.opacity, rawText.a)
    };

    const behind = backdrop(el, el, x, y, true);
    if (behind.code) return unmeasurable(behind.code, textColour);

    const { pixel: textPixel, bgPixel, ratio } = over(rawText, textGroups, behind);
    const usesTransparency =
      rawText.a < 1 || textGroups.length > 0 ||
      behind.layers.some((l) => l.colour.a < 1 || l.groups.length > 0);

    return { ratio, textPixel, bgPixel, textColour, usesTransparency };
  };

  // ===========================================================================
  // Non-text contrast (WCAG 1.4.11)
  // ===========================================================================
  //
  // Controls and icons need 3:1 against what's next to them, but only for the
  // parts needed to see them: a button whose label is clear needs no border,
  // for example. So the tooltip shows the ratio of each part (border, fill or
  // icon colour) against what's behind it, and leaves that judgement to the user.

  const NON_TEXT_MIN = 3;
  // WCAG 1.4.11 is an AA criterion, with no stricter AAA version.
  const NON_TEXT_LEVELS = `AA needs ${NON_TEXT_MIN}:1 against what's behind it. There's no stricter AAA level.`;

  // Links, buttons and other controls, which often change colour on hover.
  const INTERACTIVE = [
    "a[href]", "button", "summary", "label", "select",
    "[role='button']", "[role='link']", "[role='tab']", "[role='menuitem']", "[role='option']",
    "[tabindex]:not([tabindex='-1'])"
  ].join(",");
  const isInteractive = (el) => Boolean(el.closest(INTERACTIVE));

  // Controls whose borders and fills matter; decorative boxes are left out.
  const CONTROLS = [
    INTERACTIVE, "input", "textarea",
    "[role='checkbox']", "[role='radio']", "[role='switch']", "[role='slider']",
    "[role='textbox']", "[role='combobox']", "[role='searchbox']"
  ].join(",");

  // Controls the browser draws itself, unless the page restyles them.
  const NATIVE_CONTROLS = "input[type='checkbox'], input[type='radio'], input[type='range'], " +
    "input[type='color'], input[type='file'], progress, meter";

  const FORM_FIELDS = "input, textarea, select";

  const SVG_SHAPES = "path, rect, circle, ellipse, line, polyline, polygon, use";
  // An SVG up to this size is treated as an icon, wherever it is.
  const ICON_MAX_SIZE = 64;

  // The pointer can be inside an icon but not on any of its shapes, such as
  // between the lines of a menu icon: use the nearest shape that has a colour.
  // In a larger SVG that isn't in a control, such as a chart, a gap is empty space.
  const nearestShape = (svg, x, y) => {
    const box = svg.getBoundingClientRect();
    if (!svg.closest(CONTROLS) && Math.max(box.width, box.height) > ICON_MAX_SIZE) return null;

    let nearest = null;
    for (const el of svg.querySelectorAll(SVG_SHAPES)) {
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue; // Not drawn, e.g. inside <defs>.
      const style = getComputedStyle(el);
      const painted = [svgPaint(style.fill, style.fillOpacity), svgPaint(style.stroke, style.strokeOpacity)]
        .some((colour) => colour?.a > 0);
      if (!painted || style.visibility !== "visible") continue;
      const distance = Math.hypot(
        Math.max(rect.left - x, 0, x - rect.right),
        Math.max(rect.top - y, 0, y - rect.bottom));
      const area = rect.width * rect.height;
      if (!nearest || distance < nearest.distance || (distance === nearest.distance && area < nearest.area)) {
        nearest = { el, distance, area };
      }
    }
    return nearest?.el ?? null;
  };

  // The icon or control under the pointer, when it isn't over text:
  // { el, kind: "icon", from } or { el, kind: "control", from }, where `from`
  // is the element whose surroundings it is compared against.
  const getNonTextUnderPointer = (path, x, y) => {
    const target = path[0];
    if (!(target instanceof Element) || (ui && path.includes(ui.host))) return null;
    // An SVG shape, but not HTML inside an SVG <foreignObject>.
    const svg = target instanceof SVGElement && target.closest("svg");
    if (svg) {
      const shape = target === svg ? nearestShape(svg, x, y) : target;
      return shape && { el: shape, kind: "icon", from: svg };
    }
    const control = target.closest(CONTROLS);
    return control ? { el: control, kind: "control", from: control } : null;
  };

  // A solid SVG paint (fill or stroke) as a colour, or null for none, a gradient or a pattern.
  const svgPaint = (value, opacity) => {
    if (!/^(rgb|color|#)/.test(value)) return null;
    const colour = parseColour(value);
    return { ...colour, a: colour.a * parseFloat(opacity) };
  };

  // The colour of the first side with a visible border, bottom first, since
  // some fields only have a bottom border.
  const borderColour = (el, style) => {
    for (const side of ["Bottom", "Top", "Left", "Right"]) {
      const shown = parseFloat(style[`border${side}Width`]) >= 1 &&
        !["none", "hidden"].includes(style[`border${side}Style`]);
      if (shown) {
        const colour = parseColour(settled(el, style, `border${side}Color`));
        if (colour.a > 0) return colour;
      }
    }
    return null;
  };

  // Returns { nonText: true, parts: [{ label, colour, ratio, fix }], bgPixel },
  // or { code, reason } when it can't be measured.
  const measureNonText = (target, x, y) => whileSettled(() => {
    const { el, kind, from } = target;
    const style = getComputedStyle(el);
    if (el.matches(NATIVE_CONTROLS) && style.appearance !== "none") return unmeasurable("native");

    const behind = backdrop(el, from, x, y, false);
    if (behind.code) return unmeasurable(behind.code, null, "It");

    const groups = getOpacityGroups(el);
    const parts = [];
    const addPart = (label, colour) => {
      if (!colour || colour.a === 0) return;
      const { pixel, bgPixel, ratio } = over(colour, groups, behind);
      if (toHex(pixel) === toHex(bgPixel)) return; // Not visible against what's behind.
      const fix = ratio >= NON_TEXT_MIN ? null : findPassingShade(pixel, bgPixel, NON_TEXT_MIN);
      parts.push({ label, colour: pixel, ratio, fix });
    };

    if (kind === "icon") {
      addPart("Icon", svgPaint(settled(el, style, "fill"), style.fillOpacity) ||
        svgPaint(settled(el, style, "stroke"), style.strokeOpacity));
    } else {
      addPart("Border", borderColour(el, style));
      if (style.backgroundImage === "none") addPart("Fill", parseColour(settled(el, style, "backgroundColor")));
    }
    return { nonText: true, parts, bgPixel: composite(behind.page.colour, behind.layers) };
  });

  // ===========================================================================
  // WCAG verdict
  // ===========================================================================

  const isLargeText = (style) => {
    const fontSizePx = parseFloat(style.fontSize);
    const weightVal = parseInt(style.fontWeight, 10);
    const isBold = style.fontWeight === "bold" || (!Number.isNaN(weightVal) && weightVal >= 700);

    return fontSizePx >= 24 || (isBold && fontSizePx >= 18.66);
  };

  // Adds the thresholds and, when the pair fails the chosen level (AA or AAA),
  // the nearest shades that pass it. Can be called again when the level changes.
  const withVerdict = (result, large) => {
    if (result.reason || result.nonText) return result;
    const aaMin = large ? 3 : 4.5;
    const aaaMin = large ? 4.5 : 7;
    const level = state.level;
    const target = level === "aaa" ? aaaMin : aaMin;
    const fix = result.ratio >= target ? null : {
      text: findPassingShade(result.textPixel, result.bgPixel, target),
      background: findPassingShade(result.bgPixel, result.textPixel, target)
    };
    return { ...result, aaMin, aaaMin, level, target, fix };
  };

  // ===========================================================================
  // UI: a highlight box and a tooltip, in a closed shadow root
  // ===========================================================================
  //
  // The shadow root keeps page CSS out of the UI. Styles are applied through a
  // constructed stylesheet and the CSSOM, which a page's Content-Security-Policy
  // doesn't block, unlike <style> elements and style attributes.
  //
  // Sizes are in em, relative to the font size the user has chosen in the
  // browser's settings: the host's `all: initial` resets font-size to `medium`,
  // which is that setting, whatever the page's own font sizes are.
  const UI_CSS = `
    .highlight {
      position: fixed;
      pointer-events: none;
      box-sizing: border-box;
      border: 2px solid #00e5ff;
      border-radius: 2px;
      box-shadow: 0 0 0 1px #000, inset 0 0 0 1px #000;
    }
    .tip {
      position: fixed;
      pointer-events: none;
      box-sizing: border-box;
      min-width: 17em;
      max-width: min(23em, calc(100vw - 16px));
      max-height: calc(100vh - 16px);
      overflow-y: auto;
      overscroll-behavior: contain;
      color-scheme: dark; /* A dark scrollbar, when it needs one. */
      padding: 0.75em 0.875em;
      background: #121218;
      color: #f4f4f6;
      border: 1px solid #3a3a46;
      border-radius: 0.5em;
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.35);
      font: 1em/1.45 system-ui, -apple-system, "Segoe UI", sans-serif;
      text-align: left;
      white-space: normal;
      overflow-wrap: break-word;
    }
    .tip.pinned { pointer-events: auto; border-color: #00e5ff; }
    .head { display: flex; align-items: center; justify-content: space-between; gap: 0.5em; }
    .ratio { font-size: 1.5em; font-weight: 700; font-variant-numeric: tabular-nums; }
    .checks { display: flex; flex-wrap: wrap; gap: 0.375em; margin: 0.25em 0 0.125em; }
    .check {
      padding: 0 0.4em;
      border: 1px solid currentColor;
      border-radius: 0.3em;
      font-size: 0.875em;
      font-weight: 600;
    }
    .pass { color: #7ee2a8; }
    .fail { color: #ff9b9b; }
    .muted { color: #b8b8c4; font-size: 0.875em; }
    .colours {
      display: grid;
      grid-template-columns: auto auto 1fr auto;
      align-items: center;
      gap: 0.25em 0.5em;
      margin-top: 0.375em;
    }
    .swatch {
      width: 1em;
      height: 1em;
      border-radius: 0.2em;
      box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.5);
    }
    .hex { font: 0.875em ui-monospace, "Cascadia Mono", Consolas, monospace; }
    .section { margin-top: 0.5em; padding-top: 0.375em; border-top: 1px solid #2c2c36; }
    .hint { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.25em 1em; margin-top: 0.5em; }
    a { color: #00e5ff; text-underline-offset: 0.15em; border-radius: 0.2em; }
    a:hover { text-decoration-thickness: 2px; }
    a:focus-visible { outline: 2px solid #00e5ff; outline-offset: 2px; }
    .actions { display: flex; flex-wrap: wrap; align-items: center; gap: 0.375em; margin-top: 0.5em; }
    .level { display: inline-flex; align-items: center; gap: 0.25em; margin-left: auto; }
    .level button[aria-pressed="true"] { background: #00e5ff; border-color: #00e5ff; color: #000; font-weight: 600; }
    button {
      font: 0.875em/1.5 system-ui, -apple-system, "Segoe UI", sans-serif;
      color: #f4f4f6;
      background: #23232d;
      border: 1px solid #4a4a58;
      border-radius: 0.3em;
      padding: 0.07em 0.55em;
      cursor: pointer;
    }
    button:hover { background: #2e2e3a; }
    button:focus-visible { outline: 2px solid #00e5ff; outline-offset: 1px; }
    .close { padding: 0 0.4em; font-size: 1em; line-height: 1.2; }
    [hidden] { display: none !important; }
  `;

  let ui = null;

  const createUI = () => {
    const host = document.createElement("colour-contrast-inspector");
    const hostStyles = {
      all: "initial",
      position: "fixed",
      top: "0",
      left: "0",
      width: "0",
      height: "0",
      margin: "0",
      padding: "0",
      border: "0",
      overflow: "visible",
      background: "transparent",
      display: "block",
      "pointer-events": "none",
      "z-index": "2147483647"
    };
    for (const [prop, value] of Object.entries(hostStyles)) host.style.setProperty(prop, value, "important");

    const root = host.attachShadow({ mode: "closed" });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(UI_CSS);
    root.adoptedStyleSheets = [sheet];

    const highlight = document.createElement("div");
    highlight.className = "highlight";
    highlight.hidden = true;
    const tip = document.createElement("div");
    tip.className = "tip";
    tip.hidden = true;
    root.append(highlight, tip);

    document.documentElement.append(host);
    // A popover is drawn in the top layer, above modal dialogs and other popovers.
    try {
      host.popover = "manual";
      host.showPopover();
    } catch {
      // Older browsers: the maximum z-index has to do.
    }
    ui = { host, root, highlight, tip };
  };

  const destroyUI = () => {
    ui?.host.remove();
    ui = null;
  };

  // A page dialog or popover opened after ours is drawn above it: move ours back on top.
  const raiseAbove = (el) => {
    try {
      if (!ui.host.popover || !el.closest("dialog[open], :popover-open")) return;
      ui.host.hidePopover();
      ui.host.showPopover();
    } catch {
      // :popover-open isn't supported: nothing to do.
    }
  };

  // Small helper for building the tooltip without innerHTML.
  const h = (tag, attrs, ...children) => {
    const el = document.createElement(tag);
    for (const [name, value] of Object.entries(attrs || {})) {
      if (name === "class") el.className = value;
      else if (name === "onClick") el.addEventListener("click", value);
      else el.setAttribute(name, value);
    }
    el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
    return el;
  };

  const copyText = async (value) => {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      // The Clipboard API needs a secure page and focus: fall back to execCommand.
      const area = document.createElement("textarea");
      area.value = value;
      ui.root.append(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
  };

  const copyButton = (value, label, text = "Copy") => {
    const button = h("button", { type: "button", "aria-label": label }, text);
    button.addEventListener("click", async () => {
      await copyText(value);
      button.textContent = "Copied";
      setTimeout(() => { button.textContent = text; }, 1200);
    });
    return button;
  };

  const swatch = (colour) => {
    const el = h("span", { class: "swatch" });
    el.style.background = toHex(colour);
    return el;
  };

  // One row of the colours grid: swatch, label, hex (and extra text or
  // elements), copy button.
  const colourRow = (label, colour, extra) => [
    swatch(colour),
    h("span", null, label),
    h("span", null,
      h("span", { class: "hex" }, toHex(colour)),
      typeof extra === "string" ? h("span", { class: "muted" }, ` ${extra}`) : extra),
    state.pinned ? copyButton(toHex(colour), `Copy ${label.toLowerCase()} colour ${toHex(colour)}`) : h("span")
  ];

  // The companion tool, for checking a whole palette. "noreferrer" keeps the
  // address of the page being inspected private.
  const paletteLink = () =>
    h("a", {
      href: "https://accessiblepalette.uk/",
      target: "_blank",
      rel: "noopener noreferrer",
      "aria-label": "Check a whole palette with Accessible Palette (opens in a new tab)"
    }, "Check a whole palette ↗");

  const levelName = (level) => (level === "aaa" ? "AAA" : "AA");

  // The WCAG level that the suggestions aim for, as in the palette checker.
  const levelSwitch = () =>
    h("span", { class: "level", role: "group", "aria-label": "WCAG level for suggested colours" },
      h("span", { class: "muted" }, "Level"),
      ["aa", "aaa"].map((level) =>
        h("button", { type: "button", "aria-pressed": String(state.level === level), onClick: () => setLevel(level) },
          levelName(level))));

  const check = (level, passes) =>
    h("span", { class: `check ${passes ? "pass" : "fail"}` }, `${level} ${passes ? "✓ Pass" : "✗ Fail"}`);

  // A measurement is of the "hover state" when the pointer was over the text,
  // and of the "default state" when it wasn't.
  const stateName = (snapshot) => (snapshot.hovered ? "Hover state" : "Default state");

  // The other state's measurement, when it is known and has different colours.
  const otherState = (current) => {
    const other = current.other;
    if (!other?.result.ratio || !current.result.ratio) return null;
    const same = toHex(other.result.textPixel) === toHex(current.result.textPixel) &&
      toHex(other.result.bgPixel) === toHex(current.result.bgPixel);
    return same ? null : other;
  };

  const showsState = (current) => isInteractive(current.target.el) || Boolean(otherState(current));

  // Lines like "Border #cccccc against #ffffff: 1.60:1, fails AA, which needs 3:1 (…)."
  const partsSummary = ({ parts, bgPixel }, prefix = "") => parts.map(({ label, colour, ratio }) =>
    `${prefix}${prefix ? label.toLowerCase() : label} ${toHex(colour)} against ${toHex(bgPixel)}: ` +
    `${formatRatio(ratio)}:1, ${ratio >= NON_TEXT_MIN ? "passes" : "fails"} AA, which needs ${NON_TEXT_MIN}:1 ` +
    "(WCAG 1.4.11; there's no stricter AAA level).");

  const summaryText = (current) => {
    if (current.result.nonText) {
      const lines = partsSummary(current.result);
      return isInteractive(current.target.el) ? [`${stateName(current)}:`, ...lines].join("\n") : lines.join("\n");
    }
    const withBoundary = (text) => (current.boundary ? [text, ...partsSummary(current.boundary, "Field ")].join("\n") : text);
    return withBoundary(textSummary(current));
  };

  const textSummary = (current) => {
    const describe = ({ result }) => {
      const verdict = (min) => (result.ratio >= min ? "pass" : "fail");
      return `text ${toHex(result.textPixel)} on background ${toHex(result.bgPixel)}: ` +
        `${formatRatio(result.ratio)}:1, AA ${verdict(result.aaMin)}, AAA ${verdict(result.aaaMin)}`;
    };
    const { large, fontSize } = current;
    const size = `${Math.round(fontSize)}px, ${large ? "large" : "normal"} text`;
    const other = otherState(current);
    if (!showsState(current)) {
      const line = describe(current);
      return `${line[0].toUpperCase()}${line.slice(1)} (${size}).`;
    }
    const lines = [`${stateName(current)}: ${describe(current)} (${size}).`];
    if (other) lines.push(`${stateName(other)}: ${describe(other)}.`);
    return lines.join("\n");
  };

  // The parts of a control or icon (border, fill, icon colour), each against
  // what's behind it, with the nearest passing shades for any that fail.
  const nonTextSection = ({ parts, bgPixel }) => {
    const rows = parts.map(({ label, colour, ratio }) =>
      colourRow(label, colour, [h("span", { class: "muted" }, ` ${formatRatio(ratio)}:1 `), check("AA", ratio >= NON_TEXT_MIN)]));
    rows.push(colourRow("Behind", bgPixel));
    const fixes = parts.filter((p) => p.fix).map(({ label, fix }) =>
      colourRow(label, fix.colour, `${formatRatio(fix.ratio)}:1`));
    const failing = parts.some((p) => p.ratio < NON_TEXT_MIN);
    return [
      h("div", { class: "colours" }, rows),
      fixes.length ? h("div", { class: "muted section" }, "Nearest shades that pass AA:") : null,
      fixes.length ? h("div", { class: "colours" }, fixes) : null,
      failing ? h("div", { class: "muted" }, "Only the parts needed to see it, or tell what it is, must pass.") : null
    ].filter(Boolean);
  };

  const renderNonText = (current) => {
    const { result, target } = current;
    const meta = [target.kind === "icon" ? "Icon" : "Control"];
    if (isInteractive(target.el)) meta.push(stateName(current));
    const parts = [
      h("div", { class: "muted" }, meta.join(" · ")),
      h("div", { class: "muted" }, NON_TEXT_LEVELS)
    ];
    if (result.parts.length) parts.push(...nonTextSection(result));
    else parts.push(h("div", { class: "muted" }, "No border, fill or icon colour to measure in this state."));
    if (state.pinned && isInteractive(target.el) && current.hovered) {
      parts.push(h("div", { class: "muted" }, "Move the pointer off it to measure its default state."));
    }
    if (state.pinned && result.parts.length) {
      parts.push(h("div", { class: "actions" },
        copyButton(summaryText(current), "Copy a summary of this result", "Copy summary")));
    }
    return { title: h("strong", null, "Non-text contrast"), parts };
  };

  // The nearest passing shades, changing one colour. At AAA, colours of middle
  // lightness can't reach 7:1 against anything, not even black or white, so
  // one or both suggestions can be missing: say why rather than leave a gap.
  const suggestions = ({ fix, level, target }) => {
    const name = levelName(level);
    const { text: textFix, background: bgFix } = fix;
    const row = (label, shade) => colourRow(label, shade.colour, `${formatRatio(shade.ratio)}:1`);
    const muted = (message) => h("div", { class: "muted" }, message);
    if (textFix && bgFix) {
      return [
        muted(`Nearest shades that pass ${name}, changing one colour:`),
        h("div", { class: "colours" }, row("Text", textFix), row("Background", bgFix))
      ];
    }
    if (textFix) {
      return [
        muted(`Nearest text shade that passes ${name}:`),
        h("div", { class: "colours" }, row("Text", textFix)),
        muted(`No background colour reaches ${target}:1 against this text, not even black or white.`)
      ];
    }
    if (bgFix) {
      return [
        muted(`Nearest background shade that passes ${name}:`),
        h("div", { class: "colours" }, row("Background", bgFix)),
        muted(`No text colour reaches ${target}:1 on this background, not even black or white.`)
      ];
    }
    return [muted(`Changing one colour can't reach ${target}:1, not even to black or white: both colours need to change.`)];
  };

  const renderMeasured = (current) => {
    const { result, large, fontSize, target: text } = current;
    const meta = [`${Math.round(fontSize)}px`, large ? "Large text" : "Normal text"];
    if (showsState(current)) meta.push(stateName(current));
    meta.push(`${levelName(result.level)} needs ${result.target}:1`);
    const parts = [
      h("div", { class: "checks" }, check("AA", result.ratio >= result.aaMin), check("AAA", result.ratio >= result.aaaMin)),
      h("div", { class: "muted" }, meta.join(" · ")),
      h("div", { class: "colours" },
        colourRow("Text", result.textPixel),
        colourRow("Background", result.bgPixel))
    ];

    const notes = [];
    if (text.isPlaceholder) notes.push("Placeholder text.");
    if (result.picked) notes.push("Background picked with the eyedropper.");
    if (result.usesTransparency) notes.push("Colours are shown as rendered, with transparency blended in.");
    if (state.pinned && isInteractive(text.el) && !result.picked) {
      if (!current.other && current.hovered) notes.push("Move the pointer off the text to measure its default state.");
      else if (current.other?.result.ratio && !otherState(current)) notes.push("Hover doesn't change the colours.");
    }
    if (notes.length) parts.push(h("div", { class: "muted" }, notes.join(" ")));

    if (result.fix) {
      parts.push(h("div", { class: "section" }, suggestions(result)));
    }

    // A form field's border or fill, which shows where the field is.
    if (current.boundary) {
      parts.push(h("div", { class: "section" },
        h("div", null, h("strong", null, "Field boundary")),
        h("div", { class: "muted" }, NON_TEXT_LEVELS),
        nonTextSection(current.boundary)));
    }

    // The other state (hover or default), once both have been measured.
    const other = otherState(current);
    if (other) {
      const { result: o } = other;
      parts.push(h("div", { class: "section" },
        h("div", null, h("strong", null, `${stateName(other)}: ${formatRatio(o.ratio)}:1`)),
        h("div", { class: "checks" }, check("AA", o.ratio >= o.aaMin), check("AAA", o.ratio >= o.aaaMin)),
        h("div", { class: "colours" },
          colourRow("Text", o.textPixel),
          colourRow("Background", o.bgPixel))));
    }

    if (state.pinned) {
      parts.push(h("div", { class: "actions" },
        copyButton(summaryText(current), "Copy a summary of this result", "Copy summary"),
        levelSwitch()));
    }
    return { title: h("span", { class: "ratio" }, `${formatRatio(result.ratio)}:1`), parts };
  };

  const renderUnmeasurable = (current) => {
    const { result } = current;
    const canPick = typeof window.EyeDropper === "function" && result.textColour;
    const parts = [h("div", { class: "muted" }, result.reason)];

    if (result.textColour) {
      const alpha = result.textColour.a < 1 ? `at ${Math.round(result.textColour.a * 100)}% opacity` : null;
      parts.push(h("div", { class: "colours" }, colourRow("Text", result.textColour, alpha)));
    }
    if (state.pinned && canPick) {
      parts.push(h("div", { class: "actions" },
        h("button", { type: "button", onClick: pickBackground }, "Pick the background colour")));
    }
    return { title: h("strong", null, "Can't measure contrast"), parts, canPick };
  };

  const render = () => {
    const current = state.current;
    const { tip } = ui;
    // A pinned tooltip can be re-rendered while a button or link in it has focus: keep it there.
    const focused = ui.root.activeElement;
    const buttonKey = (b) => b.getAttribute("aria-label") || b.textContent;
    const focusKey = focused && tip.contains(focused) ? buttonKey(focused) : null;
    let rendered;
    if (current.result.reason) rendered = renderUnmeasurable(current);
    else if (current.result.nonText) rendered = renderNonText(current);
    else rendered = renderMeasured(current);
    const { title, parts, canPick } = rendered;

    const closeButton = state.pinned
      ? h("button", { type: "button", class: "close", "aria-label": "Unpin", onClick: unpin }, "✕")
      : null;

    let hint;
    if (state.pinned) hint = "Esc to unpin";
    else if (canPick) hint = "Click to pin and pick the background colour · Esc to turn off";
    else hint = "Click to pin · Esc to turn off";

    tip.replaceChildren(
      h("div", { class: "head" }, title, closeButton),
      ...parts,
      h("div", { class: "muted hint" }, h("span", null, hint), state.pinned ? paletteLink() : null)
    );
    tip.classList.toggle("pinned", state.pinned);
    if (state.pinned) {
      tip.setAttribute("role", "dialog");
      tip.setAttribute("aria-label", "Colour contrast details");
    } else {
      tip.removeAttribute("role");
      tip.removeAttribute("aria-label");
    }
    tip.hidden = false;
    if (focusKey !== null) {
      const buttons = [...tip.querySelectorAll("button, a")];
      (buttons.find((b) => buttonKey(b) === focusKey) || tip.querySelector(".close"))
        ?.focus({ preventScroll: true });
    }
  };

  // Next to the pointer, flipped to the other side near the edges of the window.
  const placeTip = (x, y) => {
    const { tip } = ui;
    const margin = 8;
    const offset = 14;
    const viewW = document.documentElement.clientWidth || window.innerWidth;
    const viewH = document.documentElement.clientHeight || window.innerHeight;
    const w = tip.offsetWidth;
    const hgt = tip.offsetHeight;

    let left = x + offset;
    if (left + w > viewW - margin) left = x - offset - w;
    left = Math.max(margin, Math.min(left, viewW - margin - w));

    let top = y + offset;
    if (top + hgt > viewH - margin) top = y - offset - hgt;
    top = Math.max(margin, Math.min(top, viewH - margin - hgt));

    // A tooltip too tall for the space above or below the pointer ends up over
    // it, covering the text being inspected: move it beside the text instead,
    // or at least beside the pointer.
    const coversPointer = top < y + offset && top + hgt > y - offset;
    const box = state.current?.target.el.getBoundingClientRect();
    if (coversPointer && box) {
      if (box.right + offset + w <= viewW - margin) left = box.right + offset;
      else if (box.left - offset - w >= margin) left = box.left - offset - w;
      else if (x + offset + w <= viewW - margin) left = x + offset;
      else left = Math.max(margin, x - offset - w);
    }

    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
  };

  // Keeps a pinned tooltip inside the window after its content changes size.
  const keepTipInView = () => {
    const { tip } = ui;
    const rect = tip.getBoundingClientRect();
    const viewW = document.documentElement.clientWidth || window.innerWidth;
    const viewH = document.documentElement.clientHeight || window.innerHeight;
    tip.style.left = `${Math.max(8, Math.min(rect.left, viewW - 8 - rect.width))}px`;
    tip.style.top = `${Math.max(8, Math.min(rect.top, viewH - 8 - rect.height))}px`;
  };

  const showHighlight = (el) => {
    const rect = el.getBoundingClientRect();
    Object.assign(ui.highlight.style, {
      left: `${rect.left - 2}px`,
      top: `${rect.top - 2}px`,
      width: `${rect.width + 4}px`,
      height: `${rect.height + 4}px`
    });
    ui.highlight.hidden = false;
  };

  // Keeps the highlight on the element while transitions run, for links that
  // move or grow on hover.
  const followHighlight = () => {
    cancelAnimationFrame(state.followFrame);
    state.followFrame = 0;
    const step = () => {
      state.followFrame = 0;
      if (!ui || !state.current || ui.highlight.hidden) return;
      showHighlight(state.current.target.el);
      if (runningTransitions().length) state.followFrame = requestAnimationFrame(step);
    };
    if (runningTransitions().length) state.followFrame = requestAnimationFrame(step);
  };

  const hideUI = () => {
    if (!ui) return;
    ui.highlight.hidden = true;
    ui.tip.hidden = true;
  };

  // ===========================================================================
  // Inspecting
  // ===========================================================================

  const state = {
    active: false,
    pinned: false,
    // What's being inspected (see takeMeasurement): { target, result, boundary,
    // large, fontSize, hovered, other }, where `other` is the last measurement
    // of it in its other state (hover or default).
    current: null,
    pinPoint: null, // where it was clicked to pin it, relative to its element's box
    level: "aa", // the WCAG level the suggestions aim for: "aa" or "aaa"
    pendingMove: null,
    frame: 0,
    followFrame: 0
  };

  // `target` is either text, from getTextUnderPointer(), or an icon or control,
  // from getNonTextUnderPointer(), which has a `kind`.
  const takeMeasurement = (target, x, y, hovered) => {
    const style = getComputedStyle(target.el);
    const large = isLargeText(style);
    const result = target.kind ? measureNonText(target, x, y) : withVerdict(measure(target, x, y), large);
    // A form field's border or fill is what shows where the field is.
    const boundary = !target.kind && target.el.matches(FORM_FIELDS)
      ? measureNonText({ el: target.el, kind: "control", from: target.el }, x, y)
      : null;
    return {
      target,
      result,
      boundary: boundary?.parts?.length ? boundary : null,
      large,
      fontSize: parseFloat(style.fontSize),
      hovered,
      other: null
    };
  };

  const findTarget = (path, x, y) => getTextUnderPointer(path, x, y) ?? getNonTextUnderPointer(path, x, y);

  // A control with no border, fill or icon colour to measure shows nothing.
  const hasSomethingToShow = (target, x, y) => {
    if (!target.kind) return true;
    const result = measureNonText(target, x, y);
    return !result.nonText || result.parts.length > 0;
  };

  const setCurrent = (current) => {
    state.current = current;
    api.lastResult = current?.result ?? null;
    return current;
  };

  // The level is kept in the extension's storage, so it is the same in every
  // tab and frame, and remembered. (The test page has no extension storage.)
  const levelStorage = globalThis.chrome?.storage?.local ?? null;

  const applyLevel = (level) => {
    level = level === "aaa" ? "aaa" : "aa";
    if (level === state.level) return;
    state.level = level;
    const current = state.current;
    if (!current) return;
    current.result = withVerdict(current.result, current.large);
    if (current.other) current.other.result = withVerdict(current.other.result, current.other.large);
    api.lastResult = current.result;
    if (ui && !ui.tip.hidden) {
      render();
      keepTipInView();
    }
  };

  // Storage calls throw once the extension has been reloaded or removed.
  const setLevel = (level) => {
    applyLevel(level);
    try {
      levelStorage?.set({ level: state.level }).catch(() => {});
    } catch {
      // Keep the level for this page only.
    }
  };

  const loadLevel = () => {
    try {
      levelStorage?.get("level").then(({ level }) => applyLevel(level)).catch(() => {});
    } catch {
      // Keep the current level.
    }
  };

  const onStorageChanged = (changes, area) => {
    if (area === "local" && changes.level) applyLevel(changes.level.newValue);
  };

  const inspectAt = (path, x, y) => {
    const target = findTarget(path, x, y);
    const measured = target && takeMeasurement(target, x, y, true);
    const empty = measured?.result.nonText && measured.result.parts.length === 0;
    return setCurrent(measured && !empty ? measured : null);
  };

  // Measures the pinned text again, at the point where it was pinned. Called
  // when the pointer moves on or off the text, which can change its colours
  // through :hover styles.
  const remeasurePinned = (hovered) => {
    const previous = state.current;
    if (!state.pinned || !previous || !ui) return;
    const box = previous.target.el.getBoundingClientRect();
    const x = box.left + state.pinPoint.dx;
    const y = box.top + state.pinPoint.dy;
    if (x < 0 || y < 0 || x >= window.innerWidth || y >= window.innerHeight) return; // Scrolled out of view.
    const next = takeMeasurement(previous.target, x, y, hovered);
    next.other = hovered === previous.hovered ? previous.other : { ...previous, other: null };
    setCurrent(next);
    render();
    keepTipInView();
    showHighlight(next.target.el);
    followHighlight();
  };

  // While pinned, the pointer moving on or off the text changes its state.
  // :hover applies to the whole link or button, so moving within it, off the
  // text or icon itself, doesn't count as moving off.
  const trackPinnedHover = (path) => {
    const current = state.current;
    if (!current || current.result.picked) return;
    const hovered = path.includes(current.target.el.closest(INTERACTIVE) ?? current.target.el);
    if (hovered !== current.hovered) remeasurePinned(hovered);
  };

  const showAt = (x, y) => {
    showHighlight(state.current.target.el);
    render();
    placeTip(x, y);
    raiseAbove(state.current.target.el);
    followHighlight();
  };

  const pin = (x, y) => {
    state.pinned = true;
    const box = state.current.target.el.getBoundingClientRect();
    state.pinPoint = { dx: x - box.left, dy: y - box.top };
    render();
    placeTip(x, y); // Pinned, it has more in it: place it again.
    ui.tip.querySelector(".close")?.focus({ preventScroll: true });
  };

  const unpin = () => {
    state.pinned = false;
    hideUI();
  };

  async function pickBackground() {
    const current = state.current;
    let picked;
    try {
      picked = parseColour((await new EyeDropper().open()).sRGBHex);
    } catch {
      return; // Cancelled with Esc.
    }
    if (state.current !== current || !ui) return;
    const textPixel = blend(current.result.textColour, picked, current.result.textColour.a);
    current.result = withVerdict({
      ratio: contrastRatio(textPixel, picked),
      textPixel,
      bgPixel: picked,
      textColour: current.result.textColour,
      usesTransparency: current.result.textColour.a < 1,
      picked: true
    }, current.large);
    api.lastResult = current.result;
    render();
    keepTipInView();
  }

  const isFromUI = (e) => ui && e.composedPath().includes(ui.host);

  // Mouse moves are handled at most once per frame.
  // Moves over the tooltip count too: while pinned, they take the pointer off the text.
  const onMouseMove = (e) => {
    if (!state.pinned && isFromUI(e)) return;
    state.pendingMove = { path: e.composedPath(), x: e.clientX, y: e.clientY };
    if (!state.frame) state.frame = requestAnimationFrame(processMove);
  };

  const processMove = () => {
    state.frame = 0;
    const move = state.pendingMove;
    if (!move || !ui) return;
    if (state.pinned) {
      trackPinnedHover(move.path);
      return;
    }
    if (inspectAt(move.path, move.x, move.y)) showAt(move.x, move.y);
    else hideUI();
  };

  // While the inspector is on, a click on anything it inspects (text, a
  // control or an icon) pins its tooltip instead of doing what it normally
  // would (such as following a link). A click elsewhere unpins it.
  const onPointerEvent = (e) => {
    if (isFromUI(e) || (e.type !== "click" && e.button !== 0)) return;
    // Clicks from the keyboard (Enter or Space on a focused button) and from
    // assistive technology have no pointer behind them: let them through.
    if (e.type === "click" && e.isTrusted && e.detail === 0) return;
    const path = e.composedPath();
    const target = findTarget(path, e.clientX, e.clientY);
    const inspectable = target && hasSomethingToShow(target, e.clientX, e.clientY);
    if (!inspectable && !state.pinned) return;

    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.type !== "click") return;

    if (inspectable && inspectAt(path, e.clientX, e.clientY)) {
      state.pinned = false;
      showAt(e.clientX, e.clientY);
      pin(e.clientX, e.clientY);
    } else {
      unpin();
    }
  };

  const onKeyDown = (e) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (state.pinned) {
      unpin();
      return;
    }
    setActive(false);
    // Tell background.js, so it turns the inspector off in the other frames
    // and updates the toolbar badge.
    try {
      chrome.runtime.sendMessage({ type: "colour-contrast-inspector:stop" })?.catch?.(() => {});
    } catch {
      // Not running as an extension (e.g. the test page).
    }
  };

  // Scrolling or resizing: a pinned tooltip stays (inside the window), an unpinned one hides.
  const onScroll = () => {
    if (state.pinned && state.current) {
      showHighlight(state.current.target.el);
      keepTipInView();
    } else {
      hideUI();
    }
  };

  const onLeave = () => {
    if (state.pinned) trackPinnedHover([]);
    else hideUI();
  };

  const LISTENERS = [
    ["mousemove", onMouseMove, { capture: true, passive: true }],
    ["pointerdown", onPointerEvent, { capture: true }],
    ["mousedown", onPointerEvent, { capture: true }],
    ["pointerup", onPointerEvent, { capture: true }],
    ["mouseup", onPointerEvent, { capture: true }],
    ["click", onPointerEvent, { capture: true }],
    ["keydown", onKeyDown, { capture: true }],
    ["scroll", onScroll, { capture: true, passive: true }],
    ["resize", onScroll, { passive: true }]
  ];

  const setActive = (on) => {
    on = Boolean(on);
    if (on === state.active) return;
    state.active = on;
    api.active = on;

    if (on) {
      createUI();
      for (const [type, fn, opts] of LISTENERS) window.addEventListener(type, fn, opts);
      document.addEventListener("mouseleave", onLeave);
      loadLevel();
      globalThis.chrome?.storage?.onChanged?.addListener(onStorageChanged);
    } else {
      globalThis.chrome?.storage?.onChanged?.removeListener(onStorageChanged);
      for (const [type, fn, opts] of LISTENERS) window.removeEventListener(type, fn, opts);
      document.removeEventListener("mouseleave", onLeave);
      cancelAnimationFrame(state.frame);
      cancelAnimationFrame(state.followFrame);
      Object.assign(state, { pinned: false, current: null, pinPoint: null, pendingMove: null, frame: 0, followFrame: 0 });
      destroyUI();
    }
  };

  const api = {
    active: false,
    setActive,
    lastResult: null,
    // Used by test/index.html.
    debug: {
      get pinned() { return state.pinned; },
      // Handles a pending mouse move now rather than on the next frame.
      flush: () => {
        if (!state.frame) return;
        cancelAnimationFrame(state.frame);
        processMove();
      },
      get level() { return state.level; },
      // Clicks a button in the tooltip, found by its text.
      pressButton: (text) => {
        const button = ui && [...ui.tip.querySelectorAll("button")].find((b) => b.textContent === text);
        button?.click();
        return Boolean(button);
      },
      boundary: () => state.current?.boundary ?? null,
      copySummaryText: () =>
        (state.current?.result.ratio || state.current?.result.nonText ? summaryText(state.current) : null),
      tooltipText: () => (ui && !ui.tip.hidden ? ui.tip.textContent.replace(/\s+/g, " ").trim() : ""),
      tooltipRect: () => ui?.tip.getBoundingClientRect(),
      // "scrollHeight/clientHeight": the tooltip scrolls when the first is larger.
      tipScroll: () => (ui ? `${ui.tip.scrollHeight}/${ui.tip.clientHeight}` : ""),
      tooltipFontSize: () => ui && getComputedStyle(ui.tip).fontSize,
      tooltipBackground: () => ui && getComputedStyle(ui.tip).backgroundColor,
      highlightRect: () => (ui && !ui.highlight.hidden ? ui.highlight.getBoundingClientRect() : null)
    }
  };
  window.__contrastInspector = api;
})();
