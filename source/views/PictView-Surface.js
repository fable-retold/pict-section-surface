'use strict';

/**
 * The page view of pict-section-surface: a manifest drawn as a page of typed panels at a deep-linkable route.
 *
 * It owns the chrome (a header with the Name, one host context line, Read at with a live age, and Refresh; the status
 * line; panel frames in manifest order; the sticky bar), the states (Loading, Ready, Missing, Invalid, Error with Try
 * again, NotALink, and any state a host draws through showState), the lifecycle (a poll only while something is in
 * flight, a read on visibility, pageshow and focus, an age tick that reads nothing, no repaint under a focused field),
 * the route grammar on the host's router, and the act() dispatch every inline handler goes through.
 *
 * Every template reads Record.* under the view's DefaultTemplateRecordAddress (AppData.<StateAddress>), so one set of
 * global PSurf- templates serves any number of views. {~D:~} does not escape: shape() returns escaped strings, the
 * view escapes its own chrome strings, and every inline handler argument is an integer (or this.value).
 *
 * Per-page state lives in AppData.<StateAddress>: the shaped page (HeaderSlot, StatusSlot, Panels, BarSlot), the
 * Answer, and SetState[<set Name>], reset on a new page and on leave().
 */

const libPictView = require('pict-view');

const libModel = require('../SurfaceModel.js');
const libRoutes = require('../SurfaceRoutes.js');
const libProviderSurface = require('../providers/Pict-Provider-Surface.js');
const libData = require('../providers/SurfaceProvider-Base.js');

const PROVIDER_HASH = 'Pict-Section-Surface';
const TONES = { info: true, ok: true, warn: true, error: true };
const KINDS = { Missing: 'Missing', Invalid: 'Invalid', Refused: 'Refused', Failed: 'Error' };
// A same-page link: a hash, or a path on this origin. '//host' and '/\host' are other origins, so a second slash or a
// backslash after the first slash is refused, and so are spaces, quotes and angle brackets anywhere.
const SAFE_HREF = /^(#|\/(?![\/\\]))[^\s"'<>\\]*$/;

// Chrome strings. A host rewords any of them with the Labels option.
const _LABELS =
{
	Untitled: 'Surface',
	Loading: 'Loading...',
	Refresh: 'Refresh',
	TryAgain: 'Try again',
	ReadAt: 'Read at',
	NotALink: 'That is not a surface link.',
	Missing: 'There is no page here by that name.',
	Invalid: 'This page does not validate.',
	Error: 'The read failed.',
	Unknown: 'This panel type is not available here.',
	Broken: 'This panel could not be drawn.',
	Copy: 'Copy',
	Copied: 'Copied',
	CopyFailed: 'Copy did not work here. Select the text instead.'
};

/** @type {Record<string, any>} */
const _DEFAULT_CONFIGURATION =
{
	ViewIdentifier: 'Pict-Section-Surface-View',

	AutoInitialize: false,
	AutoRender: false,
	AutoSolveWithApp: false,

	DefaultRenderable: 'PSurf-Page-Renderable',
	DefaultDestinationAddress: '#Pict-Section-Surface',

	// Where the page's state lives: AppData.<StateAddress>.
	StateAddress: 'PictSurface',
	// Classes added to the root .psurf, for the host's look.
	RootClass: '',
	// A SurfaceDataProvider; null builds an InMemorySurfaceProvider over AppData.SurfaceStores[<view Hash>].
	DataProvider: null,
	// A pict-router; null looks up the 'Pict-Router' provider, then 'PictRouter'.
	Router: null,
	// Route heads; each gets <prefix>/:key and one <prefix>/:key/<segment>/:<segment> per declared segment.
	Prefixes: [ '/surface' ],
	KeyPattern: libRoutes.KEY_PATTERN,

	PollMS: 5000,
	AgeTickMS: 30000,
	FocusRefreshMS: 30000,
	// NarrowBelowPX and DisableBuiltins are the provider's: the view passes them on when it creates the provider. A host
	// that adds the provider itself sets them there, and the view warns when its own values differ.
	NarrowBelowPX: 600,
	// The bar takes position: fixed when a host's scroller will not let it stick.
	StickyFallback: false,
	MaxPanels: 12,
	DisableBuiltins: false,
	// { <label>: <text> } over the chrome strings.
	Labels: null,
	// { now(), setTimeout(fn, ms), clearTimeout(id) }; null uses the global clock.
	Clock: null,

	// Host callbacks, every one optional (functions in the host's options; null takes the default).
	Navigate: null,
	SetTitle: null,
	Toast: null,
	RenderMarkdown: null,
	IsActive: null,
	HasIcon: null,
	HeaderContext: null,

	Templates:
	[
		{
			Hash: 'PSurf-Page',
			Template: /*html*/`<div class="psurf psurf-page{~D:Record.RootClassText~}" id="{~D:Record.RootId~}" data-surface-key="{~D:Record.KeyText~}" data-surface-state="{~D:Record.Kind~}" onfocusout="{~P~}.views['{~D:Record.ViewHash~}'].onFocusLeft()">{~TS:PSurf-Header:Record.HeaderSlot~}{~TS:PSurf-Status:Record.StatusSlot~}{~TS:PSurf-Stale:Record.StaleSlot~}{~TS:PSurf-State:Record.StateSlot~}{~TS:PSurf-Frame:Record.Panels~}{~TS:PSurf-Bar:Record.BarSlot~}</div>`
		},
		{
			Hash: 'PSurf-Header',
			Template: /*html*/`<div class="psurf-head" data-surface-head><div class="psurf-head-text"><h1 class="psurf-name">{~D:Record.Name~}</h1><div class="psurf-where">{~TS:PSurf-Context:Record.ContextSlot~}{~TS:PSurf-ReadAt:Record.ReadSlot~}</div></div>{~TS:PSurf-Refresh:Record.RefreshSlot~}</div>`
		},
		{
			Hash: 'PSurf-Context',
			Template: /*html*/`<span class="psurf-context" data-surface-context>{~TS:PSurf-Emphasis:Record.EmphasisSlot~}{~D:Record.Text~}</span>`
		},
		{ Hash: 'PSurf-Emphasis', Template: /*html*/`<b>{~D:Record.Text~}</b> ` },
		{
			Hash: 'PSurf-ReadAt',
			Template: /*html*/`<span class="psurf-read" data-surface-read>{~D:Record.Label~} {~D:Record.Clock~}{~TS:PSurf-Age:Record.AgeSlot~}</span>`
		},
		{
			Hash: 'PSurf-Age',
			Template: /*html*/`<span class="psurf-age" id="{~D:Record.Id~}" data-ms="{~D:Record.MS~}">{~D:Record.Text~}</span>`
		},
		{
			Hash: 'PSurf-AgeAfter',
			Template: /*html*/` <span class="psurf-age" id="{~D:Record.Id~}" data-ms="{~D:Record.MS~}">{~D:Record.Text~}</span>`
		},
		{
			Hash: 'PSurf-Refresh',
			Template: /*html*/`<button type="button" class="psurf-btn psurf-refresh" data-surface-refresh onclick="{~P~}.views['{~D:Record.ViewHash~}'].refresh()"><span class="psurf-icon">{~I:Refresh~}</span><span>{~D:Record.Label~}</span></button>`
		},
		{
			Hash: 'PSurf-Status',
			Template: /*html*/`<div class="psurf-status psurf-status-top" data-surface-status>{~TS:PSurf-StatusLine:Record.Lines~}</div>`
		},
		{
			Hash: 'PSurf-StatusLine',
			Template: /*html*/`<div class="psurf-statusline psurf-tone-{~D:Record.Tone~}">{~TS:PSurf-Dot:Record.DotSlot~}{~TS:PSurf-WarnIcon:Record.WarnSlot~}{~TS:PSurf-StatusLink:Record.LinkSlot~}{~TS:PSurf-StatusText:Record.TextSlot~}</div>`
		},
		{ Hash: 'PSurf-Dot', Template: /*html*/`<span class="psurf-dot psurf-dot-{~D:Record.Tone~}"></span>` },
		{ Hash: 'PSurf-WarnIcon', Template: /*html*/`<span class="psurf-icon">{~I:Warning~}</span>` },
		{ Hash: 'PSurf-StatusLink', Template: /*html*/`<a href="{~D:Record.Href~}">{~D:Record.Text~}{~TS:PSurf-AgeAfter:Record.AgeSlot~}{~TS:PSurf-StatusDetail:Record.DetailSlot~}</a>` },
		{ Hash: 'PSurf-StatusText', Template: /*html*/`<span>{~D:Record.Text~}{~TS:PSurf-AgeAfter:Record.AgeSlot~}{~TS:PSurf-StatusDetail:Record.DetailSlot~}</span>` },
		{ Hash: 'PSurf-StatusDetail', Template: /*html*/`<span class="psurf-status-detail">{~D:Record.Text~}</span>` },
		{
			Hash: 'PSurf-Stale',
			Template: /*html*/`<div class="psurf-stale" data-surface-stale><span class="psurf-icon">{~I:Warning~}</span><span>{~D:Record.Text~}</span></div>`
		},
		{
			Hash: 'PSurf-State',
			Template: /*html*/`<section class="psurf-panel psurf-state" data-surface-notice="{~D:Record.Kind~}"><p class="psurf-state-text">{~D:Record.Sentence~}</p>{~TS:PSurf-Retry:Record.RetrySlot~}{~TS:PSurf-StateLink:Record.LinkSlot~}</section>`
		},
		{
			Hash: 'PSurf-StateLink',
			Template: /*html*/`<a class="psurf-link" href="{~D:Record.Href~}"><span class="psurf-icon">{~I:Link~}</span>{~D:Record.Text~}</a>`
		},
		{
			Hash: 'PSurf-Retry',
			Template: /*html*/`<button type="button" class="psurf-btn" data-surface-retry onclick="{~P~}.views['{~D:Record.ViewHash~}'].retry()"><span class="psurf-icon">{~I:Refresh~}</span><span>{~D:Record.Label~}</span></button>`
		},
		{
			Hash: 'PSurf-Frame',
			Template: /*html*/`<section class="psurf-panel" id="{~D:Record.FrameId~}" data-panel-type="{~D:Record.Type~}" data-panel-index="{~D:Record.Index~}">{~TS:PSurf-PanelTitle:Record.TitleSlot~}<div class="psurf-body" id="{~D:Record.BodyId~}">{~TBR:Record.BodyTemplate:Record.Body~}</div></section>`
		},
		{ Hash: 'PSurf-PanelTitle', Template: /*html*/`<h2 class="psurf-panel-title">{~D:Record.Text~}</h2>` },
		{ Hash: 'PSurf-Body-Unknown', Template: /*html*/`<p class="psurf-unknown" data-surface-unknown>{~D:Record.Text~}</p>` },
		{
			Hash: 'PSurf-Bar',
			Template: /*html*/`<div class="psurf-bar" data-surface-bar>{~TS:PSurf-BarStatus:Record.StatusSlot~}{~TS:PSurf-BarDo:Record.DoSlot~}</div>`
		},
		{ Hash: 'PSurf-BarStatus', Template: /*html*/`<div class="psurf-bar-status">{~TS:PSurf-StatusLine:Record.Lines~}</div>` },
		{ Hash: 'PSurf-BarDo', Template: /*html*/`<div class="psurf-bar-do">{~TBR:Record.Template:Record.Record~}</div>` },
		{
			Hash: 'PSurf-Copy',
			Template: /*html*/`<button type="button" class="psurf-btn psurf-copy" onclick="{~P~}.views['{~D:Record.ViewHash~}'].copyBlock({~D:Record.Target~},{~D:Record.Block~})"><span class="psurf-icon">{~I:Copy~}</span><span>{~D:Record.Label~}</span></button>`
		},
		{ Hash: 'PSurf-Plain', Template: /*html*/`<div class="psurf-plain">{~D:Record.Text~}</div>` }
	],

	Renderables:
	[
		{
			RenderableHash: 'PSurf-Page-Renderable',
			TemplateHash: 'PSurf-Page',
			RenderMethod: 'replace'
		}
	]
};

function _ms(pValue)
{
	if (typeof pValue === 'number') { return isFinite(pValue) ? pValue : 0; }
	if (!pValue) { return 0; }
	let tmpText = String(pValue);
	let tmpParsed = Date.parse(tmpText);
	if (!isNaN(tmpParsed)) { return tmpParsed; }
	tmpParsed = Date.parse(tmpText.replace(' ', 'T') + 'Z');
	return isNaN(tmpParsed) ? 0 : tmpParsed;
}

class PictViewSurface extends libPictView
{
	constructor(pFable, pOptions, pServiceHash)
	{
		let tmpOptions = Object.assign({}, _DEFAULT_CONFIGURATION, pOptions);
		super(pFable, tmpOptions, pServiceHash);

		this._StateAddress = 'AppData.' + (this.options.StateAddress || 'PictSurface');
		this.options.DefaultTemplateRecordAddress = this._StateAddress;
		this._Labels = Object.assign({}, _LABELS, libModel.isPlainObject(this.options.Labels) ? this.options.Labels : {});
		this._DomKey = String(this.Hash || this.options.ViewIdentifier).replace(/[^A-Za-z0-9_-]/g, '_');

		this._Shown = false;
		this._ReadSeq = 0;
		this._Reading = null;
		this._ReadAgain = null;
		this._HoldGen = 0;
		this._PaintGen = 0;
		this._PollTimer = null;
		this._TickTimer = null;
		this._PendingOpen = null;
		this._ListenersInstalled = false;
		this._BoundRouter = null;
		this._DefaultDataProvider = null;
		this._Painted = [];
		this._AgeCounter = 0;

		if (!this.pict.providers[PROVIDER_HASH])
		{
			this.pict.addProviderSingleton(PROVIDER_HASH,
				{ DisableBuiltins: !!this.options.DisableBuiltins, NarrowBelowPX: this.options.NarrowBelowPX }, libProviderSurface);
		}
		else
		{
			this._warnProviderOptions(this.pict.providers[PROVIDER_HASH]);
		}
		this._resetPage('Idle');
	}

	// ---- plumbing ----------------------------------------------------------------------------------------------

	// The provider was there before the view, so the view's NarrowBelowPX and DisableBuiltins did not reach it: say so
	// when they differ from the provider's, since the provider's values are the ones that apply.
	_warnProviderOptions(pProvider)
	{
		let tmpProviderOptions = (pProvider && pProvider.options) || {};
		let tmpProblems = [];
		if ((typeof tmpProviderOptions.NarrowBelowPX === 'number') && (tmpProviderOptions.NarrowBelowPX !== this.options.NarrowBelowPX))
		{
			tmpProblems.push('NarrowBelowPX ' + this.options.NarrowBelowPX + ' (the provider uses ' + tmpProviderOptions.NarrowBelowPX + ')');
		}
		if (!!tmpProviderOptions.DisableBuiltins !== !!this.options.DisableBuiltins)
		{
			tmpProblems.push('DisableBuiltins ' + !!this.options.DisableBuiltins + ' (the provider uses ' + !!tmpProviderOptions.DisableBuiltins + ')');
		}
		if (tmpProblems.length && this.log && (typeof this.log.warn === 'function'))
		{
			this.log.warn('Pict-Section-Surface: view ' + this.Hash + ' asks for ' + tmpProblems.join(' and ')
				+ ', but the host added the provider first, so the provider\'s values apply. Set them on the provider.');
		}
		return tmpProblems;
	}

	_provider()
	{
		return this.pict.providers[PROVIDER_HASH];
	}

	_state()
	{
		let tmpState = this.pict.manifest.getValueAtAddress(this.pict, this._StateAddress);
		if (!tmpState || (typeof tmpState !== 'object'))
		{
			tmpState = {};
			this.pict.manifest.setValueAtAddress(this.pict, this._StateAddress, tmpState);
		}
		return tmpState;
	}

	_now()
	{
		let tmpClock = this.options.Clock;
		return (tmpClock && (typeof tmpClock.now === 'function')) ? tmpClock.now() : Date.now();
	}

	_setTimer(fCallback, pMS)
	{
		let tmpClock = this.options.Clock;
		return (tmpClock && (typeof tmpClock.setTimeout === 'function')) ? tmpClock.setTimeout(fCallback, pMS) : setTimeout(fCallback, pMS);
	}

	_clearTimer(pTimer)
	{
		if (pTimer === null || pTimer === undefined) { return; }
		let tmpClock = this.options.Clock;
		if (tmpClock && (typeof tmpClock.clearTimeout === 'function')) { tmpClock.clearTimeout(pTimer); }
		else { clearTimeout(pTimer); }
	}

	_warn(pMessage, pError)
	{
		if (this.log && (typeof this.log.warn === 'function')) { this.log.warn('Pict-Section-Surface [' + this.Hash + ']: ' + pMessage, pError); }
	}

	_router()
	{
		return this.options.Router || this._BoundRouter || this.pict.providers['Pict-Router'] || this.pict.providers.PictRouter || null;
	}

	_routeOptions()
	{
		return { Prefixes: this.options.Prefixes, Segments: this._segments(), KeyPattern: this.options.KeyPattern };
	}

	_segments()
	{
		let tmpProvider = this._provider();
		return tmpProvider ? tmpProvider.segments() : {};
	}

	_routeCopy(pRoute)
	{
		if (!pRoute) { return null; }
		return {
			Prefix: pRoute.Prefix, Params: Object.assign({}, pRoute.Params || {}), Key: pRoute.Key,
			Segment: pRoute.Segment || null, Value: (pRoute.Value === undefined) ? null : pRoute.Value,
			OpenedInPage: !!pRoute.OpenedInPage, Href: pRoute.Href || '', BaseHref: pRoute.BaseHref || ''
		};
	}

	// Call a host callback, or its default when the host gave none.
	_call(pName, pArgs)
	{
		let tmpArgs = pArgs || [];
		try
		{
			if (typeof this.options[pName] === 'function') { return this.options[pName].apply(null, tmpArgs); }
			return this['_default' + pName].apply(this, tmpArgs);
		}
		catch (pError)
		{
			this._warn(pName + ' threw.', pError);
			return null;
		}
	}

	// ---- default host callbacks --------------------------------------------------------------------------------

	_defaultNavigate(pRoute, pOptions)
	{
		let tmpRoute = String(pRoute || '').replace(/^#/, '');
		let tmpReplace = !!(pOptions && pOptions.Replace);
		let tmpRouter = this._router();
		if (tmpRouter && (typeof tmpRouter.navigate === 'function'))
		{
			return tmpReplace ? tmpRouter.navigate(tmpRoute, { historyAPIMethod: 'replaceState' }) : tmpRouter.navigate(tmpRoute);
		}
		if ((typeof window !== 'undefined') && window.location)
		{
			if (tmpReplace) { window.location.replace('#' + tmpRoute); }
			else { window.location.hash = tmpRoute; }
			return true;
		}
		return false;
	}

	_defaultSetTitle(pText)
	{
		let tmpRouter = this._router();
		if (tmpRouter && (typeof tmpRouter.setDocumentTitle === 'function')) { tmpRouter.setDocumentTitle(pText); return; }
		if (typeof document !== 'undefined') { document.title = pText; }
	}

	_defaultToast(pKind, pText)
	{
		let tmpModal = this.pict.views['Pict-Section-Modal'];
		if (tmpModal && (typeof tmpModal.toast === 'function')) { tmpModal.toast(pText, { type: pKind }); }
	}

	_defaultRenderMarkdown(pSelector, pText)
	{
		this.pict.ContentAssignment.assignContent(pSelector, this.pict.parseTemplateByHash('PSurf-Plain', { Text: libModel.escape(pText) }));
	}

	_defaultIsActive()
	{
		let tmpRouter = this._router();
		let tmpMatch = (tmpRouter && (typeof tmpRouter.lastMatch === 'function')) ? tmpRouter.lastMatch() : null;
		if (tmpMatch && tmpMatch.route && (typeof tmpMatch.route.path === 'string'))
		{
			let tmpPath = tmpMatch.route.path.replace(/^\/+/, '');
			return libRoutes.patterns(this._routeOptions()).some((pPattern) => pPattern.replace(/^\/+/, '') === tmpPath);
		}
		return !!this.currentRoute();
	}

	_defaultHasIcon(pName)
	{
		let tmpIcons = this.pict.providers.Icon;
		return !!(tmpIcons && (typeof tmpIcons.has === 'function') && tmpIcons.has(pName));
	}

	_defaultHeaderContext()
	{
		return null;
	}

	// ---- words and ages ----------------------------------------------------------------------------------------

	_clockText(pValue)
	{
		let tmpMS = _ms(pValue);
		if (!tmpMS) { return ''; }
		let tmpDate = new Date(tmpMS);
		let fTwo = (pNumber) => ((pNumber < 10) ? '0' : '') + pNumber;
		return fTwo(tmpDate.getHours()) + ':' + fTwo(tmpDate.getMinutes());
	}

	_agoText(pValue, pNowMS)
	{
		let tmpMS = _ms(pValue);
		if (!tmpMS) { return ''; }
		let tmpSeconds = Math.max(0, Math.floor((((typeof pNowMS === 'number') ? pNowMS : this._now()) - tmpMS) / 1000));
		if (tmpSeconds < 60) { return tmpSeconds + 's ago'; }
		let tmpMinutes = Math.floor(tmpSeconds / 60);
		if (tmpMinutes < 60) { return tmpMinutes + 'm ago'; }
		let tmpHours = Math.floor(tmpMinutes / 60);
		if (tmpHours < 24) { return tmpHours + 'h ago'; }
		return Math.floor(tmpHours / 24) + 'd ago';
	}

	// The header's age after "Read at 14:32": nothing for two minutes, then ", 68 minutes ago".
	_sinceText(pValue, pNowMS)
	{
		let tmpMS = _ms(pValue);
		if (!tmpMS) { return ''; }
		let tmpMinutes = Math.floor(Math.max(0, ((typeof pNowMS === 'number') ? pNowMS : this._now()) - tmpMS) / 60000);
		if (tmpMinutes < 2) { return ''; }
		if (tmpMinutes < 120) { return ', ' + tmpMinutes + ' minutes ago'; }
		let tmpHours = Math.floor(tmpMinutes / 60);
		if (tmpHours < 48) { return ', ' + tmpHours + ' hours ago'; }
		return ', ' + Math.floor(tmpHours / 24) + ' days ago';
	}

	_ageText(pMS, pForm, pNowMS)
	{
		return (pForm === 'since') ? this._sinceText(pMS, pNowMS) : this._agoText(pMS, pNowMS);
	}

	// An age record for the PSurf-Age template. The tick rewrites it by its Id, so it never reads the DOM.
	_age(pValue, pForm)
	{
		let tmpState = this._state();
		let tmpMS = _ms(pValue);
		let tmpForm = (pForm === 'since') ? 'since' : 'ago';
		let tmpID = 'PSurf-Age-' + this._DomKey + '-' + (this._AgeCounter++);
		if (!Array.isArray(tmpState.Ages)) { tmpState.Ages = []; }
		tmpState.Ages.push({ Id: tmpID, MS: tmpMS, Form: tmpForm });
		return { Id: tmpID, MS: tmpMS, Form: tmpForm, Text: libModel.escape(this._ageText(tmpMS, tmpForm)) };
	}

	// ---- page state --------------------------------------------------------------------------------------------

	_resetPage(pKind)
	{
		let tmpState = this._state();
		let tmpRootClass = (typeof this.options.RootClass === 'string') ? this.options.RootClass.trim() : '';
		Object.keys(tmpState).forEach((pKey) => { delete tmpState[pKey]; });
		Object.assign(tmpState,
			{
				ViewHash: libModel.escape(String(this.Hash)),
				RootId: 'PSurf-Root-' + this._DomKey,
				RootClassText: (tmpRootClass ? (' ' + libModel.escape(tmpRootClass)) : '') + (this.options.StickyFallback ? ' psurf-sticky-fixed' : ''),
				Kind: pKind || 'Idle',
				KeyText: '',
				Route: null,
				Answer: null,
				ReadAtMS: 0,
				Failed: null,
				Notice: null,
				SetState: {},
				Holds: {},
				TitleText: null,
				EntryPending: false,
				PaintPending: false,
				Ages: [],
				MarkdownTargets: [],
				HeaderSlot: [],
				StatusSlot: [],
				StaleSlot: [],
				StateSlot: [],
				Panels: [],
				BarSlot: []
			});
		return tmpState;
	}

	// Leave the page that was shown: its sets' onLeave, its timers, its reads and its holds.
	_closePage()
	{
		this._callOnLeave();
		this._clearPoll();
		this._clearTick();
		this._ReadSeq++;
		this._Reading = null;
		this._ReadAgain = null;
		this._HoldGen++;
	}

	_callOnLeave()
	{
		let tmpState = this._state();
		let tmpProvider = this._provider();
		if (!tmpProvider || !tmpState.SetState) { return; }
		Object.keys(tmpState.SetState).forEach((pName) =>
		{
			let tmpSet = tmpProvider.getPanelSet(pName);
			if (!tmpSet || (typeof tmpSet.onLeave !== 'function')) { return; }
			try { tmpSet.onLeave(this._context(tmpSet, { Shared: null })); }
			catch (pError) { this._warn('onLeave of set ' + pName + ' threw.', pError); }
		});
	}

	_visible()
	{
		return (typeof document === 'undefined') || !document || (document.visibilityState !== 'hidden');
	}

	_isFinePointer()
	{
		try
		{
			return (typeof window !== 'undefined') && (typeof window.matchMedia === 'function') && !!window.matchMedia('(pointer: fine)').matches;
		}
		catch (pError)
		{
			return false;
		}
	}

	_fieldHasFocus()
	{
		if ((typeof document === 'undefined') || !document) { return false; }
		let tmpActive = document.activeElement;
		if (!tmpActive || (tmpActive === document.body)) { return false; }
		let tmpRoot = this.pict.ContentAssignment.getElement('#' + this._state().RootId)[0];
		if (!tmpRoot || (typeof tmpRoot.contains !== 'function') || !tmpRoot.contains(tmpActive)) { return false; }
		let tmpTag = String(tmpActive.tagName || '').toUpperCase();
		if (tmpTag === 'INPUT')
		{
			let tmpType = String(tmpActive.type || '').toLowerCase();
			return [ 'button', 'submit', 'reset', 'checkbox', 'radio' ].indexOf(tmpType) < 0;
		}
		return (tmpTag === 'TEXTAREA') || (tmpTag === 'SELECT') || !!tmpActive.isContentEditable;
	}

	// The panel sets on the page, in panel order, with each panel resolved against the registry.
	_resolvePanels(pWarn)
	{
		let tmpState = this._state();
		let tmpProvider = this._provider();
		let tmpSurface = (tmpState.Answer && libModel.isPlainObject(tmpState.Answer.Surface)) ? tmpState.Answer.Surface : null;
		let tmpPanels = (tmpSurface && Array.isArray(tmpSurface.Panels)) ? tmpSurface.Panels : [];
		let tmpMax = (typeof this.options.MaxPanels === 'number') ? this.options.MaxPanels : 12;
		if (pWarn && (tmpPanels.length > tmpMax)) { this._warn('the page has ' + tmpPanels.length + ' panels; drawing the first ' + tmpMax + '.'); }
		let tmpSets = [];
		let tmpEntries = tmpPanels.slice(0, tmpMax).map((pPanel, pIndex) =>
		{
			let tmpTypeName = (libModel.isPlainObject(pPanel) && (typeof pPanel.Type === 'string')) ? pPanel.Type : '';
			let tmpType = (tmpProvider && tmpTypeName) ? tmpProvider.getPanelType(tmpTypeName) : null;
			let tmpSet = tmpType ? tmpProvider.getSetForType(tmpTypeName) : null;
			if (tmpSet && (tmpSets.indexOf(tmpSet) < 0)) { tmpSets.push(tmpSet); }
			return { Panel: libModel.isPlainObject(pPanel) ? pPanel : {}, Index: pIndex, TypeName: tmpTypeName, Type: tmpType, Set: tmpSet };
		});
		return { Entries: tmpEntries, Sets: tmpSets };
	}

	// The first non-null answer of a page-level hook: the set that owns the open segment first, then the sets in
	// panel order.
	_fromSets(pSets, pContexts, pHook)
	{
		let tmpState = this._state();
		let tmpOrder = pSets.map((pSet, pIndex) => pIndex);
		let tmpSegment = (tmpState.Route && tmpState.Route.Segment) ? tmpState.Route.Segment : null;
		let tmpOwner = (tmpSegment && this._provider()) ? this._provider().getSetForSegment(tmpSegment) : null;
		let tmpOwnerIndex = tmpOwner ? pSets.indexOf(tmpOwner) : -1;
		if (tmpOwnerIndex > 0) { tmpOrder = [ tmpOwnerIndex ].concat(tmpOrder.filter((pIndex) => pIndex !== tmpOwnerIndex)); }
		for (let i = 0; i < tmpOrder.length; i++)
		{
			let tmpSet = pSets[tmpOrder[i]];
			if (typeof tmpSet[pHook] !== 'function') { continue; }
			let tmpAnswer = null;
			try { tmpAnswer = tmpSet[pHook](pContexts[tmpOrder[i]]); }
			catch (pError) { this._warn(pHook + ' of set ' + tmpSet.Name + ' threw.', pError); }
			if ((tmpAnswer !== null) && (tmpAnswer !== undefined)) { return tmpAnswer; }
		}
		return null;
	}

	/**
	 * The context every hook and handler gets.
	 *
	 * @param {object} pSet - the panel set whose State and Shared it carries (or null)
	 * @param {object} [pExtra] - merged over it (Panel, Index, BodyId, Selector for a panel's hooks)
	 * @returns {object}
	 */
	_context(pSet, pExtra)
	{
		let tmpState = this._state();
		let tmpName = pSet ? pSet.Name : '';
		if (pSet && !libModel.isPlainObject(tmpState.SetState[tmpName])) { tmpState.SetState[tmpName] = {}; }
		let tmpContext =
		{
			View: this,
			Pict: this.pict,
			ViewHash: tmpState.ViewHash,
			Answer: tmpState.Answer,
			Surface: (tmpState.Answer && libModel.isPlainObject(tmpState.Answer.Surface)) ? tmpState.Answer.Surface : null,
			Route: this._routeCopy(tmpState.Route),
			State: pSet ? tmpState.SetState[tmpName] : {},
			Shared: null,
			NowMS: this._now(),
			Holds: Object.assign({}, tmpState.Holds || {}),
			escape: libModel.escape,
			ago: (pMS) => this._agoText(pMS),
			clock: (pMS) => this._clockText(pMS),
			age: (pMS) => this._age(pMS, 'ago'),
			hrefFor: (pTarget) => this.hrefFor(pTarget),
			openSegment: (pSegment, pValue) => this.openSegment(pSegment, pValue),
			closeSegment: () => this.closeSegment(),
			hold: (pName, pPromise) => this.hold(pName, pPromise),
			isHeld: (pName) => this.isHeld(pName),
			refresh: () => this.refresh(),
			repaint: (pForce) => this.paint(pForce),
			toast: (pKind, pText) => this._call('Toast', [ pKind, pText ]),
			renderMarkdown: (pSelector, pText) => this.renderMarkdown(pSelector, pText),
			hasIcon: (pName) => !!this._call('HasIcon', [ pName ])
		};
		let tmpHasShared = !!(pExtra && Object.prototype.hasOwnProperty.call(pExtra, 'Shared'));
		Object.assign(tmpContext, pExtra || {});
		if (pSet && !tmpHasShared && (typeof pSet.project === 'function'))
		{
			try { tmpContext.Shared = pSet.project(tmpContext); }
			catch (pError) { this._warn('project of set ' + pSet.Name + ' threw.', pError); }
		}
		return tmpContext;
	}

	// ---- shaping -----------------------------------------------------------------------------------------------

	_shapeContextLine(pValue)
	{
		if ((typeof pValue === 'string') && pValue.length) { return [ { EmphasisSlot: [], Text: libModel.escape(pValue) } ]; }
		if (!libModel.isPlainObject(pValue)) { return []; }
		let tmpEmphasis = (typeof pValue.Emphasis === 'string') ? pValue.Emphasis : '';
		let tmpText = (typeof pValue.Text === 'string') ? pValue.Text : '';
		if (!tmpEmphasis && !tmpText) { return []; }
		return [ { EmphasisSlot: tmpEmphasis ? [ { Text: libModel.escape(tmpEmphasis) } ] : [], Text: libModel.escape(tmpText) } ];
	}

	_shapeLines(pLines)
	{
		let tmpList = Array.isArray(pLines) ? pLines : (pLines ? [ pLines ] : []);
		return tmpList.filter((pLine) => libModel.isPlainObject(pLine) && (typeof pLine.Text === 'string') && pLine.Text.length).slice(0, 4).map((pLine) =>
		{
			let tmpTone = TONES[pLine.Tone] ? pLine.Tone : 'info';
			let tmpHref = ((typeof pLine.Href === 'string') && SAFE_HREF.test(pLine.Href)) ? pLine.Href : '';
			let tmpAtMS = _ms(pLine.AtMS);
			let tmpDetail = ((typeof pLine.Detail === 'string') && pLine.Detail.length) ? [ { Text: libModel.escape(pLine.Detail) } ] : [];
			let tmpBody = { Text: libModel.escape(pLine.Text), Href: libModel.escape(tmpHref), AgeSlot: tmpAtMS ? [ this._age(tmpAtMS, 'ago') ] : [], DetailSlot: tmpDetail };
			return {
				Tone: tmpTone,
				DotSlot: (tmpTone !== 'warn') ? [ { Tone: tmpTone } ] : [],
				WarnSlot: (tmpTone === 'warn') ? [ {} ] : [],
				LinkSlot: tmpHref ? [ tmpBody ] : [],
				TextSlot: tmpHref ? [] : [ tmpBody ]
			};
		});
	}

	_shapeLink(pLink)
	{
		if (!libModel.isPlainObject(pLink) || (typeof pLink.Href !== 'string') || !SAFE_HREF.test(pLink.Href) || (typeof pLink.Text !== 'string')) { return []; }
		return [ { Href: libModel.escape(pLink.Href), Text: libModel.escape(pLink.Text) } ];
	}

	_templateExists(pHash)
	{
		return (typeof pHash === 'string') && pHash.length && !!this.pict.TemplateProvider.getTemplate(pHash);
	}

	_shapeFrame(pEntry, pSetContext)
	{
		let tmpState = this._state();
		let tmpIndex = pEntry.Index;
		let tmpBodyID = 'PSurf-Body-' + this._DomKey + '-' + tmpIndex;
		let tmpTitle = (typeof pEntry.Panel.Title === 'string') ? pEntry.Panel.Title.trim() : '';
		let tmpFrame =
		{
			ViewHash: tmpState.ViewHash,
			Index: tmpIndex,
			Type: libModel.escape(pEntry.TypeName),
			FrameId: 'PSurf-Panel-' + this._DomKey + '-' + tmpIndex,
			BodyId: tmpBodyID,
			TitleSlot: tmpTitle ? [ { Text: libModel.escape(tmpTitle) } ] : [],
			BodyTemplate: 'PSurf-Body-Unknown',
			Body: { ViewHash: tmpState.ViewHash, Index: tmpIndex, Text: libModel.escape(this._Labels.Unknown) }
		};
		if (!pEntry.Type) { return tmpFrame; }

		let tmpContext = Object.assign({}, pSetContext, { Panel: pEntry.Panel, Index: tmpIndex, BodyId: tmpBodyID, Selector: '#' + tmpBodyID });
		let tmpBody = null;
		let tmpTemplate = null;
		try
		{
			tmpBody = pEntry.Type.shape(pEntry.Panel, tmpIndex, tmpContext);
			tmpTemplate = (typeof pEntry.Type.bodyTemplate === 'function') ? pEntry.Type.bodyTemplate(pEntry.Panel, tmpContext) : pEntry.Type.BodyTemplate;
		}
		catch (pError)
		{
			this._warn('shape of ' + pEntry.TypeName + ' threw.', pError);
			tmpFrame.Body.Text = libModel.escape(this._Labels.Broken);
			return tmpFrame;
		}
		if (!this._templateExists(tmpTemplate))
		{
			this._warn('the body template ' + tmpTemplate + ' of ' + pEntry.TypeName + ' is not registered.');
			return tmpFrame;
		}
		tmpBody = libModel.isPlainObject(tmpBody) ? tmpBody : {};
		tmpBody.ViewHash = tmpState.ViewHash;
		tmpBody.Index = tmpIndex;
		tmpFrame.BodyTemplate = tmpTemplate;
		tmpFrame.Body = tmpBody;
		this._Painted.push({ Type: pEntry.Type, Body: tmpBody, Selector: '#' + tmpBodyID, Context: tmpContext });
		return tmpFrame;
	}

	// Build the whole page record into AppData.<StateAddress>. Runs before every render.
	_shapePage()
	{
		let tmpState = this._state();
		let tmpLabels = this._Labels;
		this._PaintGen++;
		this._AgeCounter = 0;
		this._Painted = [];
		tmpState.Ages = [];
		tmpState.MarkdownTargets = [];
		tmpState.KeyText = libModel.escape((tmpState.Route && tmpState.Route.Key) || '');
		tmpState.HeaderSlot = [];
		tmpState.StatusSlot = [];
		tmpState.StaleSlot = [];
		tmpState.StateSlot = [];
		tmpState.Panels = [];
		tmpState.BarSlot = [];
		if (tmpState.Kind === 'Idle') { return tmpState; }

		let tmpAnswer = tmpState.Answer;
		let tmpReady = (tmpState.Kind === 'Ready') && tmpAnswer && libModel.isPlainObject(tmpAnswer.Surface);
		let tmpName = (tmpReady && (typeof tmpAnswer.Surface.Name === 'string') && tmpAnswer.Surface.Name.length) ? tmpAnswer.Surface.Name : tmpLabels.Untitled;
		tmpState.HeaderSlot =
		[
			{
				ViewHash: tmpState.ViewHash,
				Name: libModel.escape(tmpName),
				ContextSlot: this._shapeContextLine(this._call('HeaderContext', [ tmpReady ? tmpAnswer : null ])),
				ReadSlot: (tmpReady && tmpState.ReadAtMS) ? [ { Label: libModel.escape(tmpLabels.ReadAt), Clock: libModel.escape(this._clockText(tmpState.ReadAtMS)), AgeSlot: [ this._age(tmpState.ReadAtMS, 'since') ] } ] : [],
				RefreshSlot: tmpReady ? [ { ViewHash: tmpState.ViewHash, Label: libModel.escape(tmpLabels.Refresh) } ] : []
			}
		];

		if (!tmpReady)
		{
			let tmpNotice = tmpState.Notice || { Sentence: (tmpState.Kind === 'Loading') ? tmpLabels.Loading : tmpLabels.Error, Link: null, Retry: null };
			tmpState.StateSlot =
			[
				{
					ViewHash: tmpState.ViewHash,
					Kind: libModel.escape(tmpState.Kind),
					Sentence: libModel.escape(tmpNotice.Sentence),
					LinkSlot: this._shapeLink(tmpNotice.Link),
					RetrySlot: tmpNotice.Retry ? [ { ViewHash: tmpState.ViewHash, Label: libModel.escape(tmpLabels.TryAgain) } ] : []
				}
			];
			return tmpState;
		}

		if (tmpState.Failed)
		{
			let tmpSentence = String(tmpState.Failed.Sentence || tmpLabels.Error).replace(/[.\s]+$/, '');
			tmpState.StaleSlot = [ { Text: libModel.escape('The last read failed at ' + this._clockText(tmpState.Failed.AtMS) + ' (' + tmpSentence
				+ '); this is what was read at ' + this._clockText(tmpState.ReadAtMS) + '.') } ];
		}

		let tmpResolved = this._resolvePanels(true);
		let tmpContexts = tmpResolved.Sets.map((pSet) => this._context(pSet));
		tmpState.Panels = tmpResolved.Entries.map((pEntry) =>
		{
			let tmpSetIndex = pEntry.Set ? tmpResolved.Sets.indexOf(pEntry.Set) : -1;
			return this._shapeFrame(pEntry, (tmpSetIndex >= 0) ? tmpContexts[tmpSetIndex] : this._context(null));
		});

		let tmpLines = this._fromSets(tmpResolved.Sets, tmpContexts, 'statusLine');
		let tmpTopLines = this._shapeLines(tmpLines);
		let tmpBarLines = this._shapeLines(tmpLines);
		if (tmpTopLines.length) { tmpState.StatusSlot = [ { ViewHash: tmpState.ViewHash, Lines: tmpTopLines } ]; }

		let tmpBar = this._fromSets(tmpResolved.Sets, tmpContexts, 'bar');
		let tmpDoSlot = [];
		if (libModel.isPlainObject(tmpBar) && this._templateExists(tmpBar.Template))
		{
			let tmpRecord = libModel.isPlainObject(tmpBar.Record) ? tmpBar.Record : {};
			tmpRecord.ViewHash = tmpState.ViewHash;
			tmpDoSlot = [ { Template: tmpBar.Template, Record: tmpRecord } ];
		}
		else if (tmpBar) { this._warn('a bar names a template that is not registered.'); }
		if (tmpBarLines.length || tmpDoSlot.length)
		{
			tmpState.BarSlot = [ { ViewHash: tmpState.ViewHash, StatusSlot: tmpBarLines.length ? [ { ViewHash: tmpState.ViewHash, Lines: tmpBarLines } ] : [], DoSlot: tmpDoSlot } ];
		}
		return tmpState;
	}

	_applyTitle()
	{
		let tmpState = this._state();
		if ((tmpState.Kind !== 'Ready') || !tmpState.Answer || !libModel.isPlainObject(tmpState.Answer.Surface)) { return; }
		let tmpName = (typeof tmpState.Answer.Surface.Name === 'string') ? tmpState.Answer.Surface.Name : '';
		let tmpResolved = this._resolvePanels();
		let tmpTitle = this._fromSets(tmpResolved.Sets, tmpResolved.Sets.map((pSet) => this._context(pSet)), 'title');
		let tmpText = ((typeof tmpTitle === 'string') && tmpTitle.length) ? (tmpName ? (tmpTitle + ' - ' + tmpName) : tmpTitle) : tmpName;
		if (tmpText === tmpState.TitleText) { return; }
		tmpState.TitleText = tmpText;
		this._call('SetTitle', [ tmpText ]);
	}

	// ---- rendering ---------------------------------------------------------------------------------------------

	/**
	 * Repaint the page from AppData. Unless forced, a repaint waits while a field in the page has focus and runs once
	 * focus leaves, so typing is never cut off.
	 *
	 * @param {boolean} [pForce]
	 * @returns {boolean} whether it painted now
	 */
	paint(pForce)
	{
		let tmpState = this._state();
		if (!pForce && this._fieldHasFocus())
		{
			tmpState.PaintPending = true;
			return false;
		}
		tmpState.PaintPending = false;
		return this.render();
	}

	onBeforeRender(pRenderable)
	{
		this._shapePage();
		return super.onBeforeRender(pRenderable);
	}

	onAfterRender(pRenderable)
	{
		if (this.pict.CSSMap && (typeof this.pict.CSSMap.injectCSS === 'function')) { this.pict.CSSMap.injectCSS(); }
		this._afterPaint();
		return super.onAfterRender(pRenderable);
	}

	_afterPaint()
	{
		let tmpState = this._state();
		this._Painted.forEach((pEntry) =>
		{
			if (typeof pEntry.Type.onAfterPaint !== 'function') { return; }
			try { pEntry.Type.onAfterPaint(pEntry.Selector, pEntry.Body, pEntry.Context); }
			catch (pError) { this._warn('onAfterPaint of ' + pEntry.Type.Type + ' threw.', pError); }
		});
		if ((tmpState.Kind === 'Ready') && tmpState.EntryPending) { this._enterOnce(); }
		if (this._Shown && (tmpState.Kind !== 'Idle')) { this._armTick(); }
	}

	// Once per entry into a route: scroll the element a type marked data-surface-entry into view, and on a fine pointer
	// focus the one it marked data-surface-autofocus.
	_enterOnce()
	{
		let tmpState = this._state();
		tmpState.EntryPending = false;
		let tmpRoot = '#' + tmpState.RootId;
		let tmpEntry = this.pict.ContentAssignment.getElement(tmpRoot + ' [data-surface-entry]')[0];
		if (tmpEntry && (typeof tmpEntry.scrollIntoView === 'function'))
		{
			try { tmpEntry.scrollIntoView({ block: 'start' }); }
			catch (pError) { this._warn('scrollIntoView threw.', pError); }
		}
		if (!this._isFinePointer()) { return; }
		let tmpField = this.pict.ContentAssignment.getElement(tmpRoot + ' [data-surface-autofocus]')[0];
		if (tmpField && (typeof tmpField.focus === 'function'))
		{
			try { tmpField.focus({ preventScroll: true }); }
			catch (pError) { this._warn('focus threw.', pError); }
		}
	}

	/**
	 * Inline onfocusout on the root: a repaint held for a focused field runs once focus has left the page's fields.
	 */
	onFocusLeft()
	{
		this._setTimer(() =>
		{
			let tmpState = this._state();
			if (tmpState.PaintPending && !this._fieldHasFocus()) { this.paint(false); }
		}, 0);
	}

	/**
	 * Render untrusted markdown into a target through the host's RenderMarkdown (Untrusted, images off), then give each
	 * code block in it a Copy button.
	 *
	 * @param {string} pSelector
	 * @param {string} pText
	 * @returns {Promise<void>}
	 */
	renderMarkdown(pSelector, pText)
	{
		let tmpState = this._state();
		let tmpTarget = tmpState.MarkdownTargets.length;
		let tmpGen = this._PaintGen;
		tmpState.MarkdownTargets.push(String(pSelector));
		let tmpResult = this._call('RenderMarkdown', [ pSelector, (typeof pText === 'string') ? pText : '', { Untrusted: true, Images: false } ]);
		let fCopy = () =>
		{
			if ((tmpGen !== this._PaintGen) || (this._state().MarkdownTargets[tmpTarget] !== String(pSelector))) { return; }
			this._addCopyButtons(tmpTarget, String(pSelector));
		};
		return Promise.resolve(tmpResult).then(fCopy, fCopy);
	}

	_addCopyButtons(pTarget, pSelector)
	{
		let tmpState = this._state();
		let tmpBlocks = this.pict.ContentAssignment.getElement(pSelector + ' pre');
		for (let i = 0; i < tmpBlocks.length; i++)
		{
			let tmpHTML = this.pict.parseTemplateByHash('PSurf-Copy', { ViewHash: tmpState.ViewHash, Target: pTarget, Block: i, Label: libModel.escape(this._Labels.Copy) });
			this.pict.ContentAssignment.projectContent('append', tmpBlocks[i], tmpHTML);
		}
	}

	_blockText(pBlock)
	{
		let tmpText = '';
		let tmpNodes = pBlock.childNodes || [];
		for (let i = 0; i < tmpNodes.length; i++)
		{
			let tmpNode = tmpNodes[i];
			if ((tmpNode.nodeType === 1) && tmpNode.classList && tmpNode.classList.contains('psurf-copy')) { continue; }
			tmpText += tmpNode.textContent || '';
		}
		return tmpText.replace(/\n$/, '');
	}

	/**
	 * Copy one code block's text: the Copy button's inline handler.
	 *
	 * @param {number} pTarget - the markdown target's index on the page
	 * @param {number} pBlock - the block's index in that target
	 * @returns {Promise<boolean>}
	 */
	copyBlock(pTarget, pBlock)
	{
		let tmpSelector = this._state().MarkdownTargets[Number(pTarget)];
		if (typeof tmpSelector !== 'string') { return Promise.resolve(false); }
		let tmpBlock = this.pict.ContentAssignment.getElement(tmpSelector + ' pre')[Number(pBlock)];
		if (!tmpBlock) { return Promise.resolve(false); }
		let tmpText = this._blockText(tmpBlock);
		let tmpNavigator = ((typeof window !== 'undefined') && window.navigator) ? window.navigator : ((typeof navigator !== 'undefined') ? navigator : null);
		let tmpClipboard = (tmpNavigator && tmpNavigator.clipboard && (typeof tmpNavigator.clipboard.writeText === 'function')) ? tmpNavigator.clipboard : null;
		if (!tmpClipboard)
		{
			this._call('Toast', [ 'warning', this._Labels.CopyFailed ]);
			return Promise.resolve(false);
		}
		return Promise.resolve().then(() => tmpClipboard.writeText(tmpText)).then(
			() => { this._call('Toast', [ 'success', this._Labels.Copied ]); return true; },
			() => { this._call('Toast', [ 'warning', this._Labels.CopyFailed ]); return false; });
	}

	// ---- reading -----------------------------------------------------------------------------------------------

	_dataProvider()
	{
		let tmpProvider = this.options.DataProvider;
		if (tmpProvider && (typeof tmpProvider.read === 'function')) { return tmpProvider; }
		// The store is read from AppData on every call, so a host that fills or replaces it later is read.
		if (!libModel.isPlainObject(this.pict.AppData.SurfaceStores)) { this.pict.AppData.SurfaceStores = {}; }
		let tmpStores = this.pict.AppData.SurfaceStores;
		if (!libModel.isPlainObject(tmpStores[this.Hash])) { tmpStores[this.Hash] = { Surfaces: {} }; }
		if (!this._DefaultDataProvider || (this._DefaultDataProvider.Store !== tmpStores[this.Hash]))
		{
			this._DefaultDataProvider = new libData.InMemorySurfaceProvider({ Store: tmpStores[this.Hash], Registry: this._provider() });
		}
		return this._DefaultDataProvider;
	}

	_rejection(pError)
	{
		if (libModel.isPlainObject(pError) && (typeof pError.State === 'string'))
		{
			let tmpRetry = Object.prototype.hasOwnProperty.call(pError, 'Retry') ? pError.Retry : ((pError.State === 'Failed') ? 'refresh' : null);
			return {
				State: pError.State,
				Sentence: ((typeof pError.Sentence === 'string') && pError.Sentence.length) ? pError.Sentence : null,
				Link: libModel.isPlainObject(pError.Link) ? pError.Link : null,
				Retry: ((tmpRetry === 'refresh') || (tmpRetry === 'reload')) ? tmpRetry : null
			};
		}
		this._warn('the data provider rejected with something that is not a page state.', pError);
		return { State: 'Failed', Sentence: null, Link: null, Retry: 'refresh' };
	}

	_read(pReason)
	{
		let tmpState = this._state();
		let tmpRoute = tmpState.Route;
		if (!this._Shown || !tmpRoute || !tmpRoute.BaseHref) { return Promise.resolve(false); }
		if (this._Reading && (this._Reading.Base === tmpRoute.BaseHref))
		{
			this._ReadAgain = pReason || 'refresh';
			return this._Reading.Promise;
		}
		this._clearPoll();
		let tmpSeq = ++this._ReadSeq;
		let tmpRequest = { Key: tmpRoute.Key, Route: this._routeCopy(tmpRoute), Previous: tmpState.Answer || null, Reason: pReason || 'refresh' };
		let tmpRead;
		try { tmpRead = Promise.resolve(this._dataProvider().read(tmpRequest)); }
		catch (pError) { tmpRead = Promise.reject(pError); }
		let tmpReading = { Seq: tmpSeq, Base: tmpRoute.BaseHref, Promise: null };
		this._Reading = tmpReading;
		tmpReading.Promise = tmpRead.then(
			(pAnswer) => { this._landed(tmpSeq, pAnswer); },
			(pError) => { this._failed(tmpSeq, pError); })
			.then(() =>
			{
				if (this._Reading !== tmpReading) { return true; }
				this._Reading = null;
				if (this._ReadAgain && this._Shown)
				{
					let tmpAgain = this._ReadAgain;
					this._ReadAgain = null;
					return this._read(tmpAgain);
				}
				this._armPoll();
				return true;
			});
		return tmpReading.Promise;
	}

	_landed(pSeq, pAnswer)
	{
		if ((pSeq !== this._ReadSeq) || !this._Shown) { return; }
		if (!libModel.isPlainObject(pAnswer) || !libModel.isPlainObject(pAnswer.Surface) || !Array.isArray(pAnswer.Surface.Panels))
		{
			this._failed(pSeq, { State: 'Invalid', Sentence: null, Link: null, Retry: null });
			return;
		}
		let tmpState = this._state();
		tmpState.Answer = pAnswer;
		tmpState.ReadAtMS = this._now();
		tmpState.Failed = null;
		tmpState.Notice = null;
		tmpState.Kind = 'Ready';
		try
		{
			this._applyTitle();
			this.paint(false);
		}
		catch (pError)
		{
			this._warn('painting a read threw.', pError);
		}
	}

	_failed(pSeq, pError)
	{
		if ((pSeq !== this._ReadSeq) || !this._Shown) { return; }
		let tmpState = this._state();
		let tmpRejection = this._rejection(pError);
		try
		{
			if ((tmpRejection.State === 'Failed') && tmpState.Answer && (tmpState.Kind === 'Ready'))
			{
				tmpState.Failed = { AtMS: this._now(), Sentence: tmpRejection.Sentence || this._Labels.Error };
				this.paint(false);
				return;
			}
			let tmpKind = KINDS[tmpRejection.State] || (/^[A-Z][A-Za-z]{0,31}$/.test(tmpRejection.State) ? tmpRejection.State : 'Error');
			let tmpDefault = this._Labels[tmpKind] || this._Labels.Error;
			this._notice(tmpKind, { Sentence: tmpRejection.Sentence || tmpDefault, Link: tmpRejection.Link, Retry: tmpRejection.Retry });
		}
		catch (pFailure)
		{
			this._warn('painting a failed read threw.', pFailure);
		}
	}

	// A state in place of the panels; the route and the read sequence are kept.
	_notice(pKind, pNotice)
	{
		let tmpState = this._state();
		this._clearPoll();
		tmpState.Answer = null;
		tmpState.Failed = null;
		tmpState.ReadAtMS = 0;
		tmpState.TitleText = null;
		tmpState.Kind = pKind;
		tmpState.Notice = { Sentence: String(pNotice.Sentence || ''), Link: pNotice.Link || null, Retry: pNotice.Retry || null };
		this.paint(true);
	}

	// ---- the lifecycle -----------------------------------------------------------------------------------------

	_installListeners()
	{
		if (this._ListenersInstalled || (typeof window === 'undefined') || (typeof document === 'undefined') || !window || !document) { return; }
		this._ListenersInstalled = true;
		// Browser-level events with no element to carry an inline handler, the exception pict's CLAUDE.md allows: the
		// tab turning hidden or visible, a page restored from the back-forward cache, and the window taking focus.
		// Installed once per view; each one checks that this view's page is the current page before it reads.
		document.addEventListener('visibilitychange', () => this._onVisibility());
		window.addEventListener('pageshow', (pEvent) => this._onPageShow(pEvent));
		window.addEventListener('focus', () => this._onWindowFocus());
	}

	_onVisibility()
	{
		if (!this._visible())
		{
			this._clearPoll();
			this._clearTick();
			return;
		}
		if (!this._Shown || !this.isCurrentPage()) { return; }
		this._armTick();
		this._read('visible');
	}

	_onPageShow(pEvent)
	{
		if (!pEvent || !pEvent.persisted) { return; }
		if (!this._Shown || !this.isCurrentPage()) { return; }
		this._read('visible');
	}

	_onWindowFocus()
	{
		if (!this._Shown || !this._visible() || !this.isCurrentPage()) { return; }
		if ((this._now() - (this._state().ReadAtMS || 0)) > this.options.FocusRefreshMS) { this._read('focus'); }
	}

	_inFlight()
	{
		let tmpState = this._state();
		if (Object.keys(tmpState.Holds || {}).length) { return true; }
		if ((tmpState.Kind !== 'Ready') || !tmpState.Answer) { return false; }
		return this._resolvePanels().Sets.some((pSet) =>
		{
			if (typeof pSet.isInFlight !== 'function') { return false; }
			try { return !!pSet.isInFlight(this._context(pSet)); }
			catch (pError) { this._warn('isInFlight of set ' + pSet.Name + ' threw.', pError); return false; }
		});
	}

	_clearPoll()
	{
		this._clearTimer(this._PollTimer);
		this._PollTimer = null;
	}

	_clearTick()
	{
		this._clearTimer(this._TickTimer);
		this._TickTimer = null;
	}

	_pollWanted()
	{
		return this._Shown && this._visible() && this.isCurrentPage() && this._inFlight();
	}

	// One setTimeout chain, so reads never overlap: armed after each read lands, and only while the page is current,
	// the tab is visible and something is in flight.
	_armPoll()
	{
		this._clearPoll();
		if (!this._pollWanted()) { return false; }
		this._PollTimer = this._setTimer(() =>
		{
			this._PollTimer = null;
			if (this._pollWanted()) { this._read('poll'); }
		}, this.options.PollMS);
		return true;
	}

	// The age tick rewrites every age on the page from AppData, by Id. It reads nothing.
	_armTick()
	{
		this._clearTick();
		if (!this._Shown || !this._visible()) { return false; }
		this._TickTimer = this._setTimer(() =>
		{
			this._TickTimer = null;
			if (!this._Shown || !this._visible() || !this.isCurrentPage()) { return; }
			this.tickAges();
			this._armTick();
		}, this.options.AgeTickMS);
		return true;
	}

	/**
	 * Rewrite every age on the page. The age tick calls it; it reads no data and no DOM.
	 */
	tickAges()
	{
		let tmpState = this._state();
		let tmpNow = this._now();
		(tmpState.Ages || []).forEach((pAge) =>
		{
			this.pict.ContentAssignment.assignContent('#' + pAge.Id, libModel.escape(this._ageText(pAge.MS, pAge.Form, tmpNow)));
		});
	}

	// ---- the API the host calls --------------------------------------------------------------------------------

	/**
	 * Register this view's routes on a pict-router, each bound to show(). onBeforeShow(pRoute) runs first and may
	 * answer false, or a Promise of false, to stop. Register panel sets before this: their segments make the routes.
	 *
	 * @param {object} [pPictRouter] - default: the view's router
	 * @param {{ onBeforeShow: function }} [pOptions]
	 * @returns {Array<string>} the route patterns registered
	 */
	addRoutes(pPictRouter, pOptions)
	{
		let tmpRouter = pPictRouter || this._router();
		let tmpOptions = pOptions || {};
		if (!tmpRouter || (typeof tmpRouter.addRoute !== 'function'))
		{
			this._warn('addRoutes has no router.');
			return [];
		}
		if (pPictRouter) { this._BoundRouter = pPictRouter; }
		let tmpTable = libRoutes.table(this._routeOptions());
		tmpTable.forEach((pEntry) =>
		{
			tmpRouter.addRoute(pEntry.Route, (pMatch) => this._onRoute(pEntry, pMatch, tmpOptions.onBeforeShow));
		});
		return tmpTable.map((pEntry) => pEntry.Route);
	}

	_onRoute(pEntry, pMatch, fBeforeShow)
	{
		let tmpParams = (pMatch && pMatch.data && (typeof pMatch.data === 'object')) ? pMatch.data : {};
		let fShow = () => this.show({ Prefix: pEntry.Prefix, Params: tmpParams });
		if (typeof fBeforeShow !== 'function') { return fShow(); }
		let tmpRoute = libRoutes.fromParams(pEntry.Prefix, tmpParams, this._segments());
		tmpRoute.Pattern = pEntry.Route;
		let tmpAnswer;
		try { tmpAnswer = fBeforeShow(tmpRoute); }
		catch (pError)
		{
			this._warn('onBeforeShow threw.', pError);
			return false;
		}
		if (tmpAnswer === false) { return false; }
		if (tmpAnswer && (typeof tmpAnswer.then === 'function'))
		{
			return tmpAnswer.then(
				(pGo) => ((pGo === false) ? false : fShow()),
				(pError) => { this._warn('onBeforeShow rejected.', pError); return false; });
		}
		return fShow();
	}

	/**
	 * Show the page for a route: { Prefix, Params } as the router matched it. A key or segment that fails its pattern
	 * shows NotALink with no read. Otherwise it paints (from the last answer when the page is the same), reads through
	 * the DataProvider and paints again.
	 *
	 * @param {{ Prefix: string, Params: object }} pRoute
	 * @returns {Promise<boolean>} settles when the read has landed and painted
	 */
	show(pRoute)
	{
		let tmpArgument = pRoute || {};
		let tmpOptions = this._routeOptions();
		let tmpPrefixes = Array.isArray(this.options.Prefixes) ? this.options.Prefixes : [];
		let tmpRoute = libRoutes.fromParams(tmpArgument.Prefix || tmpPrefixes[0] || '/', tmpArgument.Params, tmpOptions.Segments);
		this._installListeners();
		let tmpState = this._state();
		let tmpWasShown = this._Shown;
		let tmpPrevious = tmpState.Route;
		this._Shown = true;

		if (!libRoutes.check(tmpRoute, tmpOptions).Ok)
		{
			this._closePage();
			this._resetPage('NotALink');
			this._state().Route = { Prefix: tmpRoute.Prefix, Params: tmpRoute.Params, Key: tmpRoute.Key, Segment: tmpRoute.Segment, Value: tmpRoute.Value, OpenedInPage: false, Href: '', BaseHref: '' };
			this._state().Notice = { Sentence: this._Labels.NotALink, Link: null, Retry: null };
			this.paint(true);
			return Promise.resolve(false);
		}

		let tmpHref = libRoutes.hrefFor(tmpRoute);
		let tmpBase = libRoutes.hrefFor({ Prefix: tmpRoute.Prefix, Params: tmpRoute.Params, Key: tmpRoute.Key });
		let tmpSamePage = !!(tmpWasShown && tmpPrevious && (tmpPrevious.BaseHref === tmpBase));
		tmpRoute.OpenedInPage = (this._PendingOpen === tmpHref) || (tmpSamePage && (tmpPrevious.Href !== tmpHref));
		tmpRoute.Href = tmpHref;
		tmpRoute.BaseHref = tmpBase;
		this._PendingOpen = null;

		if (!tmpSamePage || !tmpState.Answer)
		{
			this._closePage();
			tmpState = this._resetPage('Loading');
		}
		if (!tmpPrevious || (tmpPrevious.Href !== tmpHref) || !tmpSamePage) { tmpState.EntryPending = true; }
		tmpState.Route = tmpRoute;
		tmpState.TitleText = null;
		if (tmpState.Answer && (tmpState.Kind === 'Ready'))
		{
			this._applyTitle();
		}
		else
		{
			tmpState.Kind = 'Loading';
			tmpState.Notice = { Sentence: this._Labels.Loading, Link: null, Retry: null };
		}
		this.paint(true);
		return this._read('open');
	}

	/**
	 * Re-read and repaint, keeping the last paint when the read fails. It never navigates.
	 *
	 * @returns {Promise<boolean>}
	 */
	refresh()
	{
		return this._read('refresh');
	}

	/**
	 * Try again after a failed read: 'reload' reloads the page, anything else reads again.
	 *
	 * @returns {Promise<boolean>}
	 */
	retry()
	{
		let tmpState = this._state();
		let tmpRetry = tmpState.Notice ? tmpState.Notice.Retry : null;
		if ((tmpRetry === 'reload') && (typeof window !== 'undefined') && window.location && (typeof window.location.reload === 'function'))
		{
			window.location.reload();
			return Promise.resolve(true);
		}
		if (!tmpState.Route || !tmpState.Route.BaseHref) { return Promise.resolve(false); }
		tmpState.Kind = 'Loading';
		tmpState.Notice = { Sentence: this._Labels.Loading, Link: null, Retry: null };
		this.paint(true);
		return this._read('refresh');
	}

	/**
	 * Leave the page: stop the poll and the age tick, call each set's onLeave, and drop drafts, holds and the answer.
	 * The host calls it whenever another page takes over.
	 *
	 * @returns {boolean} whether the page was shown
	 */
	leave()
	{
		let tmpWasShown = this._Shown;
		this._closePage();
		this._Shown = false;
		this._PendingOpen = null;
		this._resetPage('Idle');
		return tmpWasShown;
	}

	/**
	 * Draw a state in place of the panels: { Kind, Sentence, Link: { Href, Text }, Retry: 'refresh'|'reload'|null }.
	 * The module's own kinds are Loading, Missing, Invalid, Error and NotALink; a host draws its own (such as Refused).
	 *
	 * @param {object} pInfo
	 */
	showState(pInfo)
	{
		let tmpInfo = libModel.isPlainObject(pInfo) ? pInfo : {};
		let tmpKind = ((typeof tmpInfo.Kind === 'string') && /^[A-Za-z]{1,32}$/.test(tmpInfo.Kind) && (tmpInfo.Kind !== 'Ready') && (tmpInfo.Kind !== 'Idle')) ? tmpInfo.Kind : 'Error';
		let tmpRetry = Object.prototype.hasOwnProperty.call(tmpInfo, 'Retry') ? tmpInfo.Retry : ((tmpKind === 'Error') ? 'refresh' : null);
		this._Shown = true;
		this._ReadSeq++;
		this._Reading = null;
		this._ReadAgain = null;
		this._notice(tmpKind,
			{
				Sentence: ((typeof tmpInfo.Sentence === 'string') && tmpInfo.Sentence.length) ? tmpInfo.Sentence : (this._Labels[tmpKind] || this._Labels.Error),
				Link: tmpInfo.Link || null,
				Retry: ((tmpRetry === 'refresh') || (tmpRetry === 'reload')) ? tmpRetry : null
			});
	}

	/**
	 * Swap the data provider and read again.
	 *
	 * @param {object} pProvider
	 * @returns {Promise<boolean>}
	 */
	setDataProvider(pProvider)
	{
		this.options.DataProvider = pProvider || null;
		this._DefaultDataProvider = null;
		return this.refresh();
	}

	/**
	 * The route in the address bar, parsed against this view's routes, or null.
	 *
	 * @returns {object|null}
	 */
	currentRoute()
	{
		if ((typeof window !== 'undefined') && window && window.location && (typeof window.location.hash === 'string'))
		{
			return libRoutes.parse(window.location.hash, this._routeOptions());
		}
		return this._routeCopy(this._state().Route);
	}

	/**
	 * Whether this view's page is the one on screen: the host says it is active, and the address is one of this view's
	 * routes for the key shown.
	 *
	 * @returns {boolean}
	 */
	isCurrentPage()
	{
		let tmpState = this._state();
		if (!this._Shown || !tmpState.Route || !tmpState.Route.BaseHref) { return false; }
		if (!this._call('IsActive', [])) { return false; }
		let tmpRoute = this.currentRoute();
		return !!(tmpRoute && (tmpRoute.Key === tmpState.Route.Key) && libRoutes.check(tmpRoute, this._routeOptions()).Ok);
	}

	/**
	 * The href of this page, or of one of its segments: hrefFor({ Segment, Value }). '' when the segment or its value
	 * does not pass its pattern.
	 *
	 * @param {{ Segment: string, Value: (string|number) }} [pTarget]
	 * @returns {string}
	 */
	hrefFor(pTarget)
	{
		let tmpRoute = this._state().Route;
		if (!tmpRoute || !tmpRoute.BaseHref) { return ''; }
		if (!pTarget || !pTarget.Segment) { return tmpRoute.BaseHref; }
		let tmpTarget = { Prefix: tmpRoute.Prefix, Params: tmpRoute.Params, Key: tmpRoute.Key, Segment: pTarget.Segment, Value: String(pTarget.Value) };
		if (!libRoutes.check(tmpTarget, this._routeOptions()).Ok) { return ''; }
		return libRoutes.hrefFor(tmpTarget);
	}

	/**
	 * Open a segment of this page through Navigate. Close then goes back to where it was opened from.
	 *
	 * @param {string} pSegment
	 * @param {(string|number)} pValue
	 * @returns {boolean}
	 */
	openSegment(pSegment, pValue)
	{
		let tmpHref = this.hrefFor({ Segment: pSegment, Value: pValue });
		if (!tmpHref)
		{
			this._warn('openSegment refused a segment that does not pass its pattern.');
			return false;
		}
		let tmpRoute = this._state().Route;
		if (tmpRoute && (tmpRoute.Href === tmpHref)) { return true; }
		this._PendingOpen = tmpHref;
		this._call('Navigate', [ tmpHref.slice(1), { Replace: false } ]);
		return true;
	}

	/**
	 * Close the open segment: back when the page opened it, else replace the route with the page's own.
	 *
	 * @returns {boolean}
	 */
	closeSegment()
	{
		let tmpRoute = this._state().Route;
		if (!tmpRoute || !tmpRoute.Segment || !tmpRoute.BaseHref) { return false; }
		if (tmpRoute.OpenedInPage && (typeof window !== 'undefined') && window.history && (typeof window.history.back === 'function'))
		{
			window.history.back();
			return true;
		}
		this._call('Navigate', [ tmpRoute.BaseHref.slice(1), { Replace: true } ]);
		return true;
	}

	/**
	 * Mark a start or submit as in flight until its promise settles: the poll stays alive and the type can draw its
	 * button held (isHeld). On settling the hold is released and the page refreshes. The answer is the promise's.
	 *
	 * @param {string} pName
	 * @param {Promise} pPromise
	 * @returns {Promise}
	 */
	hold(pName, pPromise)
	{
		let tmpName = String(pName || 'hold');
		let tmpState = this._state();
		let tmpGen = this._HoldGen;
		tmpState.Holds[tmpName] = (tmpState.Holds[tmpName] || 0) + 1;
		this.paint(false);
		if (!this._PollTimer) { this._armPoll(); }
		let fRelease = () =>
		{
			if (tmpGen !== this._HoldGen) { return; }
			let tmpHolds = this._state().Holds;
			if (tmpHolds[tmpName] > 1) { tmpHolds[tmpName]--; }
			else { delete tmpHolds[tmpName]; }
			if (this._Shown) { this.refresh(); }
		};
		return Promise.resolve(pPromise).then(
			(pValue) => { fRelease(); return pValue; },
			(pError) => { fRelease(); throw pError; });
	}

	/**
	 * @param {string} [pName] - with none, whether anything is held
	 * @returns {boolean}
	 */
	isHeld(pName)
	{
		let tmpHolds = this._state().Holds || {};
		return pName ? !!tmpHolds[pName] : (Object.keys(tmpHolds).length > 0);
	}

	/**
	 * The one entry point for inline handlers: act('<Type or set Name>', '<handler>', <integer>[, this.value]).
	 * A type's Handlers are tried first, then its set's.
	 *
	 * @param {string} pType
	 * @param {string} pHandler
	 * @param {number} pIndex
	 * @param {any} [pValue]
	 * @returns {any} what the handler answered, or false
	 */
	act(pType, pHandler, pIndex, pValue)
	{
		let tmpProvider = this._provider();
		let tmpType = tmpProvider ? tmpProvider.getPanelType(pType) : null;
		let tmpSet = tmpType ? tmpProvider.getSetForType(pType) : (tmpProvider ? tmpProvider.getPanelSet(pType) : null);
		let tmpHandler = null;
		if (tmpType && tmpType.Handlers && (typeof tmpType.Handlers[pHandler] === 'function')) { tmpHandler = tmpType.Handlers[pHandler]; }
		else if (tmpSet && tmpSet.Handlers && (typeof tmpSet.Handlers[pHandler] === 'function')) { tmpHandler = tmpSet.Handlers[pHandler]; }
		if (!tmpHandler)
		{
			this._warn('act found no handler ' + pHandler + ' on ' + pType + '.');
			return false;
		}
		let tmpIndex = Number(pIndex);
		if (!Number.isInteger(tmpIndex))
		{
			this._warn('act takes an integer index.');
			return false;
		}
		try { return tmpHandler.call(tmpType || tmpSet, tmpIndex, this._context(tmpSet, { Index: tmpIndex }), pValue); }
		catch (pError)
		{
			this._warn('handler ' + pHandler + ' of ' + pType + ' threw.', pError);
			return false;
		}
	}
}

module.exports = PictViewSurface;

module.exports.default_configuration = _DEFAULT_CONFIGURATION;
