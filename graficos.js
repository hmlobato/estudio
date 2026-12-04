// Gráficos em SVG puro, com dica ao passar o mouse ou o dedo (método do skill de dataviz: linhas de 2 px,
// grade discreta, um eixo só, legenda quando há duas séries ou mais).
(function () {
  const NS = "http://www.w3.org/2000/svg";
  const el = (tag, at = {}) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); return e; };
  const num = (v, casas = 0) => v == null || isNaN(v) ? "—" : Number(v).toLocaleString("pt-BR", { maximumFractionDigits: casas, minimumFractionDigits: 0 });
  const dataCurta = (d) => { const x = new Date(d.length <= 10 ? d + "T12:00:00" : d); return x.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }); };

  function escala(min, max, ticks = 4) {
    if (min === max) { max = min + 1; }
    const passo0 = (max - min) / ticks, mag = Math.pow(10, Math.floor(Math.log10(passo0)));
    const passo = [1, 2, 2.5, 5, 10].map(m => m * mag).find(p => p >= passo0);
    const lo = Math.floor(min / passo) * passo, hi = Math.ceil(max / passo) * passo;
    const vals = []; for (let v = lo; v <= hi + passo / 2; v += passo) vals.push(+v.toFixed(6));
    return { lo, hi, vals };
  }

  function dica(box, html, x, y) {
    let d = box.querySelector(".dica");
    if (!d) { d = document.createElement("div"); d.className = "dica"; box.appendChild(d); }
    d.innerHTML = html; d.style.display = "block";
    const w = d.offsetWidth, W = box.clientWidth;
    d.style.left = Math.max(0, Math.min(W - w, x + 12)) + "px";
    d.style.top = Math.max(0, y - d.offsetHeight - 8) + "px";
  }
  const esconder = (box) => { const d = box.querySelector(".dica"); if (d) d.style.display = "none"; };

  function legenda(series) {
    if (series.length < 2) return "";
    return '<div class="legenda">' + series.map(s => `<span><i style="background:${s.cor}"></i>${s.nome}</span>`).join("") + "</div>";
  }

  // Linha no tempo. series: [{nome, cor, pontos: [{x: "AAAA-MM-DD", y}]}]
  function linha(box, { series, altura = 220, formato = (v) => num(v), zero = false }) {
    box.classList.add("graf");
    box.innerHTML = legenda(series);
    const W = Math.max(280, box.clientWidth || 600), H = altura, m = { t: 10, r: 12, b: 26, l: 48 };
    const xs = [...new Set(series.flatMap(s => s.pontos.map(p => p.x)))].sort();
    if (!xs.length) { box.innerHTML = '<div class="vazio">Sem dados ainda.</div>'; return; }
    const ys = series.flatMap(s => s.pontos.map(p => p.y)).filter(v => v != null);
    const e = escala(zero ? Math.min(0, ...ys) : Math.min(...ys), Math.max(...ys));
    const t = (x) => new Date(x + "T12:00:00").getTime();
    const t0 = t(xs[0]), t1 = t(xs[xs.length - 1]) || t0 + 1;
    const X = (x) => m.l + (t1 === t0 ? 0.5 : (t(x) - t0) / (t1 - t0)) * (W - m.l - m.r);
    const Y = (y) => H - m.b - (y - e.lo) / (e.hi - e.lo) * (H - m.t - m.b);
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img" });
    const g = el("g", { class: "eixo" });
    e.vals.forEach(v => {
      g.appendChild(el("line", { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), class: "grade-l" }));
      const tx = el("text", { x: m.l - 8, y: Y(v) + 4, "text-anchor": "end" }); tx.textContent = formato(v); g.appendChild(tx);
    });
    const nT = Math.min(6, xs.length), passo = Math.max(1, Math.round((xs.length - 1) / (nT - 1 || 1)));
    xs.forEach((x, i) => {
      if (i % passo && i !== xs.length - 1) return;
      if (i !== xs.length - 1 && X(xs[xs.length - 1]) - X(x) < 44) return; // não encavala no rótulo do último dia
      const tx = el("text", { x: X(x), y: H - 6, "text-anchor": i === 0 ? "start" : i === xs.length - 1 ? "end" : "middle" });
      tx.textContent = dataCurta(x); g.appendChild(tx);
    });
    svg.appendChild(g);
    series.forEach(s => {
      const pts = s.pontos.filter(p => p.y != null);
      if (!pts.length) return;
      svg.appendChild(el("path", { d: pts.map((p, i) => (i ? "L" : "M") + X(p.x).toFixed(1) + " " + Y(p.y).toFixed(1)).join(""),
        fill: "none", stroke: s.cor, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }));
      if (pts.length < 3) pts.forEach(p => svg.appendChild(el("circle", { cx: X(p.x), cy: Y(p.y), r: 4, fill: s.cor })));
    });
    const cruz = el("line", { y1: m.t, y2: H - m.b, class: "cruz", visibility: "hidden" });
    svg.appendChild(cruz);
    const marcas = series.map(s => { const c = el("circle", { r: 4.5, fill: s.cor, stroke: "var(--surface)", "stroke-width": 2, visibility: "hidden" }); svg.appendChild(c); return c; });
    const alvo = el("rect", { x: m.l, y: 0, width: W - m.l - m.r, height: H - m.b, fill: "transparent" });
    svg.appendChild(alvo);
    const mover = (ev) => {
      const r = svg.getBoundingClientRect(), px = (ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left;
      const xv = px * W / r.width;
      let melhor = xs[0]; xs.forEach(x => { if (Math.abs(X(x) - xv) < Math.abs(X(melhor) - xv)) melhor = x; });
      cruz.setAttribute("x1", X(melhor)); cruz.setAttribute("x2", X(melhor)); cruz.setAttribute("visibility", "visible");
      let html = `<b>${dataCurta(melhor)}</b>`;
      series.forEach((s, i) => {
        const p = s.pontos.find(p => p.x === melhor);
        if (p && p.y != null) { marcas[i].setAttribute("cx", X(melhor)); marcas[i].setAttribute("cy", Y(p.y)); marcas[i].setAttribute("visibility", "visible"); }
        else marcas[i].setAttribute("visibility", "hidden");
        html += `<div class="l"><span class="ponto" style="background:${s.cor}"></span>${s.nome}: <b style="display:inline;margin:0">${p ? formato(p.y) : "—"}</b></div>`;
      });
      dica(box, html, X(melhor) * r.width / W, Y(Math.max(...series.map(s => (s.pontos.find(p => p.x === melhor) || {}).y ?? e.lo))) * r.height / H);
    };
    const sair = () => { cruz.setAttribute("visibility", "hidden"); marcas.forEach(c => c.setAttribute("visibility", "hidden")); esconder(box); };
    alvo.addEventListener("mousemove", mover); alvo.addEventListener("touchstart", mover, { passive: true }); alvo.addEventListener("touchmove", mover, { passive: true });
    alvo.addEventListener("mouseleave", sair); alvo.addEventListener("touchend", sair);
    box.appendChild(svg);
  }

  // Colunas por dia, uma série para cima e outra para baixo (polaridade: seguiram × deixaram).
  function divergente(box, { dias, cima, baixo, altura = 200 }) {
    box.classList.add("graf");
    box.innerHTML = legenda([cima, baixo]);
    if (!dias.length) { box.innerHTML = '<div class="vazio">Sem dados ainda.</div>'; return; }
    const W = Math.max(280, box.clientWidth || 600), H = altura, m = { t: 8, r: 8, b: 24, l: 40 };
    const max = Math.max(1, ...cima.valores.map(v => v || 0)), min = -Math.max(1, ...baixo.valores.map(v => v || 0));
    const e = escala(min, max, 4);
    const Y = (y) => H - m.b - (y - e.lo) / (e.hi - e.lo) * (H - m.t - m.b);
    const bw = (W - m.l - m.r) / dias.length, larg = Math.max(2, Math.min(18, bw - 2));
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img" });
    const g = el("g", { class: "eixo" });
    e.vals.forEach(v => {
      g.appendChild(el("line", { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), class: v === 0 ? "base" : "grade-l" }));
      const tx = el("text", { x: m.l - 8, y: Y(v) + 4, "text-anchor": "end" }); tx.textContent = num(Math.abs(v)); g.appendChild(tx);
    });
    const passo = Math.max(1, Math.round(dias.length / 6));
    dias.forEach((d, i) => { if (i % passo) return; const tx = el("text", { x: m.l + bw * i + bw / 2, y: H - 6, "text-anchor": "middle" }); tx.textContent = dataCurta(d); g.appendChild(tx); });
    svg.appendChild(g);
    const barra = (x, y0, y1, cor) => {
      const h = Math.abs(Y(y1) - Y(y0)); if (h < 0.5) return;
      const r = Math.min(4, larg / 2, h);
      const topo = Math.min(Y(y0), Y(y1)), praCima = y1 > y0;
      const d = praCima
        ? `M${x} ${topo + h} V${topo + r} Q${x} ${topo} ${x + r} ${topo} H${x + larg - r} Q${x + larg} ${topo} ${x + larg} ${topo + r} V${topo + h} Z`
        : `M${x} ${topo} V${topo + h - r} Q${x} ${topo + h} ${x + r} ${topo + h} H${x + larg - r} Q${x + larg} ${topo + h} ${x + larg} ${topo + h - r} V${topo} Z`;
      svg.appendChild(el("path", { d, fill: cor }));
    };
    dias.forEach((d, i) => {
      const x = m.l + bw * i + (bw - larg) / 2;
      barra(x, 0, cima.valores[i] || 0, cima.cor);
      barra(x, 0, -(baixo.valores[i] || 0), baixo.cor);
    });
    const alvo = el("rect", { x: m.l, y: 0, width: W - m.l - m.r, height: H - m.b, fill: "transparent" });
    svg.appendChild(alvo);
    const mover = (ev) => {
      const r = svg.getBoundingClientRect(), px = ((ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left) * W / r.width;
      const i = Math.max(0, Math.min(dias.length - 1, Math.floor((px - m.l) / bw)));
      const s = (cima.valores[i] || 0) - (baixo.valores[i] || 0);
      dica(box, `<b>${dataCurta(dias[i])}</b><div class="l"><span class="ponto" style="background:${cima.cor}"></span>${cima.nome}: ${num(cima.valores[i])}</div>` +
        `<div class="l"><span class="ponto" style="background:${baixo.cor}"></span>${baixo.nome}: ${num(baixo.valores[i])}</div><div class="l">Saldo: <b style="display:inline;margin:0">${s > 0 ? "+" : ""}${num(s)}</b></div>`,
        (m.l + bw * i + bw / 2) * r.width / W, Y(cima.valores[i] || 0) * r.height / H);
    };
    alvo.addEventListener("mousemove", mover); alvo.addEventListener("touchstart", mover, { passive: true }); alvo.addEventListener("touchmove", mover, { passive: true });
    alvo.addEventListener("mouseleave", () => esconder(box)); alvo.addEventListener("touchend", () => esconder(box));
    box.appendChild(svg);
  }

  // Barras horizontais com rótulo e valor diretos (uma série).
  function barras(box, { itens, cor = "var(--s1)", formato = (v) => num(v) }) {
    box.classList.add("graf");
    if (!itens.length) { box.innerHTML = '<div class="vazio">Sem dados ainda.</div>'; return; }
    const max = Math.max(...itens.map(i => i.valor || 0), 1);
    box.innerHTML = itens.map(i => `
      <div style="display:grid;grid-template-columns:minmax(90px,34%) 1fr auto;gap:10px;align-items:center;margin:6px 0" title="${i.rotulo}: ${formato(i.valor)}${i.extra ? " · " + i.extra : ""}">
        <span class="small" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${i.rotulo}</span>
        <span style="height:12px;background:var(--surface-2);border-radius:0 4px 4px 0;overflow:hidden">
          <i style="display:block;height:100%;width:${Math.max(1, (i.valor || 0) / max * 100)}%;background:${i.cor || cor};border-radius:0 4px 4px 0"></i></span>
        <span class="small" style="font-variant-numeric:tabular-nums;font-weight:600">${formato(i.valor)}${i.anterior != null ? ` <span class="muted" style="font-weight:500">(antes ${formato(i.anterior)})</span>` : ""}</span>
      </div>`).join("");
  }

  // Mapa de calor em grade (linhas × colunas). Sequencial: um tom, claro → escuro pela intensidade.
  // Com `centro`, divergente: abaixo do centro um tom, acima outro, cinza no centro. Célula vazia fica tracejada.
  // valores[i][j] = número ou null; dica(i, j) devolve o HTML da dica; rotulo(i, j) o texto dentro da célula.
  function calor(box, { linhas, colunas, valores, dica: textoDica, rotulo = () => "", centro = null, apagar = () => false,
    cor = "var(--s1)", corBaixo = "var(--s2)", passoColuna = 1 }) {
    box.classList.add("graf");
    const vals = valores.flat().filter(v => v != null);
    if (!vals.length) { box.innerHTML = '<div class="vazio">Sem dados ainda.</div>'; return; }
    const max = Math.max(...vals), min = Math.min(...vals);
    const fundo = (v, i, j) => {
      if (v == null) return "transparent";
      let p, c = cor;
      if (centro == null) p = max === min ? 60 : 4 + 96 * Math.pow((v - min) / (max - min), 1.6);  // curva: separa o topo
      else {
        const lado = v >= centro ? Math.max(max - centro, 1e-9) : Math.max(centro - min, 1e-9);
        p = Math.min(100, 30 + 70 * Math.abs(v - centro) / lado); c = v >= centro ? cor : corBaixo;
      }
      if (apagar(i, j)) p = p * 0.35;
      return `color-mix(in srgb, ${c} ${p.toFixed(0)}%, var(--surface-2))`;
    };
    const tinta = (v, i, j) => {
      if (v == null) return "var(--text-2)";
      const p = centro == null ? (max === min ? 0.6 : (v - min) / (max - min)) : Math.abs(v - centro) / Math.max(max - centro, centro - min, 1e-9);
      return p > 0.6 && !apagar(i, j) ? "#fff" : "var(--text)";
    };
    const cab = colunas.map((c, j) => `<span class="calor-c">${j % passoColuna ? "" : c}</span>`).join("");
    box.innerHTML = `<div class="calor" style="grid-template-columns:auto repeat(${colunas.length},minmax(0,1fr))">
      <span></span>${cab}
      ${linhas.map((l, i) => `<span class="calor-l">${l}</span>` + colunas.map((_, j) => {
        const v = valores[i][j];
        return `<span class="calor-x${v == null ? " vazio-x" : ""}" data-i="${i}" data-j="${j}" style="background:${fundo(v, i, j)};color:${tinta(v, i, j)}">${rotulo(i, j)}</span>`;
      }).join("")).join("")}</div>`;
    const grade = box.querySelector(".calor");
    const mover = (ev) => {
      const alvo = (ev.touches ? document.elementFromPoint(ev.touches[0].clientX, ev.touches[0].clientY) : ev.target);
      const x = alvo && alvo.closest && alvo.closest(".calor-x");
      if (!x) { esconder(box); return; }
      const rb = box.getBoundingClientRect(), rx = x.getBoundingClientRect();
      dica(box, textoDica(+x.dataset.i, +x.dataset.j), rx.left - rb.left + rx.width / 2, rx.top - rb.top);
    };
    grade.addEventListener("mousemove", mover); grade.addEventListener("touchstart", mover, { passive: true });
    grade.addEventListener("mouseleave", () => esconder(box)); grade.addEventListener("touchend", () => esconder(box));
  }

  window.Graf = { linha, divergente, barras, calor, num, dataCurta };
})();
