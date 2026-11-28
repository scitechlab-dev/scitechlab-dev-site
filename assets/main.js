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

// ---- Side column: mark the section in view ----
// Home page only. Sets aria-current on the matching side-nav link so the
// reader always sees where they are; without JS the links simply work.
const sideLinks = document.querySelectorAll('.side-nav a[href^="#"]');
if (sideLinks.length && 'IntersectionObserver' in window) {
  const byId = new Map();
  sideLinks.forEach(a => byId.set(a.getAttribute('href').slice(1), a));
  const spy = new IntersectionObserver(entries => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      sideLinks.forEach(a => a.removeAttribute('aria-current'));
      byId.get(e.target.id)?.setAttribute('aria-current', 'true');
    }
  }, { rootMargin: '-35% 0px -60% 0px' });
  byId.forEach((_, id) => { const s = document.getElementById(id); if (s) spy.observe(s); });
}
