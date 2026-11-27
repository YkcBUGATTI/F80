/* ==========================================================================
   Ferrari F80 · Core Navigation, Polarity Header, Media & Switchers
   ========================================================================== */
(function () {
  'use strict';

  var prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var isEn = (document.documentElement.lang || '').toLowerCase().startsWith('en');

  /* 1. Minimal Entrance Preloader */
  var preloader = document.getElementById('preloader');
  if (preloader) {
    if (prefersReduced) {
      preloader.classList.add('is-done');
    } else {
      requestAnimationFrame(function () {
        preloader.classList.add('is-sweeping');
      });
      var closePre = function () { preloader.classList.add('is-done'); };
      setTimeout(closePre, 560);
      preloader.addEventListener('click', closePre);
    }
  }

  /* 2. Auto-Polarity Fixed Header + Scroll Progress + Active Section Indicator */
  var header = document.getElementById('siteHeader');
  var headerSec = document.getElementById('headerSecLabel');
  var lightSections = Array.prototype.slice.call(document.querySelectorAll('section[data-polarity="light"]'));
  var allSections = Array.prototype.slice.call(document.querySelectorAll('main > section[id]'));

  var secNames = isEn ? {
    hero: '00 · REVEAL',
    manifesto: '01 · LINEAGE',
    design: '02 · DESIGN',
    aerolab: '03 · AERO LAB',
    cockpit: '04 · 1+ COCKPIT',
    powertrain: '05 · F163CF V6',
    dynamics: '06 · CHASSIS',
    specs: '07 · SPECS',
    epilogue: '08 · EPILOGUE'
  } : {
    hero: '00 · 序幕',
    manifesto: '01 · 超跑谱系',
    design: '02 · 航空造型',
    aerolab: '03 · 气动实验室',
    cockpit: '04 · 1+ 座舱',
    powertrain: '05 · F163CF 混动',
    dynamics: '06 · 底盘电控',
    specs: '07 · 技术规格',
    epilogue: '08 · 终章'
  };

  var scrollRaf = null;
  function syncScrollUi() {
    scrollRaf = null;
    var y = window.scrollY || window.pageYOffset || 0;
    var docH = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    var pct = Math.max(0, Math.min(1, y / docH));
    document.documentElement.style.setProperty('--scroll-pct', pct.toFixed(4));

    if (header) {
      header.classList.toggle('is-scrolled', y > 36);
      var probeY = 32;
      var inLight = lightSections.some(function (sec) {
        var r = sec.getBoundingClientRect();
        return r.top <= probeY && r.bottom > probeY;
      });
      header.classList.toggle('is-light', inLight);
    }

    if (headerSec && allSections.length) {
      var activeId = allSections[0].id;
      var checkY = window.innerHeight * 0.32;
      for (var i = 0; i < allSections.length; i++) {
        if (allSections[i].getBoundingClientRect().top <= checkY) {
          activeId = allSections[i].id;
        }
      }
      headerSec.textContent = secNames[activeId] || activeId.toUpperCase();
    }
  }

  window.addEventListener('scroll', function () {
    if (!scrollRaf) scrollRaf = requestAnimationFrame(syncScrollUi);
  }, { passive: true });
  window.addEventListener('resize', syncScrollUi, { passive: true });
  syncScrollUi();

  /* 3. Scroll-Illuminated Manifesto Lines */
  var lines = Array.prototype.slice.call(document.querySelectorAll('.manifesto__line'));
  function syncManifesto() {
    if (!lines.length) return;
    var triggerY = window.innerHeight * 0.78;
    lines.forEach(function (line) {
      line.classList.toggle('is-lit', line.getBoundingClientRect().top < triggerY);
    });
  }
  window.addEventListener('scroll', syncManifesto, { passive: true });
  syncManifesto();

  /* 4. Fullscreen Navigation Overlay */
  var menuBtn = document.getElementById('menuBtn');
  var overlay = document.getElementById('indexOverlay');
  var closeMenuBtn = document.getElementById('closeMenuBtn');
  var navLinks = Array.prototype.slice.call(document.querySelectorAll('.index-link'));

  function setMenu(open) {
    if (!overlay || !menuBtn) return;
    overlay.classList.toggle('is-open', open);
    if (open) overlay.removeAttribute('hidden');
    else overlay.setAttribute('hidden', '');
    menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  if (menuBtn) menuBtn.addEventListener('click', function () { setMenu(!(overlay && overlay.classList.contains('is-open'))); });
  if (closeMenuBtn) closeMenuBtn.addEventListener('click', function () { setMenu(false); });
  navLinks.forEach(function (l) { l.addEventListener('click', function () { setMenu(false); }); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && overlay && overlay.classList.contains('is-open')) setMenu(false);
  });

  /* 5. Smooth Reveals (Fade & Curtain) */
  var reveals = Array.prototype.slice.call(document.querySelectorAll('.reveal-fade, .reveal-curtain'));
  function revealVisible() {
    var vh = window.innerHeight || 900;
    reveals.forEach(function (el) {
      if (el.classList.contains('is-in')) return;
      if (el.getBoundingClientRect().top <= vh * 1.05) el.classList.add('is-in');
    });
  }
  if (!prefersReduced && 'IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-in');
          io.unobserve(entry.target);
        }
      });
    }, { rootMargin: '0px 0px -4% 0px', threshold: 0.02 });
    reveals.forEach(function (el) { io.observe(el); });
    window.addEventListener('scroll', revealVisible, { passive: true });
    revealVisible();
  } else {
    reveals.forEach(function (el) { el.classList.add('is-in'); });
  }

  /* 6. Viewport-Aware Video Autoplay / Pre-Buffer & Offscreen Pause */
  var videos = Array.prototype.slice.call(document.querySelectorAll('video'));
  function tryPlayVideo(v) {
    if (!v || prefersReduced) return;
    var parentLayer = v.closest('.studio-layer, .aero-layer');
    if (parentLayer && !parentLayer.classList.contains('is-active')) return;
    var p = v.play();
    if (p && p.catch) p.catch(function () {});
  }
  if (videos.length) {
    videos.forEach(function (v) {
      v.muted = true;
      v.setAttribute('preload', 'auto');
      v.addEventListener('canplay', function () {
        if (v.dataset.inView === '1') tryPlayVideo(v);
      });
    });
    if ('IntersectionObserver' in window) {
      var vio = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          var v = entry.target;
          v.dataset.inView = entry.isIntersecting ? '1' : '0';
          if (entry.isIntersecting) tryPlayVideo(v);
          else v.pause();
        });
      }, { rootMargin: '320px 0px', threshold: 0.01 });
      videos.forEach(function (v) { vio.observe(v); });
    } else {
      videos.forEach(function (v) { v.dataset.inView = '1'; tryPlayVideo(v); });
    }
  }

  /* 7. Clamped GPU Parallax (Max +/-14px within 4% bleed scale) */
  var parallaxEls = Array.prototype.slice.call(document.querySelectorAll('[data-parallax]'));
  if (!prefersReduced && parallaxEls.length) {
    var pxPending = false;
    var updateParallax = function () {
      pxPending = false;
      var vh = window.innerHeight || 900;
      parallaxEls.forEach(function (el) {
        var host = el.closest('section, .studio-stage, .epilogue-section') || el.parentElement;
        if (!host) return;
        var rect = host.getBoundingClientRect();
        if (rect.bottom < -60 || rect.top > vh + 60) return;
        var progress = (rect.top + rect.height * 0.5 - vh * 0.5) / (vh + rect.height);
        var shift = Math.max(-14, Math.min(14, progress * 24));
        el.style.setProperty('--px-y', shift.toFixed(1) + 'px');
      });
    };
    window.addEventListener('scroll', function () {
      if (!pxPending) {
        pxPending = true;
        requestAnimationFrame(updateParallax);
      }
    }, { passive: true });
    updateParallax();
  }

  /* 8. One-Shot Numeric Roll-Up (HTML keeps real final values as static fallback) */
  var countEls = Array.prototype.slice.call(document.querySelectorAll('[data-count]'));
  if (!prefersReduced && countEls.length && 'IntersectionObserver' in window) {
    var animateCount = function (el) {
      var target = parseFloat(el.getAttribute('data-count'));
      if (isNaN(target)) return;
      var decimals = parseInt(el.getAttribute('data-decimals') || '0', 10);
      var prefix = el.getAttribute('data-prefix') || '';
      var suffixHtml = el.getAttribute('data-suffix') || '';
      var useComma = el.getAttribute('data-comma') === 'true';
      var start = performance.now();
      var dur = 360;
      var frame = function (now) {
        var t = Math.min(1, (now - start) / dur);
        var eased = 1 - Math.pow(1 - t, 3);
        var val = target * eased;
        var str = decimals > 0 ? val.toFixed(decimals) : String(Math.round(val));
        if (useComma && decimals === 0) str = Number(str).toLocaleString('en-US');
        el.innerHTML = prefix + str + suffixHtml;
        if (t < 1) requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    };
    var cio = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          animateCount(entry.target);
          cio.unobserve(entry.target);
        }
      });
    }, { threshold: 0.35 });
    countEls.forEach(function (el) { cio.observe(el); });
  }

  /* 9. Reusable Full-Bleed Studio Stage Switcher & Aero Lab Focus Switcher */
  var stages = Array.prototype.slice.call(document.querySelectorAll('[data-stage]'));
  stages.forEach(function (stage) {
    var tabs = Array.prototype.slice.call(stage.querySelectorAll('.tab-btn'));
    var layers = Array.prototype.slice.call(stage.querySelectorAll('.studio-layer, .aero-layer'));
    var titleEl = stage.querySelector('[data-stage-title]');
    var copyEl = stage.querySelector('[data-stage-copy]');
    if (titleEl) titleEl.classList.add('stage-swap-text');
    if (copyEl) copyEl.classList.add('stage-swap-text');
    var swapTimer = null;

    tabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        var key = tab.getAttribute('data-target');
        tabs.forEach(function (t) {
          var on = t === tab;
          t.classList.toggle('is-active', on);
          t.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        layers.forEach(function (layer) {
          var active = layer.getAttribute('data-layer') === key;
          layer.classList.toggle('is-active', active);
          var vid = layer.querySelector('video');
          if (vid) {
            if (active && !prefersReduced) {
              var p = vid.play();
              if (p && p.catch) p.catch(function () {});
            } else {
              vid.pause();
            }
          }
        });
        var nextTitle = tab.getAttribute('data-title');
        var nextCopy = tab.getAttribute('data-copy');
        if (swapTimer) clearTimeout(swapTimer);
        if (titleEl) titleEl.classList.add('is-swapping');
        if (copyEl) copyEl.classList.add('is-swapping');
        swapTimer = setTimeout(function () {
          if (titleEl && nextTitle) {
            titleEl.textContent = nextTitle;
            titleEl.classList.remove('is-swapping');
          }
          if (copyEl && nextCopy) {
            copyEl.textContent = nextCopy;
            copyEl.classList.remove('is-swapping');
          }
        }, 120);
      });
    });
  });

  /* 10. Lineage & eManettino Interactive Selectors */
  var lineageItems = Array.prototype.slice.call(document.querySelectorAll('.lineage-item'));
  lineageItems.forEach(function (item) {
    item.addEventListener('click', function () {
      lineageItems.forEach(function (x) { x.classList.toggle('is-active', x === item); });
    });
  });

  var modeBtns = Array.prototype.slice.call(document.querySelectorAll('.mode-btn'));
  modeBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      modeBtns.forEach(function (b) { b.classList.toggle('is-active', b === btn); });
    });
  });

  /* 11. Spec Ledger Category Filter */
  var specTabs = Array.prototype.slice.call(document.querySelectorAll('.spec-tab'));
  var specItems = Array.prototype.slice.call(document.querySelectorAll('.ledger-item'));
  specTabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      var cat = tab.getAttribute('data-cat');
      specTabs.forEach(function (t) { t.classList.toggle('is-active', t === tab); });
      specItems.forEach(function (item) {
        item.hidden = (cat !== 'all') && (item.getAttribute('data-cat') !== cat);
      });
    });
  });

  /* 12. High-Res Lightbox */
  var lightbox = document.getElementById('lightbox');
  var lbImg = document.getElementById('lightboxImg');
  var lbTitle = document.getElementById('lightboxTitle');
  var lbDesc = document.getElementById('lightboxDesc');
  var lbClose = document.getElementById('lightboxClose');
  var aeroStageBox = document.getElementById('aeroStudioStage');

  function openLightbox(src, title, desc) {
    if (!lightbox || !lbImg || !src) return;
    lbImg.src = src;
    lbImg.alt = title || '';
    if (lbTitle) lbTitle.textContent = title || '';
    if (lbDesc) lbDesc.textContent = desc || '';
    lightbox.classList.add('is-open');
    lightbox.removeAttribute('hidden');
  }
  function closeLightbox() {
    if (!lightbox) return;
    lightbox.classList.remove('is-open');
    lightbox.setAttribute('hidden', '');
  }

  if (aeroStageBox) {
    aeroStageBox.addEventListener('click', function () {
      var activeLayer = aeroStageBox.querySelector('.aero-layer.is-active');
      if (!activeLayer) return;
      var img = activeLayer.querySelector('img');
      var vid = activeLayer.querySelector('video');
      var src = img ? img.src : (vid ? vid.getAttribute('poster') : '');
      var titleEl = document.getElementById('aeroFocusTitle');
      var copyEl = document.getElementById('aeroFocusCopy');
      openLightbox(src, titleEl ? titleEl.textContent : '', copyEl ? copyEl.textContent : '');
    });
  }

  if (lbClose) lbClose.addEventListener('click', closeLightbox);
  if (lightbox) {
    lightbox.addEventListener('click', function (e) {
      if (e.target === lightbox) closeLightbox();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && lightbox.classList.contains('is-open')) closeLightbox();
    });
  }
})();
