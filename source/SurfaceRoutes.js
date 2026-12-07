'use strict';

/**
 * SurfaceRoutes
 * -------------
 * The pure route grammar of pict-section-surface: Prefix/Key[/Segment/Value]. No DOM, no router.
 *
 * A Prefix is a route head the host chooses, such as '/page' or '/team/:team/page'; its own params are kept in Params
 * for the host and must not be named key or after a segment. The key follows it, and at most one segment: a literal
 * segment name, then its value. Segment names and value patterns are declared by panel sets, always as a map:
 * { <name>: { Pattern, Max } }. A parse is only the shape; check() tells whether the key and the value pass their
 * patterns, and the view refuses a link that does not before any read.
 *
 * Route strings carry no '#'; hrefs do.
 */

const KEY_PATTERN = '^[a-z0-9][a-z0-9._-]{0,63}$';
const SEGMENT_NAME = /^[a-z][a-z0-9]{0,31}$/;
const PARAM = /^:([A-Za-z_][A-Za-z0-9_]*)$/;

function _prefixes(pPrefixes)
{
	let tmpList = Array.isArray(pPrefixes) ? pPrefixes : ((typeof pPrefixes === 'string') ? [ pPrefixes ] : []);
	return tmpList.filter((pPrefix) => typeof pPrefix === 'string').map((pPrefix) => '/' + pPrefix.replace(/^[#/]+/, '').replace(/\/+$/, ''));
}

function _segmentNames(pSegments)
{
	if (!pSegments || (typeof pSegments !== 'object')) { return []; }
	return Object.keys(pSegments).filter((pName) => SEGMENT_NAME.test(pName) && (pName !== 'key'));
}

function _pattern(pValue, pDefault)
{
	if (pValue instanceof RegExp) { return pValue; }
	if (typeof pValue === 'string' && pValue.length) { return new RegExp(pValue); }
	return pDefault ? new RegExp(pDefault) : null;
}

/**
 * Every route a view registers, in order: for each prefix, the key route, then one route per segment.
 *
 * @param {{ Prefixes: Array<string>, Segments: object }} pOptions
 * @returns {Array<{ Route: string, Prefix: string, Segment: (string|null) }>}
 */
function table(pOptions)
{
	let tmpOptions = pOptions || {};
	let tmpNames = _segmentNames(tmpOptions.Segments);
	let tmpOut = [];
	_prefixes(tmpOptions.Prefixes).forEach((pPrefix) =>
	{
		tmpOut.push({ Route: pPrefix + '/:key', Prefix: pPrefix, Segment: null });
		tmpNames.forEach((pName) =>
		{
			tmpOut.push({ Route: pPrefix + '/:key/' + pName + '/:' + pName, Prefix: pPrefix, Segment: pName });
		});
	});
	return tmpOut;
}

/**
 * The route strings alone, as a router takes them.
 *
 * @param {{ Prefixes: Array<string>, Segments: object }} pOptions
 * @returns {Array<string>}
 */
function patterns(pOptions)
{
	return table(pOptions).map((pEntry) => pEntry.Route);
}

/**
 * A route from a router's match data: the Prefix it was registered under and the params it matched.
 *
 * @param {string} pPrefix
 * @param {object} pParams
 * @param {object} pSegments
 * @returns {{ Prefix: string, Params: object, Key: string, Segment: (string|null), Value: (string|null) }}
 */
function fromParams(pPrefix, pParams, pSegments)
{
	let tmpParams = {};
	let tmpSource = (pParams && (typeof pParams === 'object')) ? pParams : {};
	Object.keys(tmpSource).forEach((pName) =>
	{
		if (typeof tmpSource[pName] === 'string') { tmpParams[pName] = tmpSource[pName]; }
	});
	let tmpSegment = null;
	_segmentNames(pSegments).forEach((pName) =>
	{
		if (!tmpSegment && (typeof tmpParams[pName] === 'string')) { tmpSegment = pName; }
	});
	return {
		Prefix: _prefixes([ pPrefix || '' ])[0] || '/',
		Params: tmpParams,
		Key: (typeof tmpParams.key === 'string') ? tmpParams.key : '',
		Segment: tmpSegment,
		Value: tmpSegment ? tmpParams[tmpSegment] : null
	};
}

/**
 * Parse an address ('#/page/ops', '/page/ops/job/12') against a view's prefixes and segments. Answers the shape only,
 * or null when the address is not one of the view's routes.
 *
 * @param {string} pAddress
 * @param {{ Prefixes: Array<string>, Segments: object }} pOptions
 * @returns {(null|{ Prefix: string, Params: object, Key: string, Segment: (string|null), Value: (string|null) })}
 */
function parse(pAddress, pOptions)
{
	if (typeof pAddress !== 'string') { return null; }
	let tmpOptions = pOptions || {};
	let tmpPath = pAddress.replace(/^#/, '').split('?')[0];
	if (tmpPath.charAt(0) !== '/') { tmpPath = '/' + tmpPath; }
	tmpPath = tmpPath.replace(/\/+$/, '');
	let tmpParts = tmpPath.split('/').slice(1);
	let tmpNames = _segmentNames(tmpOptions.Segments);
	let tmpPrefixes = _prefixes(tmpOptions.Prefixes);
	for (let i = 0; i < tmpPrefixes.length; i++)
	{
		let tmpHead = tmpPrefixes[i].split('/').slice(1).filter((pPart) => pPart.length);
		if (tmpParts.length < tmpHead.length + 1) { continue; }
		let tmpParams = {};
		let tmpMatched = true;
		for (let j = 0; j < tmpHead.length; j++)
		{
			let tmpParam = PARAM.exec(tmpHead[j]);
			if (tmpParam) { tmpParams[tmpParam[1]] = _decode(tmpParts[j]); }
			else if (tmpHead[j] !== tmpParts[j]) { tmpMatched = false; break; }
		}
		if (!tmpMatched) { continue; }
		let tmpRest = tmpParts.slice(tmpHead.length);
		if (!tmpRest[0]) { continue; }
		if (tmpRest.length === 1)
		{
			tmpParams.key = _decode(tmpRest[0]);
			return fromParams(tmpPrefixes[i], tmpParams, tmpOptions.Segments);
		}
		if ((tmpRest.length === 3) && (tmpNames.indexOf(tmpRest[1]) >= 0) && tmpRest[2])
		{
			tmpParams.key = _decode(tmpRest[0]);
			tmpParams[tmpRest[1]] = _decode(tmpRest[2]);
			return fromParams(tmpPrefixes[i], tmpParams, tmpOptions.Segments);
		}
	}
	return null;
}

function _decode(pText)
{
	try { return decodeURIComponent(pText); }
	catch (pError) { return pText; }
}

/**
 * Whether a route's key and segment value pass their patterns. Checked before any read.
 *
 * @param {object} pRoute - from parse() or fromParams()
 * @param {{ KeyPattern: (string|RegExp), Segments: object }} pOptions
 * @returns {{ Ok: boolean, Reason: (string|null) }}
 */
function check(pRoute, pOptions)
{
	let tmpOptions = pOptions || {};
	if (!pRoute || (typeof pRoute.Key !== 'string')) { return { Ok: false, Reason: 'No key.' }; }
	if (!_pattern(tmpOptions.KeyPattern, KEY_PATTERN).test(pRoute.Key)) { return { Ok: false, Reason: 'The key is not in its form.' }; }
	if (!pRoute.Segment) { return { Ok: true, Reason: null }; }
	let tmpSegments = tmpOptions.Segments || {};
	let tmpDeclared = tmpSegments[pRoute.Segment];
	if (!tmpDeclared || (_segmentNames(tmpSegments).indexOf(pRoute.Segment) < 0)) { return { Ok: false, Reason: 'The segment is not one this page has.' }; }
	if (typeof pRoute.Value !== 'string') { return { Ok: false, Reason: 'The segment has no value.' }; }
	let tmpPattern = _pattern(tmpDeclared.Pattern, null);
	if (tmpPattern && !tmpPattern.test(pRoute.Value)) { return { Ok: false, Reason: 'The segment value is not in its form.' }; }
	if ((typeof tmpDeclared.Max === 'number') && !(Number(pRoute.Value) <= tmpDeclared.Max)) { return { Ok: false, Reason: 'The segment value is too large.' }; }
	return { Ok: true, Reason: null };
}

/**
 * The route string for a key and an optional segment under a prefix. Prefix params come from Params.
 *
 * @param {{ Prefix: string, Params: object, Key: string, Segment: (string|null), Value: (string|number|null) }} pRoute
 * @returns {string} such as '/page/ops/job/12'
 */
function routeFor(pRoute)
{
	let tmpRoute = pRoute || {};
	let tmpParams = tmpRoute.Params || {};
	let tmpPrefix = _prefixes([ tmpRoute.Prefix || '' ])[0] || '';
	let tmpHead = tmpPrefix.split('/').slice(1).filter((pPart) => pPart.length).map((pPart) =>
	{
		let tmpParam = PARAM.exec(pPart);
		return tmpParam ? encodeURIComponent(String(tmpParams[tmpParam[1]] || '')) : pPart;
	});
	let tmpOut = '/' + tmpHead.concat([ encodeURIComponent(String(tmpRoute.Key || '')) ]).join('/');
	if (tmpRoute.Segment && (tmpRoute.Value !== null) && (tmpRoute.Value !== undefined) && (String(tmpRoute.Value).length))
	{
		tmpOut += '/' + tmpRoute.Segment + '/' + encodeURIComponent(String(tmpRoute.Value));
	}
	return tmpOut;
}

/**
 * The href for a route: routeFor() with its '#'.
 *
 * @param {object} pRoute
 * @returns {string} such as '#/page/ops/job/12'
 */
function hrefFor(pRoute)
{
	return '#' + routeFor(pRoute);
}

/**
 * The href of an address's page without its segment, or null when the address is not one of the view's routes. With
 * pOptions.Prefix (and Params for its own params), the base is written under that prefix, whichever prefix the address
 * used, so a host can map a shorthand address to its long form.
 *
 * @param {string} pAddress
 * @param {{ Prefixes: Array<string>, Segments: object, Prefix: string, Params: object }} pOptions
 * @returns {(string|null)}
 */
function baseOf(pAddress, pOptions)
{
	let tmpOptions = pOptions || {};
	let tmpRoute = parse(pAddress, tmpOptions);
	if (!tmpRoute) { return null; }
	if (typeof tmpOptions.Prefix === 'string')
	{
		return hrefFor({ Prefix: tmpOptions.Prefix, Params: Object.assign({}, tmpRoute.Params, tmpOptions.Params || {}), Key: tmpRoute.Key });
	}
	return hrefFor({ Prefix: tmpRoute.Prefix, Params: tmpRoute.Params, Key: tmpRoute.Key });
}

module.exports =
{
	KEY_PATTERN: KEY_PATTERN,
	SEGMENT_NAME: SEGMENT_NAME,
	table: table,
	patterns: patterns,
	fromParams: fromParams,
	parse: parse,
	check: check,
	routeFor: routeFor,
	hrefFor: hrefFor,
	baseOf: baseOf
};
