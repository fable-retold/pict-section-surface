# The contracts

Three things a host meets, each held by the module's tests.

## The escaping contract

`{~D:~}` does not escape, and every template the module ships prints `Record.*` with it. So:

- `shape()` answers escaped strings. Run every string that came from a manifest, an answer or a person through
  `pContext.escape()` (`Model.escape`). It escapes text, numbers and booleans, and answers an empty string for
  anything else rather than turning it into one.
- Every inline handler argument is an integer, or `this.value`. A handler never takes an identifier from the markup;
  it looks its row up by that integer, usually in `pContext.Shared`.
- Strings a set's hooks answer are raw. The view escapes the status line's Text and Detail before drawing them. The
  title (the `title` hook's answer joined with the surface's Name) goes to `SetTitle` unescaped, as plain text for
  `document.title`; a `SetTitle` that writes it into markup escapes it itself.
- A status line's Href must be a same-page link, a hash or a path. `//host`, a backslash, and anything with spaces,
  quotes or angle brackets draws as text with no link.
- A Note's Markdown is drawn only through the host's `RenderMarkdown` callback, which should treat it as untrusted
  text with images off; the view says so in its third argument, `{ Untrusted: true, Images: false }`. With no
  callback it is drawn as escaped plain text.
- The model refuses text-direction characters in all text, and control characters other than tab, newline and
  carriage return, which only multi-line text may hold, so a label cannot be spoofed.

## The scroller contract

Below `NarrowBelowPX` (600px by default) the page takes its phone layout: a 16px gutter, 44px targets (48px in the
bar), 16px inputs so iOS does not zoom, and the bar as the root's last child with `position: sticky`.

- The bar sticks inside the host's scroller, the nearest ancestor that scrolls. No ancestor between the `.psurf` root
  and that scroller may hide overflow, or the bar sticks to that ancestor instead and stays put.
- A host whose layout cannot meet that sets `StickyFallback: true`, and the bar takes `position: fixed`. Then
  `--psurf-bar-space` (140px) pads the bottom of the page so the bar does not cover the last panel; a host whose bar
  runs taller raises it.
- An element a type marks with `data-surface-entry` is scrolled into view once per entry into a route.
  `--psurf-scroll-margin` leaves room around it for fixed chrome above or below the scroller.
- A field marked `data-surface-autofocus` takes focus once per entry, on a fine pointer only, so a phone does not
  raise its keyboard.
- While a field in the page has focus, a repaint waits for focus to leave, so a poll that answers the page, or a
  failed read, never wipes what someone is typing. A read that turns the page into another state (Missing, Invalid,
  Refused) replaces it at once.

## CSS

Every color, spacing, radius, layer and type value is a pict-section-theme token with a fallback. The color
fallbacks are pict-section-theme's own neutral default (pict-default, light), so a host with no theme gets a plain
page; the spacing, radius and type fallbacks are this module's own. Below the narrow width the phone layout uses fixed
sizes rather than tokens: a 16px gutter, 44px targets (48px in the bar) and 16px inputs.

Four custom properties are the host's to set: `--psurf-max-width` (860px), `--psurf-bar-background` (the panel
color), `--psurf-scroll-margin` (0) and `--psurf-bar-space` (140px, the room below the page for the fixed bar when
`StickyFallback` is on). Hosts restyle by descendant selector under their `RootClass`. Icons are sized by font-size on
their `.psurf-icon` wrapper.
