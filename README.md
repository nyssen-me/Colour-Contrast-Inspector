# Colour Contrast Inspector

A Chrome extension that shows the colour contrast of any text on a page as you hover over it, and whether it passes the [WCAG 2.2](https://www.w3.org/TR/WCAG22/#contrast-minimum) contrast requirements. It also checks the borders, fills and icons of controls. When a colour fails, it suggests the nearest colours that pass.

![Extension icon](icons/icon128.png)

It's a companion to the [Accessible Colour Palette Contrast Checker](https://accessiblepalette.uk/): use the palette checker to choose colours that work together, then use this extension to check how they turn out on a live page.

## Install

**[Install Colour Contrast Inspector from the Chrome Web Store](https://chromewebstore.google.com/detail/colour-contrast-inspector/icgghjjcniihoepieedekiegaojgfeod)**. It's free, and Chrome keeps it up to date.

### Install from this repository

To try changes that aren't on the Chrome Web Store yet, load the extension from this folder:

1. Download or clone this repository.
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and choose the folder that contains `manifest.json`.

## Use

1. Turn the inspector on for the current tab: click the extension's icon, or press **Alt+Shift+C**. The icon shows an **ON** badge while it's on.
2. Hover over any text. The text is outlined and a tooltip shows:
   - the contrast ratio, for example `4.83:1`
   - whether it passes **AA** and **AAA**, as ✓ Pass or ✗ Fail
   - the font size, whether WCAG counts it as large text, and the ratio it needs for your chosen level (AA unless you change it)
   - the text and background colours, as swatches and hex values
   - when it fails your chosen level, the nearest shades that pass: one for the text colour, one for the background colour
3. **Click** the text to pin the tooltip. A pinned tooltip has **Copy** buttons for every colour, a **Copy summary** button for pasting into a bug report, and a **Level** switch to choose whether the suggestions aim for **AA** or **AAA**. It also has a link to the [palette checker](https://accessiblepalette.uk/), which opens in a new tab. While the inspector is on, clicking text, a control or an icon pins the tooltip instead of following links or pressing buttons. Links and buttons still work from the keyboard (Enter or Space) and with assistive technology.
4. Press **Esc** to unpin the tooltip, and **Esc** again to turn the inspector off. Clicking the icon or pressing **Alt+Shift+C** also turns it off.

### Hover and default states

Links and buttons often change colour when the pointer is over them, so hovering one measures its **hover state**. To check its **default state** too, click it to pin the tooltip, then move the pointer off it, for example onto the tooltip. The text is measured again at the same spot, and the tooltip shows the state it's in now, with the other state below it. Move the pointer back over the text to switch back.

For links, buttons and other controls, the tooltip names the state it measured, and says when hover doesn't change the colours. If the colours fade from one state to the other (a CSS transition), the inspector measures the colours the fade ends on, so the numbers don't change while it plays. The outline follows links that move or grow on hover. **Copy summary** includes both states.

Hovering a control or an icon, rather than text, shows its [non-text contrast](#non-text-contrast). Nothing is shown over empty space, images or decorative boxes.

You can change the keyboard shortcut at `chrome://extensions/shortcuts`.

The tooltip's text size follows the font size in Chrome's settings (**Settings → Appearance → Font size**), whatever size the page uses for its own text, and it grows with page zoom. A pinned tooltip that is taller than the window scrolls inside itself.

## What it checks

| Text | AA needs | AAA needs |
| --- | --- | --- |
| Normal text | 4.5:1 | 7:1 |
| Large text: at least 24px, or at least 18.66px and bold | 3:1 | 4.5:1 |

The ratio shown is rounded down, never up, because WCAG doesn't allow rounding: a ratio of 4.499:1 fails AA, so it shows as `4.49:1`.

### Non-text contrast

Controls and icons need **3:1** against what's next to them ([WCAG 1.4.11](https://www.w3.org/TR/WCAG22/#non-text-contrast)), at both AA and AAA. Hover one, away from any text, and the tooltip shows each of its colours against what's behind it:

- **Controls** (links, buttons, form fields, and elements with roles such as checkbox or switch): the **border** and the **fill** (background colour)
- **SVG icons**: the **icon** colour (its fill, or its stroke if it has no fill). Anywhere inside the icon works, including the gaps between its lines

Each colour is marked **AA ✓ Pass** or **AA ✗ Fail**. Non-text contrast is an AA requirement and WCAG has no stricter AAA version, so 3:1 is the target whichever level you choose with the **Level** switch. For a colour that fails, it suggests the nearest shade that passes, as for text. A form field's tooltip, which is about the text in it, also shows the field's border and fill under **Field boundary**. That's because a field's boundary is often the only thing that shows where it is.

WCAG only needs 3:1 for the parts you need to see to find the control or understand the icon, and the inspector can't tell which parts those are. A button with a clear text label needs no border or fill at all, for example. So the tooltip shows a ratio for each part and leaves that judgement to you. Borders and backgrounds of elements that aren't controls, such as cards and dividers, aren't checked, because WCAG doesn't require them to have any contrast.

Checkboxes, radio buttons, sliders and other controls the browser draws itself show **Can't measure contrast**, because a page can't read the colours the browser uses.

## How it measures

The inspector works out the colours that are actually painted on screen, not just the CSS values on the element:

- **Any CSS colour format.** Colours written as `oklch()`, `lab()`, `color(display-p3 …)` and so on are converted to sRGB, as WCAG requires.
- **Transparency.** Semi-transparent text colours, semi-transparent backgrounds and `opacity` on the text or any element around it are blended into the result. The hex values shown are the colours as rendered, after blending.
- **What's really behind the text.** The background comes from every element under the pointer, including positioned panels and overlays that aren't the text's parent.
- **Form fields.** Text typed into inputs, text areas and selects is measured, and so is placeholder text, which is labelled as such.
- **Shadow DOM.** Text inside web components is measured.
- **Frames.** Text inside frames on the page is measured.
- **`-webkit-text-fill-color`** is used instead of `color` when a page sets it.

When the colours can't be known from CSS alone, the tooltip says **Can't measure contrast** instead of showing a number that could be wrong. That happens when:

- the text sits over a background image, a gradient, or an image, video or canvas
- the text itself is filled with an image or gradient (`background-clip: text`)
- a CSS filter or blend mode changes the colours (`drop-shadow()` is fine)
- the text is SVG text

For text over an image or gradient, pin the tooltip and click **Pick the background colour**. Chrome's eyedropper opens: click the part of the background you want to check against, such as its lightest or darkest point.

### Suggested colours

When a pair fails the level you've chosen, the tooltip suggests two fixes, each changing only one colour:

- the nearest shade of the **text** colour that passes against the current background
- the nearest shade of the **background** colour that passes against the current text

Each suggestion keeps the colour's hue and only makes it lighter or darker (in the OKLCH colour space), so it still looks like the same colour. Brand colours are often fixed, so you choose which of the two to change. At AAA, colours of middle lightness (such as mid-grey) can't reach 7:1 against anything, not even black or white. So sometimes only one of the two colours can be changed to pass, and the tooltip suggests that one and says why there's no suggestion for the other. If neither can, it says both colours need to change.

The suggestions aim for **AA** unless you choose **AAA** with the **Level** switch in a pinned tooltip, as in the palette checker. Your choice is remembered and applies in every tab. The AA and AAA results are always both shown, whichever level you choose.

## Privacy

The extension only runs on a tab when you turn it on there. It doesn't collect or send any data, and it makes no network requests. The only thing it stores is your AA or AAA choice, in Chrome's storage for the extension on your computer. It only writes to the clipboard when you click a Copy button. See the full [privacy policy](PRIVACY.md).

## Limitations

- Text shadows and `-webkit-text-stroke` are not taken into account.
- In a frame, the tooltip can only use the frame's own space, so in a small frame it may need scrolling or be cropped at the sides.
- Frames added to the page after the inspector is turned on aren't inspected until you turn it off and on again.
- Frames from other sites may not be inspected, because the extension only gets access to the site you turned it on for.
- Chrome doesn't allow extensions to run on `chrome://` pages or the Chrome Web Store. The icon's tooltip says so when you try.
- It works by hovering with a mouse: there's no keyboard way to inspect text yet, so focus styles (`:focus`, `:focus-visible`), including focus indicators, aren't measured.
- Non-text contrast compares each colour with what's behind the control. It doesn't compare a border with the control's own fill, and it doesn't measure icons drawn with images, icon fonts (those are measured as text), or CSS masks and background images.
- Colours that keep changing through a CSS animation (`@keyframes`), such as a pulsing button, are measured as they are at that moment. Transitions are handled (see [Hover and default states](#hover-and-default-states)).
- Hover styles set on a larger area, such as a whole card (`.card:hover a`), still apply while the pointer is anywhere on that area. Move the pointer onto the tooltip to measure the default state.
- For pages that set no background colour at all, the background is assumed to be white, or Chrome's dark default (`#121212`) when the page opts into a dark colour scheme.

## To do

- [ ] **Show an APCA score.** [APCA](https://git.apcacontrast.com/documentation/APCA_in_a_Nutshell) (Accessible Perceptual Contrast Algorithm) is a newer way of measuring contrast. It is being considered for WCAG 3, but it isn't part of any WCAG standard yet. Show it next to the WCAG 2.2 ratio, never instead of it, since WCAG 2.2 is what the law and audits use. It works differently from the WCAG ratio:
  - The score depends on which colour is the text and which is the background.
  - The score needed depends on the font size and weight.
  - The score can be negative: light text on a dark background gives a negative score.

## Testing

The [`test`](test) folder has three test pages:

| Page | What it tests |
| --- | --- |
| [`test/index.html`](test/index.html) | One example of every case above, with the expected result written under each |
| [`test/csp.html`](test/csp.html) | A page whose Content-Security-Policy blocks all styles: the tooltip must still be styled |
| [`test/frames.html`](test/frames.html) | Text inside a frame, and Esc in the frame turning the inspector off everywhere |

- **By hand:** serve the repository from a local web server, open a test page, turn the inspector on, and hover each example.
- **Automatically:** open `test/index.html?auto` or `test/csp.html?auto`. The page loads `content.js` itself, runs every check, and lists PASS or FAIL for each at the bottom. From the command line:

  ```sh
  chrome --headless --allow-file-access-from-files --virtual-time-budget=5000 --dump-dom "file:///path/to/repo/test/index.html?auto"
  ```

- **Screenshots:** `test/index.html?demo=19&pin` shows the pinned tooltip for example 19. Leave out `&pin` for the hover tooltip.

`test/frames.html` needs the extension itself, so it can only be checked by hand.

Simulated mouse events don't trigger `:hover`, so the automated run checks examples 20 and 21 (hover and default states) with a class that stands in for `:hover`. To check them with real hover and their colour fades, hover the links by hand: the ratio should stay the same from the moment the tooltip appears.

## Files

| File | Purpose |
| --- | --- |
| `manifest.json` | Extension manifest (Manifest V3) |
| `background.js` | Turns the inspector on and off in every frame of the tab, and keeps the toolbar badge up to date |
| `content.js` | The inspector: finds the text, works out the colours, and shows the highlight and tooltip |
| `icons/` | Toolbar and store icons. `icon.svg` is the source; the PNGs are drawn from it at each size |
| `test/` | Test pages (see [Testing](#testing)) |
| `PRIVACY.md` | Privacy policy, linked from the Chrome Web Store listing |
| `LICENSE` | MIT licence |

## Licence

[MIT](LICENSE). You're free to use, change and share the code, as long as you keep the copyright notice.
