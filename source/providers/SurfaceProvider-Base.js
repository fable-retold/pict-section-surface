'use strict';

/**
 * The data seam of pict-section-surface. The view reads a page through one of these and never makes a request of its
 * own, so how a host fetches, authenticates and maps its errors stays in the host's provider.
 *
 * read(pRequest) resolves an Answer or rejects in page-state terms:
 *   pRequest  = { Key, Route, Previous, Reason: 'open'|'refresh'|'poll'|'visible'|'focus' }
 *   Answer    = { Surface: { Key, Name, Version, Panels }, ...whatever the host's panel sets read }
 *   rejection = { State: 'Missing'|'Invalid'|'Refused'|'Failed', Sentence, Link: { Href, Text } | null,
 *                 Retry: 'refresh'|'reload'|null }
 */

const libModel = require('../SurfaceModel.js');

function _clone(pValue)
{
	return JSON.parse(JSON.stringify(pValue));
}

class SurfaceDataProvider
{
	constructor(pOptions)
	{
		this.options = pOptions || {};
	}

	/**
	 * @param {object} pRequest
	 * @returns {Promise<object>}
	 */
	read(pRequest)
	{
		return Promise.reject({ State: 'Failed', Sentence: 'This page has no data provider.', Link: null, Retry: null });
	}
}

/**
 * Pages held in memory: Store.Surfaces[<Key>] is a manifest ({ Name, Panels }), or a whole Answer ({ Surface, ... }).
 * The view builds one over AppData.SurfaceStores[<view Hash>] when the host gives no DataProvider, which is also what
 * lets a page run from plain configuration. With a Registry, a stored manifest is validated on every read.
 */
class InMemorySurfaceProvider extends SurfaceDataProvider
{
	constructor(pOptions)
	{
		super(pOptions);
		this.Store = (this.options.Store && (typeof this.options.Store === 'object')) ? this.options.Store : {};
		if (!this.Store.Surfaces || (typeof this.Store.Surfaces !== 'object')) { this.Store.Surfaces = {}; }
	}

	read(pRequest)
	{
		let tmpKey = (pRequest && (typeof pRequest.Key === 'string')) ? pRequest.Key : '';
		let tmpEntry = Object.prototype.hasOwnProperty.call(this.Store.Surfaces, tmpKey) ? this.Store.Surfaces[tmpKey] : null;
		if (!libModel.isPlainObject(tmpEntry))
		{
			return Promise.reject({ State: 'Missing', Sentence: 'No page named ' + tmpKey + ' here.', Link: null, Retry: null });
		}
		let tmpAnswer;
		try { tmpAnswer = _clone(tmpEntry); }
		catch (pError) { return Promise.reject({ State: 'Invalid', Sentence: 'This page is not plain data.', Link: null, Retry: null }); }
		if (!libModel.isPlainObject(tmpAnswer.Surface))
		{
			tmpAnswer = { Surface: tmpAnswer };
		}
		let tmpSurface = tmpAnswer.Surface;
		if (this.options.Registry)
		{
			let tmpResult = libModel.validate({ Name: tmpSurface.Name, Panels: tmpSurface.Panels }, { Registry: this.options.Registry });
			if (!tmpResult.Ok)
			{
				let tmpFirst = tmpResult.Errors[0];
				return Promise.reject({ State: 'Invalid', Sentence: 'This page does not validate: ' + (tmpFirst.Path ? (tmpFirst.Path + ': ') : '') + tmpFirst.Message, Link: null, Retry: null });
			}
			tmpSurface.Name = tmpResult.Manifest.Name;
			tmpSurface.Panels = tmpResult.Manifest.Panels;
		}
		tmpSurface.Key = tmpKey;
		if (typeof tmpSurface.Version !== 'number') { tmpSurface.Version = 1; }
		return Promise.resolve(tmpAnswer);
	}
}

module.exports = { SurfaceDataProvider: SurfaceDataProvider, InMemorySurfaceProvider: InMemorySurfaceProvider };
