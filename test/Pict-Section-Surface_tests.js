'use strict';

/**
 * pict-section-surface: the page view's lifecycle, against stub host callbacks, a scripted data provider and the
 * InMemorySurfaceProvider, on a real pict in JSDOM, with a hand-driven clock.
 *
 * What it pins: show() paints, reads once and paints again; a bad link shows NotALink with no read; the states and the
 * keep-last-paint line; act() is the one door for inline handlers and every handler argument is an integer; segments
 * open through Navigate and close with Back or a replace; the title; the poll runs only while the page is current,
 * the tab visible and something in flight; visibility, pageshow and focus each read once; the age tick reads nothing;
 * a focused field holds the repaint; once per entry a marked field takes focus on a fine pointer; hold(); leave();
 * Copy; the route registration on a router; isCurrentPage.
 *
 * The module lifts unchanged into its own repository with this file; _SOURCE is the one line the lift rewrites. It
 * uses no host test helper, and its panel set is a neutral demo set written here.
 */

const _SOURCE = '../source/';

const Chai = require('chai');
const Expect = Chai.expect;
const { JSDOM } = require('jsdom');
const libPict = require('pict');

const libSurface = require(_SOURCE + 'Pict-Section-Surface.js');
const libRoutes = require(_SOURCE + 'SurfaceRoutes.js');

const T0 = 1796000000000;
const PREFIXES = [ '/team/:team/page', '/page' ];

function flush()
{
	let tmpChain = Promise.resolve();
	for (let i = 0; i < 8; i++) { tmpChain = tmpChain.then(() => new Promise((fResolve) => setImmediate(fResolve))); }
	return tmpChain;
}

// A clock the test drives: timers run only when advance() passes their time.
function fakeClock(pStartMS)
{
	let tmpClock = { NowMS: pStartMS, Timers: [], Seq: 0 };
	tmpClock.now = () => tmpClock.NowMS;
	tmpClock.setTimeout = (fCallback, pMS) =>
	{
		tmpClock.Seq++;
		tmpClock.Timers.push({ ID: tmpClock.Seq, At: tmpClock.NowMS + (pMS || 0), Callback: fCallback });
		return tmpClock.Seq;
	};
	tmpClock.clearTimeout = (pID) => { tmpClock.Timers = tmpClock.Timers.filter((pTimer) => pTimer.ID !== pID); };
	tmpClock.delays = () => tmpClock.Timers.map((pTimer) => pTimer.At - tmpClock.NowMS).sort((pA, pB) => pA - pB);
	tmpClock.advance = async (pMS) =>
	{
		let tmpTarget = tmpClock.NowMS + pMS;
		for (;;)
		{
			tmpClock.Timers.sort((pA, pB) => (pA.At - pB.At) || (pA.ID - pB.ID));
			let tmpNext = tmpClock.Timers[0];
			if (!tmpNext || (tmpNext.At > tmpTarget)) { break; }
			tmpClock.Timers.shift();
			tmpClock.NowMS = tmpNext.At;
			tmpNext.Callback();
			await flush();
		}
		tmpClock.NowMS = tmpTarget;
		await flush();
	};
	return tmpClock;
}

function deferred()
{
	let tmpOut = {};
	tmpOut.Promise = new Promise((fResolve, fReject) => { tmpOut.resolve = fResolve; tmpOut.reject = fReject; });
	return tmpOut;
}

// The neutral demo set: an Items type whose rows open an item segment with a draft field, a job segment for the
// status line, and every page-level hook.
function demoSet(pCounters)
{
	let tmpCounters = pCounters || {};
	return {
		Name: 'Demo',
		Types:
		[
			{
				Type: 'Items',
				Keys: { Items: { DataType: 'Array', Required: true, MinLength: 1 } },
				Templates:
				[
					{ Hash: 'Demo-Body-Items', Template: '<ul class="demo-items">{~TS:Demo-Row:Record.Rows~}</ul>{~TS:Demo-Open:Record.OpenSlot~}' },
					{ Hash: 'Demo-Row', Template: '<li><button type="button" class="psurf-btn" data-demo-row="{~D:Record.Key~}" onclick="{~P~}.views[\'{~D:Record.ViewHash~}\'].act(\'Items\',\'open\',{~D:Record.Row~})">{~D:Record.Label~}</button></li>' },
					{ Hash: 'Demo-Open', Template: '<div class="demo-open" data-surface-entry><input class="demo-draft" data-surface-autofocus value="{~D:Record.Draft~}" oninput="{~P~}.views[\'{~D:Record.ViewHash~}\'].act(\'Items\',\'draft\',{~D:Record.Row~},this.value)"></div>' }
				],
				BodyTemplate: 'Demo-Body-Items',
				shape: function (pPanel, pIndex, pContext)
				{
					let tmpRows = pContext.Shared.Items.filter((pItem) => pItem.Panel === pIndex).map((pItem) =>
						({ ViewHash: pContext.ViewHash, Row: pItem.Row, Key: pContext.escape(pItem.Key), Label: pContext.escape(pItem.Label) }));
					let tmpOpen = tmpRows.filter((pRow) => (pContext.Route.Segment === 'item') && (pContext.Shared.Items[pRow.Row].Key === pContext.Route.Value));
					return { Rows: tmpRows, OpenSlot: tmpOpen.map((pRow) => ({ ViewHash: pContext.ViewHash, Row: pRow.Row, Draft: pContext.escape(pContext.State.Draft || '') })) };
				},
				Handlers:
				{
					draft: function (pRow, pContext, pValue)
					{
						pContext.State.Draft = String(pValue);
						return 'drafted';
					}
				}
			}
		],
		Segments: { item: { Pattern: '^[a-z0-9-]{1,32}$' }, job: { Pattern: '^[1-9][0-9]{0,5}$', Max: 99999 } },
		Templates: [ { Hash: 'Demo-Bar', Template: '<button type="button" class="psurf-btn psurf-btn-primary" data-demo-bar onclick="{~P~}.views[\'{~D:Record.ViewHash~}\'].act(\'Demo\',\'open\',0)">{~D:Record.Label~}</button>' } ],
		Handlers:
		{
			open: function (pRow, pContext)
			{
				tmpCounters.Opened = (tmpCounters.Opened || 0) + 1;
				let tmpItem = pContext.Shared.Items[pRow];
				return tmpItem ? pContext.openSegment('item', tmpItem.Key) : false;
			},
			close: function (pRow, pContext) { return pContext.closeSegment(); }
		},
		project: function (pContext)
		{
			let tmpItems = [];
			((pContext.Surface && pContext.Surface.Panels) || []).forEach((pPanel, pPanelIndex) =>
			{
				(pPanel.Items || []).forEach((pItem) => tmpItems.push({ Panel: pPanelIndex, Row: tmpItems.length, Key: pItem.Key, Label: pItem.Label }));
			});
			return { Items: tmpItems };
		},
		isInFlight: function (pContext) { return !!(pContext.Answer && pContext.Answer.Busy); },
		statusLine: function (pContext)
		{
			let tmpAnswer = pContext.Answer || {};
			if (tmpAnswer.Busy) { return { Text: 'Job #4 <b> is running', Href: pContext.hrefFor({ Segment: 'job', Value: 4 }), Tone: 'info' }; }
			if (tmpAnswer.Last) { return [ { Text: 'Job #3 finished', Href: pContext.hrefFor({ Segment: 'job', Value: 3 }), Tone: 'ok', AtMS: tmpAnswer.Last }, { Text: 'The worker is slow', Tone: 'warn' } ]; }
			return null;
		},
		bar: function (pContext)
		{
			if (pContext.Answer && pContext.Answer.NoBar) { return null; }
			return { Template: 'Demo-Bar', Record: { Label: pContext.escape('Go <now>') } };
		},
		title: function (pContext) { return (pContext.Route && (pContext.Route.Segment === 'item')) ? ('Item ' + pContext.Route.Value) : null; },
		onLeave: function (pContext) { tmpCounters.Left = (tmpCounters.Left || 0) + 1; }
	};
}

function answerFor(pKey, pExtra)
{
	return Object.assign(
		{
			Surface:
			{
				Key: pKey,
				Name: (pKey === 'demo') ? 'Demo <page>' : ('Page ' + pKey),
				Version: 2,
				Panels:
				[
					{ Type: 'Items', Title: 'Things <1>', Items: [ { Key: 'a', Label: 'Alpha <a>' }, { Key: 'b', Label: 'Beta' } ] },
					{ Type: 'Note', Title: 'About', Markdown: 'Read **this**.\n\n<img src=x onerror="window.__fired=1">' }
				]
			}
		}, pExtra || {});
}

// A real pict in JSDOM at pHash, the view with stub callbacks and a scripted provider, and a hand-driven clock.
function harness(pOptions)
{
	let tmpOptions = pOptions || {};
	let tmpDOM = new JSDOM('<!doctype html><html><body><div id="Main"></div><style id="PICT-CSS"></style></body></html>', { url: 'http://localhost/' + (tmpOptions.Hash || '#/page/demo') });
	global.window = tmpDOM.window;
	global.document = tmpDOM.window.document;
	let tmpH = { DOM: tmpDOM, Window: tmpDOM.window, Document: tmpDOM.window.document, Clock: fakeClock(T0), Counters: {}, Calls: { Navigate: [], SetTitle: [], Toast: [], Markdown: [] }, Reads: [], Active: true };
	tmpH.Answers = { demo: answerFor('demo'), other: answerFor('other') };
	tmpH.Respond = (pRequest) => (tmpH.Answers[pRequest.Key] ? Promise.resolve(JSON.parse(JSON.stringify(tmpH.Answers[pRequest.Key]))) : Promise.reject({ State: 'Missing', Sentence: 'No page named ' + pRequest.Key + '.', Link: { Href: '#/home', Text: 'Home' }, Retry: null }));
	tmpH.Pict = new libPict({ LogStreams: [ { streamtype: 'null', level: 'error' } ] });
	let tmpViewOptions = Object.assign(
		{
			DefaultDestinationAddress: '#Main',
			StateAddress: 'DemoPage',
			RootClass: 'host-page',
			Prefixes: PREFIXES,
			Clock: tmpH.Clock,
			DataProvider: { read: (pRequest) => { tmpH.Reads.push(pRequest); return tmpH.Respond(pRequest); } },
			Navigate: (pRoute, pNavigateOptions) => { tmpH.Calls.Navigate.push([ pRoute, pNavigateOptions ]); },
			SetTitle: (pText) => { tmpH.Calls.SetTitle.push(pText); },
			Toast: (pKind, pText) => { tmpH.Calls.Toast.push([ pKind, pText ]); },
			IsActive: () => tmpH.Active,
			HeaderContext: (pAnswer) => (pAnswer ? { Emphasis: 'Team <x>', Text: '(ops)' } : 'Team <x>')
		}, tmpOptions.View || {});
	if (tmpOptions.NoDataProvider) { delete tmpViewOptions.DataProvider; }
	tmpH.Pict.addProvider('Pict-Section-Surface', libSurface.default_configuration, libSurface);
	tmpH.Pict.providers['Pict-Section-Surface'].registerPanelSet(demoSet(tmpH.Counters));
	tmpH.View = tmpH.Pict.addView('Demo-Page', Object.assign({}, libSurface.PictViewSurface.default_configuration, tmpViewOptions), libSurface.PictViewSurface);
	tmpH.State = () => tmpH.Pict.AppData.DemoPage;
	tmpH.$ = (pSelector) => tmpH.Document.querySelector(pSelector);
	tmpH.$$ = (pSelector) => Array.prototype.slice.call(tmpH.Document.querySelectorAll(pSelector));
	// What a router does: the address changes, then the matched route's show().
	tmpH.go = (pHash) =>
	{
		tmpH.Window.location.hash = pHash;
		let tmpRoute = libRoutes.parse(pHash, { Prefixes: PREFIXES, Segments: tmpH.Pict.providers['Pict-Section-Surface'].segments() });
		return tmpH.View.show(tmpRoute ? { Prefix: tmpRoute.Prefix, Params: tmpRoute.Params } : { Prefix: '/page', Params: {} });
	};
	tmpH.setVisibility = (pState) =>
	{
		Object.defineProperty(tmpH.Document, 'visibilityState', { configurable: true, get: () => pState });
		tmpH.Document.dispatchEvent(new tmpH.Window.Event('visibilitychange'));
	};
	return tmpH;
}

suite('pict-section-surface page', function ()
{
	let tmpSaved = {};
	suiteSetup(function () { tmpSaved = { window: global.window, document: global.document }; });
	suiteTeardown(function () { global.window = tmpSaved.window; global.document = tmpSaved.document; });

	test('show paints Loading, reads once, then paints the header, the panels in order, the status line and the bar', async function ()
	{
		let tmpH = harness({ View: {} });
		tmpH.Answers.demo.Busy = true;
		let tmpShown = tmpH.go('#/page/demo');
		Expect(tmpH.$('.psurf').getAttribute('data-surface-state')).to.equal('Loading');
		Expect(tmpH.$('[data-surface-notice]').textContent).to.equal('Loading...');
		Expect(tmpH.$('.psurf-name').textContent).to.equal('Surface');
		await tmpShown;
		Expect(tmpH.Reads.map((pRead) => [ pRead.Key, pRead.Reason ])).to.deep.equal([ [ 'demo', 'open' ] ]);
		Expect(tmpH.Reads[0].Route).to.include({ Key: 'demo', Segment: null, Prefix: '/page' });
		let tmpRoot = tmpH.$('.psurf');
		Expect(tmpRoot.getAttribute('data-surface-state')).to.equal('Ready');
		Expect(tmpRoot.className).to.equal('psurf psurf-page host-page');
		Expect(tmpH.$('.psurf-name').innerHTML).to.equal('Demo &lt;page&gt;');
		Expect(tmpH.$('[data-surface-context]').innerHTML).to.equal('<b>Team &lt;x&gt;</b> (ops)');
		Expect(tmpH.$('[data-surface-read]').textContent).to.match(/^Read at \d\d:\d\d$/);
		Expect(tmpH.$$('[data-panel-type]').map((pFrame) => pFrame.getAttribute('data-panel-type'))).to.deep.equal([ 'Items', 'Note' ]);
		Expect(tmpH.$('.psurf-panel-title').innerHTML).to.equal('Things &lt;1&gt;');
		Expect(tmpH.$$('[data-demo-row]').map((pRow) => pRow.innerHTML)).to.deep.equal([ 'Alpha &lt;a&gt;', 'Beta' ]);
		let tmpTop = tmpH.$('[data-surface-status] a');
		Expect(tmpTop.getAttribute('href')).to.equal('#/page/demo/job/4');
		Expect(tmpTop.innerHTML).to.equal('Job #4 &lt;b&gt; is running');
		// The bar is the root's last child and carries the same status line (CSS shows one of the two).
		Expect(tmpRoot.lastElementChild.getAttribute('data-surface-bar')).to.equal('');
		Expect(tmpH.$$('.psurf-statusline').length).to.equal(2);
		Expect(tmpH.$('[data-surface-bar] .psurf-bar-status a').getAttribute('href')).to.equal('#/page/demo/job/4');
		Expect(tmpH.$('[data-demo-bar]').innerHTML).to.equal('Go &lt;now&gt;');
		Expect(tmpH.Calls.SetTitle).to.deep.equal([ 'Demo <page>' ]);
		Expect(tmpH.$('img')).to.equal(null);
		Expect(tmpH.Window.__fired).to.equal(undefined);
	});

	test('every inline handler on the page names its view, and every argument is an integer or this.value', async function ()
	{
		let tmpH = harness();
		await tmpH.go('#/page/demo/item/b');
		let tmpHandlers = [];
		tmpH.$$('*').forEach((pElement) =>
		{
			Array.prototype.forEach.call(pElement.attributes, (pAttribute) => { if (/^on/.test(pAttribute.name)) { tmpHandlers.push(pAttribute.value); } });
		});
		Expect(tmpHandlers.length).to.be.above(5);
		tmpHandlers.forEach((pHandler) =>
		{
			let tmpCall = /^window\._Pict\.views\['Demo-Page'\]\.[A-Za-z]+\((.*)\)$/.exec(pHandler);
			Expect(tmpCall, pHandler).to.be.ok;
			tmpCall[1].split(',').filter((pArgument) => pArgument.length).forEach((pArgument) =>
			{
				Expect(/^(\d+|this\.value|'[A-Za-z]+')$/.test(pArgument), pHandler).to.equal(true);
			});
		});
	});

	test('a key or a segment that fails its pattern shows NotALink and reads nothing', async function ()
	{
		let tmpH = harness();
		for (let tmpHash of [ '#/page/Demo', '#/page/demo/job/0', '#/page/demo/job/100000', '#/page/demo/item/UP' ])
		{
			Expect(await tmpH.go(tmpHash)).to.equal(false);
			Expect(tmpH.$('.psurf').getAttribute('data-surface-state')).to.equal('NotALink');
			Expect(tmpH.$('[data-surface-notice]').textContent).to.equal('That is not a surface link.');
		}
		Expect(tmpH.Reads).to.deep.equal([]);
		Expect(await tmpH.View.refresh()).to.equal(false);
		Expect(tmpH.Reads).to.deep.equal([]);
	});

	test('with no DataProvider, the in-memory store answers: a page, Missing, and Invalid against the registry', async function ()
	{
		let tmpH = harness({ NoDataProvider: true });
		tmpH.Pict.AppData.SurfaceStores = {};
		tmpH.Pict.AppData.SurfaceStores['Demo-Page'] =
			{ Surfaces: { demo: { Name: 'Stored', Panels: [ { Type: 'Note', Markdown: 'n' } ] }, broken: { Name: 'Broken', Panels: [ { Type: 'Chart' } ] } } };
		await tmpH.go('#/page/demo');
		Expect(tmpH.$('.psurf-name').textContent).to.equal('Stored');
		await tmpH.go('#/page/nope');
		Expect(tmpH.$('.psurf').getAttribute('data-surface-state')).to.equal('Missing');
		Expect(tmpH.$('[data-surface-notice]').textContent).to.equal('No page named nope here.');
		await tmpH.go('#/page/broken');
		Expect(tmpH.$('.psurf').getAttribute('data-surface-state')).to.equal('Invalid');
		Expect(tmpH.$('[data-surface-notice]').textContent).to.equal('This page does not validate: Panels[0].Type: Type is Items or Note.');
	});

	test('a failed refresh keeps the last paint under one line; a Missing answer replaces the page with its link', async function ()
	{
		let tmpH = harness();
		await tmpH.go('#/page/demo');
		tmpH.Respond = () => Promise.reject({ State: 'Failed', Sentence: 'The server did not answer <now>.' });
		await tmpH.Clock.advance(60000);
		await tmpH.View.refresh();
		Expect(tmpH.$('.psurf').getAttribute('data-surface-state')).to.equal('Ready');
		Expect(tmpH.$$('[data-panel-type]').length).to.equal(2);
		Expect(tmpH.$('[data-surface-stale]').textContent).to.match(/^The last read failed at \d\d:\d\d \(The server did not answer <now>\); this is what was read at \d\d:\d\d\.$/);
		tmpH.Respond = () => Promise.reject({ State: 'Missing', Sentence: 'Taken down.', Link: { Href: '#/home', Text: 'Home' } });
		await tmpH.View.refresh();
		Expect(tmpH.$('.psurf').getAttribute('data-surface-state')).to.equal('Missing');
		Expect(tmpH.$('[data-surface-notice] .psurf-state-text').textContent).to.equal('Taken down.');
		Expect(tmpH.$('[data-surface-notice] a').getAttribute('href')).to.equal('#/home');
		Expect(tmpH.$('[data-surface-retry]')).to.equal(null);
		Expect(tmpH.State().Answer).to.equal(null);
	});

	test('a rejection that is not a page state is Error with Try again, and Try again reads again', async function ()
	{
		let tmpH = harness();
		tmpH.Respond = () => Promise.reject(new Error('socket hang up'));
		await tmpH.go('#/page/demo');
		Expect(tmpH.$('.psurf').getAttribute('data-surface-state')).to.equal('Error');
		Expect(tmpH.$('[data-surface-notice] .psurf-state-text').textContent).to.equal('The read failed.');
		Expect(tmpH.$('[data-surface-retry]')).to.not.equal(null);
		tmpH.Respond = (pRequest) => Promise.resolve(answerFor(pRequest.Key));
		await tmpH.View.retry();
		Expect(tmpH.$('.psurf').getAttribute('data-surface-state')).to.equal('Ready');
		Expect(tmpH.Reads.map((pRead) => pRead.Reason)).to.deep.equal([ 'open', 'refresh' ]);
	});

	test('act goes to the type, then its set, with the integer and a context; anything else is refused', async function ()
	{
		let tmpH = harness();
		await tmpH.go('#/page/demo');
		Expect(tmpH.View.act('Items', 'draft', 0, 'typed')).to.equal('drafted');
		Expect(tmpH.State().SetState.Demo.Draft).to.equal('typed');
		Expect(tmpH.View.act('Items', 'open', 1)).to.equal(true);
		Expect(tmpH.Counters.Opened).to.equal(1);
		Expect(tmpH.View.act('Demo', 'open', 0)).to.equal(true);
		Expect(tmpH.View.act('Items', 'open', 'x')).to.equal(false);
		Expect(tmpH.View.act('Items', 'nope', 0)).to.equal(false);
		Expect(tmpH.View.act('Gone', 'open', 0)).to.equal(false);
		Expect(tmpH.Counters.Opened).to.equal(2);
	});

	test('a segment opens through Navigate; opened from the page it closes with Back, opened cold it replaces', async function ()
	{
		let tmpH = harness();
		await tmpH.go('#/team/ops/page/demo');
		Expect(tmpH.View.act('Items', 'open', 1)).to.equal(true);
		Expect(tmpH.Calls.Navigate).to.deep.equal([ [ '/team/ops/page/demo/item/b', { Replace: false } ] ]);
		await tmpH.go('#/team/ops/page/demo/item/b');
		Expect(tmpH.State().Route.OpenedInPage).to.equal(true);
		let tmpBacks = 0;
		tmpH.Window.history.back = () => { tmpBacks++; };
		Expect(tmpH.View.act('Demo', 'close', 0)).to.equal(true);
		Expect(tmpBacks).to.equal(1);
		Expect(tmpH.View.hrefFor({ Segment: 'job', Value: 7 })).to.equal('#/team/ops/page/demo/job/7');
		Expect(tmpH.View.hrefFor({ Segment: 'job', Value: 0 })).to.equal('');
		Expect(tmpH.View.openSegment('job', 'x')).to.equal(false);

		let tmpCold = harness({ Hash: '#/page/demo/item/a' });
		await tmpCold.go('#/page/demo/item/a');
		Expect(tmpCold.State().Route.OpenedInPage).to.equal(false);
		tmpCold.View.closeSegment();
		Expect(tmpCold.Calls.Navigate).to.deep.equal([ [ '/page/demo', { Replace: true } ] ]);
	});

	test('the title is the Name, or the owning set\'s title then the Name on a segment, set when it changes', async function ()
	{
		let tmpH = harness();
		await tmpH.go('#/page/demo');
		await tmpH.View.refresh();
		Expect(tmpH.Calls.SetTitle).to.deep.equal([ 'Demo <page>' ]);
		await tmpH.go('#/page/demo/item/a');
		Expect(tmpH.Calls.SetTitle).to.deep.equal([ 'Demo <page>', 'Item a - Demo <page>' ]);
		Expect(tmpH.Reads.map((pRead) => pRead.Reason)).to.deep.equal([ 'open', 'refresh', 'open' ]);
	});

	test('the poll reads every PollMS only while something is in flight, and stops when nothing is', async function ()
	{
		let tmpH = harness();
		tmpH.Answers.demo.Busy = true;
		await tmpH.go('#/page/demo');
		Expect(tmpH.Clock.delays()).to.include(5000);
		await tmpH.Clock.advance(5000);
		await tmpH.Clock.advance(5000);
		Expect(tmpH.Reads.map((pRead) => pRead.Reason)).to.deep.equal([ 'open', 'poll', 'poll' ]);
		tmpH.Answers.demo.Busy = false;
		await tmpH.Clock.advance(5000);
		Expect(tmpH.Reads.length).to.equal(4);
		await tmpH.Clock.advance(60000);
		Expect(tmpH.Reads.length).to.equal(4);
		Expect(tmpH.Clock.delays()).to.not.include(5000);
	});

	test('the poll needs the page to be current: another page or an inactive host stops it', async function ()
	{
		let tmpH = harness();
		tmpH.Answers.demo.Busy = true;
		await tmpH.go('#/page/demo');
		tmpH.Window.location.hash = '#/runs';
		await tmpH.Clock.advance(11000);
		Expect(tmpH.Reads.length).to.equal(1);
		tmpH.Window.location.hash = '#/page/demo';
		tmpH.Active = false;
		await tmpH.View.refresh();
		await tmpH.Clock.advance(11000);
		Expect(tmpH.Reads.length).to.equal(2);
	});

	test('hidden: no timer runs and nothing reads; visible again: one read, and the poll comes back', async function ()
	{
		let tmpH = harness();
		tmpH.Answers.demo.Busy = true;
		await tmpH.go('#/page/demo');
		tmpH.setVisibility('hidden');
		Expect(tmpH.Clock.delays()).to.deep.equal([]);
		await tmpH.Clock.advance(60000);
		Expect(tmpH.Reads.length).to.equal(1);
		tmpH.setVisibility('visible');
		await flush();
		Expect(tmpH.Reads.map((pRead) => pRead.Reason)).to.deep.equal([ 'open', 'visible' ]);
		Expect(tmpH.Clock.delays()).to.include(5000);
	});

	test('a window focus reads once when the last read is older than FocusRefreshMS; a cached pageshow reads once', async function ()
	{
		let tmpH = harness();
		await tmpH.go('#/page/demo');
		await tmpH.Clock.advance(10000);
		tmpH.Window.dispatchEvent(new tmpH.Window.Event('focus'));
		await flush();
		Expect(tmpH.Reads.length).to.equal(1);
		await tmpH.Clock.advance(21000);
		tmpH.Window.dispatchEvent(new tmpH.Window.Event('focus'));
		await flush();
		Expect(tmpH.Reads.map((pRead) => pRead.Reason)).to.deep.equal([ 'open', 'focus' ]);
		let tmpFresh = new tmpH.Window.Event('pageshow');
		tmpH.Window.dispatchEvent(tmpFresh);
		let tmpCached = new tmpH.Window.Event('pageshow');
		Object.defineProperty(tmpCached, 'persisted', { value: true });
		tmpH.Window.dispatchEvent(tmpCached);
		await flush();
		Expect(tmpH.Reads.map((pRead) => pRead.Reason)).to.deep.equal([ 'open', 'focus', 'visible' ]);
	});

	test('the age tick rewrites every age by its id and reads nothing; after two minutes the header says how long', async function ()
	{
		let tmpH = harness();
		tmpH.Answers.demo.Last = T0 - 50000;
		await tmpH.go('#/page/demo');
		let tmpAge = tmpH.$('[data-surface-status] .psurf-age');
		Expect(tmpAge.getAttribute('data-ms')).to.equal(String(T0 - 50000));
		Expect(tmpAge.textContent).to.equal('50s ago');
		Expect(tmpH.$('[data-surface-status] .psurf-tone-warn .psurf-icon')).to.not.equal(null);
		Expect(tmpH.$('[data-surface-read] .psurf-age').textContent).to.equal('');
		let tmpBefore = tmpH.$('.psurf');
		await tmpH.Clock.advance(30000);
		Expect(tmpH.$('.psurf')).to.equal(tmpBefore);
		Expect(tmpH.$('[data-surface-status] .psurf-age').textContent).to.equal('1m ago');
		await tmpH.Clock.advance(120000);
		Expect(tmpH.$('[data-surface-read] .psurf-age').textContent).to.equal(', 2 minutes ago');
		Expect(tmpH.$('[data-surface-read]').textContent).to.match(/^Read at \d\d:\d\d, 2 minutes ago$/);
		Expect(tmpH.Reads.length).to.equal(1);
	});

	test('no repaint while a field has focus: the typed draft survives, and focus leaving paints', async function ()
	{
		let tmpH = harness();
		await tmpH.go('#/page/demo/item/a');
		let tmpField = tmpH.$('.demo-draft');
		tmpField.focus();
		Expect(tmpH.Document.activeElement).to.equal(tmpField);
		tmpH.View.act('Items', 'draft', 0, 'abc123');
		tmpH.Answers.demo.Surface.Name = 'Renamed';
		await tmpH.View.refresh();
		Expect(tmpH.$('.demo-draft')).to.equal(tmpField);
		Expect(tmpH.$('.psurf-name').textContent).to.equal('Demo <page>');
		Expect(tmpH.State().PaintPending).to.equal(true);
		tmpField.blur();
		tmpH.View.onFocusLeft();
		await tmpH.Clock.advance(0);
		Expect(tmpH.$('.psurf-name').textContent).to.equal('Renamed');
		Expect(tmpH.$('.demo-draft')).to.not.equal(tmpField);
		Expect(tmpH.$('.demo-draft').value).to.equal('abc123');
		await tmpH.go('#/page/demo');
		Expect(tmpH.$('.demo-draft')).to.equal(null);
	});

	test('once per entry: a fine pointer focuses the marked field and scrolls the entry into view; a coarse one does not', async function ()
	{
		let tmpH = harness();
		let tmpScrolled = 0;
		tmpH.Window.HTMLElement.prototype.scrollIntoView = function () { tmpScrolled++; };
		tmpH.Window.matchMedia = () => ({ matches: true });
		await tmpH.go('#/page/demo');
		Expect(tmpScrolled).to.equal(0);
		await tmpH.go('#/page/demo/item/a');
		Expect(tmpH.Document.activeElement).to.equal(tmpH.$('.demo-draft'));
		Expect(tmpScrolled).to.equal(1);
		tmpH.$('.demo-draft').blur();
		await tmpH.View.refresh();
		Expect(tmpScrolled).to.equal(1);
		Expect(tmpH.Document.activeElement).to.not.equal(tmpH.$('.demo-draft'));

		let tmpCoarse = harness();
		tmpCoarse.Window.matchMedia = () => ({ matches: false });
		await tmpCoarse.go('#/page/demo/item/a');
		Expect(tmpCoarse.Document.activeElement).to.not.equal(tmpCoarse.$('.demo-draft'));
	});

	test('hold keeps the poll alive and the name held until its promise settles, then the page refreshes', async function ()
	{
		let tmpH = harness();
		await tmpH.go('#/page/demo');
		Expect(tmpH.Clock.delays()).to.not.include(5000);
		let tmpStart = deferred();
		let tmpHeld = tmpH.View.hold('go', tmpStart.Promise);
		Expect(tmpH.View.isHeld('go')).to.equal(true);
		Expect(tmpH.View.isHeld()).to.equal(true);
		Expect(tmpH.Clock.delays()).to.include(5000);
		await tmpH.Clock.advance(5000);
		Expect(tmpH.Reads.map((pRead) => pRead.Reason)).to.deep.equal([ 'open', 'poll' ]);
		tmpStart.resolve({ Started: 1 });
		Expect(await tmpHeld).to.deep.equal({ Started: 1 });
		await flush();
		Expect(tmpH.View.isHeld('go')).to.equal(false);
		Expect(tmpH.Reads.map((pRead) => pRead.Reason)).to.deep.equal([ 'open', 'poll', 'refresh' ]);
		await tmpH.Clock.advance(20000);
		Expect(tmpH.Reads.length).to.equal(3);
		let tmpFailed = tmpH.View.hold('go', Promise.reject(new Error('refused')));
		let tmpError = null;
		await tmpFailed.catch((pError) => { tmpError = pError; });
		Expect(tmpError.message).to.equal('refused');
		Expect(tmpH.View.isHeld('go')).to.equal(false);
	});

	test('leave stops the timers, calls onLeave once, drops the page state, and a read landing after it is dropped', async function ()
	{
		let tmpH = harness();
		tmpH.Answers.demo.Busy = true;
		await tmpH.go('#/page/demo');
		tmpH.View.act('Items', 'draft', 0, 'kept?');
		let tmpSlow = deferred();
		tmpH.Respond = () => tmpSlow.Promise;
		tmpH.View.refresh();
		Expect(tmpH.View.leave()).to.equal(true);
		Expect(tmpH.Counters.Left).to.equal(1);
		Expect(tmpH.Clock.delays()).to.deep.equal([]);
		Expect(tmpH.State().SetState).to.deep.equal({});
		Expect(tmpH.State().Kind).to.equal('Idle');
		tmpSlow.resolve(answerFor('demo', { Busy: true }));
		await flush();
		Expect(tmpH.State().Answer).to.equal(null);
		await tmpH.Clock.advance(30000);
		Expect(tmpH.Reads.length).to.equal(2);
		Expect(tmpH.View.isCurrentPage()).to.equal(false);
		Expect(tmpH.View.leave()).to.equal(false);
	});

	test('a read that lands after the page moved to another key is dropped', async function ()
	{
		let tmpH = harness();
		let tmpSlow = deferred();
		tmpH.Respond = (pRequest) => ((pRequest.Key === 'demo') ? tmpSlow.Promise : Promise.resolve(answerFor(pRequest.Key)));
		tmpH.go('#/page/demo');
		await tmpH.go('#/page/other');
		tmpSlow.resolve(answerFor('demo'));
		await flush();
		Expect(tmpH.$('.psurf-name').textContent).to.equal('Page other');
		Expect(tmpH.$('.psurf').getAttribute('data-surface-key')).to.equal('other');
	});

	test('markdown goes through RenderMarkdown untrusted with images off, and each code block gets a Copy button', async function ()
	{
		let tmpCopied = [];
		let tmpH = harness(
			{
				View:
				{
					RenderMarkdown: (pSelector, pText, pOptions) =>
					{
						tmpH.Calls.Markdown.push([ pSelector, pText, pOptions ]);
						return Promise.resolve().then(() => tmpH.Pict.ContentAssignment.assignContent(pSelector, '<p>Read</p><pre><code>line1\nline2\n</code></pre><p>and <code>abc</code></p>'));
					}
				}
			});
		Object.defineProperty(tmpH.Window.navigator, 'clipboard', { configurable: true, value: { writeText: (pText) => { tmpCopied.push(pText); return Promise.resolve(); } } });
		await tmpH.go('#/page/demo');
		await flush();
		Expect(tmpH.Calls.Markdown).to.deep.equal([ [ '#PSurf-Body-Demo-Page-1-md', 'Read **this**.\n\n<img src=x onerror="window.__fired=1">', { Untrusted: true, Images: false } ] ]);
		let tmpCopy = tmpH.$('[data-surface-md] pre .psurf-copy');
		Expect(tmpCopy.getAttribute('onclick')).to.equal('window._Pict.views[\'Demo-Page\'].copyBlock(0,0)');
		Expect(await tmpH.View.copyBlock(0, 0)).to.equal(true);
		Expect(tmpCopied).to.deep.equal([ 'line1\nline2' ]);
		Expect(tmpH.Calls.Toast).to.deep.equal([ [ 'success', 'Copied' ] ]);
		Expect(await tmpH.View.copyBlock(0, 5)).to.equal(false);
		Expect(libSurface.PictProviderSurface && require(_SOURCE + 'Pict-Section-Surface-CSS.js').CSS).to.contain('.psurf-md code { -webkit-user-select: all; user-select: all; }');
	});

	test('with no RenderMarkdown the Note is escaped plain text', async function ()
	{
		let tmpH = harness();
		await tmpH.go('#/page/demo');
		let tmpPlain = tmpH.$('[data-surface-md] .psurf-plain');
		Expect(tmpPlain.textContent).to.equal('Read **this**.\n\n<img src=x onerror="window.__fired=1">');
		Expect(tmpH.$('img')).to.equal(null);
	});

	test('addRoutes registers every pattern on the router; onBeforeShow can stop a show, also through a Promise', async function ()
	{
		let tmpH = harness();
		let tmpRouter = { Routes: [], addRoute: function (pRoute, fHandler) { this.Routes.push({ Route: pRoute, Handler: fHandler }); } };
		let tmpAnswers = [];
		let tmpPatterns = tmpH.View.addRoutes(tmpRouter, { onBeforeShow: (pRoute) => { tmpAnswers.push(pRoute); return tmpH.Gate; } });
		Expect(tmpPatterns).to.deep.equal(
			[
				'/team/:team/page/:key', '/team/:team/page/:key/item/:item', '/team/:team/page/:key/job/:job',
				'/page/:key', '/page/:key/item/:item', '/page/:key/job/:job'
			]);
		Expect(tmpRouter.Routes.map((pEntry) => pEntry.Route)).to.deep.equal(tmpPatterns);
		tmpH.Gate = false;
		Expect(tmpRouter.Routes[1].Handler({ data: { team: 'ops', key: 'demo', item: 'a' } })).to.equal(false);
		Expect(tmpAnswers[0]).to.deep.include({ Prefix: '/team/:team/page', Key: 'demo', Segment: 'item', Value: 'a', Pattern: '/team/:team/page/:key/item/:item' });
		tmpH.Gate = Promise.resolve(false);
		await tmpRouter.Routes[0].Handler({ data: { team: 'ops', key: 'demo' } });
		Expect(tmpH.Reads.length).to.equal(0);
		tmpH.Gate = Promise.resolve(true);
		await tmpRouter.Routes[5].Handler({ data: { key: 'demo', job: '3' } });
		Expect(tmpH.Reads.length).to.equal(1);
		Expect(tmpH.State().Route).to.include({ Key: 'demo', Segment: 'job', Value: '3', Href: '#/page/demo/job/3', BaseHref: '#/page/demo' });
	});

	test('isCurrentPage holds for this key\'s routes, and not for another key, another page or an inactive host', async function ()
	{
		let tmpH = harness();
		Expect(tmpH.View.isCurrentPage()).to.equal(false);
		await tmpH.go('#/team/ops/page/demo');
		[ '#/team/ops/page/demo', '#/team/ops/page/demo/item/a', '#/page/demo', '#/page/demo/job/9' ].forEach((pHash) =>
		{
			tmpH.Window.location.hash = pHash;
			Expect(tmpH.View.isCurrentPage(), pHash).to.equal(true);
		});
		[ '#/page/other', '#/runs', '#/page/demo/job/0' ].forEach((pHash) =>
		{
			tmpH.Window.location.hash = pHash;
			Expect(tmpH.View.isCurrentPage(), pHash).to.equal(false);
		});
		tmpH.Window.location.hash = '#/page/demo';
		tmpH.Active = false;
		Expect(tmpH.View.isCurrentPage()).to.equal(false);
		Expect(tmpH.View.currentRoute()).to.deep.equal({ Prefix: '/page', Params: { key: 'demo' }, Key: 'demo', Segment: null, Value: null });
	});

	test('setDataProvider swaps the provider and reads through the new one', async function ()
	{
		let tmpH = harness();
		await tmpH.go('#/page/demo');
		let tmpSeen = [];
		await tmpH.View.setDataProvider({ read: (pRequest) => { tmpSeen.push(pRequest.Reason); return Promise.resolve(answerFor('demo', { Surface: { Key: 'demo', Name: 'Swapped', Version: 3, Panels: [] } })); } });
		Expect(tmpSeen).to.deep.equal([ 'refresh' ]);
		Expect(tmpH.$('.psurf-name').textContent).to.equal('Swapped');
		Expect(tmpH.Reads.length).to.equal(1);
	});

	test('showState draws a host state with its sentence, its link and its Retry, escaped', function ()
	{
		let tmpH = harness();
		tmpH.View.showState({ Kind: 'Refused', Sentence: 'No team has the code <x>.', Link: { Href: '#/home', Text: 'Your teams' }, Retry: 'reload' });
		Expect(tmpH.$('.psurf').getAttribute('data-surface-state')).to.equal('Refused');
		Expect(tmpH.$('[data-surface-notice] .psurf-state-text').innerHTML).to.equal('No team has the code &lt;x&gt;.');
		Expect(tmpH.$('[data-surface-notice] a').getAttribute('href')).to.equal('#/home');
		Expect(tmpH.$('[data-surface-retry]')).to.not.equal(null);
		Expect(tmpH.$('[data-surface-context]').innerHTML).to.equal('Team &lt;x&gt;');
		tmpH.View.showState({ Kind: 'Refused', Sentence: 'x', Link: { Href: 'javascript:alert(1)', Text: 'bad' }, Retry: null });
		Expect(tmpH.$('[data-surface-notice] a')).to.equal(null);
		Expect(tmpH.$('[data-surface-retry]')).to.equal(null);
		// Only same-page links: another origin, written protocol-relative or with a backslash, draws no link.
		[ '//evil.example/x', '/\\evil.example/x', ' #/home', '#/a b' ].forEach((pHref) =>
		{
			tmpH.View.showState({ Kind: 'Refused', Sentence: 'x', Link: { Href: pHref, Text: 'off' }, Retry: null });
			Expect(tmpH.$('[data-surface-notice] a'), pHref).to.equal(null);
		});
		tmpH.View.showState({ Kind: 'Refused', Sentence: 'x', Link: { Href: '/team/ops', Text: 'on' }, Retry: null });
		Expect(tmpH.$('[data-surface-notice] a').getAttribute('href')).to.equal('/team/ops');
	});

	test('a status line Href to another origin draws as text, not as a link', async function ()
	{
		let tmpH = harness();
		tmpH.Answers.demo.Busy = true;
		await tmpH.go('#/page/demo');
		Expect(tmpH.$('[data-surface-status] a'), 'the set\'s own run link').to.not.equal(null);
		tmpH.Pict.providers['Pict-Section-Surface'].getPanelSet('Demo').statusLine = () => ({ Text: 'Off to elsewhere', Href: '//evil.example/x', Tone: 'info' });
		tmpH.View.paint(false);
		Expect(tmpH.$('[data-surface-status]').textContent).to.contain('Off to elsewhere');
		Expect(tmpH.$('[data-surface-status] a')).to.equal(null);
	});

	test('NarrowBelowPX and DisableBuiltins are the provider\'s: a view whose values differ from a provider added first warns', function ()
	{
		let tmpPict = new libPict({ LogStreams: [ { streamtype: 'null', level: 'error' } ] });
		tmpPict.addProvider('Pict-Section-Surface', Object.assign({}, libSurface.default_configuration, { NarrowBelowPX: 600 }), libSurface);
		let tmpSame = tmpPict.addView('Same-Page', Object.assign({}, libSurface.PictViewSurface.default_configuration, { DefaultDestinationAddress: '#Main', Clock: fakeClock(T0) }), libSurface.PictViewSurface);
		Expect(tmpSame._warnProviderOptions(tmpPict.providers['Pict-Section-Surface'])).to.deep.equal([]);
		let tmpWarnings = [];
		let tmpOther = tmpPict.addView('Other-Page', Object.assign({}, libSurface.PictViewSurface.default_configuration,
			{ DefaultDestinationAddress: '#Main', Clock: fakeClock(T0), NarrowBelowPX: 480, DisableBuiltins: true }), libSurface.PictViewSurface);
		tmpOther.log = { warn: (pMessage) => tmpWarnings.push(pMessage) };
		let tmpProblems = tmpOther._warnProviderOptions(tmpPict.providers['Pict-Section-Surface']);
		Expect(tmpProblems.length).to.equal(2);
		Expect(tmpWarnings.length).to.equal(1);
		Expect(tmpWarnings[0]).to.contain('NarrowBelowPX 480 (the provider uses 600)');
		Expect(tmpWarnings[0]).to.contain('DisableBuiltins true (the provider uses false)');
		Expect(tmpPict.providers['Pict-Section-Surface'].getPanelType('Note'), 'the provider keeps its own').to.not.equal(null);
	});

	test('StickyFallback marks the root, and with nothing to say the bar is not drawn', async function ()
	{
		let tmpH = harness({ View: { StickyFallback: true, RootClass: '' } });
		tmpH.Answers.demo.NoBar = true;
		await tmpH.go('#/page/demo');
		Expect(tmpH.$('.psurf').className).to.equal('psurf psurf-page psurf-sticky-fixed');
		Expect(tmpH.$('[data-surface-bar]')).to.equal(null);
		Expect(tmpH.$('[data-surface-status]')).to.equal(null);
	});

	test('with no Navigate, SetTitle or IsActive the router does the work', async function ()
	{
		let tmpCalls = [];
		let tmpRouter =
		{
			Path: 'page/:key',
			addRoute: () => {},
			navigate: (pRoute, pOptions) => { tmpCalls.push([ 'navigate', pRoute, pOptions ]); },
			setDocumentTitle: (pText) => { tmpCalls.push([ 'title', pText ]); },
			lastMatch: function () { return { route: { path: this.Path } }; }
		};
		let tmpH = harness({ View: { Navigate: null, SetTitle: null, IsActive: null, Router: tmpRouter }, Hash: '#/page/demo/item/a' });
		await tmpH.go('#/page/demo/item/a');
		Expect(tmpH.View.isCurrentPage()).to.equal(true);
		tmpRouter.Path = 'runs';
		Expect(tmpH.View.isCurrentPage()).to.equal(false);
		tmpH.View.closeSegment();
		tmpH.View.openSegment('job', 2);
		Expect(tmpCalls).to.deep.equal(
			[
				[ 'title', 'Item a - Demo <page>' ],
				[ 'navigate', '/page/demo', { historyAPIMethod: 'replaceState' } ],
				[ 'navigate', '/page/demo/job/2', undefined ]
			]);
	});
});
