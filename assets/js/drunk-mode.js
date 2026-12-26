(() => {
    const scriptUrl = document.currentScript.src;
    const page = location.pathname.slice(new URL('../../', scriptUrl).pathname.length);
    if (!['', 'index.html', 'calculator/', 'calculator/index.html', 'TravelPhotography/', 'TravelPhotography/index.html'].includes(page)) return;
    const cssUrl = new URL('../css/drunk-mode.css', scriptUrl).href;
    if (![...document.querySelectorAll('link[rel="stylesheet"]')].some(link => link.href === cssUrl)) { const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = cssUrl; document.head.append(link); }
    let controls = document.querySelector('.drunk-controls');
    if (!controls) { controls = document.createElement('div'); controls.className = 'drunk-controls'; controls.innerHTML = '<p id="drunk-note" hidden>Maybe the page had one too many.</p><button id="drunk-toggle" type="button" aria-pressed="false">Drunk Mode</button>'; document.body.append(controls); }
    const toggle = document.getElementById('drunk-toggle');
    const note = document.getElementById('drunk-note');
    const menu = document.querySelector('.nav-menu');
    if (menu) { const item = document.createElement('li'); item.className = 'drunk-menu-item'; item.append(toggle); menu.append(item); } else { document.querySelector('header')?.append(toggle); }
    const portrait = document.querySelector('.portrait');
    if (portrait) { const wrap = document.createElement('div'); wrap.className = 'drunk-portrait-wrap'; portrait.replaceWith(wrap); wrap.append(portrait, note); }
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const key = 'yuhan-drunk-mode';
    const params = new URLSearchParams(location.search);
    let enabled = false;
    try { const saved = localStorage.getItem(key); enabled = saved === null ? params.get('dm') === '1' : saved === '1'; } catch (_) { enabled = params.get('dm') === '1'; }
    const cursor = document.createElement('div');
    cursor.className = 'drunk-cursor'; cursor.textContent = '➤'; cursor.setAttribute('aria-hidden', 'true'); cursor.hidden = true; document.body.append(cursor);
  let x = 0, y = 0, tx = 0, ty = 0, seen = false, frame = 0, timer = 0, effectEnd = 0, noteTimer = 0, angle = 0, targetAngle = Math.random() * 360, nextTurn = 0;
    const messages = ['Maybe the page had one too many.', 'Was that a double take?', 'The room seems to be moving.', 'One more sip of pixels.', 'I swear that button moved.', 'Which way is up again?', 'I think my pixels need a nap.'];
      function showNote(message) { clearTimeout(noteTimer); note.textContent = message; note.hidden = false; noteTimer = setTimeout(() => { note.hidden = true; }, 2400); }
  function tick(now) { if (!enabled || reduced.matches) return; x += (tx - x) * 0.055; y += (ty - y) * 0.055; if (now >= nextTurn) { targetAngle = Math.random() * 360; nextTurn = now + 1200 + Math.random() * 1800; } angle = (angle + (((targetAngle - angle + 540) % 360) - 180) * 0.035 + 360) % 360; cursor.style.transform = `translate3d(${x}px, ${y}px, 0) rotate(${angle}deg)`; frame = requestAnimationFrame(tick); }
      document.addEventListener('pointermove', event => { if (!enabled || reduced.matches || event.pointerType !== 'mouse') return; tx = event.clientX; ty = event.clientY; if (!seen) { x = tx; y = ty; seen = true; } cursor.hidden = false; });
    document.addEventListener('pointerleave', () => { cursor.hidden = true; seen = false; });
    function apparition() { if (!enabled || reduced.matches) return; const choices = [...document.querySelectorAll('h1, h2, img')].filter(el => { const r = el.getBoundingClientRect(); return !controls.contains(el) && !el.classList.contains('drunk-apparition') && r.width > 30 && r.width < 600 && r.height > 15 && r.height < 350 && r.top >= 0 && r.bottom < innerHeight && r.left >= 0 && r.right < innerWidth; }); if (choices.length) { const el = choices[Math.floor(Math.random() * choices.length)]; const r = el.getBoundingClientRect(); const copy = el.cloneNode(true); copy.querySelectorAll('[id]').forEach(child => child.removeAttribute('id')); copy.removeAttribute('id'); copy.className = 'drunk-apparition'; copy.setAttribute('aria-hidden', 'true'); copy.inert = true; const style = getComputedStyle(el); Object.assign(copy.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, font: style.font, color: style.color }); document.body.append(copy); setTimeout(() => copy.remove(), 2600); } const effect = ['drunk-haze', 'drunk-double', 'drunk-tilt'][Math.floor(Math.random() * 3)]; document.body.classList.add(effect); showNote(messages[Math.floor(Math.random() * messages.length)]); effectEnd = setTimeout(() => document.body.classList.remove(effect), 2200); timer = setTimeout(apparition, 5000 + Math.random() * 5000); }
    function setMode(on) { enabled = on; document.body.classList.toggle('is-drunk', on); toggle.setAttribute('aria-pressed', String(on)); toggle.textContent = on ? 'Exit Drunk Mode' : 'Drunk Mode'; clearTimeout(noteTimer); note.hidden = true; if (on) showNote(messages[0]); try { localStorage.setItem(key, on ? '1' : '0'); } catch (_) {} if (location.protocol === 'file:' && new URL(location.href).searchParams.has('dm')) { const url = new URL(location.href); url.searchParams.set('dm', on ? '1' : '0'); try { history.replaceState(null, '', url.href); } catch (_) {} } clearTimeout(timer); clearTimeout(effectEnd); cancelAnimationFrame(frame); document.body.classList.remove('drunk-haze', 'drunk-double', 'drunk-tilt'); document.querySelectorAll('.drunk-apparition').forEach(el => el.remove()); cursor.hidden = true; seen = false; if (on && !reduced.matches) { frame = requestAnimationFrame(tick); timer = setTimeout(apparition, 3500 + Math.random() * 3000); } }
    toggle.addEventListener('click', () => setMode(!enabled));
    document.addEventListener('keydown', event => { if (event.key === 'Escape' && enabled && !document.querySelector('dialog[open]')) setMode(false); });
    reduced.addEventListener('change', () => setMode(enabled));
    addEventListener('storage', event => { if (event.key === key) setMode(event.newValue === '1'); });
    document.addEventListener('click', event => { if (location.protocol !== 'file:' || !(event.target instanceof Element)) return; const a = event.target.closest('a[href]'); if (!a) return; const original = a.getAttribute('href'); if (original.startsWith('#')) return; const url = new URL(a.href); const root = new URL('../../', scriptUrl).pathname; if (url.protocol !== 'file:' || !url.pathname.startsWith(root)) return; url.searchParams.set('dm', enabled ? '1' : '0'); a.href = url.href; setTimeout(() => a.setAttribute('href', original), 0); }, true);
    setMode(enabled);
    addEventListener('pageshow', event => { if (!event.persisted) return; try { const saved = localStorage.getItem(key); if (saved !== null && (saved === '1') !== enabled) setMode(saved === '1'); } catch (_) {} });

})();