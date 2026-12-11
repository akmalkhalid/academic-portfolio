/* hub-link.js — a small "← All talks" / "← All workshops" pill on every kit and deck, so a visitor
 * who arrived by a shared link can find the rest. Inlined into the built pages by
 * scripts/inject-hub-link.mjs (the uploaded HTML in public/ is not changed).
 *
 * It must never sit over a slide while presenting, so it:
 *   - shows for 5 seconds after the page opens, then tucks away above the top edge (a CSS
 *     animation, so it works even on pages that cancel timers);
 *   - comes back while the pointer is near the top edge, or when it gets keyboard focus
 *     (it is the first thing Tab reaches), or while a phone page is scrolled to the top;
 *   - never shows in fullscreen, inside an iframe, or on the hub pages themselves.
 * Language follows the page: BM if the deck is showing Malay (body.bm, html[lang=ms], or a
 * pressed BM button), English otherwise.
 */
(function () {
  'use strict';
  if (window.top !== window) return;
  var path = location.pathname;
  var hub = /^\/talks\//.test(path) ? 'talks' : /^\/workshops\//.test(path) ? 'workshops' : null;
  if (!hub || path === '/' + hub + '/' || path === '/' + hub + '/index.html') return;
  if (document.getElementById('hub-link')) return;

  var TEXT = {
    talks: { en: 'All talks', ms: 'Semua ceramah' },
    workshops: { en: 'All workshops', ms: 'Semua bengkel' }
  }[hub];
  function isMalay() {
    var h = document.documentElement, b = document.body;
    if (/^ms|^bm/i.test(h.lang || '')) return true;
    if (b && /\b(bm|lang-ms|ms)\b/.test(b.className) && !/\blang-en\b/.test(b.className)) return true;
    var p = document.querySelector('[aria-pressed="true"][id*="bm" i],[aria-pressed="true"][data-lang="ms"],button.active[data-lang="ms"]');
    return !!p;
  }

  var css = document.createElement('style');
  css.id = 'hub-link-css';
  // The tuck-away after 5 s is a CSS animation, not a timer: some kits clear every pending
  // timer, and a page script cannot cancel an animation. JS only adds .near (show again).
  css.textContent =
    '#hub-link{position:fixed;top:10px;left:50%;z-index:2147482000;transform:translate(-50%,0);' +
    'display:inline-flex!important;align-items:center;gap:7px;padding:8px 14px 8px 12px;min-height:36px;box-sizing:border-box;' +
    'font:600 13px/1 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;letter-spacing:.01em;text-decoration:none;' +
    'color:#f4f6ff;background:rgba(12,14,26,.86);border:1px solid rgba(255,255,255,.22);border-radius:999px;' +
    '-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);box-shadow:0 6px 18px rgba(0,0,0,.28);' +
    'transition:transform .28s cubic-bezier(.2,.8,.2,1),opacity .28s;animation:hubAway .3s ease 5s forwards}' +
    '@keyframes hubAway{to{transform:translate(-50%,-160%);opacity:0;visibility:hidden}}' +
    '#hub-link.tucked{animation:none;transform:translate(-50%,-160%);opacity:0;visibility:hidden}' +
    '#hub-link.near,#hub-link:focus-visible,#hub-link:hover{animation:none;transform:translate(-50%,0);opacity:1;visibility:visible}' +
    '#hub-link.gone{display:none!important}' +
    '#hub-link:hover{background:rgba(24,27,46,.94)}' +
    '#hub-link:focus-visible{outline:2px solid #7cc4ff;outline-offset:2px}' +
    '#hub-link .ar{font-size:15px;line-height:1;margin-top:-1px}' +
    '@media print{#hub-link{display:none!important}}' +
    '@media (prefers-reduced-motion:reduce){#hub-link{transition:none;animation-duration:.01ms}}';

  var a, tx;
  function label() {
    if (!tx) return;
    var ms = isMalay(); tx.textContent = ms ? TEXT.ms : TEXT.en; a.setAttribute('lang', ms ? 'ms' : 'en');
  }
  function attach() {
    // Some decks rebuild the whole page after load; put the pill (and its style) back if it was removed.
    if (!document.getElementById('hub-link-css')) document.head.appendChild(css);
    if (a && document.body.contains(a)) return;
    if (!a) {
      a = document.createElement('a');
      a.id = 'hub-link';
      a.href = '/' + hub + '/';
      a.innerHTML = '<span class="ar" aria-hidden="true">\u2190</span><span class="tx"></span>';
      tx = a.querySelector('.tx');
      // After the first tuck-away, later hides are immediate (no second 5 s wait).
      a.addEventListener('animationend', function (e) { if (e.animationName === 'hubAway') a.classList.add('tucked'); });
      // Keep deck shortcuts (arrows, space, clicks that advance slides) from reacting to the pill.
      ['keydown', 'pointerdown', 'mousedown', 'touchstart', 'click'].forEach(function (t) {
        a.addEventListener(t, function (e) { e.stopPropagation(); });
      });
    }
    document.body.insertBefore(a, document.body.firstChild);
    label();
  }
  function build() {
    attach();
    // Decks switch language by clicking a toggle: refresh the label shortly after any click.
    document.addEventListener('click', function () { setTimeout(label, 50); }, true);
    window.addEventListener('load', function () { attach(); setTimeout(attach, 1500); });

    var touch = window.matchMedia('(hover: none)').matches, near = false;
    function update() {
      var fs = !!(document.fullscreenElement || document.webkitFullscreenElement);
      var atTop = touch && (window.scrollY || document.documentElement.scrollTop || 0) < 80;
      a.classList.toggle('gone', fs);
      a.classList.toggle('near', !fs && (near || atTop));
    }
    if (!touch) {
      document.addEventListener('mousemove', function (e) {
        var n = e.clientY < 56;
        if (n !== near) { near = n; update(); }
      }, { passive: true });
      document.addEventListener('mouseleave', function () { near = false; update(); });
      // Fallback for decks whose reduced-motion rules switch every animation off.
      setTimeout(function () { a.classList.add('tucked'); }, 5300);
    } else {
      // On touch screens the first 5 s use the animation like desktop; after that, show at the top of the page.
      setTimeout(function () { a.classList.add('tucked'); window.addEventListener('scroll', update, { passive: true }); update(); }, 5300);
    }
    document.addEventListener('fullscreenchange', update);
    document.addEventListener('webkitfullscreenchange', update);
  }
  if (document.body) build(); else document.addEventListener('DOMContentLoaded', build);
})();
