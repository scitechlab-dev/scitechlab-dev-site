// Current year in the footer. Guarded so article pages can reuse this file.
const yearEl = document.getElementById('year');
if (yearEl) yearEl.textContent = new Date().getFullYear();

// ---- Scroll progress ----
// Drives the amber line sitting on the header's bottom rule. Read-only on
// scroll, coalesced into one rAF, so it never fights the scroller.
const bar = document.getElementById('scroll-bar');
if (bar) {
  let queued = false;
  const paint = () => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const p = max > 0 ? Math.min(window.scrollY / max, 1) : 0;
    bar.style.transform = 'scaleX(' + p + ')';
    queued = false;
  };
  const request = () => {
    if (!queued) { queued = true; requestAnimationFrame(paint); }
  };
  addEventListener('scroll', request, { passive: true });
  addEventListener('resize', request, { passive: true });
  paint();
}

// ---- Scroll reveal ----
// Progressive enhancement: the .reveal class is only added when this script
// runs, so without JS (or with reduced motion) everything stays visible.
//
// The hero is deliberately excluded. Fading in above-the-fold content delays
// the largest paint and, with a display-size headline, is the first thing a
// visitor sees stutter.
if (!matchMedia('(prefers-reduced-motion: reduce)').matches && 'IntersectionObserver' in window) {
  const io = new IntersectionObserver(entries => {
    for (const e of entries) {
      if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
    }
  }, { threshold: 0.15 });

  document.querySelectorAll('.project, .contact-links li, .domain-inner, .mail')
    .forEach(el => { el.classList.add('reveal'); io.observe(el); });
}

// ---- Copy a code block ----
// The buttons ship in the HTML with `hidden` set, so they only appear where the
// clipboard API actually exists. Without JS the code is still there and still
// selectable; nothing depends on this running.
//
// The text copied is the <code> textContent, which is the decoded source: the
// entities the build escaped (&lt;, &amp;) come back as the characters the
// reader wants to paste into an editor.
if (navigator.clipboard) {
  for (const btn of document.querySelectorAll('.code-copy')) {
    const code = btn.closest('.code-wrap')?.querySelector('code');
    if (!code) continue;
    btn.hidden = false;
    let reset;
    btn.addEventListener('click', () => {
      navigator.clipboard.writeText(code.textContent.replace(/\n$/, '')).then(() => {
        btn.textContent = 'Copiado';
        btn.dataset.done = '';
        clearTimeout(reset);
        reset = setTimeout(() => {
          btn.textContent = 'Copiar';
          delete btn.dataset.done;
        }, 1800);
      }).catch(() => { /* clipboard blocked; selecting the text still works */ });
    });
  }
}

// ---- Copy the email address ----
// Progressive enhancement: the button ships hidden and is only revealed where
// the clipboard API exists, so no-JS visitors never see a dead control. The
// mailto link next to it is the path that always works.
const copyBtn = document.querySelector('.mail-copy');
if (copyBtn && navigator.clipboard) {
  copyBtn.hidden = false;
  let reset;
  copyBtn.addEventListener('click', () => {
    navigator.clipboard.writeText(copyBtn.dataset.copy).then(() => {
      copyBtn.textContent = 'Copied';
      copyBtn.dataset.done = '';
      clearTimeout(reset);
      reset = setTimeout(() => {
        copyBtn.textContent = 'Copy';
        delete copyBtn.dataset.done;
      }, 1800);
    }).catch(() => { /* clipboard blocked; the mailto link still works */ });
  });
}

// ---- Projects: the animated figure follows the list ----
// Home page only. Each project has a scene in one SVG; the list on the right
// selects it. It advances by itself every DUR ms, but only while the section
// is on screen and the pointer/focus is not inside it. With reduced motion it
// never advances and the scenes show their finished state; clicks still work.
const pj = document.querySelector('[data-pj]');
if (pj) {
  const DUR = 7000;
  const fig = pj.querySelector('.pj-fig');
  const items = [...pj.querySelectorAll('.pj-item')];
  const scenes = [...fig.querySelectorAll('.scene')];
  const cap = fig.querySelector('[data-pj-cap]');
  const motion = fig.querySelector('[data-pj-motion]');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  pj.style.setProperty('--pj-dur', DUR + 'ms');

  let current = 0, timer = null, startedAt = 0, remaining = DUR;
  const holds = new Set(['offscreen']);

  const show = (n) => {
    current = n;
    fig.dataset.active = String(n);
    items.forEach((el, k) => {
      const on = k === n;
      el.classList.toggle('is-on', on);
      el.querySelector('.pj-btn').setAttribute('aria-pressed', String(on));
    });
    cap.textContent = items[n].querySelector('.pj-btn').dataset.cap;
    if (reduce) return;
    scenes.forEach(sc => sc.classList.remove('run'));
    void scenes[n].getBoundingClientRect();   // restart the scene's CSS animations
    scenes[n].classList.add('run');
    if (n === 2 && motion && motion.beginElementAt) motion.beginElementAt(1.8);
  };

  const arm = () => {
    clearTimeout(timer);
    if (reduce || holds.size) return;
    startedAt = performance.now();
    timer = setTimeout(() => { remaining = DUR; show((current + 1) % items.length); arm(); }, remaining);
  };
  const hold = (why) => {
    if (!holds.size && !reduce) remaining = Math.max(0, remaining - (performance.now() - startedAt));
    holds.add(why); clearTimeout(timer); pj.dataset.paused = '';
  };
  const release = (why) => {
    holds.delete(why);
    if (!holds.size) { delete pj.dataset.paused; arm(); }
  };

  items.forEach((el, k) => el.querySelector('.pj-btn').addEventListener('click', () => {
    if (k !== current) { show(k); remaining = DUR; }
  }));
  pj.addEventListener('pointerenter', () => hold('pointer'));
  pj.addEventListener('pointerleave', () => release('pointer'));
  pj.addEventListener('focusin', () => hold('focus'));
  pj.addEventListener('focusout', e => { if (!pj.contains(e.relatedTarget)) release('focus'); });

  if ('IntersectionObserver' in window) {
    let first = true;
    new IntersectionObserver(([e]) => {
      if (e.isIntersecting) {
        if (first) { first = false; show(current); }
        release('offscreen');
      } else hold('offscreen');
    }, { threshold: 0.3 }).observe(fig);
  } else { show(0); release('offscreen'); }
}
