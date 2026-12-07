'use strict';

/**
 * pict-section-surface: the registry of panel types and panel sets, the pure model (the envelope validator, the text
 * rules, checkText and the Keys engine), the route grammar, the nav helper, and two probes of the template engine the
 * page depends on: {~TBR~} picks a body per panel type (sync and async, and empty for a missing template, which is why
 * the page draws PSurf-Body-Unknown itself), and {~D~} emits markup raw (which is why shape() escapes).
 *
 * The module's source is the folder _SOURCE names, the one line that changes when the folder moves (it is
 * '../source/' in the module's own repository). It uses no host test helper, and its panel types are neutral demo
 * types written here.
 */

const _SOURCE = '../source/';

const Chai = require('chai');
const Expect = Chai.expect;
const { JSDOM } = require('jsdom');
const libPict = require('pict');

const libSurface = require(_SOURCE + 'Pict-Section-Surface.js');
const libModel = require(_SOURCE + 'SurfaceModel.js');
const libRoutes = require(_SOURCE + 'SurfaceRoutes.js');
const libNav = require(_SOURCE + 'SurfaceNav.js');

const RLO = String.fromCharCode(0x202e);
const BELL = String.fromCharCode(7);

// A neutral panel type with a nested list, and its set with one cross-panel rule and two segments.
function itemsType()
{
	return {
		Type: 'Items',
		Keys: { Items: { DataType: 'Array', Required: true, MinLength: 1, MaxLength: 6 } },
		Templates: [ { Hash: 'Demo-Body-Items', Template: '<ul class="demo-items">{~TS:Demo-Item:Record.Rows~}</ul>' }, { Hash: 'Demo-Item', Template: '<li>{~D:Record.Label~}</li>' } ],
		BodyTemplate: 'Demo-Body-Items',
		CSS: '.demo-items { margin: 0; }',
		validatePanel: function (pPanel, pPath, fError, pHelpers)
		{
			let tmpOut = [];
			(Array.isArray(pPanel.Items) ? pPanel.Items : []).forEach((pItem, pIndex) =>
			{
				let tmpPath = pPath + '.Items[' + pIndex + ']';
				let tmpItem = pHelpers.checkKeys(pItem, { Key: { DataType: 'String', Required: true, Pattern: '^[a-z0-9-]{1,32}$', PatternMessage: 'An item Key is a-z, 0-9 and hyphen.' }, Label: { DataType: 'String', Required: true, MaxLength: 40 } }, tmpPath, fError,
					{ Refusals: { Secret: 'An item carries no Secret.' } });
				tmpOut.push(tmpItem);
			});
			return { Items: tmpOut };
		},
		shape: function (pPanel, pIndex, pContext)
		{
			return { Rows: (pPanel.Items || []).map((pItem) => ({ Label: pContext.escape(pItem.Label) })) };
		}
	};
}

function demoSet(pExtra)
{
	return Object.assign(
		{
			Name: 'Demo',
			Types: [ itemsType(), { Type: 'Gauge', Keys: { Level: { DataType: 'Integer', Minimum: 0, Maximum: 10 } }, BodyTemplate: 'Demo-Body-Gauge', Templates: [ { Hash: 'Demo-Body-Gauge', Template: '<b class="demo-gauge">{~D:Record.Level~}</b>' } ], shape: function (pPanel) { return { Level: pPanel.Level || 0 }; } } ],
			Segments: { item: { Pattern: '^[a-z0-9-]{1,32}$' }, job: { Pattern: '^[1-9][0-9]{0,5}$', Max: 99999 } },
			validateSurface: function (pManifest, fError)
			{
				let tmpSeen = {};
				(pManifest.Panels || []).forEach((pPanel) =>
				{
					((pPanel && Array.isArray(pPanel.Items)) ? pPanel.Items : []).forEach((pItem) =>
					{
						if (pItem && tmpSeen[pItem.Key]) { fError('Panels', 'The item key ' + pItem.Key + ' is used twice.'); }
						if (pItem) { tmpSeen[pItem.Key] = true; }
					});
				});
			}
		}, pExtra || {});
}

function neutralManifest()
{
	return {
		Name: '  Demo page  ',
		Panels:
		[
			{ Type: 'Items', Title: ' First ', Items: [ { Key: 'a', Label: 'Alpha' }, { Key: 'b', Label: 'Beta ' } ] },
			{ Type: 'Gauge', Level: 3 },
			{ Type: 'Note', Title: 'About', Markdown: 'A note.\n\n\tIndented.  \n' }
		]
	};
}

function newPict()
{
	let tmpDOM = new JSDOM('<!doctype html><html><body><div id="Main"></div><style id="PICT-CSS"></style></body></html>', { url: 'http://localhost/#/page/demo' });
	global.window = tmpDOM.window;
	global.document = tmpDOM.window.document;
	return new libPict({ LogStreams: [ { streamtype: 'null', level: 'error' } ] });
}

function quietClock()
{
	let tmpTimers = [];
	return { now: () => 1796000000000, setTimeout: (fCallback, pMS) => { tmpTimers.push(fCallback); return tmpTimers.length; }, clearTimeout: () => {} };
}

function errorsAt(pResult, pPath)
{
	return pResult.Errors.filter((pError) => pError.Path === pPath).map((pError) => pError.Message);
}

suite('pict-section-surface registry', function ()
{
	let tmpSaved = {};
	suiteSetup(function () { tmpSaved = { window: global.window, document: global.document }; });
	suiteTeardown(function () { global.window = tmpSaved.window; global.document = tmpSaved.document; });

	test('the provider is the main export, with the view and the pure parts attached', function ()
	{
		Expect(libSurface).to.equal(libSurface.PictProviderSurface);
		Expect(libSurface.default_configuration.ProviderIdentifier).to.equal('Pict-Section-Surface');
		Expect(libSurface.PictViewSurface.default_configuration.DefaultRenderable).to.equal('PSurf-Page-Renderable');
		Expect(libSurface.Model).to.equal(libModel);
		Expect(libSurface.Routes).to.equal(libRoutes);
		Expect(libSurface.Nav).to.equal(libNav);
		Expect(libSurface.Types.Note.Type).to.equal('Note');
		Expect(typeof libSurface.SurfaceDataProvider).to.equal('function');
		Expect(typeof libSurface.InMemorySurfaceProvider).to.equal('function');
	});

	test('the built-in Note lives in the set Core, and DisableBuiltins leaves it out', function ()
	{
		let tmpPict = newPict();
		let tmpProvider = tmpPict.addProvider('Pict-Section-Surface', libSurface.default_configuration, libSurface);
		Expect(tmpProvider.listPanelSets().map((pSet) => pSet.Name)).to.deep.equal([ 'Core' ]);
		Expect(tmpProvider.getPanelType('Note').Type).to.equal('Note');
		Expect(tmpProvider.getSetForType('Note').Name).to.equal('Core');

		let tmpBare = newPict().addProvider('Pict-Section-Surface', { DisableBuiltins: true }, libSurface);
		Expect(tmpBare.listPanelSets()).to.deep.equal([]);
		Expect(tmpBare.getPanelType('Note')).to.equal(null);
	});

	test('the view adds the provider when the host has not, so it is there right after addView', function ()
	{
		let tmpPict = newPict();
		Expect(tmpPict.providers['Pict-Section-Surface']).to.equal(undefined);
		tmpPict.addView('Demo-Page', { DefaultDestinationAddress: '#Main', Prefixes: [ '/page' ], Clock: quietClock() }, libSurface.PictViewSurface);
		Expect(tmpPict.providers['Pict-Section-Surface'].getPanelType('Note').Type).to.equal('Note');
	});

	test('a set registers its types, templates and CSS; a lone type becomes a set of one; replacing keeps the place', function ()
	{
		let tmpPict = newPict();
		let tmpProvider = tmpPict.addProvider('Pict-Section-Surface', {}, libSurface);
		Expect(tmpProvider.registerPanelSet(demoSet())).to.equal(true);
		Expect(tmpProvider.registerPanelType({ Type: 'Clock', BodyTemplate: 'PSurf-Body-Unknown', shape: () => ({}) })).to.equal(true);
		Expect(tmpProvider.listPanelSets().map((pSet) => pSet.Name)).to.deep.equal([ 'Core', 'Demo', 'Clock' ]);
		Expect(tmpProvider.listPanelTypes().map((pType) => pType.Type)).to.deep.equal([ 'Note', 'Items', 'Gauge', 'Clock' ]);
		Expect(tmpPict.TemplateProvider.getTemplate('Demo-Body-Items')).to.contain('demo-items');
		Expect(tmpPict.CSSMap.inlineCSSMap['Pict-Section-Surface'].Priority).to.equal(510);
		Expect(tmpPict.CSSMap.inlineCSSMap['Pict-Section-Surface-Items'].Content).to.contain('.demo-items');

		let tmpReplacement = demoSet({ title: () => 'replaced' });
		Expect(tmpProvider.registerPanelSet(tmpReplacement)).to.equal(true);
		Expect(tmpProvider.listPanelSets().map((pSet) => pSet.Name)).to.deep.equal([ 'Core', 'Demo', 'Clock' ]);
		Expect(tmpProvider.getPanelSet('Demo')).to.equal(tmpReplacement);
		Expect(tmpProvider.unregisterPanelSet('Clock')).to.equal(true);
		Expect(tmpProvider.getPanelType('Clock')).to.equal(null);
	});

	test('an invalid set or type is ignored, and two sets cannot share a type or a segment', function ()
	{
		let tmpProvider = newPict().addProvider('Pict-Section-Surface', {}, libSurface);
		Expect(tmpProvider.registerPanelSet({ Name: 'NoTypes' })).to.equal(false);
		Expect(tmpProvider.registerPanelSet({ Name: 'bad name', Types: [] })).to.equal(false);
		Expect(tmpProvider.registerPanelType({ Type: 'lower', BodyTemplate: 'X', shape: () => ({}) })).to.equal(false);
		Expect(tmpProvider.registerPanelType({ Type: 'NoShape', BodyTemplate: 'X' })).to.equal(false);
		Expect(tmpProvider.registerPanelType({ Type: 'NoBody', shape: () => ({}) })).to.equal(false);
		Expect(tmpProvider.registerPanelType({ Type: 'Retitled', BodyTemplate: 'X', Keys: { Title: { DataType: 'String' } }, shape: () => ({}) })).to.equal(false);
		Expect(tmpProvider.registerPanelSet({ Name: 'Other', Types: [ { Type: 'Note', BodyTemplate: 'X', shape: () => ({}) } ] })).to.equal(false);
		Expect(tmpProvider.registerPanelSet(demoSet())).to.equal(true);
		Expect(tmpProvider.registerPanelSet({ Name: 'Thief', Types: [], Segments: { item: { Pattern: '^x$' } } })).to.equal(false);
		Expect(tmpProvider.registerPanelSet({ Name: 'KeySegment', Types: [], Segments: { key: {} } })).to.equal(false);
		Expect(tmpProvider.registerPanelSet({ Name: 'BadPattern', Types: [], Segments: { thing: { Pattern: '(' } } })).to.equal(false);
		Expect(tmpProvider.listPanelSets().map((pSet) => pSet.Name)).to.deep.equal([ 'Core', 'Demo' ]);
	});

	test('segments() is one map of every declared segment, and each segment has one owner', function ()
	{
		let tmpProvider = newPict().addProvider('Pict-Section-Surface', {}, libSurface);
		tmpProvider.registerPanelSet(demoSet());
		let tmpSegments = tmpProvider.segments();
		Expect(Object.keys(tmpSegments)).to.deep.equal([ 'item', 'job' ]);
		Expect(tmpSegments.job).to.deep.equal({ Pattern: '^[1-9][0-9]{0,5}$', Max: 99999, Set: 'Demo' });
		Expect(tmpProvider.getSetForSegment('item').Name).to.equal('Demo');
		Expect(tmpProvider.getSetForSegment('nope')).to.equal(null);
	});
});

suite('pict-section-surface model', function ()
{
	let tmpSaved = {};
	suiteSetup(function () { tmpSaved = { window: global.window, document: global.document }; });
	suiteTeardown(function () { global.window = tmpSaved.window; global.document = tmpSaved.document; });

	test('a neutral manifest validates and comes back normalized, with known keys only', function ()
	{
		let tmpResult = libModel.validate(neutralManifest(), { Registry: [ demoSet() ] });
		Expect(tmpResult.Errors).to.deep.equal([]);
		Expect(tmpResult.Ok).to.equal(true);
		// The golden output: what the envelope, the Keys engine and a type's validatePanel make of it.
		Expect(tmpResult.Manifest).to.deep.equal(
			{
				Name: 'Demo page',
				Panels:
				[
					{ Type: 'Items', Title: 'First', Items: [ { Key: 'a', Label: 'Alpha' }, { Key: 'b', Label: 'Beta' } ] },
					{ Type: 'Gauge', Level: 3 },
					{ Type: 'Note', Title: 'About', Markdown: 'A note.\n\n\tIndented.' }
				]
			});
	});

	test('the registry may be the provider, an array of sets and lone types, one set, or a map of types', function ()
	{
		let tmpProvider = newPict().addProvider('Pict-Section-Surface', {}, libSurface);
		tmpProvider.registerPanelSet(demoSet());
		let tmpTypes = demoSet().Types;
		[ tmpProvider, [ demoSet() ], [ tmpTypes[0], tmpTypes[1] ], demoSet(), { Items: tmpTypes[0], Gauge: tmpTypes[1] } ].forEach((pRegistry) =>
		{
			Expect(libModel.validate(neutralManifest(), { Registry: pRegistry }).Ok).to.equal(true);
		});
	});

	test('unknown keys are refused with their path, or with the host sentence', function ()
	{
		let tmpManifest = neutralManifest();
		tmpManifest.Summary = 'x';
		tmpManifest.Owner = 1;
		tmpManifest.Panels[0].Extra = true;
		tmpManifest.Panels[0].Items[0].Secret = 's';
		tmpManifest.Panels[0].Items[1].Color = 'red';
		tmpManifest.Panels[1].Notes = 'n';
		let tmpResult = libModel.validate(tmpManifest, { Registry: [ demoSet() ], Refusals: { Owner: 'A page names no Owner.' } });
		Expect(tmpResult.Ok).to.equal(false);
		Expect(tmpResult.Manifest).to.equal(null);
		Expect(errorsAt(tmpResult, 'Summary')).to.deep.equal([ 'Unknown key Summary.' ]);
		Expect(errorsAt(tmpResult, 'Owner')).to.deep.equal([ 'A page names no Owner.' ]);
		Expect(errorsAt(tmpResult, 'Panels[0].Extra')).to.deep.equal([ 'An Items panel takes no Extra.' ]);
		Expect(errorsAt(tmpResult, 'Panels[0].Items[0].Secret')).to.deep.equal([ 'An item carries no Secret.' ]);
		Expect(errorsAt(tmpResult, 'Panels[0].Items[1].Color')).to.deep.equal([ 'Unknown key Color.' ]);
		Expect(errorsAt(tmpResult, 'Panels[1].Notes')).to.deep.equal([ 'A Gauge panel takes no Notes.' ]);
	});

	test('panel types: unregistered, refused by the host, and the host types listed before the built-ins', function ()
	{
		let tmpManifest = neutralManifest();
		tmpManifest.Panels.push({ Type: 'Chart' }, { Type: 'Table' }, { Type: 7 }, 'not a panel');
		let tmpResult = libModel.validate(tmpManifest, { Registry: [ demoSet() ], TypeRefusals: { Table: 'Table panels come later.' } });
		Expect(errorsAt(tmpResult, 'Panels[3].Type')).to.deep.equal([ 'Type is Items, Gauge or Note.' ]);
		Expect(errorsAt(tmpResult, 'Panels[4].Type')).to.deep.equal([ 'Table panels come later.' ]);
		Expect(errorsAt(tmpResult, 'Panels[5].Type')).to.deep.equal([ 'Type is Items, Gauge or Note.' ]);
		Expect(errorsAt(tmpResult, 'Panels[6]')).to.deep.equal([ 'A panel is an object.' ]);
		Expect(libModel.validate({ Name: 'n', Panels: [ { Type: 'Note', Markdown: 'm' } ] }, { DisableBuiltins: true }).Errors[0].Message).to.equal('No panel type is registered.');
	});

	test('a provider made with DisableBuiltins true is the whole registry: no Note panel validates through it', function ()
	{
		let tmpBare = newPict().addProvider('Pict-Section-Surface', { DisableBuiltins: true }, libSurface);
		let tmpNote = { Name: 'n', Panels: [ { Type: 'Note', Markdown: 'hi' } ] };
		Expect(libModel.validate(tmpNote, { Registry: tmpBare }).Ok).to.equal(false);
		Expect(libModel.validate(tmpNote, { Registry: tmpBare }).Errors[0].Message).to.equal('No panel type is registered.');
		tmpBare.registerPanelSet(demoSet());
		Expect(errorsAt(libModel.validate(tmpNote, { Registry: tmpBare }), 'Panels[0].Type')).to.deep.equal([ 'Type is Items or Gauge.' ]);
		let tmpFull = newPict().addProvider('Pict-Section-Surface', {}, libSurface);
		tmpFull.registerPanelSet(demoSet());
		Expect(libModel.validate(tmpNote, { Registry: tmpFull }).Ok).to.equal(true);
		Expect(errorsAt(libModel.validate({ Name: 'n', Panels: [ { Type: 'Chart' } ] }, { Registry: tmpFull }), 'Panels[0].Type'), 'the built-ins still come last')
			.to.deep.equal([ 'Type is Items, Gauge or Note.' ]);
	});

	test('keys and Types named after Object members are unknown, never found on the prototype', function ()
	{
		[ 'constructor', 'toString', 'valueOf', 'hasOwnProperty', '__proto__' ].forEach((pName) =>
		{
			let tmpManifest = neutralManifest();
			Object.defineProperty(tmpManifest, pName, { value: 1, enumerable: true, configurable: true, writable: true });
			Object.defineProperty(tmpManifest.Panels[1], pName, { value: 1, enumerable: true, configurable: true, writable: true });
			let tmpResult = libModel.validate(tmpManifest, { Registry: [ demoSet() ] });
			Expect(tmpResult.Ok, pName).to.equal(false);
			Expect(errorsAt(tmpResult, pName), pName).to.deep.equal([ 'Unknown key ' + pName + '.' ]);
			Expect(errorsAt(tmpResult, 'Panels[1].' + pName), pName).to.deep.equal([ 'A Gauge panel takes no ' + pName + '.' ]);

			let tmpTyped = { Name: 'n', Panels: [ { Type: pName } ] };
			let tmpTypeResult = null;
			Expect(() => { tmpTypeResult = libModel.validate(tmpTyped, { Registry: [ demoSet() ] }); }, pName).to.not.throw();
			Expect(errorsAt(tmpTypeResult, 'Panels[0].Type'), pName).to.deep.equal([ 'Type is Items, Gauge or Note.' ]);

			let tmpNav = { Name: 'n', Panels: [ { Type: 'Note', Markdown: 'm' } ], Nav: { Group: 'main', Name: 'N' } };
			Object.defineProperty(tmpNav.Nav, pName, { value: 1, enumerable: true, configurable: true, writable: true });
			Expect(errorsAt(libModel.validate(tmpNav, { AllowNav: true }), 'Nav.' + pName), pName).to.deep.equal([ 'Unknown key ' + pName + '.' ]);
		});
	});

	test('required keys, the Keys engine and a type\'s nested rules each answer with their path', function ()
	{
		let tmpManifest = neutralManifest();
		delete tmpManifest.Panels[0].Items;
		tmpManifest.Panels[1].Level = 11;
		delete tmpManifest.Panels[2].Markdown;
		tmpManifest.Panels.push({ Type: 'Items', Items: [ { Key: 'UPPER', Label: 'x' }, { Key: 'ok', Label: { toString: 1 } } ] });
		tmpManifest.Panels.push({ Type: 'Gauge', Level: 1.5 });
		tmpManifest.Panels.push({ Type: 'Note', Markdown: '   ' });
		let tmpResult = libModel.validate(tmpManifest, { Registry: [ demoSet() ] });
		Expect(errorsAt(tmpResult, 'Panels[0].Items')).to.deep.equal([ 'An Items panel needs its Items.' ]);
		Expect(errorsAt(tmpResult, 'Panels[1].Level')).to.deep.equal([ 'Must be at most 10.' ]);
		Expect(errorsAt(tmpResult, 'Panels[2].Markdown')).to.deep.equal([ 'A Note panel needs its Markdown.' ]);
		Expect(errorsAt(tmpResult, 'Panels[3].Items[0].Key')).to.deep.equal([ 'An item Key is a-z, 0-9 and hyphen.' ]);
		Expect(errorsAt(tmpResult, 'Panels[3].Items[1].Label')).to.deep.equal([ 'Must be text.' ]);
		Expect(errorsAt(tmpResult, 'Panels[4].Level')).to.deep.equal([ 'Must be a whole number.' ]);
		Expect(errorsAt(tmpResult, 'Panels[5].Markdown')).to.deep.equal([ 'A Note panel needs its Markdown.' ]);
	});

	test('the envelope: Name, Panels, MaxPanels and the byte limit', function ()
	{
		Expect(errorsAt(libModel.validate({ Panels: [ { Type: 'Note', Markdown: 'm' } ] }), 'Name')).to.deep.equal([ 'Required.' ]);
		Expect(errorsAt(libModel.validate({ Name: new Array(122).join('n'), Panels: [ { Type: 'Note', Markdown: 'm' } ] }), 'Name')).to.deep.equal([ 'At most 120 characters.' ]);
		Expect(errorsAt(libModel.validate({ Name: 'n', Panels: [] }), 'Panels')).to.deep.equal([ 'At least one panel is required.' ]);
		let tmpMany = { Name: 'n', Panels: [] };
		while (tmpMany.Panels.length < 13) { tmpMany.Panels.push({ Type: 'Note', Markdown: 'm' }); }
		Expect(errorsAt(libModel.validate(tmpMany), 'Panels')).to.deep.equal([ 'At most 12 panels.' ]);
		Expect(libModel.validate(tmpMany, { MaxPanels: 13 }).Ok).to.equal(true);
		let tmpBig = { Name: 'n', Panels: [] };
		for (let i = 0; i < 6; i++) { tmpBig.Panels.push({ Type: 'Note', Markdown: new Array(12000).join('y') }); }
		let tmpBigResult = libModel.validate(tmpBig);
		Expect(tmpBigResult.Ok).to.equal(false);
		Expect(tmpBigResult.Errors[0].Message).to.match(/bytes as JSON; the most is 65536\.$/);
		Expect(libModel.validate([]).Errors[0].Message).to.equal('The manifest is an object.');
		Expect(libModel.validate('text').Ok).to.equal(false);
	});

	test('the text rules refuse control and direction characters, and never coerce a non-string', function ()
	{
		let tmpManifest = neutralManifest();
		tmpManifest.Panels[0].Title = 'Go ' + RLO + ' og';
		tmpManifest.Panels[0].Items[0].Label = 'A' + BELL;
		tmpManifest.Panels[1].Title = { toString: 1 };
		tmpManifest.Panels[2].Markdown = 'ok\ttab\r\nline' + String.fromCharCode(0x0b);
		let tmpResult = libModel.validate(tmpManifest, { Registry: [ demoSet() ] });
		Expect(errorsAt(tmpResult, 'Panels[0].Title')).to.deep.equal([ 'No text-direction characters.' ]);
		Expect(errorsAt(tmpResult, 'Panels[0].Items[0].Label')).to.deep.equal([ 'One line, with no control characters.' ]);
		Expect(errorsAt(tmpResult, 'Panels[1].Title')).to.deep.equal([ 'Must be text.' ]);
		Expect(errorsAt(tmpResult, 'Panels[2].Markdown')).to.deep.equal([ 'Text may hold tabs and newlines, and no other control characters.' ]);
	});

	test('checkText answers { Ok, Value, Message } and reports through fError when given one', function ()
	{
		Expect(libModel.checkText(undefined)).to.include({ Ok: true, Value: undefined, Missing: true });
		Expect(libModel.checkText(undefined, { Required: true })).to.include({ Ok: false, Message: 'Required.' });
		Expect(libModel.checkText('  hi  ', { MaxLength: 2 })).to.include({ Ok: true, Value: 'hi' });
		Expect(libModel.checkText('hello', { MaxLength: 2 }).Message).to.equal('At most 2 characters.');
		Expect(libModel.checkText(5).Message).to.equal('Must be text.');
		Expect(libModel.checkText('   ').Message).to.equal('Must not be empty.');
		Expect(libModel.checkText('a\tb', {}).Message).to.equal('One line, with no control characters.');
		Expect(libModel.checkText('  a\tb\n  ', { Multiline: true }).Value).to.equal('  a\tb');
		Expect(libModel.checkText('abc', { Pattern: '^[a-z]+$' }).Ok).to.equal(true);
		Expect(libModel.checkText('ABC', { Pattern: /^[a-z]+$/, PatternMessage: 'Lower case.' }).Message).to.equal('Lower case.');
		let tmpReported = [];
		libModel.checkText(1, {}, 'A.B', (pPath, pMessage) => tmpReported.push(pPath + ': ' + pMessage));
		Expect(tmpReported).to.deep.equal([ 'A.B: Must be text.' ]);
	});

	test('checkKeys: Integer, Boolean, Array and Const', function ()
	{
		let tmpErrors = [];
		let tmpOut = libModel.checkKeys(
			{ Count: 2, Flag: false, List: [ { a: 1 } ], Fixed: true, Bad: 'x' },
			{ Count: { DataType: 'Integer', Minimum: 1 }, Flag: { DataType: 'Boolean' }, List: { DataType: 'Array', MaxLength: 1 }, Fixed: { DataType: 'Boolean', Const: true }, Bad: { DataType: 'Boolean' } },
			'P', (pPath, pMessage) => tmpErrors.push(pPath + ': ' + pMessage));
		Expect(tmpOut).to.deep.equal({ Count: 2, Flag: false, List: [ { a: 1 } ], Fixed: true });
		Expect(tmpErrors).to.deep.equal([ 'P.Bad: Must be true or false.' ]);
		tmpErrors = [];
		libModel.checkKeys({ Fixed: false, List: [ 1, 2 ], Count: 0 }, { Fixed: { DataType: 'Boolean', Const: true }, List: { DataType: 'Array', MaxLength: 1 }, Count: { DataType: 'Integer', Minimum: 1 } }, '', (pPath, pMessage) => tmpErrors.push(pPath + ': ' + pMessage));
		Expect(tmpErrors).to.deep.equal([ 'Fixed: Is true, or left out.', 'List: At most 1 entries.', 'Count: Must be at least 1.' ]);
	});

	test('a set\'s validateSurface runs once for the page, only when its types are on it', function ()
	{
		let tmpCalls = 0;
		let tmpSet = demoSet({ validateSurface: function (pManifest, fError) { tmpCalls++; } });
		libModel.validate(neutralManifest(), { Registry: [ tmpSet ] });
		Expect(tmpCalls).to.equal(1);
		libModel.validate({ Name: 'n', Panels: [ { Type: 'Note', Markdown: 'm' } ] }, { Registry: [ tmpSet ] });
		Expect(tmpCalls).to.equal(1);
		let tmpDuplicate = neutralManifest();
		tmpDuplicate.Panels.push({ Type: 'Items', Items: [ { Key: 'a', Label: 'Again' } ] });
		Expect(errorsAt(libModel.validate(tmpDuplicate, { Registry: [ demoSet() ] }), 'Panels')).to.deep.equal([ 'The item key a is used twice.' ]);
	});

	test('a type or set that throws is a refusal, never a throw', function ()
	{
		let tmpSet = demoSet({ validateSurface: function () { throw new Error('boom'); } });
		tmpSet.Types[0].validatePanel = function () { throw new Error('boom'); };
		let tmpResult = libModel.validate(neutralManifest(), { Registry: [ tmpSet ] });
		Expect(tmpResult.Ok).to.equal(false);
		Expect(errorsAt(tmpResult, 'Panels[0]')).to.deep.equal([ 'This panel could not be checked.' ]);
		Expect(errorsAt(tmpResult, '')).to.deep.equal([ 'This surface could not be checked.' ]);
	});

	test('Nav is refused unless the host allows it, then checked: Group, NavGroups, Name, Icon and Order', function ()
	{
		let tmpManifest = neutralManifest();
		tmpManifest.Nav = { Group: 'ops', Name: 'Status', Icon: 'Robot', Order: 150 };
		Expect(errorsAt(libModel.validate(tmpManifest, { Registry: [ demoSet() ] }), 'Nav')).to.deep.equal([ 'Unknown key Nav.' ]);
		Expect(errorsAt(libModel.validate(tmpManifest, { Registry: [ demoSet() ], Refusals: { Nav: 'No nav here.' } }), 'Nav')).to.deep.equal([ 'No nav here.' ]);
		let tmpAllowed = libModel.validate(tmpManifest, { Registry: [ demoSet() ], AllowNav: true, NavGroups: [ 'ops', 'tools' ] });
		Expect(tmpAllowed.Ok).to.equal(true);
		Expect(tmpAllowed.Manifest.Nav).to.deep.equal({ Group: 'ops', Name: 'Status', Icon: 'Robot', Order: 150 });
		Expect(Object.keys(tmpAllowed.Manifest)).to.deep.equal([ 'Name', 'Panels', 'Nav' ]);

		tmpManifest.Nav = { Group: 'Ops', Name: new Array(42).join('n'), Icon: 'robot', Order: 10000, Badge: 1 };
		let tmpRefused = libModel.validate(tmpManifest, { Registry: [ demoSet() ], AllowNav: true });
		Expect(errorsAt(tmpRefused, 'Nav.Group')[0]).to.match(/^A nav Group is 1 to 32/);
		Expect(errorsAt(tmpRefused, 'Nav.Name')).to.deep.equal([ 'At most 40 characters.' ]);
		Expect(errorsAt(tmpRefused, 'Nav.Icon')).to.have.length(1);
		Expect(errorsAt(tmpRefused, 'Nav.Order')).to.have.length(1);
		Expect(errorsAt(tmpRefused, 'Nav.Badge')).to.deep.equal([ 'Unknown key Badge.' ]);
		tmpManifest.Nav = { Group: 'elsewhere' };
		Expect(errorsAt(libModel.validate(tmpManifest, { Registry: [ demoSet() ], AllowNav: true, NavGroups: [ 'ops', 'tools' ] }), 'Nav.Group')).to.deep.equal([ 'The nav Group is one of ops or tools.' ]);
		Expect(libModel.validate(tmpManifest, { Registry: [ demoSet() ], AllowNav: true }).Manifest.Nav).to.deep.equal({ Group: 'elsewhere' });
	});

	test('escape escapes markup and quotes, and answers empty for anything that is not text or a number', function ()
	{
		Expect(libModel.escape('<a href="x" onclick=\'y\'>&</a>')).to.equal('&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;&lt;/a&gt;');
		Expect(libModel.escape(42)).to.equal('42');
		Expect(libModel.escape(null)).to.equal('');
		Expect(libModel.escape({ toString: 1 })).to.equal('');
		Expect(libModel.byteLength('a' + String.fromCharCode(0xe9) + String.fromCharCode(0x20ac) + String.fromCharCode(0xd83d, 0xde00))).to.equal(10);
	});
});

suite('pict-section-surface routes', function ()
{
	const _OPTIONS = { Prefixes: [ '/team/:team/page', '/page' ], Segments: { item: { Pattern: '^[a-z0-9-]{1,32}$' }, job: { Pattern: '^[1-9][0-9]{0,5}$', Max: 99999 } } };

	test('patterns: for each prefix, the key route and one route per segment', function ()
	{
		Expect(libRoutes.patterns(_OPTIONS)).to.deep.equal(
			[
				'/team/:team/page/:key', '/team/:team/page/:key/item/:item', '/team/:team/page/:key/job/:job',
				'/page/:key', '/page/:key/item/:item', '/page/:key/job/:job'
			]);
		Expect(libRoutes.patterns({ Prefixes: [ '#/page/' ], Segments: {} })).to.deep.equal([ '/page/:key' ]);
	});

	test('parse reads both prefixes and a segment; anything else is not a route of the view', function ()
	{
		Expect(libRoutes.parse('#/team/ops/page/status', _OPTIONS)).to.deep.equal({ Prefix: '/team/:team/page', Params: { team: 'ops', key: 'status' }, Key: 'status', Segment: null, Value: null });
		Expect(libRoutes.parse('/page/status/job/12', _OPTIONS)).to.deep.equal({ Prefix: '/page', Params: { key: 'status', job: '12' }, Key: 'status', Segment: 'job', Value: '12' });
		Expect(libRoutes.parse('#/page/status/item/a%20b?x=1', _OPTIONS).Value).to.equal('a b');
		Expect(libRoutes.parse('#/page/status/other/1', _OPTIONS)).to.equal(null);
		Expect(libRoutes.parse('#/page/status/job', _OPTIONS)).to.equal(null);
		Expect(libRoutes.parse('#/page', _OPTIONS)).to.equal(null);
		Expect(libRoutes.parse('#/runs', _OPTIONS)).to.equal(null);
		Expect(libRoutes.parse(null, _OPTIONS)).to.equal(null);
	});

	test('check holds the key and the segment value to their patterns, and Max', function ()
	{
		let fCheck = (pHash) => libRoutes.check(libRoutes.parse(pHash, _OPTIONS), _OPTIONS).Ok;
		Expect(fCheck('#/page/status')).to.equal(true);
		Expect(fCheck('#/page/Status')).to.equal(false);
		Expect(fCheck('#/page/-x')).to.equal(false);
		Expect(fCheck('#/page/status/job/99999')).to.equal(true);
		Expect(fCheck('#/page/status/job/0')).to.equal(false);
		Expect(fCheck('#/page/status/job/100000')).to.equal(false);
		Expect(fCheck('#/page/status/item/UP')).to.equal(false);
		Expect(libRoutes.check({ Key: 'k', Segment: 'nope', Value: '1' }, _OPTIONS).Ok).to.equal(false);
		Expect(libRoutes.check({ Key: 'Upper' }, { KeyPattern: '^[A-Za-z]+$' }).Ok).to.equal(true);
	});

	test('hrefFor, routeFor, fromParams and baseOf', function ()
	{
		let tmpRoute = { Prefix: '/team/:team/page', Params: { team: 'ops' }, Key: 'status', Segment: 'job', Value: 12 };
		Expect(libRoutes.hrefFor(tmpRoute)).to.equal('#/team/ops/page/status/job/12');
		Expect(libRoutes.routeFor(Object.assign({}, tmpRoute, { Segment: null }))).to.equal('/team/ops/page/status');
		Expect(libRoutes.fromParams('/page', { key: 'status', item: 'a', junk: 3 }, _OPTIONS.Segments)).to.deep.equal({ Prefix: '/page', Params: { key: 'status', item: 'a' }, Key: 'status', Segment: 'item', Value: 'a' });
		Expect(libRoutes.baseOf('#/page/status/job/3', _OPTIONS)).to.equal('#/page/status');
		Expect(libRoutes.baseOf('#/page/status/job/3', Object.assign({ Prefix: '/team/:team/page', Params: { team: 'ops' } }, _OPTIONS))).to.equal('#/team/ops/page/status');
		Expect(libRoutes.baseOf('#/runs', _OPTIONS)).to.equal(null);
	});
});

suite('pict-section-surface nav', function ()
{
	test('navNodes: one node per entry with a Nav, sorted by Order then Name, with the icon checked', function ()
	{
		let tmpNodes = libNav.navNodes(
			[
				{ Key: 'status', Name: 'Status page', Nav: { Group: 'ops', Order: 150, Icon: 'Robot' } },
				{ Kind: 'board', Name: 'Board', Nav: { Group: 'ops', Name: 'The board', Icon: 'Missing' } },
				{ Key: 'early', Name: 'Early', Nav: { Group: 'tools', Order: 5 } },
				{ Key: 'hidden', Name: 'No nav' },
				{ Key: 'Bad Key', Name: 'x', Nav: { Group: 'ops' } },
				{ Key: 'badgroup', Name: 'x', Nav: { Group: 'Ops' } }
			],
			{ hrefFor: (pKey) => '#/team/ops/page/' + pKey, hasIcon: (pName) => pName !== 'Missing' });
		Expect(tmpNodes).to.deep.equal(
			[
				{ Group: 'tools', Order: 5, Node: { Name: 'Early', Route: '#/team/ops/page/early', Icon: 'Link', Hash: 'surface.early' } },
				{ Group: 'ops', Order: 150, Node: { Name: 'Status page', Route: '#/team/ops/page/status', Icon: 'Robot', Hash: 'surface.status' } },
				{ Group: 'ops', Order: null, Node: { Name: 'The board', Route: '#/team/ops/page/board', Icon: 'Link', Hash: 'surface.board' } }
			]);
		Expect(libNav.navNodes([ { Key: 'a', Nav: { Group: 'g' } } ], { hrefFor: () => '#/a', HashPrefix: 'p-', DefaultIcon: 'Home' })[0].Node).to.deep.equal({ Name: 'a', Route: '#/a', Icon: 'Home', Hash: 'p-a' });
	});
});

suite('pict-section-surface template probes', function ()
{
	let tmpSaved = {};
	suiteSetup(function () { tmpSaved = { window: global.window, document: global.document }; });
	suiteTeardown(function () { global.window = tmpSaved.window; global.document = tmpSaved.document; });

	function probePict()
	{
		let tmpPict = new libPict({ LogStreams: [ { streamtype: 'null', level: 'error' } ] });
		tmpPict.TemplateProvider.addTemplate('Probe-Frame', '<section data-i="{~D:Record.Index~}">{~TBR:Record.BodyTemplate:Record.Body~}</section>');
		tmpPict.TemplateProvider.addTemplate('Probe-Page', '<main>{~TS:Probe-Frame:AppData.Probe.Panels~}</main>');
		tmpPict.TemplateProvider.addTemplate('Probe-Body-A', '<p class="a">{~D:Record.Text~}</p>');
		tmpPict.TemplateProvider.addTemplate('Probe-Body-B', '<ul>{~TS:Probe-Row:Record.Rows~}</ul>');
		tmpPict.TemplateProvider.addTemplate('Probe-Row', '<li>{~D:Record.Name~}</li>');
		tmpPict.AppData.Probe =
		{
			Panels:
			[
				{ Index: 0, BodyTemplate: 'Probe-Body-A', Body: { Text: 'hello' } },
				{ Index: 1, BodyTemplate: 'Probe-Body-B', Body: { Rows: [ { Name: 'x' }, { Name: 'y' } ] } },
				{ Index: 2, BodyTemplate: 'Probe-Body-Missing', Body: { Text: 'lost' } }
			]
		};
		return tmpPict;
	}

	const _EXPECTED = '<main><section data-i="0"><p class="a">hello</p></section><section data-i="1"><ul><li>x</li><li>y</li></ul></section><section data-i="2"></section></main>';

	test('TBR picks a different body per panel, and a missing body template renders an empty frame (sync)', function ()
	{
		Expect(probePict().parseTemplateByHash('Probe-Page', {})).to.equal(_EXPECTED);
	});

	test('TBR picks a different body per panel (async)', function (fDone)
	{
		probePict().parseTemplateByHash('Probe-Page', {}, (pError, pResult) =>
		{
			Expect(pError).to.not.be.ok;
			Expect(pResult).to.equal(_EXPECTED);
			fDone();
		});
	});

	test('{~D~} emits markup raw, so every string a shape() returns is escaped first', function ()
	{
		let tmpPict = new libPict({ LogStreams: [ { streamtype: 'null', level: 'error' } ] });
		tmpPict.TemplateProvider.addTemplate('Probe-Raw', '<b>{~D:Record.Text~}</b>');
		Expect(tmpPict.parseTemplateByHash('Probe-Raw', { Text: '<img src=x>' })).to.equal('<b><img src=x></b>');
		Expect(tmpPict.parseTemplateByHash('Probe-Raw', { Text: libModel.escape('<img src=x>') })).to.equal('<b>&lt;img src=x&gt;</b>');
	});

	test('the page draws PSurf-Body-Unknown for a Type the registry does not hold, and a type registered after the view renders', function ()
	{
		let tmpPict = newPict();
		let tmpAnswer = { Surface: { Key: 'demo', Name: 'Demo', Version: 1, Panels: [ { Type: 'Gone' }, { Type: 'Late', Title: 'Late' }, { Type: 'Note', Markdown: 'n' } ] } };
		let tmpView = tmpPict.addView('Demo-Page',
			{ DefaultDestinationAddress: '#Main', Prefixes: [ '/page' ], Clock: quietClock(), IsActive: () => true, DataProvider: { read: () => Promise.resolve(JSON.parse(JSON.stringify(tmpAnswer))) } },
			libSurface.PictViewSurface);
		tmpPict.providers['Pict-Section-Surface'].registerPanelType(
			{ Type: 'Late', BodyTemplate: 'Demo-Body-Late', Templates: [ { Hash: 'Demo-Body-Late', Template: '<i class="demo-late">{~D:Record.Text~}</i>' } ], shape: (pPanel, pIndex, pContext) => ({ Text: pContext.escape('late <b>') }) });
		return tmpView.show({ Prefix: '/page', Params: { key: 'demo' } }).then(() =>
		{
			let tmpFrames = document.querySelectorAll('#Main section.psurf-panel');
			Expect(tmpFrames.length).to.equal(3);
			Expect(tmpFrames[0].getAttribute('data-panel-type')).to.equal('Gone');
			Expect(tmpFrames[0].querySelector('[data-surface-unknown]').textContent).to.equal('This panel type is not available here.');
			Expect(tmpFrames[1].querySelector('.demo-late').innerHTML).to.equal('late &lt;b&gt;');
			Expect(tmpFrames[2].getAttribute('data-panel-type')).to.equal('Note');
		});
	});
});
