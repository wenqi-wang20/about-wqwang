/*
 * Previews at the bottom of the home page: the photo gallery, then video games
 * (an Exophase gamercard).
 *
 * Reveal: each preview sits behind a hint. When the reader reaches the bottom of the page
 * the next hint fades in ("Scroll to preview gallery"); scrolling a little further (mouse
 * wheel, trackpad, touch or keyboard), or clicking the hint, opens that preview, which
 * slides up into view. The games hint only appears once the photos are open.
 *
 * Photo viewer: a looping strip of photos. Drag it (or use the arrows / arrow keys / a
 * horizontal trackpad swipe) to move between photos. The centred photo is shown large and
 * the others fade out. Clicking the centred photo opens it full size.
 */
(function () {
  'use strict';

  var reduceMotion = window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function mod(a, n) { return ((a % n) + n) % n; }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  /* =========================== Viewer =========================== */

  /*
   * opts.noun     what a card is, for labels ("photo")
   * opts.ratio    card -> width / height
   * opts.caption  card -> nodes to show under the strip for the centred card
   * opts.open     i -> open the centred card
   */
  function createViewer(section, opts) {
    var stage = section.querySelector('.pv-stage');
    var caption = section.querySelector('.pv-caption');
    var dotsBox = section.querySelector('.pv-dots');
    var items = [].slice.call(stage.querySelectorAll('.pv-card')).map(function (card) {
      return {
        card: card,
        imgs: [].slice.call(card.querySelectorAll('img[data-src]')),
        ratio: opts.ratio(card),
        w: 0
      };
    });
    var n = items.length;
    if (!n) return null;

    var SIDE = 0.72;   // scale of the cards next to the centred one
    var FAR = 0.05;    // extra shrink per step further out
    var gap = 18;      // px between cards
    var p = 0;         // current position (float, in cards)
    var target = 0;    // where p is heading
    var vel = 0;       // cards per second
    var unit = 300;    // px between the centred card and the next one
    var current = -1;  // index of the centred card
    var raf = 0, lastT = 0, started = false, loaded = false;
    var drag = null, wheelTimer = 0, captionTimer = 0;
    var dots = [];

    function wrap(d) { return mod(d + n / 2, n) - n / 2; }  // into [-n/2, n/2)

    /* ---- sizes ---- */
    function measure() {
      var sw = stage.clientWidth, sh = stage.clientHeight;
      var maxRatio = 0;
      items.forEach(function (it) { maxRatio = Math.max(maxRatio, it.ratio); });
      var h = Math.min(sh * 0.84, (sw * 0.8) / maxRatio);
      gap = Math.max(10, Math.round(h * 0.05));
      items.forEach(function (it) {
        it.w = h * it.ratio;
        var s = it.card.style;
        s.width = it.w + 'px';
        s.height = h + 'px';
        s.marginLeft = (-it.w / 2) + 'px';
        s.marginTop = (-h / 2) + 'px';
      });
    }

    /* ---- position every card for the current p ---- */
    function layout() {
      var k0 = Math.floor(p), f = p - k0;
      var scale = [], width = [], xs = [], dist = [];
      var i, j, idx, prev;

      for (i = 0; i < n; i++) {
        var a = Math.abs(wrap(i - p));
        dist[i] = a;
        scale[i] = a <= 1 ? 1 - (1 - SIDE) * a : SIDE - FAR * Math.min(a - 1, 2);
        width[i] = items[i].w * scale[i];
      }

      // Lay the cards side by side, outwards from the one at floor(p).
      var c = mod(k0, n), half = Math.floor(n / 2);
      xs[c] = 0;
      for (prev = c, j = 1; j <= half; j++) {
        idx = mod(k0 + j, n);
        xs[idx] = xs[prev] + width[prev] / 2 + gap + width[idx] / 2;
        prev = idx;
      }
      for (prev = c, j = 1; j < n - half; j++) {
        idx = mod(k0 - j, n);
        xs[idx] = xs[prev] - width[prev] / 2 - gap - width[idx] / 2;
        prev = idx;
      }

      var next = mod(k0 + 1, n);
      var cx = xs[c] + f * (xs[next] - xs[c]);
      if (n > 1) unit = xs[next] - xs[c];

      for (i = 0; i < n; i++) {
        var d = dist[i];
        var op = d <= 1 ? 1 - 0.62 * d
          : d <= 2 ? 0.38 - 0.16 * (d - 1)
          : Math.max(0, 0.22 - 0.22 * (d - 2));
        var s = items[i].card.style;
        s.transform = 'translate3d(' + (xs[i] - cx).toFixed(2) + 'px,0,0) scale(' + scale[i].toFixed(4) + ')';
        s.opacity = op.toFixed(3);
        s.zIndex = String(100 - Math.round(d * 10));
        s.visibility = op < 0.005 ? 'hidden' : '';
      }

      var active = mod(Math.round(p), n);
      if (active !== current) setActive(active);
    }

    /* ---- animation: a spring pulls p towards target ---- */
    function tick(now) {
      raf = 0;
      var dt = Math.min(0.032, Math.max(0.001, (now - lastT) / 1000));
      lastT = now;
      if (!drag) {
        var acc = 170 * (target - p) - 24 * vel;
        vel += acc * dt;
        p += vel * dt;
        if (Math.abs(target - p) < 0.0005 && Math.abs(vel) < 0.002) {
          p = target = mod(target, n);  // settle, and keep the numbers small
          vel = 0;
          layout();
          return;
        }
      }
      layout();
      raf = requestAnimationFrame(tick);
    }

    function kick() {
      if (reduceMotion && !drag) { p = target; vel = 0; layout(); return; }
      if (!raf) { lastT = performance.now(); raf = requestAnimationFrame(tick); }
    }

    function go(step) { target = Math.round(target) + step; kick(); }

    function goTo(i) {
      var base = Math.round(target);
      target = base + wrap(i - mod(base, n));
      kick();
    }

    /* ---- caption + dots ---- */
    function setActive(i) {
      current = i;
      items.forEach(function (it, k) { it.card.classList.toggle('is-active', k === i); });
      dots.forEach(function (dot, k) {
        dot.classList.toggle('is-active', k === i);
        dot.setAttribute('aria-current', k === i ? 'true' : 'false');
      });
      caption.classList.add('is-swapping');
      clearTimeout(captionTimer);
      captionTimer = setTimeout(function () {
        caption.textContent = '';
        opts.caption(items[current].card).forEach(function (node) { caption.appendChild(node); });
        caption.classList.remove('is-swapping');
      }, 160);
    }

    items.forEach(function (it, i) {
      var dot = el('button', 'pv-dot');
      dot.type = 'button';
      dot.setAttribute('aria-label', 'Show ' + opts.noun + ' ' + (i + 1) + ' of ' + n);
      dot.addEventListener('click', function () { goTo(i); });
      dotsBox.appendChild(dot);
      dots.push(dot);
    });

    /* ---- dragging (mouse, pen and touch) ---- */
    stage.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      drag = {
        id: e.pointerId, x0: e.clientX, p0: p, unit: unit || 300,
        moved: false, card: e.target.closest ? e.target.closest('.pv-card') : null,
        samples: [{ t: e.timeStamp, x: e.clientX }]
      };
      vel = 0;
      if (stage.setPointerCapture) stage.setPointerCapture(e.pointerId);
    });

    stage.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.x0;
      if (!drag.moved && Math.abs(dx) > 5) {
        drag.moved = true;
        stage.classList.add('is-dragging');
      }
      if (!drag.moved) return;
      p = drag.p0 - dx / drag.unit;
      target = p;
      drag.samples.push({ t: e.timeStamp, x: e.clientX });
      while (drag.samples.length > 2 && e.timeStamp - drag.samples[0].t > 100) drag.samples.shift();
      kick();
    });

    function endDrag(e, cancelled) {
      if (!drag || e.pointerId !== drag.id) return;
      var d = drag;
      drag = null;
      stage.classList.remove('is-dragging');

      if (!d.moved) {
        if (!cancelled && d.card) {
          var i = items.findIndex(function (it) { return it.card === d.card; });
          if (i === current) opts.open(i); else goTo(i);
        }
        return;
      }

      // Carry the release speed into the spring, and let a flick skip a card or two.
      var first = d.samples[0], last = d.samples[d.samples.length - 1];
      var dtms = Math.max(16, last.t - first.t);
      var v = -((last.x - first.x) / dtms) * 1000 / d.unit;
      if (cancelled) v = 0;
      var projected = p + v * 0.18;
      target = Math.max(Math.round(p) - 3, Math.min(Math.round(p) + 3, Math.round(projected)));
      vel = v;
      kick();
    }

    stage.addEventListener('pointerup', function (e) { endDrag(e, false); });
    stage.addEventListener('pointercancel', function (e) { endDrag(e, true); });
    stage.addEventListener('dragstart', function (e) { e.preventDefault(); });

    /* ---- horizontal trackpad swipe ---- */
    stage.addEventListener('wheel', function (e) {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;  // vertical: let the page scroll
      e.preventDefault();
      p += e.deltaX / (unit || 300);
      target = p;
      vel = 0;
      layout();
      clearTimeout(wheelTimer);
      wheelTimer = setTimeout(function () { target = Math.round(p); kick(); }, 140);
    }, { passive: false });

    /* ---- keyboard + buttons ---- */
    stage.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
      else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); opts.open(current); }
    });
    section.querySelector('.pv-prev').addEventListener('click', function () { go(-1); });
    section.querySelector('.pv-next').addEventListener('click', function () { go(1); });

    /* ---- public ---- */
    function preload() {
      if (loaded) return;
      loaded = true;
      items.forEach(function (it) {
        it.imgs.forEach(function (img) {
          img.addEventListener('load', function () { img.classList.add('is-loaded'); });
          img.src = img.getAttribute('data-src');
          if (img.complete && img.naturalWidth) img.classList.add('is-loaded');
        });
      });
    }

    function start() {
      if (started) return;
      started = true;
      preload();
      measure();
      layout();
      window.addEventListener('resize', function () { measure(); layout(); });
    }

    return {
      n: n, stage: stage, preload: preload, start: start, go: go,
      card: function (i) { return items[i].card; },
      img: function (i) { return items[i].imgs[0]; }
    };
  }

  /* ======================= Photo lightbox ======================= */

  function createLightbox(getViewer) {
    var lb = el('div', 'pv-lightbox');
    lb.setAttribute('role', 'dialog');
    lb.setAttribute('aria-modal', 'true');
    lb.setAttribute('aria-label', 'Photo viewer');
    lb.innerHTML = '<button type="button" class="pv-lightbox-close" aria-label="Close">&times;</button><img alt="">';
    document.body.appendChild(lb);
    var lbImg = lb.querySelector('img');
    var lbClose = lb.querySelector('.pv-lightbox-close');
    var lbIndex = -1;

    function open(i) {
      var v = getViewer(), img = v.img(i);
      lbIndex = i;
      lbImg.src = img.currentSrc || img.src;  // show the preview copy at once
      lbImg.alt = img.alt;
      var full = new Image();
      full.onload = function () { if (lbIndex === i) lbImg.src = full.src; };
      full.src = v.card(i).getAttribute('data-full');
      if (!lb.classList.contains('is-open')) {
        lb.classList.add('is-open');
        document.body.style.overflow = 'hidden';
        lbClose.focus();
      }
    }

    function close() {
      if (lbIndex < 0) return;
      lbIndex = -1;
      lb.classList.remove('is-open');
      document.body.style.overflow = '';
      getViewer().stage.focus({ preventScroll: true });
    }

    lb.addEventListener('click', close);
    document.addEventListener('keydown', function (e) {
      if (lbIndex < 0) return;
      if (e.key === 'Escape') { close(); }
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        var v = getViewer(), step = e.key === 'ArrowLeft' ? -1 : 1;
        v.go(step);
        open(mod(lbIndex + step, v.n));
      }
    });

    return open;
  }

  /* ======================= Set up the previews ======================= */

  var stages = [];

  function addStage(hintId, sectionId, viewer) {
    var hint = document.getElementById(hintId);
    var section = document.getElementById(sectionId);
    if (!hint || !section || !viewer) return;
    stages.push({ hint: hint, section: section, viewer: viewer, revealed: false, hintShown: false });
  }

  // Photos
  var photoSection = document.getElementById('photo-preview');
  if (photoSection) {
    var photoViewer = null;
    var openPhoto = createLightbox(function () { return photoViewer; });
    photoViewer = createViewer(photoSection, {
      noun: 'photo',
      ratio: function (card) {
        var img = card.querySelector('img');
        return (+img.getAttribute('width') || 3) / (+img.getAttribute('height') || 2);
      },
      caption: function (card) {
        var link = el('a', null, card.getAttribute('data-album'));
        link.href = card.getAttribute('data-href');
        return [link, document.createTextNode(' \u00b7 ' + card.getAttribute('data-date'))];
      },
      open: function (i) { openPhoto(i); }
    });
    addStage('pv-hint', 'photo-preview', photoViewer);
  }

  // Video games: the Exophase gamercard, loaded once its hint shows up. If the image
  // can't be loaded, a plain link to the profile takes its place.
  var gameSection = document.getElementById('game-preview');
  if (gameSection) {
    var gamecard = gameSection.querySelector('.gv-card img');
    var gamesLoaded = false;
    var loadGamecard = function () {
      if (gamesLoaded || !gamecard) return;
      gamesLoaded = true;
      gamecard.addEventListener('load', function () { gamecard.classList.add('is-loaded'); });
      gamecard.addEventListener('error', function () { gameSection.classList.add('is-broken'); });
      gamecard.src = gamecard.getAttribute('data-src');
    };
    addStage('gv-hint', 'game-preview', { preload: loadGamecard, start: loadGamecard });
  }

  if (!stages.length) return;

  /* =========================== Reveal =========================== */

  var WHEEL_DISTANCE = 240;  // px of extra wheel / trackpad scrolling needed at the bottom
  var TOUCH_DISTANCE = 90;   // px of extra finger travel needed at the bottom
  var pull = 0, armed = false, lastWheel = -1e9, decayTimer = 0;
  var touchY = null, touchStage = null;
  var bottomAt = 0, lastDy = 0, rises = 0;
  var needFreshScroll = false;  // set when a preview opens; see the wheel handler
  var following = false;

  // The preview the reader is working towards: the first one not open yet.
  function current() {
    for (var i = 0; i < stages.length; i++) if (!stages[i].revealed) return stages[i];
    return null;
  }

  function distanceToBottom() {
    var doc = document.documentElement;
    return doc.scrollHeight - window.innerHeight - (window.pageYOffset || doc.scrollTop);
  }

  function atBottom() { return distanceToBottom() <= 2; }

  function resetPull() {
    armed = false;
    bottomAt = 0;
    rises = 0;
    clearTimeout(decayTimer);
  }

  function setPull(v) {
    var s = current();
    if (!s || !s.hintShown) return;
    pull = Math.max(0, Math.min(1, v));
    s.hint.style.setProperty('--pull', pull.toFixed(3));
    s.hint.classList.toggle('is-pulling', pull > 0);
    if (pull >= 1) reveal(s);
  }

  function checkBottom() {
    var s = current();
    if (!s || s.hint.classList.contains('is-queued')) return;
    // Show the hint once the reader is near the bottom, or once it is in view (so the
    // space it takes up never sits there empty).
    if (!s.hintShown && (distanceToBottom() < 80 ||
        s.hint.getBoundingClientRect().top < window.innerHeight - 40)) {
      s.hintShown = true;
      s.hint.classList.add('is-visible');
      s.viewer.preload();
    }
    if (!atBottom() && pull > 0) setPull(0);
  }

  window.addEventListener('scroll', checkBottom, { passive: true });
  window.addEventListener('resize', checkBottom);
  checkBottom();

  window.addEventListener('wheel', function (e) {
    if (e.deltaY < 0) following = false;  // scrolling back up interrupts the slide-in
    var s = current();
    if (!s) return;
    // When the event happened (not when we got to it), so a busy moment on the page
    // isn't mistaken for the reader pausing.
    var now = e.timeStamp || performance.now();
    var pause = now - lastWheel;
    lastWheel = now;
    var dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaMode === 2 ? e.deltaY * window.innerHeight : e.deltaY;
    var rising = dy > lastDy + 0.5;
    lastDy = Math.max(0, dy);
    // The scroll that opened one preview mustn't run on into opening the next: wait until
    // it stops or dies down (a pause, or the small deltas a new swipe starts with).
    if (needFreshScroll) {
      if (pause > 120 || dy < 4) needFreshScroll = false;
      else return;
    }
    if (dy <= 0 || !s.hintShown || !atBottom()) { armed = false; bottomAt = 0; rises = 0; return; }
    if (!bottomAt) bottomAt = now;
    // Trackpads keep sending scroll events after the fingers lift (momentum), and those
    // only ever slow down. That leftover from the scroll that reached the bottom shouldn't
    // open a preview by itself, so start counting once the reader pushes again: after a
    // short pause, or when the scroll speed rises twice in a row (a new swipe, or fingers
    // still moving on the trackpad).
    if (!armed) {
      if (pause > 120) {
        armed = true;
      } else if (now - bottomAt > 200) {
        rises = rising ? rises + 1 : 0;
        armed = rises >= 2;
      }
    }
    if (!armed) return;
    setPull(pull + Math.min(dy, 120) / WHEEL_DISTANCE);
    clearTimeout(decayTimer);
    decayTimer = setTimeout(function () {
      if (current() === s) { setPull(0); armed = false; rises = 0; }
    }, 700);
  }, { passive: true });

  window.addEventListener('touchstart', function (e) {
    following = false;
    var s = current();
    touchY = (s && s.hintShown && e.touches.length === 1 && atBottom()) ? e.touches[0].clientY : null;
    touchStage = s;
  }, { passive: true });

  window.addEventListener('touchmove', function (e) {
    // Only the preview this touch started on: once it opens, the rest of the same
    // gesture must not go on to open the next one.
    if (touchY === null || current() !== touchStage) return;
    var d = touchY - e.touches[0].clientY;
    setPull(d > 0 ? d / TOUCH_DISTANCE : 0);
  }, { passive: true });

  window.addEventListener('touchend', function () {
    if (current() && pull > 0) setPull(0);
    touchY = null;
  }, { passive: true });

  document.addEventListener('keydown', function (e) {
    var s = current();
    if (!s || !s.hintShown || !atBottom()) return;
    var t = e.target;
    if (t !== document.body && t !== document.documentElement) return;
    if (['ArrowDown', 'PageDown', 'End', ' '].indexOf(e.key) === -1) return;
    e.preventDefault();
    reveal(s);
  });

  stages.forEach(function (s) {
    s.hint.addEventListener('click', function () { reveal(s); });
    s.hint.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); reveal(s); }
    });
  });

  function reveal(s) {
    if (s.revealed || s !== current()) return;
    s.revealed = true;
    pull = 0;
    resetPull();
    needFreshScroll = true;
    s.hint.style.setProperty('--pull', '1');
    s.hint.setAttribute('aria-expanded', 'true');
    s.hint.classList.add('is-done');
    s.viewer.start();
    s.section.classList.add('is-revealed');
    followReveal(s.section);
    // Once this one has slid in, let the next hint take its place at the bottom.
    var next = current();
    if (next) {
      setTimeout(function () {
        next.hint.classList.remove('is-queued');
        checkBottom();
      }, reduceMotion ? 0 : 1100);
    }
  }

  // While the section grows, keep the page pinned to the bottom so the preview
  // slides up into view, until its top is near the top of the window.
  function followReveal(section) {
    var started = performance.now();
    var duration = reduceMotion ? 0 : 1100;
    following = true;
    (function step(now) {
      if (!following) return;
      var doc = document.documentElement;
      var maxScroll = doc.scrollHeight - window.innerHeight;
      var goal = section.getBoundingClientRect().top + (window.pageYOffset || doc.scrollTop) - 24;
      window.scrollTo(0, Math.min(maxScroll, goal));
      if (now - started < duration) requestAnimationFrame(step);
      else following = false;
    })(started);
  }
})();
