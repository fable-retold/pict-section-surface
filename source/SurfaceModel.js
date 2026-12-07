'use strict';

/**
 * SurfaceModel
 * ------------
 * The pure half of pict-section-surface: the manifest envelope validator, the text rules, checkText, the Keys engine
 * and escape. No DOM, no pict and no require, so a Node server and the browser share one copy.
 *
 * A manifest is { Name, Panels: [ { Type, Title?, ...the type's own Keys } ], Nav? }. The envelope rules live here;
 * what a panel type adds lives on the type (its Keys, and an optional validatePanel for nested shapes), and what crosses
 * panels lives on the type's panel set (validateSurface). Unknown keys are refused at every level with their path, a
 * value that is not plain is refused without being turned into a string, and the output is a normalized copy that
 * holds known keys only.
 *
 * validate(pManifest, pOptions) answers { Ok, Errors: [ { Path, Message } ], Manifest }, where Manifest is the
 * normalized copy when Ok and null otherwise. pOptions:
 *   Registry         the panel types and sets the host knows: the Pict-Section-Surface provider, an array of sets
 *                    and lone types, one set ({ Types: [...] }), or a map of Type name to type
 *   MaxPanels        default 12
 *   MaxBytes         default 65536, the manifest as JSON in UTF-8
 *   Refusals         { <top-level key>: <the sentence that refuses it> }
 *   TypeRefusals     { <Type>: <the sentence that refuses a panel of it> }
 *   AllowNav         the optional Nav block { Group, Name, Icon, Order } is refused unless this is true
 *   NavGroups        when an array, Nav.Group must be one of these
 *   DisableBuiltins  leave out the built-in Note type; a provider given as Registry decides this itself
 */

// Limits on the envelope. A panel type carries its own.
const LIMITS =
{
	NameMax: 120,
	PanelsMax: 12,
	TitleMax: 80,
	ManifestBytes: 65536,
	NavNameMax: 40,
	NavOrderMax: 9999,
	NoteMarkdownMax: 16384
};

// The text rules. One-line text: no control character and no text-direction character, so a label cannot be
// spoofed. Multi-line text may hold tabs, newlines and carriage returns, and no other control character.
const TEXT_RULES =
{
	Control: /[\u0000-\u001f\u007f]/,
	ControlMultiline: /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/,
	Direction: /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/
};

const PATTERNS =
{
	TypeName: /^[A-Z][A-Za-z0-9]{0,31}$/,
	NavGroup: /^[a-z0-9][a-z0-9-]{0,31}$/,
	NavIcon: /^[A-Z][A-Za-z0-9]{0,39}$/
};

// The built-in Note type, schema half. types/SurfaceType-Note.js adds how it draws.
const NOTE_TYPE =
{
	Type: 'Note',
	Keys:
	{
		Markdown: { DataType: 'String', Required: true, MinLength: 1, MaxLength: LIMITS.NoteMarkdownMax, Multiline: true }
	}
};

const _ENVELOPE_KEYS = { Name: true, Panels: true, Nav: true };
const _PANEL_BASE_KEYS = { Type: true, Title: true };
const _NAV_KEYS = { Group: true, Name: true, Icon: true, Order: true };

function isPlainObject(pValue)
{
	return !!pValue && (typeof pValue === 'object') && !Array.isArray(pValue);
}

function _has(pObject, pKey)
{
	return Object.prototype.hasOwnProperty.call(pObject, pKey);
}

/**
 * Escape a value for a template that prints it with {~D:~}, which does not escape. Text and numbers come back
 * escaped; anything else comes back empty, never stringified.
 *
 * @param {any} pValue
 * @returns {string}
 */
function escape(pValue)
{
	let tmpText = '';
	if (typeof pValue === 'string') { tmpText = pValue; }
	else if ((typeof pValue === 'number') || (typeof pValue === 'boolean')) { tmpText = String(pValue); }
	return tmpText
		.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/**
 * The UTF-8 length of a string, without Buffer, so the browser bundle needs no shim.
 *
 * @param {string} pText
 * @returns {number}
 */
function byteLength(pText)
{
	let tmpBytes = 0;
	for (let i = 0; i < pText.length; i++)
	{
		let tmpCode = pText.charCodeAt(i);
		if (tmpCode < 0x80) { tmpBytes += 1; }
		else if (tmpCode < 0x800) { tmpBytes += 2; }
		else if ((tmpCode >= 0xd800) && (tmpCode <= 0xdbff) && (i + 1 < pText.length))
		{
			let tmpNext = pText.charCodeAt(i + 1);
			if ((tmpNext >= 0xdc00) && (tmpNext <= 0xdfff)) { tmpBytes += 4; i++; }
			else { tmpBytes += 3; }
		}
		else { tmpBytes += 3; }
	}
	return tmpBytes;
}

/**
 * Check one text value against the text rules.
 *
 * pRules: { Multiline, MinLength (default 1), MaxLength, Required, Pattern, PatternMessage }. One-line text is
 * trimmed before its length is counted; multi-line text keeps its leading space and loses its trailing space, and its
 * length is counted as given. A value that is not a string is refused, never coerced.
 *
 * When fError is given, a refusal is also reported as fError(pPath, Message).
 *
 * @param {any} pValue
 * @param {object} [pRules]
 * @param {string} [pPath]
 * @param {function} [fError]
 * @returns {{ Ok: boolean, Value: (string|undefined), Message: (string|null), Missing: boolean, Empty: boolean }}
 */
function checkText(pValue, pRules, pPath, fError)
{
	let tmpRules = pRules || {};
	let fRefuse = (pMessage, pExtra) =>
	{
		if (typeof fError === 'function') { fError(pPath || '', pMessage); }
		return Object.assign({ Ok: false, Value: undefined, Message: pMessage, Missing: false, Empty: false }, pExtra || {});
	};
	if (pValue === undefined)
	{
		if (tmpRules.Required) { return fRefuse('Required.', { Missing: true }); }
		return { Ok: true, Value: undefined, Message: null, Missing: true, Empty: false };
	}
	if (typeof pValue !== 'string') { return fRefuse('Must be text.'); }

	let tmpMin = (typeof tmpRules.MinLength === 'number') ? tmpRules.MinLength : 1;
	let tmpText;
	if (tmpRules.Multiline)
	{
		if (!pValue.trim().length) { return fRefuse('Must not be empty.', { Empty: true }); }
		if ((typeof tmpRules.MaxLength === 'number') && (pValue.length > tmpRules.MaxLength))
		{
			return fRefuse('At most ' + tmpRules.MaxLength + ' characters.');
		}
		if (TEXT_RULES.ControlMultiline.test(pValue)) { return fRefuse('Text may hold tabs and newlines, and no other control characters.'); }
		if (TEXT_RULES.Direction.test(pValue)) { return fRefuse('No text-direction characters.'); }
		tmpText = pValue.replace(/\s+$/, '');
		if (tmpText.length < tmpMin) { return fRefuse('At least ' + tmpMin + ' characters.'); }
	}
	else
	{
		tmpText = pValue.trim();
		if (!tmpText.length && (tmpMin > 0)) { return fRefuse('Must not be empty.', { Empty: true }); }
		if (tmpText.length < tmpMin) { return fRefuse('At least ' + tmpMin + ' characters.'); }
		if ((typeof tmpRules.MaxLength === 'number') && (tmpText.length > tmpRules.MaxLength))
		{
			return fRefuse('At most ' + tmpRules.MaxLength + ' characters.');
		}
		if (TEXT_RULES.Control.test(tmpText)) { return fRefuse('One line, with no control characters.'); }
		if (TEXT_RULES.Direction.test(tmpText)) { return fRefuse('No text-direction characters.'); }
	}
	if (tmpRules.Pattern)
	{
		let tmpPattern = (tmpRules.Pattern instanceof RegExp) ? tmpRules.Pattern : new RegExp(String(tmpRules.Pattern));
		if (!tmpPattern.test(tmpText)) { return fRefuse(tmpRules.PatternMessage || 'Not in the form this key takes.'); }
	}
	return { Ok: true, Value: tmpText, Message: null, Missing: false, Empty: false };
}

/**
 * The Keys engine: check an object's own top-level keys against Manyfest-shaped descriptors and answer a normalized
 * copy holding the listed keys only. Any key not listed is refused with its path.
 *
 * A descriptor is { DataType: 'String'|'Integer'|'Boolean'|'Array', Required, MinLength, MaxLength, Multiline,
 * Pattern, PatternMessage, Minimum, Maximum, Const }. Lengths count characters for a String and entries for an Array.
 * An Array's entries are copied as JSON; their own shape is the caller's to check.
 *
 * pOptions: { Refusals: { <key>: <sentence> }, UnknownMessage(pKey), RequiredMessage(pKey), Skip: { <key>: true } }.
 *
 * @param {object} pObject
 * @param {object} pKeys
 * @param {string} pPath - the object's path; keys are reported as <pPath>.<Key>
 * @param {function} fError
 * @param {object} [pOptions]
 * @returns {object} the normalized copy
 */
function checkKeys(pObject, pKeys, pPath, fError, pOptions)
{
	let tmpOptions = pOptions || {};
	let tmpKeys = pKeys || {};
	let tmpSkip = tmpOptions.Skip || {};
	let tmpRefusals = tmpOptions.Refusals || {};
	let fPath = (pKey) => (pPath ? (pPath + '.') : '') + pKey;
	let tmpOut = {};
	if (!isPlainObject(pObject)) { return tmpOut; }

	Object.keys(pObject).forEach((pKey) =>
	{
		if (_has(tmpKeys, pKey) || _has(tmpSkip, pKey)) { return; }
		let tmpMessage = _has(tmpRefusals, pKey) ? tmpRefusals[pKey]
			: ((typeof tmpOptions.UnknownMessage === 'function') ? tmpOptions.UnknownMessage(pKey) : ('Unknown key ' + pKey + '.'));
		fError(fPath(pKey), tmpMessage);
	});

	Object.keys(tmpKeys).forEach((pKey) =>
	{
		let tmpDescriptor = tmpKeys[pKey] || {};
		let tmpValue = pObject[pKey];
		let tmpPath = fPath(pKey);
		let tmpRequiredMessage = (typeof tmpOptions.RequiredMessage === 'function') ? tmpOptions.RequiredMessage(pKey) : 'Required.';
		if (tmpValue === undefined)
		{
			if (tmpDescriptor.Required) { fError(tmpPath, tmpRequiredMessage); }
			return;
		}
		let tmpType = tmpDescriptor.DataType || 'String';
		if (_has(tmpDescriptor, 'Const') && (tmpValue !== tmpDescriptor.Const))
		{
			fError(tmpPath, 'Is ' + JSON.stringify(tmpDescriptor.Const) + (tmpDescriptor.Required ? '.' : ', or left out.'));
			return;
		}
		if (tmpType === 'Integer')
		{
			if ((typeof tmpValue !== 'number') || !Number.isInteger(tmpValue)) { fError(tmpPath, 'Must be a whole number.'); return; }
			if ((typeof tmpDescriptor.Minimum === 'number') && (tmpValue < tmpDescriptor.Minimum)) { fError(tmpPath, 'Must be at least ' + tmpDescriptor.Minimum + '.'); return; }
			if ((typeof tmpDescriptor.Maximum === 'number') && (tmpValue > tmpDescriptor.Maximum)) { fError(tmpPath, 'Must be at most ' + tmpDescriptor.Maximum + '.'); return; }
			tmpOut[pKey] = tmpValue;
			return;
		}
		if (tmpType === 'Boolean')
		{
			if (typeof tmpValue !== 'boolean') { fError(tmpPath, 'Must be true or false.'); return; }
			tmpOut[pKey] = tmpValue;
			return;
		}
		if (tmpType === 'Array')
		{
			if (!Array.isArray(tmpValue)) { fError(tmpPath, 'Must be a list.'); return; }
			if ((typeof tmpDescriptor.MinLength === 'number') && (tmpValue.length < tmpDescriptor.MinLength))
			{
				fError(tmpPath, (tmpDescriptor.Required && !tmpValue.length) ? tmpRequiredMessage : ('At least ' + tmpDescriptor.MinLength + ' entries.'));
				return;
			}
			if ((typeof tmpDescriptor.MaxLength === 'number') && (tmpValue.length > tmpDescriptor.MaxLength)) { fError(tmpPath, 'At most ' + tmpDescriptor.MaxLength + ' entries.'); return; }
			try { tmpOut[pKey] = JSON.parse(JSON.stringify(tmpValue)); }
			catch (pError) { fError(tmpPath, 'Must be plain values.'); }
			return;
		}
		let tmpResult = checkText(tmpValue, tmpDescriptor);
		if (!tmpResult.Ok)
		{
			fError(tmpPath, (tmpResult.Empty && tmpDescriptor.Required) ? tmpRequiredMessage : tmpResult.Message);
			return;
		}
		tmpOut[pKey] = tmpResult.Value;
	});
	return tmpOut;
}

function _isType(pType)
{
	return isPlainObject(pType) && (typeof pType.Type === 'string') && PATTERNS.TypeName.test(pType.Type);
}

function _isSet(pSet)
{
	return isPlainObject(pSet) && Array.isArray(pSet.Types);
}

/**
 * Read whatever the host passed as Registry into { Types: { <Type>: { Type, Set } }, Order: [ <Type> ] }. Host types
 * come first in Order, the built-in types after them, so a refusal lists the host's types first. Types is a map with no
 * prototype, so a Type named after an Object member (constructor, toString, __proto__) finds nothing.
 *
 * A provider (anything with listPanelSets) is the whole registry: the built-in types are the ones it lists, so a
 * provider made with DisableBuiltins true validates no Note panel. Any other Registry gets the built-in types added
 * unless pDisableBuiltins is true.
 */
function _resolveRegistry(pRegistry, pDisableBuiltins)
{
	let tmpSets = [];
	let tmpFromProvider = !!(pRegistry && (typeof pRegistry.listPanelSets === 'function'));
	if (tmpFromProvider)
	{
		// The provider's built-in set, Core, goes last, as the built-in types do for any other Registry.
		tmpSets = (pRegistry.listPanelSets() || []).slice();
		tmpSets.sort((pLeft, pRight) => ((pLeft && pLeft.Name === 'Core') ? 1 : 0) - ((pRight && pRight.Name === 'Core') ? 1 : 0));
	}
	else if (Array.isArray(pRegistry))
	{
		pRegistry.forEach((pEntry) =>
		{
			if (_isSet(pEntry)) { tmpSets.push(pEntry); }
			else if (_isType(pEntry)) { tmpSets.push({ Name: pEntry.Type, Types: [ pEntry ] }); }
		});
	}
	else if (_isSet(pRegistry))
	{
		tmpSets = [ pRegistry ];
	}
	else if (isPlainObject(pRegistry))
	{
		let tmpTypes = [];
		Object.keys(pRegistry).forEach((pName) =>
		{
			let tmpType = pRegistry[pName];
			if (isPlainObject(tmpType) && !tmpType.Type) { tmpType = Object.assign({ Type: pName }, tmpType); }
			if (_isType(tmpType)) { tmpTypes.push(tmpType); }
		});
		tmpSets = tmpTypes.map((pType) => ({ Name: pType.Type, Types: [ pType ] }));
	}

	let tmpOut = { Types: Object.create(null), Order: [] };
	let tmpBuiltin = Object.create(null);
	if (!pDisableBuiltins && !tmpFromProvider) { tmpBuiltin[NOTE_TYPE.Type] = { Type: NOTE_TYPE, Set: { Name: 'Core', Types: [ NOTE_TYPE ] } }; }
	tmpSets.forEach((pSet) =>
	{
		(pSet.Types || []).forEach((pType) =>
		{
			if (!_isType(pType) || tmpOut.Types[pType.Type]) { return; }
			tmpOut.Types[pType.Type] = { Type: pType, Set: pSet };
			if (!tmpBuiltin[pType.Type]) { tmpOut.Order.push(pType.Type); }
		});
	});
	Object.keys(tmpBuiltin).forEach((pName) =>
	{
		if (!tmpOut.Types[pName]) { tmpOut.Types[pName] = tmpBuiltin[pName]; }
		tmpOut.Order.push(pName);
	});
	return tmpOut;
}

function _listWords(pWords)
{
	if (pWords.length < 2) { return pWords.join(''); }
	return pWords.slice(0, -1).join(', ') + ' or ' + pWords[pWords.length - 1];
}

function _article(pWord)
{
	return /^[AEIOU]/.test(pWord) ? 'An' : 'A';
}

function _validateNav(pNav, pOptions, fError)
{
	if (!isPlainObject(pNav)) { fError('Nav', 'Nav is an object: { Group, Name, Icon, Order }.'); return undefined; }
	let tmpOut = {};
	Object.keys(pNav).forEach((pKey) =>
	{
		if (!_has(_NAV_KEYS, pKey)) { fError('Nav.' + pKey, 'Unknown key ' + pKey + '.'); }
	});
	if ((typeof pNav.Group !== 'string') || !PATTERNS.NavGroup.test(pNav.Group))
	{
		fError('Nav.Group', 'A nav Group is 1 to 32 of a-z, 0-9 and hyphen, starting with a letter or digit.');
	}
	else if (Array.isArray(pOptions.NavGroups) && (pOptions.NavGroups.indexOf(pNav.Group) < 0))
	{
		fError('Nav.Group', 'The nav Group is one of ' + _listWords(pOptions.NavGroups.map(String)) + '.');
	}
	else { tmpOut.Group = pNav.Group; }
	let tmpName = checkText(pNav.Name, { MaxLength: LIMITS.NavNameMax }, 'Nav.Name', fError);
	if (tmpName.Ok && (tmpName.Value !== undefined)) { tmpOut.Name = tmpName.Value; }
	if (_has(pNav, 'Icon'))
	{
		if ((typeof pNav.Icon !== 'string') || !PATTERNS.NavIcon.test(pNav.Icon)) { fError('Nav.Icon', 'A nav Icon is an icon name, such as Robot.'); }
		else { tmpOut.Icon = pNav.Icon; }
	}
	if (_has(pNav, 'Order'))
	{
		if ((typeof pNav.Order !== 'number') || !Number.isInteger(pNav.Order) || (pNav.Order < 0) || (pNav.Order > LIMITS.NavOrderMax))
		{
			fError('Nav.Order', 'A nav Order is a whole number from 0 to ' + LIMITS.NavOrderMax + '.');
		}
		else { tmpOut.Order = pNav.Order; }
	}
	return tmpOut;
}

/**
 * Validate a surface manifest against the envelope rules and the registered panel types and sets.
 *
 * @param {object} pManifest
 * @param {object} [pOptions] - see the header
 * @returns {{ Ok: boolean, Errors: Array<{ Path: string, Message: string }>, Manifest: (object|null) }}
 */
function validate(pManifest, pOptions)
{
	let tmpOptions = pOptions || {};
	let tmpErrors = [];
	let fError = (pPath, pMessage) => { tmpErrors.push({ Path: String(pPath), Message: String(pMessage) }); };
	let fDone = (pOut) => ({ Ok: tmpErrors.length === 0, Errors: tmpErrors, Manifest: (tmpErrors.length || !pOut) ? null : pOut });
	let tmpMaxPanels = (typeof tmpOptions.MaxPanels === 'number') ? tmpOptions.MaxPanels : LIMITS.PanelsMax;
	let tmpMaxBytes = (typeof tmpOptions.MaxBytes === 'number') ? tmpOptions.MaxBytes : LIMITS.ManifestBytes;
	let tmpRefusals = tmpOptions.Refusals || {};
	let tmpTypeRefusals = tmpOptions.TypeRefusals || {};

	if (!isPlainObject(pManifest))
	{
		fError('', 'The manifest is an object.');
		return fDone(null);
	}
	let tmpJSON;
	try { tmpJSON = JSON.stringify(pManifest); }
	catch (pError) { fError('', 'The manifest does not serialize as JSON.'); return fDone(null); }
	let tmpBytes = byteLength(tmpJSON);
	if (tmpBytes > tmpMaxBytes)
	{
		fError('', 'The manifest is ' + tmpBytes + ' bytes as JSON; the most is ' + tmpMaxBytes + '.');
		return fDone(null);
	}

	let tmpRegistry = _resolveRegistry(tmpOptions.Registry, tmpOptions.DisableBuiltins);
	let fHelpers = (pExtra) => Object.assign({ checkText: checkText, checkKeys: checkKeys, escape: escape, Manifest: pManifest }, pExtra || {});

	Object.keys(pManifest).forEach((pKey) =>
	{
		if (_has(_ENVELOPE_KEYS, pKey) && ((pKey !== 'Nav') || tmpOptions.AllowNav)) { return; }
		fError(pKey, _has(tmpRefusals, pKey) ? tmpRefusals[pKey] : ('Unknown key ' + pKey + '.'));
	});

	let tmpOut = {};
	let tmpName = checkText(pManifest.Name, { Required: true, MaxLength: LIMITS.NameMax }, 'Name', fError);
	tmpOut.Name = tmpName.Value;
	tmpOut.Panels = [];

	let tmpPanels = pManifest.Panels;
	if (!Array.isArray(tmpPanels) || !tmpPanels.length)
	{
		fError('Panels', 'At least one panel is required.');
		tmpPanels = [];
	}
	else if (tmpPanels.length > tmpMaxPanels)
	{
		fError('Panels', 'At most ' + tmpMaxPanels + ' panels.');
		tmpPanels = [];
	}

	let tmpSetsOnPage = [];
	tmpPanels.forEach((pPanel, pIndex) =>
	{
		let tmpPath = 'Panels[' + pIndex + ']';
		if (!isPlainObject(pPanel)) { fError(tmpPath, 'A panel is an object.'); return; }
		let tmpTypeName = pPanel.Type;
		if ((typeof tmpTypeName === 'string') && _has(tmpTypeRefusals, tmpTypeName))
		{
			fError(tmpPath + '.Type', tmpTypeRefusals[tmpTypeName]);
			return;
		}
		let tmpEntry = (typeof tmpTypeName === 'string') ? tmpRegistry.Types[tmpTypeName] : null;
		if (!tmpEntry)
		{
			fError(tmpPath + '.Type', tmpRegistry.Order.length ? ('Type is ' + _listWords(tmpRegistry.Order) + '.') : 'No panel type is registered.');
			return;
		}
		let tmpType = tmpEntry.Type;
		if (tmpSetsOnPage.indexOf(tmpEntry.Set) < 0) { tmpSetsOnPage.push(tmpEntry.Set); }

		let tmpNoun = _article(tmpType.Type) + ' ' + tmpType.Type + ' panel';
		let tmpPanel = { Type: tmpType.Type };
		let tmpTitle = checkText(pPanel.Title, { MaxLength: LIMITS.TitleMax }, tmpPath + '.Title', fError);
		if (tmpTitle.Ok && (tmpTitle.Value !== undefined)) { tmpPanel.Title = tmpTitle.Value; }
		let tmpOwn = checkKeys(pPanel, tmpType.Keys || {}, tmpPath, fError,
			{
				Skip: _PANEL_BASE_KEYS,
				Refusals: tmpType.Refusals || {},
				UnknownMessage: (pKey) => tmpNoun + ' takes no ' + pKey + '.',
				RequiredMessage: (pKey) => tmpNoun + ' needs its ' + pKey + '.'
			});
		Object.assign(tmpPanel, tmpOwn);
		if (typeof tmpType.validatePanel === 'function')
		{
			let tmpNested;
			try { tmpNested = tmpType.validatePanel(pPanel, tmpPath, fError, fHelpers({ Panel: tmpPanel, Index: pIndex })); }
			catch (pError) { fError(tmpPath, 'This panel could not be checked.'); }
			if (isPlainObject(tmpNested))
			{
				Object.keys(tmpNested).forEach((pKey) =>
				{
					if (_has(tmpType.Keys || {}, pKey)) { tmpPanel[pKey] = tmpNested[pKey]; }
				});
			}
		}
		tmpOut.Panels.push(tmpPanel);
	});

	if (_has(pManifest, 'Nav') && tmpOptions.AllowNav)
	{
		let tmpNav = _validateNav(pManifest.Nav, tmpOptions, fError);
		if (tmpNav) { tmpOut.Nav = tmpNav; }
	}

	tmpSetsOnPage.forEach((pSet) =>
	{
		if (typeof pSet.validateSurface !== 'function') { return; }
		try { pSet.validateSurface(pManifest, fError, fHelpers({ Normalized: tmpOut })); }
		catch (pError) { fError('', 'This surface could not be checked.'); }
	});

	return fDone(tmpOut);
}

module.exports =
{
	LIMITS: LIMITS,
	TEXT_RULES: TEXT_RULES,
	PATTERNS: PATTERNS,
	NOTE_TYPE: NOTE_TYPE,
	validate: validate,
	checkText: checkText,
	checkKeys: checkKeys,
	escape: escape,
	byteLength: byteLength,
	isPlainObject: isPlainObject
};
