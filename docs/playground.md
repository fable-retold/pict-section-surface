# Code Playground

The Playground button on the cover page opens the section playground: four editors and a sandbox, with Run to reload the
sandbox from what the editors hold. It builds a small application around the page view: it registers
`PictViewSurface` as the view `Surface` with the options under `SurfaceViewConfig` in Pict Config, runs the
Application Code, and calls `show()` with `AppData.PlaygroundRoute`.

- **Initial AppData** holds the manifests. With no DataProvider the view reads
  `AppData.SurfaceStores.Surface.Surfaces[<key>]` through the InMemorySurfaceProvider, which validates each one
  against the registered panel types. Change a panel's Type to one that is not registered, or add a key the type
  does not declare, and the page shows its Invalid state with the path that failed.
- **Application Code** registers a panel type of its own, Counter, whose Add one button goes through `act()` with
  the panel's index.
- **Pict Config** carries the view's options. Try `"NarrowBelowPX": 2000` to see the phone layout in the sandbox.
- **PlaygroundRoute** picks the page: change its key to one the store does not hold and the page shows Missing.
