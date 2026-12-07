'use strict';

/**
 * The Pict-Section-Surface provider: the registry of panel types and panel sets, and the CSS, registered once.
 *
 * A panel type is a plain object (functions live in code, never in a manifest):
 *   { Type, Keys, validatePanel?, Refusals?, Templates?, BodyTemplate | bodyTemplate(pPanel, pContext), CSS?,
 *     shape(pPanel, pIndex, pContext), onAfterPaint?(pSelector, pBody, pContext), Handlers? }
 * A panel set is the one owner of page-level hooks for its types:
 *   { Name, Types, Segments?, Templates?, CSS?, Handlers?, validateSurface?, project?, isInFlight?, statusLine?, bar?,
 *     title?, onLeave? }
 * A set's statusLine answers null, one line or a list of them: { Text, Detail?, Href?, Tone?: 'info'|'ok'|'warn'|'error',
 * AtMS? }. Text links to Href when Href is a same-page link (a hash or a path, never another origin), a live age from
 * AtMS follows it, and Detail follows that in plain text. Every string is raw: the view escapes it.
 * registerPanelType(pType) wraps a lone type in a set of one, named after the type. The built-in Note type lives in
 * the set 'Core'. Replacing a set by name keeps its place; an invalid set or type is warned about and ignored.
 * Templates go into the TemplateProvider at registration, so a type registered after the view still renders.
 */

const libPictProvider = require('pict-provider');

const libModel = require('../SurfaceModel.js');
const libRoutes = require('../SurfaceRoutes.js');
const libNote = require('../types/SurfaceType-Note.js');
const libCSS = require('../Pict-Section-Surface-CSS.js');

const SET_NAME = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;

/** @type {Record<string, any>} */
const _DEFAULT_CONFIGURATION =
{
	ProviderIdentifier: 'Pict-Section-Surface',

	AutoInitialize: true,
	AutoInitializeOrdinal: 0,

	// Leave out the built-in Note type (set 'Core').
	DisableBuiltins: false,
	// The width below which the page takes its phone layout (the sticky bar, 44px targets).
	NarrowBelowPX: 600,
	CSSPriority: 510
};

class PictProviderSurface extends libPictProvider
{
	constructor(pFable, pOptions, pServiceHash)
	{
		let tmpOptions = Object.assign({}, _DEFAULT_CONFIGURATION, pOptions);
		super(pFable, tmpOptions, pServiceHash);

		this._Sets = [];

		if (this.pict && this.pict.CSSMap && (typeof this.pict.CSSMap.addCSS === 'function'))
		{
			this.pict.CSSMap.addCSS('Pict-Section-Surface', libCSS(this.options.NarrowBelowPX), this.options.CSSPriority);
		}
		if (!this.options.DisableBuiltins)
		{
			this.registerPanelSet({ Name: 'Core', Types: [ libNote ] });
		}
	}

	_warn(pMessage)
	{
		if (this.log && (typeof this.log.warn === 'function')) { this.log.warn('Pict-Section-Surface: ' + pMessage); }
	}

	_typeProblem(pType)
	{
		if (!libModel.isPlainObject(pType)) { return 'a panel type is an object'; }
		if ((typeof pType.Type !== 'string') || !libModel.PATTERNS.TypeName.test(pType.Type)) { return 'a panel type needs a Type such as Status'; }
		if (typeof pType.shape !== 'function') { return 'panel type ' + pType.Type + ' has no shape()'; }
		if ((typeof pType.BodyTemplate !== 'string') && (typeof pType.bodyTemplate !== 'function')) { return 'panel type ' + pType.Type + ' has no BodyTemplate'; }
		if ((pType.Keys !== undefined) && !libModel.isPlainObject(pType.Keys)) { return 'panel type ' + pType.Type + ' has Keys that are not an object'; }
		if (pType.Keys && (Object.prototype.hasOwnProperty.call(pType.Keys, 'Type') || Object.prototype.hasOwnProperty.call(pType.Keys, 'Title'))) { return 'panel type ' + pType.Type + ' redeclares Type or Title'; }
		return null;
	}

	_setProblem(pSet)
	{
		if (!libModel.isPlainObject(pSet)) { return 'a panel set is an object'; }
		if ((typeof pSet.Name !== 'string') || !SET_NAME.test(pSet.Name)) { return 'a panel set needs a Name'; }
		if (!Array.isArray(pSet.Types)) { return 'panel set ' + pSet.Name + ' has no Types list'; }
		let tmpSeen = {};
		for (let i = 0; i < pSet.Types.length; i++)
		{
			let tmpProblem = this._typeProblem(pSet.Types[i]);
			if (tmpProblem) { return tmpProblem; }
			if (tmpSeen[pSet.Types[i].Type]) { return 'panel set ' + pSet.Name + ' lists ' + pSet.Types[i].Type + ' twice'; }
			tmpSeen[pSet.Types[i].Type] = true;
			let tmpOwner = this.getSetForType(pSet.Types[i].Type);
			if (tmpOwner && (tmpOwner.Name !== pSet.Name)) { return 'panel type ' + pSet.Types[i].Type + ' already belongs to set ' + tmpOwner.Name; }
		}
		if (pSet.Segments !== undefined)
		{
			if (!libModel.isPlainObject(pSet.Segments)) { return 'panel set ' + pSet.Name + ' has Segments that are not a map'; }
			let tmpNames = Object.keys(pSet.Segments);
			for (let i = 0; i < tmpNames.length; i++)
			{
				let tmpName = tmpNames[i];
				if (!libRoutes.SEGMENT_NAME.test(tmpName) || (tmpName === 'key')) { return 'segment ' + tmpName + ' is not a segment name'; }
				let tmpOwner = this.getSetForSegment(tmpName);
				if (tmpOwner && (tmpOwner.Name !== pSet.Name)) { return 'segment ' + tmpName + ' already belongs to set ' + tmpOwner.Name; }
				let tmpDeclared = pSet.Segments[tmpName];
				if (!libModel.isPlainObject(tmpDeclared)) { return 'segment ' + tmpName + ' is not { Pattern, Max }'; }
				if (tmpDeclared.Pattern !== undefined)
				{
					try { new RegExp(tmpDeclared.Pattern); }
					catch (pError) { return 'segment ' + tmpName + ' has a Pattern that does not compile'; }
				}
			}
		}
		return null;
	}

	_addTemplates(pTemplates)
	{
		if (!Array.isArray(pTemplates) || !this.pict || !this.pict.TemplateProvider) { return; }
		pTemplates.forEach((pTemplate) =>
		{
			if (pTemplate && (typeof pTemplate.Hash === 'string') && (typeof pTemplate.Template === 'string'))
			{
				this.pict.TemplateProvider.addTemplate(pTemplate.Hash, pTemplate.Template, 'Pict-Section-Surface registration');
			}
		});
	}

	_addCSS(pHash, pCSS)
	{
		if ((typeof pCSS !== 'string') || !pCSS.length) { return; }
		if (this.pict && this.pict.CSSMap && (typeof this.pict.CSSMap.addCSS === 'function'))
		{
			this.pict.CSSMap.addCSS(pHash, pCSS, this.options.CSSPriority);
		}
	}

	/**
	 * Register (or replace, by Name) a panel set.
	 *
	 * @param {object} pSet
	 * @returns {boolean} whether it was registered
	 */
	registerPanelSet(pSet)
	{
		let tmpProblem = this._setProblem(pSet);
		if (tmpProblem)
		{
			this._warn('panel set ignored: ' + tmpProblem + '.');
			return false;
		}
		this._addTemplates(pSet.Templates);
		this._addCSS('Pict-Section-Surface-Set-' + pSet.Name, pSet.CSS);
		pSet.Types.forEach((pType) =>
		{
			this._addTemplates(pType.Templates);
			this._addCSS('Pict-Section-Surface-' + pType.Type, pType.CSS);
		});
		let tmpIndex = this._Sets.findIndex((pExisting) => pExisting.Name === pSet.Name);
		if (tmpIndex >= 0) { this._Sets[tmpIndex] = pSet; }
		else { this._Sets.push(pSet); }
		return true;
	}

	/**
	 * Register a lone panel type: a set of one with no hooks, named after the type.
	 *
	 * @param {object} pType
	 * @returns {boolean}
	 */
	registerPanelType(pType)
	{
		let tmpProblem = this._typeProblem(pType);
		if (tmpProblem)
		{
			this._warn('panel type ignored: ' + tmpProblem + '.');
			return false;
		}
		return this.registerPanelSet({ Name: pType.Type, Types: [ pType ] });
	}

	/**
	 * @param {string} pName
	 * @returns {boolean} whether a set was removed
	 */
	unregisterPanelSet(pName)
	{
		let tmpIndex = this._Sets.findIndex((pSet) => pSet.Name === pName);
		if (tmpIndex < 0) { return false; }
		this._Sets.splice(tmpIndex, 1);
		return true;
	}

	getPanelSet(pName)
	{
		return this._Sets.find((pSet) => pSet.Name === pName) || null;
	}

	listPanelSets()
	{
		return this._Sets.slice();
	}

	getPanelType(pType)
	{
		let tmpSet = this.getSetForType(pType);
		return tmpSet ? tmpSet.Types.find((pEntry) => pEntry.Type === pType) : null;
	}

	listPanelTypes()
	{
		let tmpOut = [];
		this._Sets.forEach((pSet) => pSet.Types.forEach((pType) => tmpOut.push(pType)));
		return tmpOut;
	}

	/**
	 * @param {string} pType
	 * @returns {object|null} the set the type belongs to
	 */
	getSetForType(pType)
	{
		return this._Sets.find((pSet) => pSet.Types.some((pEntry) => pEntry.Type === pType)) || null;
	}

	/**
	 * @param {string} pSegment
	 * @returns {object|null} the set that declares the segment
	 */
	getSetForSegment(pSegment)
	{
		return this._Sets.find((pSet) => libModel.isPlainObject(pSet.Segments) && Object.prototype.hasOwnProperty.call(pSet.Segments, pSegment)) || null;
	}

	/**
	 * Every declared segment, as one map: { <name>: { Pattern, Max, Set } }.
	 *
	 * @returns {object}
	 */
	segments()
	{
		let tmpOut = {};
		this._Sets.forEach((pSet) =>
		{
			if (!libModel.isPlainObject(pSet.Segments)) { return; }
			Object.keys(pSet.Segments).forEach((pName) =>
			{
				tmpOut[pName] = Object.assign({}, pSet.Segments[pName], { Set: pSet.Name });
			});
		});
		return tmpOut;
	}
}

module.exports = PictProviderSurface;

module.exports.default_configuration = _DEFAULT_CONFIGURATION;
