/* deck-reflow.js — turns a 16:9 slide deck into a readable scrolling page on phones.
 *
 * Why: most decks on akmal.app draw every slide on a fixed stage (1280–1920 px wide) and scale the
 * whole stage to fit the window. On a 390 px phone that scale is ~0.2, so 28 px body text becomes
 * ~6 px. This script, on narrow screens only, releases the stage and stacks the slides down the page:
 *   - every slide visible, one after another, with steps/fragments revealed
 *   - type re-scaled so body text lands near 16 px and headings stay proportionate
 *   - multi-column grids become one column, rows wrap, nothing wider than the screen
 *   - deck chrome (progress bars, nav buttons, counters) hidden; scrolling replaces it
 * A small toggle (bottom-left) switches back to the normal slide view, e.g. to present from a phone.
 * Desktop and tablets are untouched. Nothing runs if the page has no slide stage.
 *
 * Added by scripts/inject-deck-reflow.mjs at build time to the decks listed in
 * scripts/deck-reflow.json, so re-uploaded decks keep it without editing the HTML.
 * Optional per-deck hints (set in that JSON, passed as data-* on the script tag):
 *   data-slides="css selector"   which elements are slides (default: auto-detect)
 *   data-css="extra css"         deck-specific fixes, applied only in scroll view
 */
(function () {
  'use strict';
  var me = document.currentScript;
  var BREAK = 760;                       // px; at or below this width the deck scrolls
  var KEY = 'deckReflow:' + location.pathname;
  var mq = window.matchMedia('(max-width: ' + BREAK + 'px)');
  var state = null;                      // saved originals while in scroll view

  function store(k, v) { try { v == null ? sessionStorage.removeItem(k) : sessionStorage.setItem(k, v); } catch (e) {} }
  function load(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }

  // ---------- find the deck ----------
  function topLevel(list) {
    return list.filter(function (el) { return !list.some(function (o) { return o !== el && o.contains(el); }); });
  }
  function findSlides() {
    var sel = me && me.dataset.slides;
    var cands = sel ? [sel] : ['deck-stage > *', 'section.slide', '.deck-slide', '.slide', '#stage > section', 'main > section', 'body > section'];
    for (var i = 0; i < cands.length; i++) {
      var list = topLevel(Array.prototype.slice.call(document.querySelectorAll(cands[i])));
      if (list.length >= 3) return list;
    }
    return [];
  }
  function commonParent(list) {
    var p = list[0].parentElement;
    while (p && !list.every(function (el) { return p.contains(el); })) p = p.parentElement;
    return p || document.body;
  }

  // ---------- styles ----------
  var CSS = [
    'html.dr-scroll,html.dr-scroll body{overflow-x:hidden!important;overflow-y:auto!important;height:auto!important;min-height:0!important;position:static!important;touch-action:auto!important;overscroll-behavior:auto!important}',
    'html.dr-scroll [data-dr-stage],html.dr-scroll [data-dr-wrap]{position:relative!important;inset:auto!important;left:auto!important;top:auto!important;right:auto!important;bottom:auto!important;transform:none!important;translate:none!important;scale:none!important;rotate:none!important;width:auto!important;height:auto!important;min-height:0!important;max-height:none!important;margin:0!important;overflow:visible!important;display:block!important;zoom:1!important}',
    'html.dr-scroll [data-dr-slide]{position:relative!important;inset:auto!important;left:auto!important;top:auto!important;right:auto!important;bottom:auto!important;width:auto!important;height:auto!important;min-height:0!important;max-height:none!important;opacity:1!important;visibility:visible!important;transform:none!important;translate:none!important;scale:none!important;rotate:none!important;filter:none!important;display:flex!important;flex-direction:column!important;justify-content:flex-start!important;align-items:stretch!important;padding:40px 20px 44px!important;margin:0!important;overflow:hidden!important;animation:none!important;transition:none!important;pointer-events:auto!important;border-radius:0!important;box-sizing:border-box!important;box-shadow:none!important;clip-path:none!important}',
    'html.dr-scroll [data-dr-slide]+[data-dr-slide]{border-top:1px solid rgba(128,128,128,.28)!important}',
    'html.dr-scroll [data-dr-slide] *{min-width:0!important;max-width:100%!important;box-sizing:border-box}',
    'html.dr-scroll [data-dr-slide] img,html.dr-scroll [data-dr-slide] video,html.dr-scroll [data-dr-slide] canvas{height:auto!important}',
    'html.dr-scroll [data-dr-slide] iframe{width:100%!important;height:auto!important;aspect-ratio:16/10}',
    'html.dr-scroll [data-dr-slide] pre,html.dr-scroll [data-dr-slide] code{white-space:pre-wrap!important;overflow-wrap:anywhere!important}',
    'html.dr-scroll [data-dr-slide] table{display:block!important;overflow-x:auto!important;width:100%!important}',
    'html.dr-scroll [data-dr-slide] :is(h1,h2,h3,h4,p,li,td,th,span,a,div,b,strong,em,blockquote,figcaption,label){overflow-wrap:break-word!important;hyphens:auto}',
    'html.dr-scroll [data-dr-chrome]{display:none!important}',
    'html.dr-scroll [data-dr-abs]{position:relative!important;inset:auto!important;left:auto!important;top:auto!important;right:auto!important;bottom:auto!important;transform:none!important;translate:none!important;scale:none!important;rotate:none!important;width:auto!important;height:auto!important;margin:12px 0 0!important}',
    'html.dr-scroll [data-dr-bg]{position:absolute!important;inset:0!important;width:100%!important;height:100%!important;max-width:none!important;transform:none!important;translate:none!important;scale:none!important;rotate:none!important;margin:0!important}',
    'html.dr-scroll [data-dr-1col]{grid-template-columns:minmax(0,1fr)!important;grid-template-rows:none!important;grid-auto-rows:auto!important;grid-template-areas:none!important}',
    'html.dr-scroll [data-dr-1col]>*{grid-column:auto!important;grid-row:auto!important;grid-area:auto!important}',
    'html.dr-scroll [data-dr-wraprow]{flex-wrap:wrap!important}',
    'html.dr-scroll [data-dr-deco]{display:none!important}',
    'html.dr-scroll [data-dr-full]{flex:1 1 100%!important;width:100%!important}',
    'html.dr-scroll [data-dr-shown]{opacity:1!important;visibility:visible!important;transform:none!important;translate:none!important;scale:none!important;rotate:none!important;filter:none!important;clip-path:none!important}',
    '#dr-toggle{position:fixed;left:12px;bottom:12px;z-index:2147483000;font:600 13px/1 system-ui,-apple-system,"Segoe UI",sans-serif;letter-spacing:.01em;color:#fff;background:rgba(20,22,30,.82);border:1px solid rgba(255,255,255,.22);border-radius:999px;padding:11px 15px;min-height:44px;-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);box-shadow:0 6px 18px rgba(0,0,0,.25);cursor:pointer}',
    '#dr-toggle:focus-visible{outline:2px solid #7cc4ff;outline-offset:2px}',
    'html:not(.dr-narrow) #dr-toggle{display:none}'
  ].join('\n');

  function addStyle(id, text) {
    if (document.getElementById(id)) return;
    var s = document.createElement('style'); s.id = id; s.textContent = text; document.head.appendChild(s);
  }

  // ---------- measuring ----------
  function px(v) { var n = parseFloat(v); return isNaN(n) ? 0 : n; }
  function designWidth(stage) {
    // The stage's layout width before transform, e.g. 1280/1600/1920. Fall back to the widest slide.
    var w = stage.offsetWidth;
    if (w < 900) state.slides.forEach(function (s) { w = Math.max(w, s.offsetWidth); });
    return Math.max(960, Math.min(2400, w || 1280));
  }
  function hasOwnText(el) {
    for (var n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 3 && n.nodeValue.trim()) return true;
    return false;
  }

  // ---------- enter / leave scroll view ----------
  function enter() {
    if (state) return;
    var slides = findSlides();
    if (!slides.length) return;
    var stage = commonParent(slides);
    state = { slides: slides, stage: stage, inline: [], scrollY: 0 };
    // Hidden slides often have no layout at all (display:none). Give every slide the deck's own
    // "active" marker for a moment so all of them can be measured as they look when presented.
    var STATE_CLS = ['active', 'current', 'present', 'is-active', 'is-current', 'on', 'show', 'shown', 'visible', 'is-visible',
      'anim-on', 'animate', 'animated', 'in', 'entered', 'revealed', 'built', 'play', 'playing', 'done'];
    var STATE_ATTR = ['data-deck-active', 'data-active', 'data-current', 'data-visible'];
    var shown = slides.filter(function (s) { var c = getComputedStyle(s); return c.display !== 'none' && c.visibility !== 'hidden' && px(c.opacity) > 0.5; })[0];
    var activeCls = shown ? STATE_CLS.filter(function (c) { return shown.classList.contains(c); }) : [];
    var activeAttr = shown ? STATE_ATTR.filter(function (a) { return shown.hasAttribute(a); }) : [];
    var tmp = [];
    function markAll() {
      slides.forEach(function (s) {
        activeCls.forEach(function (c) { if (!s.classList.contains(c)) { s.classList.add(c); tmp.push([s, 'c', c]); } });
        activeAttr.forEach(function (a) { if (!s.hasAttribute(a)) { s.setAttribute(a, ''); tmp.push([s, 'a', a]); } });
      });
    }
    markAll();
    var W = designWidth(stage);
    var body = W / 1920 * 27;           // typical body size on this stage
    var box = Math.min(1, 760 / W);     // scale for padding, gaps, radii

    // Read every original size first: changing one element changes its em-sized children.
    var reads = [];
    slides.forEach(function (slide) {
      var all = slide.querySelectorAll('*');
      for (var i = 0; i < all.length; i++) {
        var el = all[i], cs = getComputedStyle(el);
        reads.push({ el: el, fs: px(cs.fontSize), lh: cs.lineHeight, ls: cs.letterSpacing,
          pad: [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft].map(px),
          mar: [cs.marginTop, cs.marginBottom].map(px), gap: [px(cs.rowGap), px(cs.columnGap)],
          rad: px(cs.borderTopLeftRadius), pos: cs.position, disp: cs.display,
          cols: cs.gridTemplateColumns, wrap: cs.flexWrap, dir: cs.flexDirection,
          op: px(cs.opacity), vis: cs.visibility, tf: cs.transform, clip: cs.clipPath,
          ins: [cs.top, cs.right, cs.bottom, cs.left], text: !!el.textContent.trim(), own: hasOwnText(el),
          w: el.offsetWidth, h: el.offsetHeight, sw: el.offsetParent === slide ? slide.offsetWidth : 0, sh: slide.offsetHeight,
          tag: el.tagName, media: !!el.querySelector('img,svg,picture') || el.tagName === 'IMG' || el.tagName === 'svg',
          kids: el.children.length, slideIndex: slides.indexOf(slide) });
      }
    });
    // Keep that marker on every slide while the page scrolls: in this view every slide is "current",
    // and decks hang their reveal styles on it (bar heights, steps, entrance states). Undone on leave.
    state.tmpActive = tmp;
    // The deck's own code may move its "current slide" marker later (timers, scroll/swipe handlers).
    // Put it back on every slide whenever that happens, for as long as the page scrolls.
    if (window.MutationObserver && (activeCls.length || activeAttr.length)) {
      var busy = false;
      state.observer = new MutationObserver(function () { if (busy || !state) return; busy = true; markAll(); busy = false; });
      slides.forEach(function (s) { state.observer.observe(s, { attributes: true, attributeFilter: ['class'].concat(activeAttr) }); });
    }

    // Mark the frame: stage, wrappers between stage and body, and fixed chrome outside the slides.
    stage.setAttribute('data-dr-stage', '');
    for (var p = stage.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) p.setAttribute('data-dr-wrap', '');
    slides.forEach(function (s) { s.setAttribute('data-dr-slide', ''); });
    var keep = function (el) { return el === stage || el.contains(stage) || stage.contains(el) || el.id === 'dr-toggle' || el.id === 'hub-link' || el.closest('#hub-link') || /^(SCRIPT|STYLE|LINK|META|NOSCRIPT|TEMPLATE)$/.test(el.tagName); };
    Array.prototype.forEach.call(document.body.querySelectorAll('*'), function (el) {
      if (keep(el)) return;
      var cs = getComputedStyle(el);
      if ((cs.position === 'fixed' || cs.position === 'sticky' || el.parentElement === document.body) && !el.closest('[data-dr-chrome]')) el.setAttribute('data-dr-chrome', '');
    });
    // Fixed chrome inside the stage but outside every slide (progress bars, counters).
    Array.prototype.forEach.call(stage.children, function (el) {
      if (slides.indexOf(el) === -1 && !slides.some(function (s) { return el.contains(s); })) el.setAttribute('data-dr-chrome', '');
    });

    document.documentElement.classList.add('dr-scroll');
    // Web-component decks (e.g. <deck-stage>) scale their slides inside a shadow root, whose
    // ::slotted(...) !important rules outrank the page. Put the scroll-view overrides in there too.
    if (stage.shadowRoot) {
      var sh = document.createElement('style'); sh.id = 'dr-shadow-css';
      sh.textContent = '.stage,.canvas{position:static!important;inset:auto!important;transform:none!important;translate:none!important;scale:none!important;rotate:none!important;width:auto!important;height:auto!important;display:block!important;background:transparent!important;zoom:1!important}' +
        '.rail,.overlay,.toolbar,.controls{display:none!important}' +
        '::slotted(*){position:relative!important;inset:auto!important;width:auto!important;height:auto!important;opacity:1!important;visibility:visible!important;pointer-events:auto!important;overflow:hidden!important}';
      stage.shadowRoot.appendChild(sh); state.shadowStyle = sh;
    }

    function set(el, prop, val) {
      state.inline.push([el, prop, el.style.getPropertyValue(prop), el.style.getPropertyPriority(prop)]);
      el.style.setProperty(prop, val, 'important');
    }
    function mark(el, attr) { el.setAttribute(attr, ''); state.inline.push([el, '@' + attr]); }
    var round = function (n) { return Math.round(n * 10) / 10 + 'px'; };

    reads.forEach(function (r) {
      var el = r.el;
      // Type: body ~16px, headings compressed on a curve, nothing under 12.5px.
      if (r.fs) {
        var f = Math.max(12.5, Math.min(40, 16 * Math.pow(r.fs / body, 0.62)));
        set(el, 'font-size', round(f));
        if (/px$/.test(r.lh)) set(el, 'line-height', String(Math.max(1.12, Math.min(1.6, px(r.lh) / r.fs))));
        if (/px$/.test(r.ls) && px(r.ls) !== 0) set(el, 'letter-spacing', (px(r.ls) / r.fs).toFixed(3) + 'em');
      }
      // Spacing designed for a 1920 stage shrinks with it.
      if (r.pad.some(function (v) { return v > 8; })) set(el, 'padding', r.pad.map(function (v) { return round(v * box); }).join(' '));
      if (r.mar[0] > 12) set(el, 'margin-top', round(r.mar[0] * box));
      if (r.mar[1] > 12) set(el, 'margin-bottom', round(r.mar[1] * box));
      if (r.gap[0] > 8 || r.gap[1] > 8) set(el, 'gap', round(r.gap[0] * box) + ' ' + round(r.gap[1] * box));
      if (r.rad > 12) set(el, 'border-radius', round(Math.max(8, r.rad * box)));
      // Layout: multi-column grids go to one column, unless they are pictograms (many small cells).
      if (/grid/.test(r.disp)) {
        var cols = r.cols.split(' ').filter(function (c) { return px(c) > 0; });
        if (cols.length > 1 && !(cols.length >= 6 && cols.every(function (c) { return px(c) < 70; }))) mark(el, 'data-dr-1col');
      }
      if (/flex/.test(r.disp) && r.dir.indexOf('row') === 0 && r.wrap === 'nowrap') mark(el, 'data-dr-wraprow');
      // Positioned children: full-bleed backgrounds stay behind the slide; positioned text joins the flow.
      if (r.pos === 'absolute' || r.pos === 'fixed') {
        var full = r.sw && r.w >= r.sw * 0.85 && r.h >= r.sh * 0.7;
        if (full && !r.own) mark(el, 'data-dr-bg');
        else if (r.text) mark(el, 'data-dr-abs');
      }
      // Build steps: anything waiting to be revealed is shown.
      // Also bars/blocks that grow on reveal: scaled to zero, or clipped away entirely.
      var m = /^matrix\(([^)]+)\)/.exec(r.tf || ''), zero = false;
      if (m) { var v = m[1].split(',').map(parseFloat); zero = (v[0] === 0 && v[1] === 0) || (v[2] === 0 && v[3] === 0); }
      if (r.op < 0.05 || r.vis === 'hidden' || zero || /inset\([^)]*100%/.test(r.clip || '')) mark(el, 'data-dr-shown');
    });

    // Second pass, now that the page is laid out as a scroll.
    reads.forEach(function (r) {
      var el = r.el;
      // Pinned logo strips and badges (no text, small, with images): keep once, at the top.
      if ((r.pos === 'absolute' || r.pos === 'fixed') && !r.text && r.media && r.h > 0 && r.h < 160 && !el.hasAttribute('data-dr-bg')) {
        mark(el, r.slideIndex === 0 ? 'data-dr-abs' : 'data-dr-deco');
      }
      // Large pinned graphics with no words (emoji orbits, shape clusters): decoration, hidden here.
      if ((r.pos === 'absolute' || r.pos === 'fixed') && r.h > 160 && !el.hasAttribute('data-dr-bg') &&
          !/[A-Za-z0-9\u00C0-\u024F]/.test(el.textContent) && !el.querySelector('img,video,canvas,iframe,table')) mark(el, 'data-dr-deco');
      // Logo strips repeated on every slide (2+ logos as <img> or background images, no words):
      // shown on the first slide only.
      if (r.kids >= 2 && !/[A-Za-z0-9\u00C0-\u024F]/.test(el.textContent) && !el.hasAttribute('data-dr-bg')) {
        var logos = 0;
        Array.prototype.forEach.call(el.querySelectorAll('img,svg,span,i,div,a'), function (c) {
          if (c.tagName === 'IMG' || /url\(/.test(getComputedStyle(c).backgroundImage)) logos++;
        });
        if (logos >= 2 && r.slideIndex > 0) mark(el, 'data-dr-deco');
      }
      // Graphics whose height came from the fixed slide height (charts, bars) keep a scaled height.
      // A real height (not min-height) so children sized in % (bar charts) resolve against it.
      if (r.h > 120 && !r.own && el.offsetHeight < r.h * box * 0.6 && !el.hasAttribute('data-dr-deco')) set(el, 'height', round(r.h * box));
      // Rows of text cards stack; short chips stay side by side.
      if (el.hasAttribute('data-dr-wraprow')) Array.prototype.forEach.call(el.children, function (c) {
        if (c.textContent.trim().length > 40) mark(c, 'data-dr-full');
      });
    });

    // Decks often hide build steps from their own scripts after the slide changes. Check again once
    // things settle, and reveal anything still waiting (transparent, hidden, scaled to zero, clipped).
    function reveal() {
      if (!state) return;
      slides.forEach(function (slide) {
        Array.prototype.forEach.call(slide.querySelectorAll('*'), function (el) {
          if (el.hasAttribute('data-dr-shown') || el.hasAttribute('data-dr-deco') || el.hasAttribute('data-dr-chrome')) return;
          var cs = getComputedStyle(el), m = /^matrix\(([^)]+)\)/.exec(cs.transform), zero = /^0(\s|$)|\s0$/.test(cs.scale || '');
          if (m) { var v = m[1].split(',').map(parseFloat); zero = zero || (v[0] === 0 && v[1] === 0) || (v[2] === 0 && v[3] === 0); }
          if (zero || px(cs.opacity) < 0.05 || cs.visibility === 'hidden' || /inset\([^)]*100%/.test(cs.clipPath)) {
            if (cs.display !== 'none' && (el.textContent.trim() || el.offsetWidth || el.offsetHeight || zero)) mark(el, 'data-dr-shown');
          }
        });
      });
    }
    reveal(); setTimeout(reveal, 900); setTimeout(reveal, 2500);

    if (me && me.dataset.css) addStyle('dr-deck-css', me.dataset.css.replace(/(^|\})\s*([^{}@]+)\{/g, function (m, a, sel) {
      return a + sel.split(',').map(function (s) { return 'html.dr-scroll ' + s.trim(); }).join(',') + '{';
    }));
    // Lazy images in slides that were hidden are now on the page: let them load.
    Array.prototype.forEach.call(stage.querySelectorAll('img[loading="lazy"]'), function (i) { i.loading = 'eager'; });
    var start = slides.filter(function (s) { return /\b(active|current|present)\b/.test(s.className); })[0];
    if (start && start !== slides[0]) start.scrollIntoView();
    else window.scrollTo(0, 0);
    label();
  }

  function leave() {
    if (!state) return;
    state.inline.reverse().forEach(function (e) {
      if (e[1].charAt(0) === '@') e[0].removeAttribute(e[1].slice(1));
      else if (e[2]) e[0].style.setProperty(e[1], e[2], e[3]); else e[0].style.removeProperty(e[1]);
    });
    if (state.observer) state.observer.disconnect();
    (state.tmpActive || []).forEach(function (t) { if (t[1] === 'c') t[0].classList.remove(t[2]); else t[0].removeAttribute(t[2]); });
    ['data-dr-stage', 'data-dr-wrap', 'data-dr-slide', 'data-dr-chrome'].forEach(function (a) {
      Array.prototype.forEach.call(document.querySelectorAll('[' + a + ']'), function (el) { el.removeAttribute(a); });
    });
    document.documentElement.classList.remove('dr-scroll');
    var css = document.getElementById('dr-deck-css'); if (css) css.remove();
    if (state.shadowStyle) state.shadowStyle.remove();
    state = null;
    window.scrollTo(0, 0);
    window.dispatchEvent(new Event('resize'));   // let the deck re-fit its stage
    label();
  }

  // ---------- toggle ----------
  var btn;
  function label() {
    if (!btn) return;
    var scroll = !!state;
    btn.textContent = scroll ? 'Slide view' : 'Scroll view';
    btn.setAttribute('aria-label', scroll ? 'Switch to slide-by-slide view' : 'Switch to scrolling page view');
  }
  function apply() {
    var narrow = mq.matches;
    document.documentElement.classList.toggle('dr-narrow', narrow);
    if (narrow && load(KEY) !== 'slides') enter(); else leave();
  }
  function init() {
    if (!findSlides().length) return;
    addStyle('dr-base-css', CSS);
    btn = document.createElement('button');
    btn.id = 'dr-toggle'; btn.type = 'button';
    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      if (state) { store(KEY, 'slides'); leave(); } else { store(KEY, null); enter(); }
    });
    // Keep deck shortcuts from reacting to taps on the toggle.
    ['keydown', 'pointerdown', 'touchstart', 'mousedown'].forEach(function (t) { btn.addEventListener(t, function (e) { e.stopPropagation(); }); });
    document.body.appendChild(btn);
    apply();
    if (mq.addEventListener) mq.addEventListener('change', apply); else mq.addListener(apply);
  }
  // Wait for the deck's own setup (slide building, first fit) before measuring.
  if (document.readyState === 'complete') setTimeout(init, 60);
  else window.addEventListener('load', function () { setTimeout(init, 60); });
})();
