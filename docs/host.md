# Data and host callbacks

What a host gives the page: a data provider, the callbacks for what the host owns, and options.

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
