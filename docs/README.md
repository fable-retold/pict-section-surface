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

## Read on

- [Panel types and panel sets](panel-types.md)
- [Data and host callbacks](host.md)
- [The contracts](contracts.md): escaping, the scroller, CSS
- [Code playground](playground.md)
