'use strict';

/**
 * Surface demo: pict-section-surface over the InMemorySurfaceProvider, with no server.
 *
 * The page reads its manifests from AppData.SurfaceStores['Demo-Page'], which is the store the view builds its
 * in-memory provider over when it is given no DataProvider. The provider validates each manifest against the
 * registered panel types on every read, so the store holds exactly what a server would answer.
 *
 * The demo registers one panel set, 'Demo', with one panel type, Steps: a numbered list whose rows open a step
 * segment (#/surface/<key>/step/<step>) with a Mark done button. The set's hooks draw the status line, the sticky bar
 * and the title. Done marks live in the set's state, which the view clears on a new page and on leave().
 */

const libPict = require('pict');
const libPictApplication = require('pict-application');
const libPictRouter = require('pict-router');
const libSurface = require('../../../source/Pict-Section-Surface.js');

const _VIEW_HASH = 'Demo-Page';

const _STORE =
{
	Surfaces:
	{
		welcome:
		{
			Name: 'Getting started',
			Panels:
			[
				{
					Type: 'Note',
					Title: 'What this is',
					Markdown: 'This page is a manifest: a Name and a list of typed panels. The Steps panel below is a type the demo registers; this one is the built-in Note.\n\nWith no RenderMarkdown callback a Note is drawn as escaped plain text, so <b>this tag</b> prints as text.'
				},
				{
					Type: 'Steps',
					Title: 'Set up a page',
					Steps:
					[
						{ Key: 'install', Label: 'Install the module', Detail: 'npm install pict-section-surface' },
						{ Key: 'types', Label: 'Register your panel types', Detail: 'A panel type is a plain object: Type, Keys, templates and shape(). Bundle them in a panel set with the page-level hooks.' },
						{ Key: 'routes', Label: 'Add the routes', Detail: 'addRoutes() puts <prefix>/:key and one route per declared segment on your pict-router.' },
						{ Key: 'data', Label: 'Give it data', Detail: 'Pass a DataProvider whose read() answers the surface, or fill AppData.SurfaceStores for the in-memory one.' }
					]
				}
			]
		},
		notes:
		{
			Name: 'Two notes',
			Panels:
			[
				{ Type: 'Note', Title: 'First', Markdown: 'A page can hold up to twelve panels by default.' },
				{ Type: 'Note', Title: 'Second', Markdown: 'Panels draw in manifest order, one column at every width.' }
			]
		}
	}
};

// Every step on the page, in order, with its done mark. project() runs each time the view builds the set's context,
// and every hook and handler reads its answer as pContext.Shared.
function _steps(pContext)
{
	let tmpDone = (pContext.State && pContext.State.Done) ? pContext.State.Done : {};
	let tmpSteps = [];
	let tmpPanels = (pContext.Surface && Array.isArray(pContext.Surface.Panels)) ? pContext.Surface.Panels : [];
	tmpPanels.forEach((pPanel, pPanelIndex) =>
	{
		if (pPanel.Type !== 'Steps') { return; }
		(pPanel.Steps || []).forEach((pStep) =>
		{
			if (!pStep || (typeof pStep.Key !== 'string')) { return; }
			tmpSteps.push(
				{
					Panel: pPanelIndex, Row: tmpSteps.length, Key: pStep.Key,
					Label: String(pStep.Label || pStep.Key), Detail: String(pStep.Detail || ''), Done: !!tmpDone[pStep.Key]
				});
		});
	});
	return tmpSteps;
}

const _STEPS_TYPE =
{
	Type: 'Steps',
	Keys: { Steps: { DataType: 'Array', Required: true, MinLength: 1, MaxLength: 20 } },
	Templates:
	[
		{ Hash: 'Demo-Body-Steps', Template: /*html*/`<ol class="demo-steps">{~TS:Demo-Step:Record.Rows~}</ol>` },
		{
			Hash: 'Demo-Step',
			Template: /*html*/`<li class="demo-step{~D:Record.DoneClass~}"><button type="button" class="psurf-btn demo-step-open" onclick="{~P~}.views['{~D:Record.ViewHash~}'].act('Steps','open',{~D:Record.Row~})">{~D:Record.Label~}</button>{~TS:Demo-Step-Open:Record.OpenSlot~}</li>`
		},
		{
			Hash: 'Demo-Step-Open',
			Template: /*html*/`<div class="demo-step-detail" data-surface-entry><p>{~D:Record.Detail~}</p><button type="button" class="psurf-btn psurf-btn-primary" onclick="{~P~}.views['{~D:Record.ViewHash~}'].act('Steps','toggle',{~D:Record.Row~})">{~D:Record.ToggleLabel~}</button> <button type="button" class="psurf-btn" onclick="{~P~}.views['{~D:Record.ViewHash~}'].act('Steps','close',0)">Close</button></div>`
		}
	],
	BodyTemplate: 'Demo-Body-Steps',
	CSS: /*css*/`
.demo-steps { margin: 0; padding-left: 1.4em; display: flex; flex-direction: column; gap: 8px; }
.demo-step-done > .demo-step-open { text-decoration: line-through; opacity: 0.7; }
.demo-step-detail { margin-top: 8px; }
.demo-step-detail p { margin: 0 0 8px; }
`,

	// Answer the escaped record the body template draws. {~D:~} does not escape, so every string goes through escape().
	shape: function (pPanel, pIndex, pContext)
	{
		let tmpRoute = pContext.Route || {};
		let tmpRows = pContext.Shared.filter((pStep) => pStep.Panel === pIndex).map((pStep) =>
		{
			let tmpOpen = (tmpRoute.Segment === 'step') && (tmpRoute.Value === pStep.Key);
			return {
				ViewHash: pContext.ViewHash,
				Row: pStep.Row,
				Label: pContext.escape(pStep.Label),
				DoneClass: pStep.Done ? ' demo-step-done' : '',
				OpenSlot: tmpOpen ? [ { ViewHash: pContext.ViewHash, Row: pStep.Row, Detail: pContext.escape(pStep.Detail), ToggleLabel: pStep.Done ? 'Mark not done' : 'Mark done' } ] : []
			};
		});
		return { Rows: tmpRows };
	},

	// Inline handlers reach these through act('Steps', '<name>', <integer>). The integer is the step's Row.
	Handlers:
	{
		open: function (pRow, pContext)
		{
			let tmpStep = pContext.Shared[pRow];
			return tmpStep ? pContext.openSegment('step', tmpStep.Key) : false;
		},
		toggle: function (pRow, pContext)
		{
			let tmpStep = pContext.Shared[pRow];
			if (!tmpStep) { return false; }
			if (!pContext.State.Done) { pContext.State.Done = {}; }
			pContext.State.Done[tmpStep.Key] = !tmpStep.Done;
			pContext.repaint(true);
			return true;
		},
		close: function (pRow, pContext)
		{
			return pContext.closeSegment();
		}
	}
};

const _DEMO_SET =
{
	Name: 'Demo',
	Types: [ _STEPS_TYPE ],
	Segments: { step: { Pattern: '^[a-z0-9-]{1,32}$' } },
	Templates:
	[
		{
			Hash: 'Demo-Bar',
			Template: /*html*/`<button type="button" class="psurf-btn psurf-btn-primary" onclick="{~P~}.views['{~D:Record.ViewHash~}'].act('Demo','next',0)">{~D:Record.Label~}</button>`
		}
	],
	Handlers:
	{
		next: function (pRow, pContext)
		{
			let tmpNext = pContext.Shared.find((pStep) => !pStep.Done);
			return tmpNext ? pContext.openSegment('step', tmpNext.Key) : false;
		}
	},
	project: function (pContext)
	{
		return _steps(pContext);
	},
	// Strings here are raw: the view escapes the status line itself.
	statusLine: function (pContext)
	{
		let tmpSteps = pContext.Shared || [];
		if (!tmpSteps.length) { return null; }
		let tmpDone = tmpSteps.filter((pStep) => pStep.Done).length;
		return { Text: tmpDone + ' of ' + tmpSteps.length + ' steps done', Tone: (tmpDone === tmpSteps.length) ? 'ok' : 'info' };
	},
	bar: function (pContext)
	{
		let tmpNext = (pContext.Shared || []).find((pStep) => !pStep.Done);
		if (!tmpNext) { return null; }
		return { Template: 'Demo-Bar', Record: { ViewHash: pContext.ViewHash, Label: pContext.escape('Next: ' + tmpNext.Label) } };
	},
	title: function (pContext)
	{
		let tmpRoute = pContext.Route || {};
		if (tmpRoute.Segment !== 'step') { return null; }
		let tmpStep = (pContext.Shared || []).find((pEntry) => pEntry.Key === tmpRoute.Value);
		return tmpStep ? tmpStep.Label : null;
	}
};

class SurfaceDemoApplication extends libPictApplication
{
	constructor(pFable, pOptions, pServiceHash)
	{
		super(pFable, pOptions, pServiceHash);

		this.pict.addProvider('Pict-Router', { SkipRouteResolveOnAdd: true, DefaultTitle: 'Surface demo', TitleSuffix: ' - Surface demo' }, libPictRouter);
		this.pict.addProvider('Pict-Section-Surface', libSurface.default_configuration, libSurface);
		this.pict.providers['Pict-Section-Surface'].registerPanelSet(_DEMO_SET);
		this.pict.addView(_VIEW_HASH, Object.assign({}, libSurface.PictViewSurface.default_configuration,
			{
				DefaultDestinationAddress: '#Surface-Demo',
				StateAddress: 'DemoPage',
				Prefixes: [ '/surface' ]
			}), libSurface.PictViewSurface);
	}

	onAfterInitializeAsync(fCallback)
	{
		this.pict.AppData.SurfaceStores = { [_VIEW_HASH]: JSON.parse(JSON.stringify(_STORE)) };

		let tmpRouter = this.pict.providers['Pict-Router'];
		this.pict.views[_VIEW_HASH].addRoutes(tmpRouter);
		if (!tmpRouter.navigateCurrent())
		{
			tmpRouter.navigate('/surface/welcome');
		}
		return super.onAfterInitializeAsync(fCallback);
	}
}

if ((typeof window !== 'undefined') && !window.Pict)
{
	window.Pict = libPict;
}

module.exports = SurfaceDemoApplication;
module.exports.default_configuration = { Name: 'Surface Demo', Hash: 'SurfaceDemo' };
