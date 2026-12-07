'use strict';

/**
 * The built-in Note panel type: { Type: 'Note', Title?, Markdown }. Markdown is required, 1 to 16384 characters, and
 * may hold tabs and newlines. It renders only through the host's RenderMarkdown callback, as untrusted text with
 * images off; with no callback it is drawn as escaped plain text. Code blocks in it get a Copy button.
 */

const libModel = require('../SurfaceModel.js');

module.exports =
{
	Type: 'Note',
	Keys: libModel.NOTE_TYPE.Keys,
	Templates:
	[
		{
			Hash: 'PSurf-Body-Note',
			Template: /*html*/`<div class="psurf-md psurf-note" id="{~D:Record.TargetId~}" data-surface-md></div>`
		}
	],
	BodyTemplate: 'PSurf-Body-Note',
	CSS: '',

	/**
	 * @param {object} pPanel - the panel as the manifest holds it
	 * @param {number} pIndex
	 * @param {object} pContext
	 * @returns {object} the body record
	 */
	shape: function (pPanel, pIndex, pContext)
	{
		return { TargetId: pContext.BodyId + '-md' };
	},

	onAfterPaint: function (pSelector, pBody, pContext)
	{
		let tmpMarkdown = (pContext.Panel && (typeof pContext.Panel.Markdown === 'string')) ? pContext.Panel.Markdown : '';
		pContext.renderMarkdown('#' + pBody.TargetId, tmpMarkdown);
	}
};
