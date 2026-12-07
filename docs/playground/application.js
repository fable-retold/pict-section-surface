// Application Code for the Surface playground.
//
// `Base` is the PictApplication the playground builds from _playground.json:
// it registers PictViewSurface as the view 'Surface' with the options under
// SurfaceViewConfig in Pict Config, then calls show() with
// AppData.PlaygroundRoute. With no DataProvider the view reads the manifests
// in AppData.SurfaceStores.Surface (Initial AppData).
//
// The view adds the 'Pict-Section-Surface' provider, so after super() this
// registers a panel type of its own: Counter, used by the second panel.
//
return class extends Base
{
	constructor(pFable, pOptions, pServiceHash)
	{
		super(pFable, pOptions, pServiceHash);
		this.pict.providers['Pict-Section-Surface'].registerPanelType(
			{
				Type: 'Counter',
				Keys: { Start: { DataType: 'Integer', Minimum: 0, Maximum: 1000 } },
				Templates:
				[
					{
						Hash: 'Playground-Body-Counter',
						Template: '<p>Count: <b>{~D:Record.Count~}</b></p><button type="button" class="psurf-btn psurf-btn-primary" onclick="{~P~}.views[\'{~D:Record.ViewHash~}\'].act(\'Counter\',\'add\',{~D:Record.Index~})">Add one</button>'
					}
				],
				BodyTemplate: 'Playground-Body-Counter',
				// {~D:~} does not escape: shape() answers escaped strings.
				shape: function (pPanel, pIndex, pContext)
				{
					let tmpCounts = pContext.State.Counts || {};
					let tmpCount = (typeof tmpCounts[pIndex] === 'number') ? tmpCounts[pIndex] : (pPanel.Start || 0);
					return { ViewHash: pContext.ViewHash, Index: pIndex, Count: pContext.escape(tmpCount) };
				},
				// act('Counter', 'add', <panel index>) lands here. Handler arguments are integers.
				Handlers:
				{
					add: function (pIndex, pContext)
					{
						let tmpPanel = (pContext.Surface && pContext.Surface.Panels[pIndex]) || {};
						if (!pContext.State.Counts) { pContext.State.Counts = {}; }
						let tmpNow = (typeof pContext.State.Counts[pIndex] === 'number') ? pContext.State.Counts[pIndex] : (tmpPanel.Start || 0);
						pContext.State.Counts[pIndex] = tmpNow + 1;
						pContext.repaint(true);
						return true;
					}
				}
			});
	}
};
