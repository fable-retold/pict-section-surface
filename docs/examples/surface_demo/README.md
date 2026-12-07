# Surface Demo

<!-- docuserve:example-launch:start -->
> **[Launch the live app](examples/surface%5Fdemo/index.html)** - runs in your browser, opens in a new tab.
<!-- docuserve:example-launch:end -->

A page over the InMemorySurfaceProvider, with no server. The manifests live in
`AppData.SurfaceStores['Demo-Page']`, and the provider validates each one against the registered panel types on
every read.

The demo registers one panel set, `Demo`, with one panel type, `Steps`:

- Each step is a button that opens the step segment, `#/surface/welcome/step/<step>`, through `openSegment()`. The
  open step shows its detail, Mark done and Close. Close goes back when the page opened the segment.
- `project()` flattens the steps, with their done marks from the set's state, each time the view builds a context for
  the set: for each paint, the title and each `act()`. Every hook and handler reads that list as `pContext.Shared`
  and finds a row by the integer the markup passed to `act()`.
- `statusLine()` answers "N of M steps done", `bar()` the next step's button (the sticky bar on a phone), and
  `title()` the open step's label.

The links above the page show the built-in states: a key with no page (Missing) and a link whose key fails the key
pattern (NotALink, with no read).

## Run it

```bash
npm install
npm run build
```

Then serve `example_applications/surface_demo/dist/` with any static server and open `#/surface/welcome`.
