'use strict';

/**
 * SurfaceNav
 * ----------
 * Nav entries for surfaces, pure. A surface whose manifest carries a Nav block { Group, Name, Icon, Order } (allowed
 * only when the host validates with AllowNav) can be listed in a host's navigation. navNodes() turns the host's list of
 * surfaces into nodes; merging them into a navigation graph is the host's work.
 *
 * Names come back as plain text: the navigation that draws them escapes them.
 */

const libRoutes = require('./SurfaceRoutes.js');
const libModel = require('./SurfaceModel.js');

/**
 * @param {Array<{ Key: string, Name: string, Nav: object }>} pEntries - Kind is read when Key is absent
 * @param {object} pOptions
 *   hrefFor(pKey)    required: the href the node opens, such as '#/team/ops/page/status'
 *   hasIcon(pName)   optional: an Icon it answers false for draws DefaultIcon
 *   DefaultIcon      default 'Link'
 *   HashPrefix       default 'surface.'; a node's Hash is HashPrefix + Key
 *   KeyPattern       default the route grammar's key pattern
 * @returns {Array<{ Group: string, Order: (number|null), Node: { Name: string, Route: string, Icon: string, Hash: string } }>}
 *   sorted by Order (none last), then Name
 */
function navNodes(pEntries, pOptions)
{
	let tmpOptions = pOptions || {};
	let tmpPrefix = (typeof tmpOptions.HashPrefix === 'string') ? tmpOptions.HashPrefix : 'surface.';
	let tmpDefaultIcon = (typeof tmpOptions.DefaultIcon === 'string') ? tmpOptions.DefaultIcon : 'Link';
	let tmpKeyPattern = new RegExp(tmpOptions.KeyPattern || libRoutes.KEY_PATTERN);
	let tmpOut = [];
	(Array.isArray(pEntries) ? pEntries : []).forEach((pEntry) =>
	{
		if (!libModel.isPlainObject(pEntry) || !libModel.isPlainObject(pEntry.Nav)) { return; }
		let tmpKey = (typeof pEntry.Key === 'string') ? pEntry.Key : pEntry.Kind;
		if ((typeof tmpKey !== 'string') || !tmpKeyPattern.test(tmpKey)) { return; }
		let tmpNav = pEntry.Nav;
		if ((typeof tmpNav.Group !== 'string') || !libModel.PATTERNS.NavGroup.test(tmpNav.Group)) { return; }
		let tmpName = (typeof tmpNav.Name === 'string' && tmpNav.Name.trim()) ? tmpNav.Name.trim() : ((typeof pEntry.Name === 'string') ? pEntry.Name.trim() : tmpKey);
		let tmpIcon = tmpDefaultIcon;
		if ((typeof tmpNav.Icon === 'string') && libModel.PATTERNS.NavIcon.test(tmpNav.Icon)
			&& ((typeof tmpOptions.hasIcon !== 'function') || tmpOptions.hasIcon(tmpNav.Icon)))
		{
			tmpIcon = tmpNav.Icon;
		}
		let tmpRoute = (typeof tmpOptions.hrefFor === 'function') ? tmpOptions.hrefFor(tmpKey) : null;
		if ((typeof tmpRoute !== 'string') || !tmpRoute.length) { return; }
		tmpOut.push(
			{
				Group: tmpNav.Group,
				Order: (typeof tmpNav.Order === 'number' && Number.isInteger(tmpNav.Order)) ? tmpNav.Order : null,
				Node: { Name: tmpName, Route: tmpRoute, Icon: tmpIcon, Hash: tmpPrefix + tmpKey }
			});
	});
	tmpOut.sort((pA, pB) =>
	{
		let tmpA = (pA.Order === null) ? Infinity : pA.Order;
		let tmpB = (pB.Order === null) ? Infinity : pB.Order;
		if (tmpA !== tmpB) { return (tmpA < tmpB) ? -1 : 1; }
		return (pA.Node.Name < pB.Node.Name) ? -1 : ((pA.Node.Name > pB.Node.Name) ? 1 : 0);
	});
	return tmpOut;
}

module.exports = { navNodes: navNodes };
