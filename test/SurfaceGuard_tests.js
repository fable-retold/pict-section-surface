'use strict';

/**
 * pict-section-surface's guard: the folder stays a module that knows nothing of its host.
 *
 * The module was first built inside its first host's source tree, and the folder moved out unchanged, so nothing in
 * it may lean on a host:
 *
 *   - every require stays inside the folder, or goes to pict-view or pict-provider. While the folder sat in its first
 *     host, pict-provider came hoisted through pict (pict 1.0.392 depends on pict-provider ^1.0.13); the module's own
 *     package.json declares it;
 *   - no line names a host or a release noun: the first host's boundary FENCE plus deploy, promote, prod, toolchain,
 *     capability, environment, commit, the first host's name, IDCustomer and AppData.Auth, word-bounded so "product"
 *     is not "prod";
 *   - the prefixes hold: template hashes start PSurf-, every CSS class and every class a module template writes starts
 *     psurf, and the CSS is registered as Pict-Section-Surface;
 *   - every file is ASCII and indented with tabs.
 *
 * _SOURCE is the one line the lift rewrites (to '../source/').
 */

const _SOURCE = '../source/';

const Chai = require('chai');
const Expect = Chai.expect;
const libFS = require('fs');
const libPath = require('path');

const _Folder = libPath.join(__dirname, _SOURCE);

// The first host's boundary FENCE, copied on 2026-11-30, and the release nouns its build plan's grep adds. The generic words (action, run, node, Task) are too common to grep; review keeps them out.
const FENCE = /plansheet[.]deploy|DeployRequest|EnvironmentState|DeployTargets|Deploy-?Pin|Deploy-?Ledger|AsBuilt-?Ledger|Auto-?Done|Deploy-?Guards|DeployQueue|DeployAPI|CommitRef|Commit-?List|WorkItem-?Refs|deploy:(dev|prod)|DeployDev|DeployProd|Releases/;
const NOUNS = /\b(deploy\w*|promot\w*|prod|production|toolchain\w*|capabilit\w*|environment\w*|commit\w*|plansheet\w*|idcustomer)\b|AppData\.Auth/i;
const REQUIRES_ALLOWED = [ 'pict-view', 'pict-provider' ];

function sourceFiles(pFolder)
{
	let tmpOut = [];
	libFS.readdirSync(pFolder, { withFileTypes: true }).forEach((pEntry) =>
	{
		let tmpPath = libPath.join(pFolder, pEntry.name);
		if (pEntry.isDirectory()) { tmpOut = tmpOut.concat(sourceFiles(tmpPath)); }
		else if (/\.js$/.test(pEntry.name)) { tmpOut.push(tmpPath); }
	});
	return tmpOut.sort();
}

function relative(pPath)
{
	return libPath.relative(_Folder, pPath);
}

suite('pict-section-surface guard', function ()
{
	const _FILES = sourceFiles(_Folder);

	test('the folder holds the module\'s files, file for file the module\'s future source/', function ()
	{
		Expect(_FILES.map(relative)).to.deep.equal(
			[
				'Pict-Section-Surface-CSS.js',
				'Pict-Section-Surface.js',
				'SurfaceModel.js',
				'SurfaceNav.js',
				'SurfaceRoutes.js',
				'providers/Pict-Provider-Surface.js',
				'providers/SurfaceProvider-Base.js',
				'types/SurfaceType-Note.js',
				'views/PictView-Surface.js'
			]);
	});

	test('every require stays inside the folder, or goes to pict-view or pict-provider', function ()
	{
		_FILES.forEach((pFile) =>
		{
			// Code only: a usage example in a comment is not a require.
			let tmpText = libFS.readFileSync(pFile, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
			let tmpPattern = /require\(\s*(['"])([^'"]+)\1\s*\)/g;
			let tmpMatch;
			while ((tmpMatch = tmpPattern.exec(tmpText)) !== null)
			{
				let tmpTarget = tmpMatch[2];
				if (REQUIRES_ALLOWED.indexOf(tmpTarget) >= 0) { continue; }
				Expect(/^\.\.?\//.test(tmpTarget), relative(pFile) + ' requires ' + tmpTarget).to.equal(true);
				let tmpResolved = libPath.resolve(libPath.dirname(pFile), tmpTarget);
				Expect(tmpResolved.indexOf(_Folder), relative(pFile) + ' requires ' + tmpTarget + ' outside the folder').to.equal(0);
				Expect(libFS.existsSync(tmpResolved), relative(pFile) + ' requires ' + tmpTarget).to.equal(true);
			}
			Expect(/\brequire\s*\(\s*[^'"\s]/.test(tmpText), relative(pFile) + ' has a computed require').to.equal(false);
		});
	});

	test('no line names the host or a release noun', function ()
	{
		_FILES.forEach((pFile) =>
		{
			libFS.readFileSync(pFile, 'utf8').split('\n').forEach((pLine, pIndex) =>
			{
				Expect(FENCE.test(pLine), relative(pFile) + ':' + (pIndex + 1) + ' ' + pLine).to.equal(false);
				Expect(NOUNS.test(pLine), relative(pFile) + ':' + (pIndex + 1) + ' ' + pLine).to.equal(false);
			});
		});
	});

	test('the prefixes hold: PSurf- templates, psurf classes, and the CSS hash Pict-Section-Surface', function ()
	{
		const libView = require(_SOURCE + 'views/PictView-Surface.js');
		const libNote = require(_SOURCE + 'types/SurfaceType-Note.js');
		const libCSS = require(_SOURCE + 'Pict-Section-Surface-CSS.js');
		let tmpTemplates = libView.default_configuration.Templates.concat(libNote.Templates);
		tmpTemplates.forEach((pTemplate) =>
		{
			Expect(pTemplate.Hash, pTemplate.Hash).to.match(/^PSurf-/);
			let tmpClassPattern = /class="([^"]*)"/g;
			let tmpMatch;
			while ((tmpMatch = tmpClassPattern.exec(pTemplate.Template)) !== null)
			{
				tmpMatch[1].replace(/\{~[^~]*~\}/g, ' ').split(/\s+/).filter((pClass) => pClass.length).forEach((pClass) =>
				{
					Expect(pClass, pTemplate.Hash).to.match(/^psurf/);
				});
			}
		});
		Expect(libView.default_configuration.Renderables.map((pRenderable) => pRenderable.TemplateHash)).to.deep.equal([ 'PSurf-Page' ]);
		let tmpCSS = libCSS(600).replace(/\/\*[\s\S]*?\*\//g, '');
		let tmpClasses = tmpCSS.match(/\.[A-Za-z_][A-Za-z0-9_-]*/g) || [];
		Expect(tmpClasses.length).to.be.above(40);
		tmpClasses.forEach((pClass) => { Expect(pClass).to.match(/^\.psurf/); });
		Expect(tmpCSS).to.not.contain('`');
		Expect(libCSS(600)).to.equal(libCSS.CSS);
		Expect(libCSS(768)).to.contain('@media (max-width: 767px)');
		let tmpProviderText = libFS.readFileSync(libPath.join(_Folder, 'providers/Pict-Provider-Surface.js'), 'utf8');
		Expect(tmpProviderText).to.contain('addCSS(\'Pict-Section-Surface\'');
	});

	test('every theme value in the CSS is a token with a fallback', function ()
	{
		const libCSS = require(_SOURCE + 'Pict-Section-Surface-CSS.js');
		let tmpVars = libCSS(600).match(/var\(--[a-z0-9-]+[^)]*\)/g) || [];
		Expect(tmpVars.length).to.be.above(40);
		tmpVars.forEach((pVar) => { Expect(pVar, pVar).to.match(/^var\(--(theme-|psurf-)[a-z0-9-]+, /); });
	});

	test('every file is ASCII and indented with tabs', function ()
	{
		_FILES.forEach((pFile) =>
		{
			let tmpText = libFS.readFileSync(pFile, 'utf8');
			Expect(/^[\x09\x0a\x20-\x7e]*$/.test(tmpText), relative(pFile) + ' is not ASCII').to.equal(true);
			tmpText.split('\n').forEach((pLine, pIndex) =>
			{
				// A space may start a line only as the star of a block comment.
				Expect(/^\t* +(?!\*)/.test(pLine), relative(pFile) + ':' + (pIndex + 1)).to.equal(false);
			});
		});
	});
});
