// Demo only. Stands in for the app: the widget pages ask for their setup and live values, and get the
// recording in demo-data.js instead, played on a loop. Every frame is made-up data.
(function () {
  let host = null;
  try { host = top.DEMO ? top : null; } catch { /* opened from somewhere else */ }
  if (!host) return;
  const D = host.DEMO, frames = D.frames;
  let i = 0;
  function stateNow() {
    const t = host.demoTime();
    if (frames[i].at > t) i = 0;
    while (i + 1 < frames.length && frames[i + 1].at <= t) i++;
    const f = frames[i], s = JSON.parse(JSON.stringify(f.state));
    // Move the recorded clock times to today, so countdowns and the stream clock read as they did.
    const shift = Date.now() - (D.recordedAt + f.at);
    if (s.session && s.session.startedAt) s.session.startedAt += shift;
    if (s.contract && s.contract.endsAt) s.contract.endsAt += shift;
    return s;
  }
  window.fetch = () => Promise.resolve({ json: () => Promise.resolve({ config: D.config, state: stateNow() }) });
  window.WebSocket = function () {
    const send = (msg) => { if (this.onmessage) this.onmessage({ data: JSON.stringify(msg) }); };
    setTimeout(() => send(D.config), 0);
    setInterval(() => send({ type: 'state', state: stateNow() }), 100);
  };
})();
