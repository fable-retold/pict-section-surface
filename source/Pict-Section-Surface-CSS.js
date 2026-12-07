'use strict';

/**
 * The CSS of pict-section-surface, registered once by the provider as 'Pict-Section-Surface'. Every color, spacing,
 * radius, layer and type value is a pict-section-theme token with a fallback, and the color fallbacks are
 * pict-section-theme's own neutral default (pict-default, light), so a host with no theme gets a plain page. Three custom
 * properties carry what a host may want to set: --psurf-max-width (860px), --psurf-bar-background (the panel color)
 * and --psurf-scroll-margin (0), the room left around an entry scrolled into view, for a host with fixed chrome above or
 * below its scroller. Hosts restyle by descendant selector under their RootClass. Icons are sized by font-size on
 * their .psurf-icon wrapper; pict core draws an icon's svg at 1em.
 *
 * Below the narrow width (600px by default) the page takes its phone layout, whose sizes are fixed rather than themed:
 * a 16px gutter, 44px targets (48px in the bar), 16px inputs so iOS does not zoom, and the sticky bar as the root's
 * last child. The bar sticks inside the host's scroller, so no ancestor between the root and the scroller may hide
 * overflow; StickyFallback switches it to position: fixed.
 *
 * @param {number} [pNarrowBelowPX] - default 600
 * @returns {string}
 */
function buildSurfaceCSS(pNarrowBelowPX)
{
	let tmpNarrow = ((typeof pNarrowBelowPX === 'number') && (pNarrowBelowPX > 1)) ? Math.floor(pNarrowBelowPX) : 600;
	let tmpMax = tmpNarrow - 1;
	return /*css*/`
.psurf { display: flex; flex-direction: column; gap: var(--theme-spacing-lg, 16px); width: 100%; box-sizing: border-box; min-width: 0;
	color: var(--theme-color-text-primary, #1a1a1a); font-size: var(--theme-typography-size-sm, 14px); line-height: var(--theme-typography-lineheight-normal, 1.45); }
.psurf.psurf-page { max-width: var(--psurf-max-width, 860px); margin: 0 auto; padding: var(--theme-spacing-xl, 24px); }
.psurf *, .psurf *::before, .psurf *::after { box-sizing: border-box; }

.psurf-head { display: flex; align-items: flex-start; gap: var(--theme-spacing-md, 12px); }
.psurf-head-text { flex: 1 1 auto; min-width: 0; }
.psurf-name { margin: 0; font-size: var(--theme-typography-size-xl, 22px); font-weight: var(--theme-typography-weight-medium, 600);
	line-height: var(--theme-typography-lineheight-tight, 1.25); color: var(--theme-color-text-primary, #1a1a1a); overflow-wrap: anywhere; }
.psurf-where { display: flex; flex-wrap: wrap; gap: 2px var(--theme-spacing-md, 14px); margin-top: var(--theme-spacing-xs, 4px);
	font-size: var(--theme-typography-size-sm, 13px); color: var(--theme-color-text-secondary, #454545); }
.psurf-where b { font-weight: var(--theme-typography-weight-medium, 600); color: var(--theme-color-text-primary, #1a1a1a); }
.psurf-icon { display: inline-flex; flex: 0 0 auto; }

.psurf-btn { display: inline-flex; align-items: center; justify-content: center; gap: var(--theme-spacing-sm, 7px); min-height: 36px;
	padding: var(--theme-spacing-sm, 7px) var(--theme-spacing-lg, 16px); font: inherit; font-size: var(--theme-typography-size-sm, 14px);
	font-weight: var(--theme-typography-weight-medium, 600); line-height: var(--theme-typography-lineheight-tight, 1.2); text-decoration: none; cursor: pointer;
	border: 1px solid var(--theme-color-border-default, #d6d6d6); border-radius: var(--theme-radius-sm, 3px);
	background: var(--theme-color-background-panel, #ffffff); color: var(--theme-color-text-primary, #1a1a1a); }
.psurf-btn:hover { border-color: var(--theme-color-brand-primary, #3357c7); }
.psurf-btn.psurf-btn-primary { background: var(--theme-color-brand-primary, #3357c7); border-color: var(--theme-color-brand-primary, #3357c7);
	color: var(--theme-color-text-onbrand, #ffffff); }
.psurf-btn.psurf-btn-primary:hover { background: var(--theme-color-brand-primaryhover, #2848b3); border-color: var(--theme-color-brand-primaryhover, #2848b3); }
.psurf-btn:disabled, .psurf-btn.psurf-btn-held { opacity: 0.55; cursor: default; }
.psurf-btn:disabled:hover { border-color: var(--theme-color-border-default, #d6d6d6); }
.psurf-btn.psurf-btn-primary:disabled:hover { background: var(--theme-color-brand-primary, #3357c7); border-color: var(--theme-color-brand-primary, #3357c7); }
.psurf-btn .psurf-icon { font-size: 15px; }
.psurf-btn:focus-visible, .psurf-link:focus-visible, .psurf-statusline a:focus-visible
{
	outline: 2px solid var(--theme-color-focus-outline, #3357c7); outline-offset: 1px;
}
.psurf-link { display: inline-flex; align-items: center; gap: var(--theme-spacing-xs, 6px); color: var(--theme-color-brand-primary, #3357c7); text-decoration: none;
	font-size: var(--theme-typography-size-sm, 13px); font-weight: var(--theme-typography-weight-medium, 600); }
.psurf-link:hover { text-decoration: underline; }

.psurf-status { display: flex; flex-direction: column; gap: var(--theme-spacing-xs, 4px); margin-top: calc(-1 * var(--theme-spacing-xs, 4px));
	padding: var(--theme-spacing-sm, 9px) var(--theme-spacing-md, 12px); border-radius: var(--theme-radius-lg, 10px);
	border: 1px solid var(--theme-color-border-light, #e9e9e9); background: var(--theme-color-background-panel, #ffffff); }
.psurf-statusline { display: flex; align-items: baseline; gap: var(--theme-spacing-sm, 8px); font-size: var(--theme-typography-size-sm, 13px);
	line-height: var(--theme-typography-lineheight-normal, 1.45); color: var(--theme-color-text-secondary, #454545); }
.psurf-statusline > a, .psurf-statusline > span:last-child { min-width: 0; overflow-wrap: anywhere; }
.psurf-statusline a { color: var(--theme-color-brand-primary, #3357c7); text-decoration: none; font-weight: var(--theme-typography-weight-medium, 600); }
.psurf-statusline a:hover { text-decoration: underline; }
.psurf-statusline .psurf-status-detail { font-weight: var(--theme-typography-weight-regular, 400); color: var(--theme-color-text-secondary, #454545); }
.psurf-statusline .psurf-icon { color: var(--theme-color-status-warning, #a86b00); transform: translateY(2px); }
.psurf-tone-warn { color: var(--theme-color-status-warning, #a86b00); }
.psurf-dot { flex: 0 0 auto; width: 8px; height: 8px; border-radius: var(--theme-radius-pill, 999px); background: var(--theme-color-text-muted, #6b6b6b);
	transform: translateY(-1px); }
.psurf-dot.psurf-dot-info { background: var(--theme-color-status-info, #1f6fb5); }
.psurf-dot.psurf-dot-ok { background: var(--theme-color-status-success, #2e7a3a); }
.psurf-dot.psurf-dot-error { background: var(--theme-color-status-error, #b62828); }

.psurf-stale { display: flex; gap: var(--theme-spacing-sm, 8px); align-items: baseline; padding: var(--theme-spacing-sm, 8px) var(--theme-spacing-md, 12px);
	font-size: var(--theme-typography-size-sm, 13px); border-radius: var(--theme-radius-lg, 10px);
	color: var(--theme-color-status-warning, #a86b00); border: 1px solid var(--theme-color-status-warning, #a86b00); }
.psurf-stale .psurf-icon { transform: translateY(2px); }

.psurf-panel { min-width: 0; padding: var(--theme-spacing-md, 14px) var(--theme-spacing-lg, 16px); border: 1px solid var(--theme-color-border-light, #e9e9e9);
	border-radius: var(--theme-radius-xl, 12px); background: var(--theme-color-background-panel, #ffffff); }
.psurf-panel-title { margin: 0 0 var(--theme-spacing-md, 12px); font-size: var(--theme-typography-size-xs, 12px); font-weight: var(--theme-typography-weight-medium, 600);
	text-transform: uppercase; letter-spacing: 0.04em; color: var(--theme-color-text-secondary, #454545); }
.psurf-body { min-width: 0; }
.psurf-state { font-size: var(--theme-typography-size-sm, 14px); }
.psurf-state-text { margin: 0 0 var(--theme-spacing-md, 10px); }
.psurf-state-text:last-child { margin-bottom: 0; }
.psurf-state .psurf-btn { margin-right: var(--theme-spacing-md, 10px); }
.psurf-unknown { margin: 0; font-size: var(--theme-typography-size-sm, 13px); color: var(--theme-color-text-muted, #6b6b6b); }
.psurf [data-surface-entry] { scroll-margin: var(--psurf-scroll-margin, 0px); }

.psurf-md { min-width: 0; font-size: var(--theme-typography-size-sm, 14px); line-height: var(--theme-typography-lineheight-normal, 1.55); overflow-wrap: anywhere; }
.psurf-md code { -webkit-user-select: all; user-select: all; }
.psurf-md pre code { -webkit-user-select: text; user-select: text; }
.psurf-md pre { position: relative; }
.psurf-md pre, .psurf-md table { display: block; max-width: 100%; overflow-x: auto; }
.psurf-plain { white-space: pre-wrap; overflow-wrap: anywhere; }
.psurf-btn.psurf-copy { position: absolute; top: 6px; right: 6px; min-height: 30px; padding: 3px var(--theme-spacing-md, 10px);
	font-size: var(--theme-typography-size-xs, 12px); font-family: var(--theme-typography-family-sans, system-ui, sans-serif); white-space: nowrap; }

.psurf-bar { display: none; }

@media (max-width: ${tmpMax}px)
{
	.psurf.psurf-page { padding: 12px 16px 0; }
	.psurf-panel { padding: 12px; }
	.psurf-name { font-size: var(--theme-typography-size-lg, 20px); }
	.psurf-status.psurf-status-top { display: none; }
	.psurf .psurf-btn, .psurf .psurf-link, .psurf .psurf-btn.psurf-copy { min-height: 44px; }
	.psurf .psurf-link { padding: 0 2px; }
	.psurf input, .psurf textarea, .psurf select { font-size: 16px; }
	.psurf-bar { display: flex; flex-direction: column; gap: var(--theme-spacing-sm, 8px); position: sticky; bottom: 0; z-index: var(--theme-zindex-sticky, 5); margin: 0 -16px;
		padding: 10px 16px max(10px, env(safe-area-inset-bottom)); border-top: 1px solid var(--theme-color-border-default, #d6d6d6);
		background: var(--psurf-bar-background, var(--theme-color-background-panel, #ffffff)); }
	.psurf-bar-status { display: flex; flex-direction: column; }
	.psurf-bar-status .psurf-statusline { line-height: var(--theme-typography-lineheight-tight, 1.35); align-items: center; }
	.psurf-bar-status .psurf-statusline a { display: block; min-height: 44px; padding: 13px 0; }
	.psurf-bar-do { display: flex; gap: var(--theme-spacing-md, 10px); }
	.psurf-bar .psurf-btn { flex: 1 1 0; min-height: 48px; font-size: 16px; }
	.psurf-bar .psurf-btn.psurf-btn-primary { flex-grow: 2; }
	.psurf.psurf-sticky-fixed { padding-bottom: var(--psurf-bar-space, 140px); }
	.psurf.psurf-sticky-fixed .psurf-bar { position: fixed; left: 0; right: 0; margin: 0; }
}
`;
}

module.exports = buildSurfaceCSS;
module.exports.CSS = buildSurfaceCSS(600);
