'use strict';

/**
 * pict-section-surface: a manifest drawn as a phone-ready page of typed panels at a deep-linkable route.
 *
 * The provider is the main export (the registry of panel types and panel sets, and the CSS); the view, the pure
 * model, the route grammar, the nav helper, the data seam and the built-in types hang off it:
 *
 *   const libSurface = require('pict-section-surface');
 *   pict.addView('Ops-Page', Object.assign({}, libSurface.PictViewSurface.default_configuration,
 *       { DefaultDestinationAddress: '#Main', Prefixes: [ '/page' ] }), libSurface.PictViewSurface);
 *   pict.providers['Pict-Section-Surface'].registerPanelType(tmpMyType);
 *   pict.views['Ops-Page'].addRoutes(pict.providers['Pict-Router']);
 *
 * The view adds the provider as 'Pict-Section-Surface' when the host has not, so the provider is there right after
 * addView. A host that wants to configure it adds it first:
 *
 *   pict.addProvider('Pict-Section-Surface', libSurface.default_configuration, libSurface);
 */

const PictProviderSurface = require('./providers/Pict-Provider-Surface.js');
const PictViewSurface = require('./views/PictView-Surface.js');
const libModel = require('./SurfaceModel.js');
const libRoutes = require('./SurfaceRoutes.js');
const libNav = require('./SurfaceNav.js');
const libData = require('./providers/SurfaceProvider-Base.js');
const libNote = require('./types/SurfaceType-Note.js');

module.exports = PictProviderSurface;

module.exports.default_configuration = PictProviderSurface.default_configuration;

module.exports.PictProviderSurface = PictProviderSurface;
module.exports.PictViewSurface = PictViewSurface;

module.exports.Model = libModel;
module.exports.Routes = libRoutes;
module.exports.Nav = libNav;
module.exports.SurfaceDataProvider = libData.SurfaceDataProvider;
module.exports.InMemorySurfaceProvider = libData.InMemorySurfaceProvider;
module.exports.Types = { Note: libNote };
