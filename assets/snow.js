/* Snow for the holidays, on every page of the site: from 8 December to 6 January.
   A page joins in by loading this file and by placing a button with its two names, hidden until the season comes:
   <button data-snow="Stop the snow|Let it snow" hidden></button>   (with a <span> inside, the name is also written on it)
   The visitor's choice is remembered and holds for the whole site. */
(() => {
  const FIRST = 1208, LAST = 106;                 // month and day of the first and of the last day with snow
  const today = new Date(), day = (today.getMonth() + 1) * 100 + today.getDate(), buttons = [...document.querySelectorAll("[data-snow]")];
  if (day < FIRST && day > LAST) return;

  /* ---------- on or off ---------- */
  const KEY = "snow", calm = matchMedia("(prefers-reduced-motion:reduce)");
  let choice = null;
  const read = () => { try { choice = localStorage.getItem(KEY) ?? choice; } catch { /* no storage: the choice lasts as long as the page */ } };
  const falling = () => choice ? choice === "on" : !calm.matches;      // no snow, unless asked for, where less motion is preferred
  const flake = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${[0, 60, 120, 180, 240, 300].map(a => `<path transform="rotate(${a} 12 12)" d="M12 12V2.600M9.500 4.700 12 7.100l2.500-2.400"/>`).join("")}</svg>`;

  function show() {
    for (const b of buttons) {
      const name = b.dataset.snow.split("|")[falling() ? 0 : 1], text = b.querySelector("span");
      if (text) text.textContent = name; else { b.title = name; b.setAttribute("aria-label", name); }
      b.classList.toggle("off", !falling());
      b.hidden = false;
    }
    falling() ? start() : stop();
  }

  /* ---------- the crystals ----------
     Six equal arms, each kind with its own twigs: [how far from the center, how long]. A thin cold edge keeps the white in sight on pale pages. */
  const KINDS = [[[.42, .30], [.70, .20]], [[.58, .36]], [[.50, .32], [.80, .14]], [[.34, .16], [.66, .30]]], EDGE = "rgba(58,96,140,.46)";
  function crystal(size, twigs, scale) {
    const c = document.createElement("canvas"), g = c.getContext("2d"), side = Math.ceil((size + 5) * scale), r = size / 2, arms = new Path2D(), w = Math.max(1.3, size * .082);
    c.width = c.height = side; g.scale(scale, scale); g.translate(side / scale / 2, side / scale / 2); g.lineCap = g.lineJoin = "round";
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3, at = (x, y) => [r * (x * Math.cos(a) - y * Math.sin(a)), r * (x * Math.sin(a) + y * Math.cos(a))];
      arms.moveTo(0, 0); arms.lineTo(...at(0, -1));
      for (const [far, long] of twigs) { arms.moveTo(...at(-long * .8, -far - long * .55)); arms.lineTo(...at(0, -far)); arms.lineTo(...at(long * .8, -far - long * .55)); }
    }
    g.strokeStyle = EDGE; g.lineWidth = w + 1.3; g.stroke(arms); g.strokeStyle = "#fff"; g.lineWidth = w; g.stroke(arms);
    return c;
  }
  function grain(size, scale) {
    const c = document.createElement("canvas"), g = c.getContext("2d"), side = Math.ceil((size + 3) * scale);
    c.width = c.height = side; g.scale(scale, scale); g.beginPath(); g.arc(side / scale / 2, side / scale / 2, size / 2, 0, 7); g.fillStyle = "#fff"; g.strokeStyle = EDGE; g.lineWidth = .8; g.stroke(); g.fill();
    return c;
  }

  /* ---------- the snowfall: one canvas above the page, that lets every click through ---------- */
  let canvas = null, stopFall = () => {};
  function start() {
    if (canvas) return;
    canvas = document.createElement("canvas"); canvas.className = "snowfall"; canvas.setAttribute("aria-hidden", "true"); document.body.append(canvas);
    const mine = canvas, g = mine.getContext("2d"), edge = 24, chance = (a, b) => a + Math.random() * (b - a);
    let W = 0, H = 0, scale = 1, flakes = [], pictures = [], id = 0, last = 0, top = scrollY;

    const make = () => {
      const near = Math.random() ** 1.7, size = near < .3 ? near / .3 * 4 | 0 : 1 + ((near - .3) / .7 * 4 | 0), kind = near < .3 ? size : size * 4 + (Math.random() * 4 | 0);      // the nearer, the larger and the faster
      return {x: chance(-edge, W + edge), y: chance(-edge, H + edge), near, kind, fall: 20 + near * 48 + chance(0, 14), sway: chance(8, 30), pace: chance(.35, .95), turn: chance(-.5, .5), at: chance(0, 7)};
    };
    const fit = () => {
      const w = mine.clientWidth, h = mine.clientHeight; if (!w || !h || w === W && h === H) return;
      flakes.forEach(f => { f.x *= w / (W || w); f.y *= h / (H || h); }); W = w; H = h;
      const s = Math.min(devicePixelRatio || 1, 2, Math.sqrt(9e6 / (W * H))); mine.width = Math.round(W * s); mine.height = Math.round(H * s);
      if (s !== scale || !pictures.length) { scale = s; pictures = [...[2.6, 3.4, 4.2, 5].map(z => grain(z, s)), ...[13, 17, 22, 28].flatMap(z => KINDS.map(k => crystal(z, k, s)))]; }
      const many = Math.round(Math.max(34, Math.min(170, W * H / 11500))); while (flakes.length < many) flakes.push(make()); flakes.length = many;
    };
    const wrap = (v, size) => { const all = size + 2 * edge; return ((v + edge) % all + all) % all - edge; };
    const frame = now => {
      id = requestAnimationFrame(frame);
      const t = now / 1000, dt = Math.min(.05, t - last), moved = scrollY - top, wind = Math.sin(t / 9) * 13; last = t; top = scrollY;
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, mine.width, mine.height);
      for (const f of flakes) {
        if ((f.y += f.fall * dt) > H + edge) f.x = chance(-edge, W + edge);
        f.y = wrap(f.y - moved * f.near * .35, H); f.x = wrap(f.x + wind * f.near * dt, W);      // the page scrolls behind the snow, so near flakes move a little with it
        const a = f.kind > 3 ? f.at + t * f.turn : 0, c = Math.cos(a), s = Math.sin(a), p = pictures[f.kind];
        g.setTransform(c, s, -s, c, (f.x + Math.sin(t * f.pace + f.at) * f.sway) * scale, f.y * scale); g.drawImage(p, -p.width / 2, -p.height / 2);
      }
    };
    const watch = new ResizeObserver(fit); watch.observe(mine); fit(); id = requestAnimationFrame(t => { last = t / 1000; frame(t); });
    if (!calm.matches) mine.animate([{opacity: 0}, {opacity: 1}], {duration: 900});
    stopFall = () => { watch.disconnect(); const end = () => { cancelAnimationFrame(id); mine.remove(); }; if (calm.matches) return end(); mine.animate([{opacity: 1}, {opacity: 0}], {duration: 300, fill: "forwards"}); setTimeout(end, 300); };
  }
  function stop() { if (canvas) { canvas = null; stopFall(); } }

  /* ---------- ready ---------- */
  const style = document.createElement("style");
  style.textContent = ".snowfall{position:fixed;left:0;top:0;width:100%;height:100vh;height:100lvh;z-index:9000;pointer-events:none}[data-snow].off svg{opacity:.45}@media print{.snowfall,[data-snow]{display:none!important}}";
  document.head.append(style);
  buttons.forEach(b => {
    b.insertAdjacentHTML("afterbegin", flake);
    b.addEventListener("click", () => { choice = falling() ? "off" : "on"; try { localStorage.setItem(KEY, choice); } catch { /* see above */ } show(); });
  });
  addEventListener("storage", e => { if (e.key === KEY) { choice = e.newValue; show(); } });      // the same choice in the other open pages
  addEventListener("pageshow", e => { if (e.persisted) { read(); show(); } });                    // and in a page reached with the Back button
  calm.addEventListener("change", show);
  read(); show();
})();
