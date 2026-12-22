// Demo only. Put in front of the app's own pages: where they would ask the app on your PC for settings and
// live values, they ask the demo page they sit in instead (host.js).
(function () {
  let host = null;
  try { host = top.SCDEMO || null; } catch { /* opened from somewhere else */ }
  if (!host) { if (top === window) location.replace('./'); return; }

  window.fetch = (url, opts) => {
    const path = String(url).replace(/^.*?(api\/[\w/]+).*$/, '$1');
    const body = opts && opts.body ? JSON.parse(opts.body) : null;
    const answer = host.request(path, body);
    return Promise.resolve({ ok: true, json: () => Promise.resolve(answer) });
  };
  window.WebSocket = function () {
    setTimeout(() => host.subscribe(window, (text) => { if (this.onmessage) this.onmessage({ data: text }); }), 0);
  };

  // The setup page: leave out what only makes sense with the app on your PC.
  if (!document.getElementById('saveGame')) return;
  document.head.insertAdjacentHTML('beforeend', `<style>
    #restart, #quit, .urlrow code, #copyCanvas, [data-act="copy"], #urls th:nth-child(2), #urls td:nth-child(2), #urls th:nth-child(4), #urls td:nth-child(4), .obs-only { display: none !important; }
  </style>`);
  const lede = document.querySelector('.lede');
  if (lede) lede.innerHTML = '<b>This is the demo.</b> It is the app\'s real setup page, running in your browser with a made-up game. Change anything, then use the buttons on the left to make things happen and watch your widgets react. Your setup is saved in this browser only. The addresses you would paste into OBS are left out here: the app on your PC gives you those.';
  // Section 01 is the link to the game: only its "Look" half applies here.
  const first = document.querySelector('section h2');
  if (first) {
    let el = first.nextElementSibling;
    for (; el && el.tagName !== 'H3'; el = el.nextElementSibling) el.classList.add('obs-only');
    if (el) el.classList.add('obs-only');
    first.lastChild.textContent = 'Choose the look';
  }
})();
