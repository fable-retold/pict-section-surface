# pict-section-surface

A manifest drawn as a page of typed panels at a deep-linkable route, for Pict.

The page has a header (the surface's Name, one context line from the host, when it was read, and Refresh), a status
line, the panels in manifest order, and on a phone a sticky bar at the bottom. It polls only while something is in
flight, reads again when the tab comes back, and holds a repaint while a person is typing in a field, unless the read
turns the page into another state.

The module draws and nothing else. The host registers its panel types, gives it a data provider, and owns routing,
sessions and every request. The module makes no HTTP call, reads no session and opens no dialog.

## Install

```bash
npm install pict-section-surface
```

pict-view and pict-provider are its dependencies. The host brings pict, and pict-router if it wants the routes.

## Quick start

```javascript
const libSurface = require('pict-section-surface');

// The view adds the provider as 'Pict-Section-Surface' when the host has not.
pict.addView('Ops-Page', Object.assign({}, libSurface.PictViewSurface.default_configuration,
	{ DefaultDestinationAddress: '#Main', Prefixes: [ '/page' ] }), libSurface.PictViewSurface);

// Panel types, alone or bundled in a panel set, before the routes: a set's segments make routes.
pict.providers['Pict-Section-Surface'].registerPanelSet(tmpMySet);

// <prefix>/:key, plus <prefix>/:key/<segment>/:<segment> for each segment a set declares.
pict.views['Ops-Page'].addRoutes(pict.providers['Pict-Router']);
```

A host that wants to configure the provider adds it before the view:

```javascript
pict.addProvider('Pict-Section-Surface', libSurface.default_configuration, libSurface);
```

With no DataProvider the view reads `AppData.SurfaceStores[<view Hash>].Surfaces[<key>]` through the
InMemorySurfaceProvider, which validates each manifest against the registered types on every read. A page can run
from configuration alone:

```javascript
pict.AppData.SurfaceStores =
{
	'Ops-Page': { Surfaces: { welcome: { Name: 'Welcome', Panels: [ { Type: 'Note', Markdown: 'Hello.' } ] } } }
};
```

`#/page/welcome` then draws a page with one Note.

## What it exports

The provider is the main export, with the rest attached:

| Export | What it is |
|---|---|
| (main) | `PictProviderSurface`, the registry of panel types and panel sets, and the CSS |
| `default_configuration` | the provider's defaults |
| `PictViewSurface` | the page view |
| `Model` | the pure model: `validate`, `checkText`, `checkKeys`, `escape` and the limits. No DOM and no require, so a Node server can share it |
| `Routes` | the pure route grammar, `Prefix/Key[/Segment/Value]` |
| `Nav` | `navNodes`, the Nav blocks of a list of surfaces as nav entries |
| `SurfaceDataProvider`, `InMemorySurfaceProvider` | the data seam |
| `Types.Note` | the one built-in panel type |

A server that validates manifests can require the model alone:
`require('pict-section-surface/source/SurfaceModel.js')`.

## A manifest

```json
{ "Name": "Ops", "Panels": [ { "Type": "Note", "Title": "Read me", "Markdown": "Hello." } ] }
```

`Model.validate(pManifest, { Registry })` answers `{ Ok, Errors: [ { Path, Message } ], Manifest }`. Unknown keys
are refused at every level with their path, a value that is not plain is refused without being turned into a string,
and `Manifest` is a normalized copy that holds known keys only. The defaults are 12 panels and 64KB. The optional
`Nav` block (`{ Group, Name, Icon, Order }`) is refused unless the caller passes `AllowNav: true`.

## Panel types and panel sets

A panel type is a plain object, never a view:

```javascript
{
	Type: 'Steps',                       // /^[A-Z][A-Za-z0-9]{0,31}$/
	Keys: { Steps: { DataType: 'Array', Required: true, MinLength: 1 } },
	validatePanel: null,                 // optional (pPanel, pPath, fError, pHelpers), for nested shapes
	Templates: [ { Hash: 'Demo-Body-Steps', Template: '...' } ],
	BodyTemplate: 'Demo-Body-Steps',     // or bodyTemplate(pPanel, pContext)
	CSS: '',
	shape: function (pPanel, pIndex, pContext) { return { /* the escaped record the body draws */ }; },
	onAfterPaint: null,                  // optional (pSelector, pBody, pContext)
	Handlers: { open: function (pRow, pContext, pValue) { } }
}
```

A Keys descriptor is `{ DataType: 'String'|'Integer'|'Boolean'|'Array', Required, MinLength, MaxLength, Multiline,
Pattern, PatternMessage, Minimum, Maximum, Const }`. An Array's entries are copied as JSON; their shape is the
type's to check in `validatePanel`.

A panel set is a host's bundle of panel types, with the hooks that belong to the page rather than to one panel:

```javascript
{
	Name: 'Demo',
	Types: [ tmpStepsType ],
	Segments: { step: { Pattern: '^[a-z0-9-]{1,32}$' } },
	Templates: [], CSS: '', Handlers: {},
	validateSurface: null,   // optional (pManifest, fError, pHelpers), checks across panels
	project: null,           // one shared projection; every hook but onLeave reads it as pContext.Shared
	isInFlight: null,        // true keeps the one poll running
	statusLine: null,        // null, one line, or a list: { Text, Detail?, Href?, Tone?, AtMS? }
	bar: null,               // { Template, Record } for the sticky bar, or null
	title: null,             // this route's title, put before the surface Name, or null for the Name alone
	onLeave: null
}
```

Hooks run once per set, never once per panel. `registerPanelType(pType)` wraps a lone type in a set of one named
after the type. The built-in Note lives in the set `Core`; `DisableBuiltins` leaves it out. Templates go into the
TemplateProvider when the set is registered, so a type registered after the view still renders.

Inline handlers go through one door: `act('<Type or set Name>', '<handler>', <integer>[, this.value])`. A type's
Handlers are tried first, then its set's. A handler is called as `(pRow, pContext, pValue)`.

Every hook except the two validators, and every `shape()` and handler, gets a context: `View`, `Pict`, `ViewHash`,
`Answer`, `Surface`, `Route`, `State` (the set's own, cleared on a new page and on `leave()`), `Shared` (what
`project()` answered; null in `onLeave`), `NowMS`, `Holds`, and the helpers `escape`, `ago`, `clock`, `age`,
`hrefFor`, `openSegment`, `closeSegment`, `hold`, `isHeld`, `refresh`, `repaint`, `toast`, `renderMarkdown` and
`hasIcon`. `project()` runs each time the view builds a set's context, so keep it pure and cheap.

The two validators run in the pure model, which a server can share, so they get no view context.
`validatePanel(pPanel, pPath, fError, pHelpers)` may answer an object of the type's own Keys to replace their
normalized values. `validateSurface(pManifest, fError, pHelpers)` checks across panels. Both refuse by calling
`fError(pPath, pMessage)`. pHelpers holds `checkText`, `checkKeys`, `escape` and `Manifest`, plus `Panel` and `Index`
for validatePanel and `Normalized` for validateSurface.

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

## The data seam

The view reads through an object with one method, so how a host fetches, authenticates and maps its errors stays in
the host:

```javascript
read(pRequest)   // pRequest = { Key, Route, Previous, Reason: 'open'|'refresh'|'poll'|'visible'|'focus' }
```

It resolves an Answer, `{ Surface: { Key, Name, Version, Panels }, ...whatever the host's sets read }`, or rejects in
page terms: `{ State: 'Missing'|'Invalid'|'Refused'|'Failed', Sentence, Link: { Href, Text } | null,
Retry: 'refresh'|'reload'|null }`. No HTTP status enters the module.

## Host callbacks

Every one is optional, passed as a function in the view's options:

| Callback | Called as | Default |
|---|---|---|
| `Navigate` | `(pRoute, { Replace })`, the route without `#` | the router's `navigate`, else `location.hash` |
| `SetTitle` | `(pText)`, raw text, not escaped | the router's `setDocumentTitle`, else `document.title` |
| `Toast` | `(pKind, pText)` | pict-section-modal's toast when it is registered |
| `RenderMarkdown` | `(pSelector, pText, { Untrusted: true, Images: false })`; may answer a Promise, and code blocks get their Copy button once it settles | escaped plain text |
| `IsActive` | `()` | whether the router's last match is one of this view's routes |
| `HasIcon` | `(pName)` | the pict Icon provider |
| `HeaderContext` | `(pAnswer)`, a string or `{ Emphasis, Text }` | none |

## Options

View (`PictViewSurface.default_configuration`): `StateAddress` (`PictSurface`; page state lives at
`AppData.<StateAddress>`), `RootClass`, `DataProvider`, `Router`, `Prefixes` (`['/surface']`), `KeyPattern`, `PollMS`
(5000), `AgeTickMS` (30000), `FocusRefreshMS` (30000), `NarrowBelowPX` (600), `StickyFallback` (false), `MaxPanels`
(12), `DisableBuiltins` (false), `Labels` and `Clock`. `Labels` rewords the chrome strings Untitled, Loading,
Refresh, TryAgain, ReadAt, NotALink, Missing, Invalid, Error, Unknown, Broken, Copy, Copied and CopyFailed; the
stale-read line and the age texts are fixed English.

Provider (`default_configuration`): `DisableBuiltins` (false), `NarrowBelowPX` (600) and `CSSPriority` (510).
`NarrowBelowPX` and `DisableBuiltins` belong to the provider. The view passes its own values on when it creates the
provider; a host that adds the provider first sets them there, and the view warns when its values differ.

## CSS

Every color, spacing, radius, layer and type value is a pict-section-theme token with a fallback. The color
fallbacks are pict-section-theme's own neutral default (pict-default, light), so a host with no theme gets a plain
page; the spacing, radius and type fallbacks are this module's own. Below the narrow width the phone layout uses fixed
sizes rather than tokens: a 16px gutter, 44px targets (48px in the bar) and 16px inputs.

Four custom properties are the host's to set: `--psurf-max-width` (860px), `--psurf-bar-background` (the panel
color), `--psurf-scroll-margin` (0) and `--psurf-bar-space` (140px, the room below the page for the fixed bar when
`StickyFallback` is on). Hosts restyle by descendant selector under their `RootClass`. Icons are sized by font-size on
their `.psurf-icon` wrapper.

## Example and docs

`example_applications/surface_demo` runs a page over the in-memory provider: a Steps panel type with step routes,
the status line, the sticky bar, and the Missing and NotALink states.

```bash
npm run build
```

Then serve `example_applications/surface_demo/dist/` with any static server. The docs site lives in `docs/`
(`npm run docs` to stage it, `npm run docs-serve` to read it), with a playground over the built-in Note type.

## Tests

```bash
npm test
```

The page view's lifecycle on a real pict in JSDOM with a hand-driven clock, the registry and the model, and a guard
that keeps the module's own rules: every require stays inside `source/` or goes to pict-view or pict-provider,
template hashes start `PSurf-` and classes `psurf`, and every file is ASCII and tab-indented.

## License

MIT
