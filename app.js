// Portal do Estúdio · lê dados.json (no Mac, `portal.py servir`) ou dados.enc.json (GitHub Pages, cifrado).
(function () {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const app = $("#app");
  const { num, dataCurta } = Graf;
  let D = null;

  // ------------------------------------------------------------------ utilidades
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const md = (texto) => {
    if (!texto) return "";
    const html = window.marked ? marked.parse(texto, { mangle: false, headerIds: false }) : "<pre>" + esc(texto) + "</pre>";
    const limpo = window.DOMPurify ? DOMPurify.sanitize(html) : html;
    return limpo.replace(/<table>/g, '<div class="tab"><table>').replace(/<\/table>/g, "</table></div>");
  };
  const hoje = () => new Date(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
  const dias = (iso) => iso ? Math.round((new Date(iso.slice(0, 10) + "T12:00:00") - new Date(hoje().toDateString() + " 12:00")) / 864e5) : null;
  const quando = (iso) => {
    if (!iso) return "";
    const d = dias(iso);
    if (d === 0) return "hoje"; if (d === 1) return "amanhã"; if (d === -1) return "ontem";
    if (d > 1 && d < 7) return `em ${d} dias`; if (d < -1 && d > -15) return `há ${-d} dias`;
    return dataCurta(iso);
  };
  const pct = (v, casas = 1) => v == null ? "—" : num(v, casas) + "%";
  const etapa = (id) => D.etapas.find(e => e.id === id) || { nome: id };
  const coluna = (id) => D.colunas.find(c => c.id === id) || { nome: id };
  const corCol = (id) => `var(--col-${id})`;
  const card = (id) => D.cards.find(c => c.id === id);
  const link = (id) => card(id) ? `<a href="#/card/${encodeURIComponent(id)}">${esc(id)}</a>` : esc(id);
  const comLinks = (txt) => esc(txt).replace(/\b(B-\d{3}|LI-\d{3})\b/g, (m) => card(m) ? `<a href="#/card/${m}">${m}</a>` : m);
  const pref = {
    ler(k, pad) { try { const v = localStorage.getItem("portal:" + k); return v == null ? pad : JSON.parse(v); } catch (e) { return pad; } },
    gravar(k, v) { try { localStorage.setItem("portal:" + k, JSON.stringify(v)); } catch (e) { /* sem armazenamento */ } },
  };

  // ------------------------------------------------------------------ dados e senha
  const b64 = (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const deB = (u) => btoa(String.fromCharCode(...u));
  async function chaveDaSenha(senha, pacote) {
    const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(senha), "PBKDF2", false, ["deriveBits"]);
    return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: b64(pacote.sal), iterations: pacote.iteracoes }, base, 512));
  }
  async function abrir(pacote, bits) {
    const iv = b64(pacote.iv), cifra = b64(pacote.dados);
    const kMac = await crypto.subtle.importKey("raw", bits.slice(32), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    const junto = new Uint8Array(iv.length + cifra.length); junto.set(iv); junto.set(cifra, iv.length);
    if (!await crypto.subtle.verify("HMAC", kMac, b64(pacote.mac), junto)) throw new Error("senha");
    const kAes = await crypto.subtle.importKey("raw", bits.slice(0, 32), { name: "AES-CBC" }, false, ["decrypt"]);
    const gz = await crypto.subtle.decrypt({ name: "AES-CBC", iv }, kAes, cifra);
    const txt = await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
    return JSON.parse(txt);
  }
  async function carregar() {
    // No Mac (portal.py servir) há dados.json em claro; publicado, só o cifrado.
    if (!location.hostname.endsWith("github.io")) {
      const claro = await fetch("dados.json", { cache: "no-store" }).catch(() => null);
      if (claro && claro.ok) return claro.json();
    }
    const r = await fetch("dados.enc.json", { cache: "no-store" });
    if (!r.ok) throw new Error("Sem dados publicados ainda.");
    const pacote = await r.json();
    const guardada = pref.ler("chave", null);
    if (guardada && guardada.sal === pacote.sal) {
      try { return await abrir(pacote, b64(guardada.bits)); } catch (e) { pref.gravar("chave", null); }
    }
    return pedirSenha(pacote);
  }
  function pedirSenha(pacote) {
    return new Promise((ok) => {
      app.innerHTML = `<div class="portao"><form>
        <div><div class="serif" style="font-size:24px">Estúdio</div><div class="muted small">Portal da agência · dados cifrados</div></div>
        <input type="password" autocomplete="current-password" placeholder="Senha do portal" aria-label="Senha do portal" required>
        <label class="check"><input type="checkbox" checked> Lembrar neste aparelho</label>
        <button class="btn">Entrar</button><div class="erro-txt" role="alert"></div></form></div>`;
      const f = $("form", app), btn = $("button", f), err = $(".erro-txt", f);
      $("input[type=password]", f).focus();
      f.addEventListener("submit", async (ev) => {
        ev.preventDefault(); btn.disabled = true; err.textContent = ""; btn.textContent = "Abrindo…";
        try {
          const bits = await chaveDaSenha($("input[type=password]", f).value, pacote);
          const dados = await abrir(pacote, bits);
          if ($("input[type=checkbox]", f).checked) pref.gravar("chave", { sal: pacote.sal, bits: deB(bits) });
          ok(dados);
        } catch (e) { err.textContent = "Senha errada."; btn.disabled = false; btn.textContent = "Entrar"; }
      });
    });
  }

  // ------------------------------------------------------------------ casca
  const ABAS = [["", "Visão geral"], ["quadro", "Quadro"], ["lista", "Lista"], ["metricas", "Métricas"],
    ["decisoes", "Decisões"], ["docs", "Documentos"], ["dados", "Dados"]];
  function casca(ativa, corpo) {
    $("nav.abas").innerHTML = ABAS.map(([h, n]) => `<a href="#/${h}" ${h === ativa ? 'aria-current="page"' : ""}>${n}</a>`).join("");
    app.innerHTML = corpo;
    window.scrollTo(0, 0);
  }
  const cabeca = (titulo, sub = "") => `<div class="cabeca"><div><h1>${titulo}</h1>${sub ? `<p class="muted">${sub}</p>` : ""}</div>
    <div class="carimbo">Dados de ${new Date(D.gerado_em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</div></div>`;

  // ------------------------------------------------------------------ cartão
  function proximoPasso(c) {
    const ped = (c.pedidos || []).find(g => !g.atendido);
    const dec = (c.decisoes || []).map(id => D.decisoes.find(d => d.id === id)).find(d => d && d.estado === "aguardando");
    const ag = (c.agenda || []).filter(a => a.data && dias(a.data) >= 0).sort((a, b) => a.data.localeCompare(b.data))[0];
    if (c.etapa === "publicado") {
      const l = c.leituras || {};
      if (l.d7 && dias(l.d7) >= 0) return `D+7 ${quando(l.d7)}`;
      return c.publicado_em ? `No ar desde ${dataCurta(c.publicado_em)}` : "No ar";
    }
    if (ped) return `Espera ${ped.id} · ${ped.tempo || "material"}${ped.aberto_em ? ` · aberto ${quando(ped.aberto_em)}` : ""}`;
    if (dec) return `Espera resposta de ${dec.id}`;
    if (ag) return `${ag.onde === "LinkedIn" ? "Post" : ag.onde} ${quando(ag.data)} (${esc(ag.dia)})`;
    if (c.etapa === "pronto") return "Pronto, sem data na pauta";
    return "";
  }
  function cartao(c) {
    const m = (c.metricas || [])[0];
    const chips = [];
    if (c.plataforma === "linkedin") chips.push('<span class="chip">LinkedIn</span>');
    if (c.trial) chips.push('<span class="chip hi">Trial</span>');
    if (c.papel) chips.push(`<span class="chip">${esc(c.papel)}</span>`);
    if (c.formato) chips.push(`<span class="chip" title="${esc(c.formato)}">${esc(c.formato.split(/[,;(]/)[0].slice(0, 28))}</span>`);
    if (c.etapa_fonte === "inferida" && !c.arquivada) chips.push('<span class="chip alerta" title="Etapa inferida do texto; falta a coluna Etapa">inferida</span>');
    const passo = proximoPasso(c);
    return `<a class="cartao" href="#/card/${encodeURIComponent(c.id)}" style="--cor:${corCol(c.coluna)}">
      <div class="topo-c"><span class="id">${esc(c.id.length > 12 ? "avulsa" : c.id)}</span>${c.ice ? `<span>· ICE ${c.ice}</span>` : ""}
        ${["pauta", "producao"].includes(c.coluna) ? `<span style="margin-left:auto">${esc(etapa(c.etapa).nome)}</span>` : ""}</div>
      <div class="tit">${esc(c.titulo)}</div>
      ${chips.length ? `<div class="chips">${chips.join("")}</div>` : ""}
      ${m ? `<div class="nums"><span><b>${num(m.views)}</b> views</span><span><b>${pct(m.envios_pct, 2)}</b> envios</span><span><b>${num(m.seguidores)}</b> seg.</span></div>` : ""}
      ${passo ? `<div class="prox">→ <span>${passo}</span></div>` : ""}</a>`;
  }

  // ------------------------------------------------------------------ visão geral
  function visao() {
    const P = D.painel, seg = D.series.seguidores, ult = seg[seg.length - 1];
    const meta = (P.metas || []).find(m => m.alvo === 30000) || { alvo: 30000, prazo: "2027-02-28" };
    const sem = Object.fromEntries((P.semana || []).map(s => [s.metrica, s]));
    const tile = (s, rot, fmt = (v) => num(v), fmtDelta = null) => {
      if (!s) return "";
      const d = s.anterior == null || s.atual == null ? null : s.atual - s.anterior;
      const bom = d == null || d === 0 ? "neutro" : (d > 0) === (s.bom === "sobe") ? "bom" : "ruim";
      return `<div class="bloco tile"><span class="rot">${rot}</span><span class="num">${fmt(s.atual)}</span>
        <span class="det">${d == null ? "7 dias" : `<span class="delta ${bom}">${d > 0 ? "▲" : d < 0 ? "▼" : "="} ${(fmtDelta || fmt)(Math.abs(d))}</span> vs. 7 dias antes`}</span></div>`;
    };
    const progresso = ult ? Math.min(100, ult.seguidores / meta.alvo * 100) : 0;
    const aguardando = D.decisoes.filter(d => d.estado === "aguardando");
    const pedidos = D.pedidos.filter(g => !g.atendido);
    const fila = D.cards.filter(c => ["pronto", "material", "producao"].includes(c.coluna) && !c.arquivada);
    const rel = (P.relatorio || []);
    const rotinas = P.rotinas || [];
    casca("", cabeca("Visão geral", "O que está na fila, o que espera você e como a conta anda.") + `
      <div class="grade g4">
        <div class="bloco tile"><span class="rot">Seguidores</span><span class="num">${ult ? num(ult.seguidores) : "—"}</span>
          <span class="det">Meta ${num(meta.alvo)} até ${new Date(meta.prazo + "T12:00").toLocaleDateString("pt-BR")} · ${num(progresso, 1)}%</span>
          <div class="barra" role="img" aria-label="${num(progresso, 1)}% da meta"><i style="width:${progresso}%"></i></div></div>
        ${tile(sem.saldo, "Saldo da semana", (v) => (v > 0 ? "+" : "") + num(v), (v) => num(v))}
        ${tile(sem.views, "Views na semana")}
        ${tile(sem.pct_fora_da_base, "Views de fora da base", (v) => pct(v), (v) => num(v, 1) + " p.p.")}
      </div>
      <div class="grade g3" style="margin-top:16px">
        <div class="bloco"><div class="bloco-cab"><h2>Espera você</h2><a class="small muted" href="#/decisoes">decisões</a></div>
          ${aguardando.length || pedidos.length ? `<ul class="lista">
            ${aguardando.map(d => `<li><span class="marca-l">${d.id}</span><span class="small">${comLinks(d.proposta.split(". ")[0].slice(0, 160))}.</span></li>`).join("")}
            ${pedidos.map(g => `<li><span class="marca-l">${g.id}</span><span class="small">Gravar ou mandar: ${comLinks(g.peca)} · ${esc(g.tempo)}${g.aberto_em ? ` · aberto ${quando(g.aberto_em)}` : ""}</span></li>`).join("")}
          </ul>` : '<div class="vazio">Nada esperando você.</div>'}</div>
        <div class="bloco"><div class="bloco-cab"><h2>Próximas</h2><a class="small muted" href="#/doc/proximas">pauta</a></div>
          ${(P.proximas || []).length ? `<ul class="lista">${P.proximas.map(p => `<li><span class="marca-l">${p.id ? link(p.id) : p.ordem}</span>
            <span class="small"><b>${esc(p.titulo)}</b>${p.papel ? ` <span class="muted">(${esc(p.papel)})</span>` : ""}<br><span class="muted">${esc(p.texto).slice(0, 200)}</span></span></li>`).join("")}</ul>` : '<div class="vazio">Sem pauta.</div>'}</div>
        <div class="bloco"><div class="bloco-cab"><h2>Fila agora</h2><a class="small muted" href="#/quadro">quadro</a></div>
          ${fila.length ? `<ul class="lista">${fila.map(c => `<li><span class="ponto" style="background:${corCol(c.coluna)};margin-top:6px"></span>
            <span class="small"><a href="#/card/${encodeURIComponent(c.id)}"><b>${esc(c.titulo)}</b></a><br><span class="muted">${esc(etapa(c.etapa).nome)}${proximoPasso(c) ? " · " + proximoPasso(c) : ""}</span></span></li>`).join("")}</ul>` : '<div class="vazio">Fila vazia.</div>'}</div>
      </div>
      <div class="grade g2" style="margin-top:16px">
        <div class="bloco"><div class="bloco-cab"><h2>Seguidores</h2><a class="small muted" href="#/metricas">métricas</a></div><div id="g-seg"></div></div>
        <div class="bloco"><div class="bloco-cab"><h2>Relatório do dia</h2><a class="small muted" href="#/doc/relatorio-${rel[0] ? rel[0].dia : ""}">${rel[0] ? dataCurta(rel[0].dia) : ""}</a></div>
          ${rel.length ? `<ul class="lista">${rel.map(r => `<li><span class="chip ${r.secao === "atencao" ? "alerta" : ""}">${r.secao === "atencao" ? "atenção" : "resumo"}</span><span class="small">${comLinks(r.texto)}</span></li>`).join("")}</ul>` : '<div class="vazio">Sem relatório.</div>'}</div>
      </div>
      <div class="grade g2" style="margin-top:16px">
        <div class="bloco"><h2>Stories de hoje e amanhã</h2>
          ${(P.story_hoje || []).length ? `<ul class="lista">${P.story_hoje.map(s => `<li><span class="chip">${esc(s.quando)}</span><span class="small"><b>${esc(s.tipo)}</b> · ${esc(s.telas)} telas<br>${comLinks(s.assunto)}${s.sticker ? `<br><span class="muted">Sticker: ${esc(s.sticker)}</span>` : ""}</span></li>`).join("")}</ul>` : '<div class="vazio">Sem Story na pauta para hoje.</div>'}</div>
        <div class="bloco"><div class="bloco-cab"><h2>Rotinas</h2><a class="small muted" href="#/dados">saúde dos dados</a></div>
          <ul class="lista">${rotinas.map(r => { const atrasada = r.dias_desde == null || r.dias_desde > 2;
            return `<li><span class="chip ${atrasada ? "alerta" : "ok"}">${atrasada ? "⚠ atrasada" : "✓ em dia"}</span><span class="small"><b>${esc(r.rotina)}</b> · ${esc(r.cadencia)}<br><span class="muted">última ${r.ultima ? quando(r.ultima.slice(0, 10)) : "nunca"}${r.erros ? ` · ${r.erros} erro(s)` : ""}</span></span></li>`; }).join("")}</ul></div>
      </div>`);
    Graf.linha($("#g-seg"), { series: [{ nome: "Seguidores", cor: "var(--s1)", pontos: seg.map(p => ({ x: p.data, y: p.seguidores })) }], altura: 200 });
  }

  // ------------------------------------------------------------------ quadro
  function filtrar(lista, f) {
    const q = (f.q || "").toLowerCase();
    return lista.filter(c => (f.plat === "todas" || c.plataforma === f.plat) && (!q || (c.id + " " + c.titulo + " " + c.ideia + " " + c.formato + " " + c.estado).toLowerCase().includes(q)));
  }
  function filtros(f, extra = "") {
    return `<div class="filtros">
      <div class="seg" role="group" aria-label="Plataforma">${[["todas", "Todas"], ["instagram", "Instagram"], ["linkedin", "LinkedIn"]].map(([v, n]) =>
        `<button data-plat="${v}" aria-pressed="${f.plat === v}">${n}</button>`).join("")}</div>
      <input class="busca" type="search" placeholder="Buscar por ID, título, formato…" value="${esc(f.q || "")}" aria-label="Buscar">${extra}</div>`;
  }
  function ligarFiltros(f, chave, redesenhar) {
    app.querySelectorAll("[data-plat]").forEach(b => b.addEventListener("click", () => { f.plat = b.dataset.plat; pref.gravar(chave, f); redesenhar(); }));
    const busca = $(".busca", app);
    busca.addEventListener("input", () => { f.q = busca.value; redesenhar(true); });
  }
  function quadro() {
    const f = Object.assign({ plat: "todas", q: "", tudo: false, fora: false }, pref.ler("quadro", {}));
    f.q = "";
    const desenhar = (soCorpo) => {
      const lista = filtrar(D.cards.filter(c => !c.arquivada || f.tudo), f);
      const cols = D.colunas.filter(c => c.id !== "fora" || f.fora);
      const corpo = `<div class="quadro">${cols.map(col => {
        let itens = lista.filter(c => c.coluna === col.id);
        if (col.id === "publicado") itens.sort((a, b) => (b.publicado_em || "").localeCompare(a.publicado_em || ""));
        else itens.sort((a, b) => (b.ice || 0) - (a.ice || 0));
        let escondidos = 0;
        if (col.id === "publicado" && !f.tudo) {
          const recentes = itens.filter(c => !c.publicado_em || dias(c.publicado_em) >= -14);
          escondidos = itens.length - recentes.length; itens = recentes;
        }
        return `<section class="coluna" aria-label="${col.nome}"><div class="coluna-cab"><span class="ponto" style="background:${corCol(col.id)}"></span>${col.nome}<span class="n">${itens.length}</span></div>
          ${itens.map(cartao).join("") || '<div class="vazio small" style="padding:4px">Nada aqui.</div>'}
          ${escondidos ? `<button class="mais" data-tudo>+ ${escondidos} no ar há mais de 14 dias</button>` : ""}</section>`;
      }).join("")}</div>`;
      if (soCorpo) { $(".quadro", app).outerHTML = corpo; ligarMais(); return; }
      casca("quadro", cabeca("Quadro", "Cada cartão é uma peça. A coluna vem da etapa no backlog; a produção empurra para a frente.") +
        filtros(f, `<label class="check"><input type="checkbox" data-op="tudo" ${f.tudo ? "checked" : ""}> Mostrar tudo no ar e arquivado</label>
          <label class="check"><input type="checkbox" data-op="fora" ${f.fora ? "checked" : ""}> Pausadas e descartadas</label>`) + corpo);
      ligarFiltros(f, "quadro", desenhar);
      app.querySelectorAll("[data-op]").forEach(i => i.addEventListener("change", () => { f[i.dataset.op] = i.checked; pref.gravar("quadro", { ...f, q: "" }); desenhar(); }));
      ligarMais();
    };
    const ligarMais = () => app.querySelectorAll("[data-tudo]").forEach(b => b.addEventListener("click", () => { f.tudo = true; pref.gravar("quadro", { ...f, q: "" }); desenhar(); }));
    desenhar();
  }

  // ------------------------------------------------------------------ lista (tabela)
  function tabelaOrdenavel(cols, linhas, idTabela) {
    let ord = pref.ler("ord:" + idTabela, null);
    const corpo = () => {
      const ls = [...linhas];
      if (ord) {
        const c = cols.find(c => c.k === ord.k);
        ls.sort((a, b) => { const va = c.v ? c.v(a) : a[c.k], vb = c.v ? c.v(b) : b[c.k];
          const r = va == null ? 1 : vb == null ? -1 : typeof va === "number" ? va - vb : String(va).localeCompare(String(vb), "pt-BR");
          return ord.dir === "asc" ? r : -r; });
      }
      return ls.map(l => `<tr>${cols.map(c => `<td class="${c.n ? "n" : ""}">${c.r ? c.r(l) : esc(l[c.k] ?? "")}</td>`).join("")}</tr>`).join("");
    };
    const html = `<div class="tabela-wrap"><table class="t" id="${idTabela}"><thead><tr>${cols.map(c =>
      `<th data-ord="${c.k}" class="${c.n ? "n" : ""} ${ord && ord.k === c.k ? ord.dir : ""}">${c.t}</th>`).join("")}</tr></thead><tbody>${corpo()}</tbody></table></div>`;
    const ligar = () => {
      const t = document.getElementById(idTabela);
      t.querySelectorAll("th").forEach(th => th.addEventListener("click", () => {
        const k = th.dataset.ord; ord = { k, dir: ord && ord.k === k && ord.dir === "desc" ? "asc" : "desc" };
        pref.gravar("ord:" + idTabela, ord);
        t.querySelectorAll("th").forEach(x => x.classList.remove("asc", "desc")); th.classList.add(ord.dir);
        t.querySelector("tbody").innerHTML = corpo();
      }));
    };
    return { html, ligar };
  }
  function lista() {
    const f = Object.assign({ plat: "todas", q: "" }, pref.ler("lista", {}));
    f.q = "";
    const cols = [
      { k: "id", t: "ID", r: l => link(l.id) },
      { k: "titulo", t: "Peça", r: l => `<a href="#/card/${encodeURIComponent(l.id)}">${esc(l.titulo)}</a>${l.trial ? ' <span class="chip hi">Trial</span>' : ""}` },
      { k: "etapa", t: "Etapa", v: l => D.etapas.findIndex(e => e.id === l.etapa), r: l => `<span class="chip"><span class="ponto" style="background:${corCol(l.coluna)}"></span>${esc(etapa(l.etapa).nome)}</span>` },
      { k: "plataforma", t: "Onde" },
      { k: "papel", t: "Papel" },
      { k: "ice", t: "ICE", n: true },
      { k: "proximo", t: "Próximo passo", v: l => proximoPasso(l), r: l => `<span class="small muted">${proximoPasso(l)}</span>` },
      { k: "publicado_em", t: "No ar", r: l => l.publicado_em ? dataCurta(l.publicado_em) : "" },
      { k: "views", t: "Views", n: true, v: l => (l.metricas[0] || {}).views, r: l => l.metricas[0] ? num(l.metricas[0].views) : "" },
      { k: "seg", t: "Seguidores", n: true, v: l => (l.metricas[0] || {}).seguidores, r: l => l.metricas[0] ? num(l.metricas[0].seguidores) : "" },
    ];
    const desenhar = () => {
      const t = tabelaOrdenavel(cols, filtrar(D.cards, f), "t-lista");
      casca("lista", cabeca("Lista", "Todas as peças numa tabela. Clique no cabeçalho para ordenar.") + filtros(f) + `<div id="lista-corpo">${t.html}</div>`);
      t.ligar();
      ligarFiltros(f, "lista", (soCorpo) => {
        if (!soCorpo) return desenhar();
        const t2 = tabelaOrdenavel(cols, filtrar(D.cards, f), "t-lista"); $("#lista-corpo").innerHTML = t2.html; t2.ligar();
      });
    };
    desenhar();
  }

  // ------------------------------------------------------------------ detalhe
  function detalhe(id) {
    const c = card(id);
    if (!c) { casca("quadro", cabeca("Não achei " + esc(id)) + '<a href="#/quadro">Voltar ao quadro</a>'); return; }
    const ordem = ["ideia", "brief", "roteiro", "material", "producao", "revisao", "pronto", "publicado"];
    const i = ordem.indexOf(c.etapa);
    const trilha = c.coluna === "fora" ? `<div class="chip">${esc(etapa(c.etapa).nome)}</div>` :
      `<div class="trilha">${ordem.map((e, k) => `<span class="${k < i ? "feito" : k === i ? "aqui" : ""}">${esc(etapa(e).nome)}</span>`).join("")}</div>`;
    const campo = (rot, v) => v ? `<div><dt>${rot}</dt><dd>${v}</dd></div>` : "";
    const passo = proximoPasso(c);
    const sec = (titulo, corpo, aberta = false, nota = "") => corpo ? `<details class="sec" ${aberta ? "open" : ""}><summary>${titulo}${nota ? ` <span class="muted">${nota}</span>` : ""}</summary><div style="margin-top:10px">${corpo}</div></details>` : "";
    const m = c.metricas || [];
    const decs = (c.decisoes || []).map(d => D.decisoes.find(x => x.id === d)).filter(Boolean);
    casca("quadro", `
      <div class="cabeca"><div><div class="small muted"><a href="#/quadro">Quadro</a> · <span class="mono">${esc(c.id)}</span> · ${c.plataforma === "linkedin" ? "LinkedIn" : "Instagram"}${c.arquivada ? " · arquivada" : ""}</div>
        <h1 style="margin-top:6px">${esc(c.titulo)}</h1></div>
        <div class="carimbo">${c.etapa_fonte === "inferida" ? '<span class="chip alerta" title="Falta a coluna Etapa no arquivo de origem">etapa inferida</span>' : `etapa de ${esc(c.etapa_fonte)}`}</div></div>
      ${trilha}
      <div class="grade g2" style="margin-top:16px;align-items:start">
        <div class="grade">
          <div class="bloco"><h2>Resumo</h2>
            ${c.ideia ? `<p class="small" style="margin:0 0 14px">${comLinks(c.ideia)}</p>` : ""}
            <dl class="campos">
              ${campo("Etapa", esc(etapa(c.etapa).nome) + (c.etapa !== c.etapa_declarada ? ` <span class="muted small">(backlog: ${esc(etapa(c.etapa_declarada).nome)})</span>` : ""))}
              ${campo("Formato", esc(c.formato))}${campo("Papel", esc(c.papel))}${campo("Pilar", esc(c.pilar))}${campo("Frente", esc(c.frente))}
              ${campo("Material", esc(c.material))}
              ${c.ice ? campo("ICE", `<b>${c.ice}</b> <span class="muted small">I ${c.i} · C ${c.c} · E ${c.e}</span>`) : ""}
              ${campo("No ar", c.publicado_em ? new Date(c.publicado_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: c.publicado_em.length > 10 ? "short" : undefined }) : "")}
              ${c.leituras && c.leituras.d1 ? campo("Leituras", `D+1 ${dataCurta(c.leituras.d1)} · D+7 ${dataCurta(c.leituras.d7)}`) : ""}
              ${campo("Na pauta", (c.agenda || []).map(a => `${esc(a.dia)} <span class="muted small">(${esc(a.onde)})</span>`).join("<br>"))}
              ${campo("Hipóteses", (c.hipoteses || []).map(h => `<span class="mono">${esc(h)}</span>`).join("<br>"))}
              ${campo("Links", (c.links || []).map(l => `<a href="${esc(l)}" target="_blank" rel="noopener">${esc(l.replace(/^https:\/\/(www\.)?/, ""))}</a>`).join("<br>"))}
            </dl></div>
          ${passo || decs.length || (c.pedidos || []).length ? `<div class="bloco"><h2>Próximo passo</h2>
            ${passo ? `<p style="margin:0 0 10px"><b>${passo}</b></p>` : ""}
            <ul class="lista">${(c.pedidos || []).map(g => `<li><span class="marca-l">${g.id}</span><span class="small">${g.atendido ? '<span class="chip ok">atendido</span> ' : ""}${esc(g.tomadas)}<br><span class="muted">${esc(g.tempo)} · aberto ${dataCurta(g.aberto_em)}</span></span></li>`).join("")}
            ${decs.map(d => `<li><span class="marca-l">${d.id}</span><span class="small"><span class="chip ${d.estado === "aguardando" ? "alerta" : ""}">${esc(d.estado)}</span> ${comLinks(d.proposta.slice(0, 280))}</span></li>`).join("")}</ul></div>` : ""}
          ${(c.historico || []).length ? `<div class="bloco"><h2>Histórico</h2><ul class="linha-tempo">${c.historico.map(h => `<li>${comLinks(h)}</li>`).join("")}</ul></div>` : ""}
        </div>
        <div class="grade">
          ${m.length ? `<div class="bloco"><div class="bloco-cab"><h2>Números</h2><span class="small muted">API, coleta de ${dataCurta(m[0].coletado_em)}</span></div>
            ${m.map(x => `<div class="grade g3" style="gap:12px;margin-bottom:12px">
              ${[["Views", num(x.views)], ["Alcance", num(x.alcance)], ["Seguidores", num(x.seguidores)], ["Envios ÷ alcance", pct(x.envios_pct, 2)],
                 ["Saves ÷ alcance", pct(x.saves_pct, 2)], [x.retencao_3s_pct != null ? "Retenção 3 s" : "Curtidas", x.retencao_3s_pct != null ? pct(x.retencao_3s_pct) : num(x.curtidas)]]
                .map(([r, v]) => `<div class="tile"><span class="rot">${r}</span><span class="num" style="font-size:22px">${v}</span></div>`).join("")}</div>
              ${x.serie && x.serie.length > 1 ? `<div class="g-serie" data-cod="${esc(x.codigo)}"></div>` : ""}`).join("")}</div>` : ""}
          ${c.post ? `<div class="bloco"><h2>Post no LinkedIn</h2><dl class="campos">${Object.entries(c.post).filter(([k, v]) => v && k !== "ID").map(([k, v]) => campo(esc(k), comLinks(v))).join("")}</dl></div>` : ""}
          <div class="bloco"><h2>Detalhes</h2>
            ${sec("Fala de Hiago", c.ideia_hiago ? `<div class="md">${md(c.ideia_hiago.md)}</div>` : "", true, c.ideia_hiago ? "planejamento/ideias_hiago.md" : "")}
            ${(c.briefs || []).map(b => sec("Brief " + esc(b.id), `<div class="md">${md(b.md)}</div>`, false, esc(b.arquivo))).join("")}
            ${c.roteiro ? sec("Roteiro", `<div class="md">${md(c.roteiro.md)}</div>`, false, esc(c.roteiro.estado || c.roteiro.arquivo)) : ""}
            ${(c.producoes || []).map(p => sec("Produção " + esc(p.id), `
              <dl class="campos" style="margin-bottom:10px">${campo("Etapa", esc(p.etapa_texto))}${campo("Revisão", esc(p.revisao || ""))}${campo("Publicada", p.publicada_em ? dataCurta(p.publicada_em) : "")}</dl>
              ${p.campos && p.campos["Pendência"] ? `<p class="small"><b>Pendência:</b> ${esc(p.campos["Pendência"])}</p>` : ""}
              ${sec("status.md", p.status_md ? `<div class="md">${md(p.status_md)}</div>` : "")}
              ${sec("brief.md", p.brief_md ? `<div class="md">${md(p.brief_md)}</div>` : "")}
              ${sec("Legenda", p.legenda_md ? `<div class="md">${md(p.legenda_md)}</div>` : "")}
              ${sec("Ficha de métricas", p.ficha ? `<div class="md">${md(p.ficha.md)}</div>` : "")}
              ${!p.no_git ? '<p class="small muted">Só no Mac: esta produção ainda não está em planejamento/em_producao.md.</p>' : ""}`, (c.producoes || []).length === 1, esc(p.etapa_texto || ""))).join("")}
            ${sec("Estado completo", c.estado ? `<p class="small">${comLinks(c.estado)}</p>` : "", false, "texto do backlog")}
          </div>
        </div>
      </div>`);
    app.querySelectorAll(".g-serie").forEach(box => {
      const x = m.find(y => y.codigo === box.dataset.cod);
      const porDia = {}; x.serie.forEach(p => { porDia[p.em.slice(0, 10)] = p; });
      const pts = Object.entries(porDia).sort();
      Graf.linha(box, { series: [{ nome: "Views", cor: "var(--s1)", pontos: pts.map(([d, p]) => ({ x: d, y: p.views })) },
        { nome: "Alcance", cor: "var(--s2)", pontos: pts.map(([d, p]) => ({ x: d, y: p.alcance })) }], altura: 170, zero: true });
    });
  }

  // ------------------------------------------------------------------ métricas
  function metricas() {
    const S = D.series, P = D.painel;
    const conta = S.conta_diaria.slice(-60);
    const posts = D.posts;
    const sem = P.semana || [];
    const colsPosts = [
      { k: "publicado_em", t: "Data", r: l => dataCurta(l.publicado_em) },
      { k: "titulo", t: "Peça", r: l => l.card ? `<a href="#/card/${encodeURIComponent(l.card)}">${esc(l.titulo)}</a>` : `<a href="${esc(l.link)}" target="_blank" rel="noopener" class="muted">${esc(l.tipo)} fora do estúdio</a>` },
      { k: "tipo", t: "Formato" },
      { k: "views", t: "Views", n: true, r: l => num(l.views) },
      { k: "alcance", t: "Alcance", n: true, r: l => num(l.alcance) },
      { k: "envios_pct", t: "Envios %", n: true, r: l => pct(l.envios_pct, 2) },
      { k: "saves_pct", t: "Saves %", n: true, r: l => pct(l.saves_pct, 2) },
      { k: "seguidores", t: "Seguidores", n: true, r: l => num(l.seguidores) },
      { k: "retencao_3s_pct", t: "Retenção 3 s", n: true, r: l => pct(l.retencao_3s_pct) },
      { k: "tempo_medio_s", t: "Tempo médio", n: true, r: l => l.tempo_medio_s == null ? "—" : num(l.tempo_medio_s, 1) + " s" },
    ];
    const tp = tabelaOrdenavel(colsPosts, posts, "t-posts");
    const mixF = (P.mix || []).filter(x => x.grupo === "formato"), mixT = (P.mix || []).filter(x => x.grupo === "tema");
    casca("metricas", cabeca("Métricas", "Série da API da Meta, coletada todo dia. Os números de cada peça também ficam no cartão dela.") + `
      <div class="grade g2">
        <div class="bloco"><h2>Seguidores</h2><div id="g1"></div></div>
        <div class="bloco"><h2>Seguiram e deixaram de seguir, por dia</h2><div id="g2"></div></div>
        <div class="bloco"><h2>Views por dia</h2><div id="g3"></div></div>
        <div class="bloco"><h2>Alcance por dia</h2><div id="g4"></div></div>
      </div>
      <div class="grade g2" style="margin-top:16px">
        <div class="bloco"><h2>Semana contra a anterior</h2>
          <div class="tabela-wrap"><table class="t"><thead><tr><th>Métrica</th><th class="n">Atual</th><th class="n">Anterior</th><th class="n">Δ</th></tr></thead><tbody>
          ${sem.map(s => { const d = s.atual != null && s.anterior != null ? s.atual - s.anterior : null;
            const bom = d == null || d === 0 ? "neutro" : (d > 0) === (s.bom === "sobe") ? "bom" : "ruim";
            const f = (v) => v == null ? "—" : num(v, s.unidade === "%" ? 1 : 2) + (s.unidade || "");
            return `<tr><td>${esc(s.rotulo)}</td><td class="n"><b>${f(s.atual)}</b></td><td class="n">${f(s.anterior)}</td><td class="n">${d == null ? "" : `<span class="delta ${bom}">${d > 0 ? "▲" : d < 0 ? "▼" : "="} ${num(Math.abs(d), 2)}</span>`}</td></tr>`; }).join("")}
          </tbody></table></div>
          <p class="small muted">${sem[0] ? `Janela ${dataCurta(sem[0].de || "")}–${dataCurta(sem[0].ate || "")}. ` : ""}De ferramentas/negocio.py.</p></div>
        <div class="grid grade">
          <div class="bloco"><h2>De onde vêm as views</h2><div id="g-sup"></div></div>
          <div class="bloco"><h2>Alcance mediano por formato</h2><div id="g-mix"></div>
            ${mixT.length ? `<h3 style="margin:14px 0 6px">Por tema</h3><div id="g-tema"></div>` : ""}</div>
        </div>
      </div>
      <div class="bloco" style="margin-top:16px"><h2>Stories</h2><div id="g-st"></div></div>
      <div style="margin-top:16px"><div class="bloco-cab"><h2>Todas as peças do feed</h2><span class="small muted">${posts.length} posts · última coleta</span></div>${tp.html}</div>`);
    tp.ligar();
    Graf.linha($("#g1"), { series: [{ nome: "Seguidores", cor: "var(--s1)", pontos: S.seguidores.map(p => ({ x: p.data, y: p.seguidores })) }] });
    Graf.divergente($("#g2"), { dias: conta.map(c => c.data), cima: { nome: "Seguiram", cor: "var(--s1)", valores: conta.map(c => c.seguiram) },
      baixo: { nome: "Deixaram", cor: "var(--s2)", valores: conta.map(c => c.deixaram) } });
    Graf.linha($("#g3"), { series: [{ nome: "Total", cor: "var(--s1)", pontos: conta.map(c => ({ x: c.data, y: c.views_total })) },
      { nome: "De fora da base", cor: "var(--s2)", pontos: conta.map(c => ({ x: c.data, y: c.views_nao_seguidores })) }], zero: true });
    Graf.linha($("#g4"), { series: [{ nome: "Total", cor: "var(--s1)", pontos: conta.map(c => ({ x: c.data, y: c.alcance_total })) },
      { nome: "De fora da base", cor: "var(--s2)", pontos: conta.map(c => ({ x: c.data, y: c.alcance_nao_seguidores })) }], zero: true });
    Graf.barras($("#g-sup"), { itens: (P.superficies || []).map(s => ({ rotulo: s.superficie, valor: s.atual_pct, anterior: s.anterior_pct })), formato: (v) => pct(v) });
    Graf.barras($("#g-mix"), { itens: mixF.map(x => ({ rotulo: `${x.nome} (${x.pecas})`, valor: x.alcance_mediano, extra: `${pct(x.envios_pct, 2)} envios · ${num(x.seguidores)} seguidores` })) });
    if (mixT.length) Graf.barras($("#g-tema"), { itens: mixT.map(x => ({ rotulo: `${x.nome} (${x.pecas})`, valor: x.alcance_mediano })), cor: "var(--s3)" });
    const st = {}; S.stories.forEach(s => { const d = s.publicado_em.slice(0, 10); st[d] = st[d] || { views: 0, telas: 0, reach: 0 }; st[d].views += s.views || 0; st[d].reach = Math.max(st[d].reach, s.reach || 0); st[d].telas++; });
    const dSt = Object.keys(st).sort().slice(-45);
    Graf.linha($("#g-st"), { series: [{ nome: "Views somadas no dia", cor: "var(--s1)", pontos: dSt.map(d => ({ x: d, y: st[d].views })) },
      { nome: "Maior alcance de uma tela", cor: "var(--s2)", pontos: dSt.map(d => ({ x: d, y: st[d].reach })) }], zero: true, altura: 200 });
  }

  // ------------------------------------------------------------------ decisões
  function decisoes() {
    const f = Object.assign({ est: "aguardando" }, pref.ler("decisoes", {}));
    const estados = ["aguardando", "aprovada", "recusada", "expirada", "encerrada", "todas"];
    const desenhar = () => {
      const ls = D.decisoes.filter(d => f.est === "todas" || d.estado === f.est);
      const t = tabelaOrdenavel([
        { k: "id", t: "ID", r: l => `<span class="mono">${l.id}</span>` },
        { k: "proposta", t: "Proposta", r: l => `<span class="small">${comLinks(l.proposta)}</span>` },
        { k: "aberta_em", t: "Aberta", r: l => dataCurta(l.aberta_em || "") },
        { k: "estado", t: "Estado", r: l => `<span class="chip ${l.estado === "aguardando" ? "alerta" : l.estado === "aprovada" ? "ok" : ""}">${esc(l.estado)}</span>` },
        { k: "resposta", t: "Resposta", r: l => `<span class="small muted">${comLinks(l.resposta)}</span>` }], ls, "t-dec");
      casca("decisoes", cabeca("Decisões", 'Propostas dos agentes a você. Para aprovar, diga "aprovo D-0xx" numa sessão local.') +
        `<div class="filtros"><div class="seg">${estados.map(e => `<button data-est="${e}" aria-pressed="${f.est === e}">${e[0].toUpperCase() + e.slice(1)} <span class="muted">${e === "todas" ? D.decisoes.length : D.decisoes.filter(d => d.estado === e).length}</span></button>`).join("")}</div></div>` + t.html);
      t.ligar();
      app.querySelectorAll("[data-est]").forEach(b => b.addEventListener("click", () => { f.est = b.dataset.est; pref.gravar("decisoes", f); desenhar(); }));
    };
    desenhar();
  }

  // ------------------------------------------------------------------ documentos
  function docs() {
    casca("docs", cabeca("Documentos", "Os arquivos do estúdio como estão no repositório.") + `
      <div class="grade g2">
        <div class="bloco"><h2>Planejamento e contexto</h2><ul class="lista">${D.docs.map(d => `<li><a href="#/doc/${d.id}"><b>${esc(d.titulo)}</b></a> <span class="small muted mono">${esc(d.arquivo)}</span></li>`).join("")}</ul></div>
        <div class="bloco"><h2>Relatórios diários</h2><ul class="lista">${D.relatorios.map(r => `<li><a href="#/doc/relatorio-${r.dia}"><b>${new Date(r.dia + "T12:00").toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" })}</b></a></li>`).join("")}</ul></div>
        <div class="bloco"><h2>Árvore de resultados</h2><p class="small muted">Resultados, frentes e apostas (planejamento/arvore_resultados.csv).</p><a href="#/doc/arvore">Abrir a árvore</a></div>
      </div>`);
  }
  function doc(id) {
    if (id === "arvore") {
      const t = tabelaOrdenavel([{ k: "no_id", t: "Nó", r: l => `<span class="mono">${esc(l.no_id)}</span>` }, { k: "pai_id", t: "Pai" }, { k: "tipo", t: "Tipo" },
        { k: "enunciado", t: "Enunciado", r: l => `<span class="small">${esc(l.enunciado)}</span>` }, { k: "metrica_principal", t: "Métrica" },
        { k: "alvo_ou_limite", t: "Alvo", r: l => `<span class="small">${esc(l.alvo_ou_limite)}</span>` }, { k: "estado_medicao", t: "Medição" }], D.arvore, "t-arv");
      casca("docs", cabeca("Árvore de resultados") + t.html); t.ligar(); return;
    }
    const r = id.startsWith("relatorio-") ? D.relatorios.find(x => "relatorio-" + x.dia === id) : null;
    const d = r ? { titulo: "Relatório de " + dataCurta(r.dia), arquivo: `relatorios/diario/${r.dia}.md`, md: r.md } : D.docs.find(x => x.id === id);
    if (!d) { casca("docs", cabeca("Documento não encontrado") + '<a href="#/docs">Voltar</a>'); return; }
    casca("docs", `<div class="small muted"><a href="#/docs">Documentos</a> · <span class="mono">${esc(d.arquivo)}</span></div>` +
      `<div class="bloco" style="margin-top:12px;max-width:980px"><div class="md">${md(d.md).replace(/\b(B-\d{3})\b(?![^<]*>)/g, m => card(m) ? `<a href="#/card/${m}">${m}</a>` : m)}</div></div>`);
  }

  // ------------------------------------------------------------------ qualidade dos dados
  function dados() {
    const q = D.qualidade, av = q.filter(x => x.nivel !== "info"), info = q.filter(x => x.nivel === "info");
    casca("dados", cabeca("Dados", "De onde vem cada número e o que ainda não está normalizado.") + `
      <div class="grade g2">
        <div class="bloco"><h2>Normalização</h2>
          <p class="small muted">A etapa de cada peça deve vir da coluna <b>Etapa</b> (vocabulário: ${D.etapas.map(e => `<span class="mono">${e.id}</span>`).join(", ")}). Linha sem ela é inferida do texto e aparece aqui.</p>
          ${av.length ? `<ul class="lista">${av.map(x => `<li><span class="chip alerta">aviso</span><span class="small">${link(x.id)} · ${esc(x.aviso)} <span class="muted mono">${esc(x.arquivo)}</span></span></li>`).join("")}</ul>` : '<div class="vazio">✓ Tudo normalizado.</div>'}
          ${info.length ? `<h3 style="margin:16px 0 8px">Para saber</h3><ul class="lista">${info.map(x => `<li><span class="chip">info</span><span class="small">${link(x.id)} · ${esc(x.aviso)}</span></li>`).join("")}</ul>` : ""}</div>
        <div class="grade">
          <div class="bloco"><h2>Fontes</h2><div class="tabela-wrap"><table class="t"><thead><tr><th>Arquivo</th><th>Último commit</th></tr></thead><tbody>
            ${D.fontes.map(f => `<tr><td class="mono">${esc(f.arquivo)}</td><td>${f.commit_em ? new Date(f.commit_em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—"}</td></tr>`).join("")}</tbody></table></div></div>
          <div class="bloco"><h2>Rotinas</h2><div class="tabela-wrap"><table class="t"><thead><tr><th>Rotina</th><th>Cadência</th><th>Última</th></tr></thead><tbody>
            ${(D.painel.rotinas || []).map(r => `<tr><td>${esc(r.rotina)}</td><td class="small">${esc(r.cadencia)}</td><td>${r.ultima ? dataCurta(r.ultima.slice(0, 10)) : "—"}${r.dias_desde > 2 ? ' <span class="chip alerta">atrasada</span>' : ""}</td></tr>`).join("")}</tbody></table></div></div>
          ${pref.ler("chave", null) ? `<div class="bloco"><h2>Este aparelho</h2><p class="small muted">A chave do portal está guardada aqui.</p><button class="btn" id="esquecer">Esquecer a senha neste aparelho</button></div>` : ""}
        </div>
      </div>`);
    const esq = $("#esquecer");
    if (esq) esq.addEventListener("click", () => { pref.gravar("chave", null); location.reload(); });
  }

  // ------------------------------------------------------------------ rotas e tema
  function rota() {
    const h = decodeURIComponent(location.hash.replace(/^#\/?/, ""));
    const [a, ...resto] = h.split("/"), arg = resto.join("/");
    try {
      const vistas = { "": visao, quadro, lista, metricas, decisoes, docs, dados };
      if (a === "card") detalhe(arg);
      else if (a === "doc") doc(arg);
      else (vistas[a] || visao)();
    } catch (e) { console.error(e); app.innerHTML = `<div class="bloco">Erro ao desenhar: ${esc(e.message)}</div>`; }
  }
  function tema() {
    const t = pref.ler("tema", "auto");
    if (t === "auto") document.documentElement.removeAttribute("data-theme"); else document.documentElement.dataset.theme = t;
    $("#tema").textContent = t === "dark" ? "☾" : t === "light" ? "☀" : "◐";
    $("#tema").title = "Tema: " + ({ auto: "do sistema", light: "claro", dark: "escuro" }[t]);
  }
  $("#tema").addEventListener("click", () => { const t = pref.ler("tema", "auto"); pref.gravar("tema", { auto: "light", light: "dark", dark: "auto" }[t]); tema(); });
  tema();

  let largura = window.innerWidth;
  window.addEventListener("resize", () => { if (Math.abs(window.innerWidth - largura) > 80) { largura = window.innerWidth; if (D) rota(); } });

  carregar().then((dados) => { D = dados; window.addEventListener("hashchange", rota); rota(); })
    .catch((e) => { app.innerHTML = `<div class="portao"><div class="bloco">${esc(e.message)}</div></div>`; });
})();
