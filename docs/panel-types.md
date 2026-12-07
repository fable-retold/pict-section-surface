# Panel types and panel sets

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
