// Portal do Estúdio · lê dados.json (no Mac, `portal.py servir`) ou dados.enc.json (GitHub Pages, cifrado).
(function () {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const app = $("#app");
  const { num, dataCurta } = Graf;
  let D = null, doCache = false;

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
    doCache = r.headers.get("X-Portal-Cache") === "1"; // o service worker marca a cópia guardada quando não há rede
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
  const celular = () => window.matchMedia("(max-width: 759px)").matches;
  const ico = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICONES = {
    "": ico('<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/>'),
    quadro: ico('<rect x="3" y="3" width="5" height="18" rx="1.5"/><rect x="10" y="3" width="5" height="12" rx="1.5"/><rect x="17" y="3" width="4" height="8" rx="1.5"/>'),
    metricas: ico('<path d="M3 20h18"/><path d="M6 16v-5"/><path d="M11 16V6"/><path d="M16 16v-8"/><path d="M21 16v-3"/>'),
    decisoes: ico('<path d="M4 5h16v11H9l-5 4z"/><path d="M9 10.5l2 2 4-4"/>'),
    mais: ico('<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>'),
    lista: ico('<path d="M8 6h13M8 12h13M8 18h13"/><path d="M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>'),
    docs: ico('<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>'),
    dados: ico('<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6"/><path d="M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3"/>'),
    baixar: ico('<path d="M12 3v12"/><path d="M7 10l5 5 5-5"/><path d="M5 21h14"/>'),
    sair: ico('<path d="M15 4h4v16h-4"/><path d="M10 8l-4 4 4 4"/><path d="M6 12h10"/>'),
  };
  const ABAS = [["", "Visão geral"], ["quadro", "Quadro"], ["lista", "Lista"], ["metricas", "Métricas"],
    ["decisoes", "Decisões"], ["docs", "Documentos"], ["dados", "Dados"]];
  const BARRA = [["", "Início"], ["quadro", "Quadro"], ["metricas", "Métricas"], ["decisoes", "Decisões"], ["mais", "Mais"]];
  function casca(ativa, corpo) {
    const nDec = D.decisoes.filter(d => d.estado === "aguardando").length;
    const selo = (h) => h === "decisoes" && nDec ? `<span class="selo" aria-label="${nDec} aguardando">${nDec}</span>` : "";
    $("nav.abas").innerHTML = ABAS.map(([h, n]) => `<a href="#/${h}" ${h === ativa ? 'aria-current="page"' : ""}>${n}${selo(h)}</a>`).join("");
    const naBarra = BARRA.some(([h]) => h === ativa) ? ativa : "mais";
    $("nav.barra-inf").innerHTML = BARRA.map(([h, n]) => `<a href="#/${h}" ${h === naBarra ? 'aria-current="page"' : ""}>${ICONES[h]}<span>${n}</span>${selo(h)}</a>`).join("");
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
      <div class="grade g3 mt">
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
      <div class="grade g2 mt">
        <div class="bloco"><div class="bloco-cab"><h2>Seguidores</h2><a class="small muted" href="#/metricas">métricas</a></div><div id="g-seg"></div></div>
        <div class="bloco"><div class="bloco-cab"><h2>Relatório do dia</h2><a class="small muted" href="#/doc/relatorio-${rel[0] ? rel[0].dia : ""}">${rel[0] ? dataCurta(rel[0].dia) : ""}</a></div>
          ${rel.length ? `<ul class="lista">${rel.map(r => `<li><span class="chip ${r.secao === "atencao" ? "alerta" : ""}">${r.secao === "atencao" ? "atenção" : "resumo"}</span><span class="small">${comLinks(r.texto)}</span></li>`).join("")}</ul>` : '<div class="vazio">Sem relatório.</div>'}</div>
      </div>
      <div class="grade g2 mt">
        <div class="bloco"><h2>Stories de hoje e amanhã</h2>
          ${(P.story_hoje || []).length ? `<ul class="lista">${P.story_hoje.map(s => `<li><span class="chip">${esc(s.quando)}</span><span class="small"><b>${esc(s.tipo)}</b> · ${esc(s.telas)} telas<br>${comLinks(s.assunto)}${s.sticker ? `<br><span class="muted">Sticker: ${esc(s.sticker)}</span>` : ""}</span></li>`).join("")}</ul>` : '<div class="vazio">Sem Story na pauta para hoje.</div>'}</div>
        <div class="bloco"><div class="bloco-cab"><h2>Rotinas</h2><a class="small muted" href="#/dados">saúde dos dados</a></div>
          <ul class="lista">${rotinas.map(r => { const atrasada = r.atrasada;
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
      const todas = D.colunas.filter(c => c.id !== "fora" || f.fora);
      // No celular, uma coluna por vez: o seletor mostra todas com a contagem.
      const uma = celular();
      const conta = (id) => lista.filter(c => c.coluna === id && (id !== "publicado" || f.tudo || !c.publicado_em || dias(c.publicado_em) >= -14)).length;
      if (!todas.some(c => c.id === f.col)) {  // começa pela coluna mais adiantada que tem peça
        const prefer = ["producao", "pronto", "material", "pauta", "ideia", "publicado", "fora"];
        f.col = prefer.find(id => todas.some(c => c.id === id) && conta(id)) || todas[0].id;
      }
      const seletor = uma ? `<div class="colunas-sel" role="group" aria-label="Coluna">${todas.map(col =>
        `<button data-col="${col.id}" aria-pressed="${col.id === f.col}"><span class="ponto" style="background:${corCol(col.id)}"></span>${col.nome} <span class="n">${conta(col.id)}</span></button>`).join("")}</div>` : "";
      const cols = uma ? todas.filter(c => c.id === f.col) : todas;
      const corpo = seletor + `<div class="quadro${uma ? " uma" : ""}">${cols.map(col => {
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
      if (soCorpo) { $("#quadro-corpo", app).innerHTML = corpo; ligarMais(); return; }
      casca("quadro", cabeca("Quadro", uma ? "" : "Cada cartão é uma peça. A coluna vem da etapa no backlog; a produção empurra para a frente.") +
        filtros(f, `<label class="check"><input type="checkbox" data-op="tudo" ${f.tudo ? "checked" : ""}> No ar há mais tempo</label>
          <label class="check"><input type="checkbox" data-op="fora" ${f.fora ? "checked" : ""}> Pausadas</label>`) + `<div id="quadro-corpo">${corpo}</div>`);
      ligarFiltros(f, "quadro", desenhar);
      app.querySelectorAll("[data-op]").forEach(i => i.addEventListener("change", () => { f[i.dataset.op] = i.checked; pref.gravar("quadro", { ...f, q: "" }); desenhar(); }));
      ligarMais();
    };
    const trocar = (id) => { f.col = id; pref.gravar("quadro", { ...f, q: "" }); desenhar(true); };
    const ligarMais = () => {
      app.querySelectorAll("[data-tudo]").forEach(b => b.addEventListener("click", () => { f.tudo = true; pref.gravar("quadro", { ...f, q: "" }); desenhar(); }));
      app.querySelectorAll("[data-col]").forEach(b => b.addEventListener("click", () => trocar(b.dataset.col)));
      const ativo = $(".colunas-sel [aria-pressed=true]", app);
      if (ativo) ativo.scrollIntoView({ block: "nearest", inline: "center" });
    };
    // Deslizar para o lado troca de coluna no celular.
    let x0 = null, y0 = null;
    app.ontouchstart = (ev) => { if (!ev.target.closest(".quadro.uma")) { x0 = null; return; } x0 = ev.touches[0].clientX; y0 = ev.touches[0].clientY; };
    app.ontouchend = (ev) => {
      if (x0 == null || location.hash.replace(/^#\/?/, "") !== "quadro") return;
      const dx = ev.changedTouches[0].clientX - x0, dy = ev.changedTouches[0].clientY - y0; x0 = null;
      if (Math.abs(dx) < 70 || Math.abs(dy) > Math.abs(dx) * 0.6) return;
      const ids = [...app.querySelectorAll("[data-col]")].map(b => b.dataset.col), i = ids.indexOf(f.col) + (dx < 0 ? 1 : -1);
      if (i >= 0 && i < ids.length) trocar(ids[i]);
    };
    desenhar();
  }

  // ------------------------------------------------------------------ lista (tabela)
  function tabelaOrdenavel(cols, linhas, idTabela) {
    let ord = pref.ler("ord:" + idTabela, null);
    const ordenadas = () => {
      const ls = [...linhas];
      const c = ord && cols.find(c => c.k === ord.k);
      if (c) {
        ls.sort((a, b) => { const va = c.v ? c.v(a) : a[c.k], vb = c.v ? c.v(b) : b[c.k];
          const r = va == null ? 1 : vb == null ? -1 : typeof va === "number" ? va - vb : String(va).localeCompare(String(vb), "pt-BR");
          return ord.dir === "asc" ? r : -r; });
      }
      return ls;
    };
    const corpo = () => {
      return ordenadas().map(l => `<tr>${cols.map(c => `<td class="${c.n ? "n" : ""}">${c.r ? c.r(l) : esc(l[c.k] ?? "")}</td>`).join("")}</tr>`).join("");
    };
    if (celular()) {
      // Celular: cada linha vira uma ficha (colunas `cab` no topo, as outras em campos) e a ordem vai num seletor.
      const fichas = () => {
        const val = (c, l) => c.r ? c.r(l) : esc(l[c.k] ?? "");
        return ordenadas().map(l => `<div class="ficha"><div class="cab">${cols.filter(c => c.cab).map(c => val(c, l)).join("")}</div>
          <dl class="campos">${cols.filter(c => !c.cab).map(c => { const v = val(c, l); return v && v !== "—" && !/^<span[^>]*><\/span>$/.test(v) ? `<div class="${c.largo ? "largo" : ""}"><dt>${c.t}</dt><dd>${v}</dd></div>` : ""; }).join("")}</dl></div>`).join("")
          || '<div class="vazio">Nada aqui.</div>';
      };
      const html = `<div id="${idTabela}"><div class="ordenar"><span>${linhas.length} ${linhas.length === 1 ? "item" : "itens"}</span>
        <label>Ordenar <select class="ordem" aria-label="Ordenar por"><option value="">Original</option>${cols.map(c => `<option value="${c.k}" ${ord && ord.k === c.k ? "selected" : ""}>${c.t}</option>`).join("")}</select>
        <button class="dir" type="button" aria-label="Inverter a ordem">${ord && ord.dir === "asc" ? "↑" : "↓"}</button></label></div>
        <div class="fichas">${fichas()}</div></div>`;
      const ligar = () => {
        const box = document.getElementById(idTabela), sel = $(".ordem", box), dir = $(".dir", box);
        const redesenhar = () => { pref.gravar("ord:" + idTabela, ord); dir.textContent = ord && ord.dir === "asc" ? "↑" : "↓"; $(".fichas", box).innerHTML = fichas(); };
        sel.addEventListener("change", () => { ord = sel.value ? { k: sel.value, dir: ord ? ord.dir : "desc" } : null; redesenhar(); });
        dir.addEventListener("click", () => { if (!ord) return; ord = { ...ord, dir: ord.dir === "asc" ? "desc" : "asc" }; redesenhar(); });
      };
      return { html, ligar };
    }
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
      { k: "id", t: "ID", cab: true, r: l => `<span class="mono">${link(l.id)}</span>` },
      { k: "titulo", t: "Peça", cab: true, r: l => `<a href="#/card/${encodeURIComponent(l.id)}">${esc(l.titulo)}</a>${l.trial ? ' <span class="chip hi">Trial</span>' : ""}` },
      { k: "etapa", t: "Etapa", v: l => D.etapas.findIndex(e => e.id === l.etapa), r: l => `<span class="chip"><span class="ponto" style="background:${corCol(l.coluna)}"></span>${esc(etapa(l.etapa).nome)}</span>` },
      { k: "plataforma", t: "Onde" },
      { k: "papel", t: "Papel" },
      { k: "ice", t: "ICE", n: true },
      { k: "proximo", t: "Próximo passo", largo: true, v: l => proximoPasso(l), r: l => `<span class="small muted">${proximoPasso(l)}</span>` },
      { k: "publicado_em", t: "No ar", r: l => l.publicado_em ? dataCurta(l.publicado_em) : "" },
      { k: "views", t: "Views", n: true, v: l => (l.metricas[0] || {}).views, r: l => l.metricas[0] ? num(l.metricas[0].views) : "" },
      { k: "seg", t: "Seguidores", n: true, v: l => (l.metricas[0] || {}).seguidores, r: l => l.metricas[0] ? num(l.metricas[0].seguidores) : "" },
    ];
    const desenhar = () => {
      const t = tabelaOrdenavel(cols, filtrar(D.cards, f), "t-lista");
      casca("lista", cabeca("Lista", celular() ? "Todas as peças, com filtro e ordem." : "Todas as peças numa tabela. Clique no cabeçalho para ordenar.") + filtros(f) + `<div id="lista-corpo">${t.html}</div>`);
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
      <div class="grade g2 mt" style="align-items:start">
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
              ${campo("Aposta ou hipótese", (c.hipoteses || []).map(h => `<span class="mono">${esc(h)}</span>`).join("<br>"))}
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
            ${m.map(x => `<div class="nums-peca">
              ${[["Views", num(x.views)], ["Alcance", num(x.alcance)], ["Seguidores", num(x.seguidores)], ["Envios ÷ alcance", pct(x.envios_pct, 2)],
                 ["Saves ÷ alcance", pct(x.saves_pct, 2)], [x.retencao_3s_pct != null ? "Retenção 3 s" : "Curtidas", x.retencao_3s_pct != null ? pct(x.retencao_3s_pct) : num(x.curtidas)]]
                .map(([r, v]) => `<div class="tile"><span class="rot">${r}</span><span class="num">${v}</span></div>`).join("")}</div>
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
    const aqui = $(".trilha .aqui", app);  // no celular a trilha rola de lado: mostra a etapa atual
    if (aqui) aqui.parentElement.scrollLeft = aqui.offsetLeft - aqui.parentElement.clientWidth / 2 + aqui.clientWidth / 2;
    app.querySelectorAll(".g-serie").forEach(box => {
      const x = m.find(y => y.codigo === box.dataset.cod);
      const porDia = {}; x.serie.forEach(p => { porDia[p.em.slice(0, 10)] = p; });
      const pts = Object.entries(porDia).sort();
      Graf.linha(box, { series: [{ nome: "Views", cor: "var(--s1)", pontos: pts.map(([d, p]) => ({ x: d, y: p.views })) },
        { nome: "Alcance", cor: "var(--s2)", pontos: pts.map(([d, p]) => ({ x: d, y: p.alcance })) }], altura: 170, zero: true });
    });
  }

  // ------------------------------------------------------------------ métricas
  const SUB_METRICAS = [["", "Visão geral"], ["seguidores", "Seguidores"], ["horarios", "Horários"]];
  const subMetricas = (ativa) => `<div class="filtros"><nav class="seg" aria-label="Métricas">${SUB_METRICAS.map(([h, n]) =>
    `<a href="#/metricas${h ? "/" + h : ""}" ${h === ativa ? 'aria-current="page"' : ""}>${n}</a>`).join("")}</nav></div>`;
  function metricas(sub) {
    if (sub === "seguidores" && D.estudo) return metricasSeguidores();
    if (sub === "horarios" && D.horarios) return metricasHorarios();
    const S = D.series, P = D.painel;
    const conta = S.conta_diaria.slice(-60);
    const posts = D.posts;
    const sem = P.semana || [];
    const colsPosts = [
      { k: "publicado_em", t: "Data", r: l => dataCurta(l.publicado_em) },
      { k: "titulo", t: "Peça", cab: true, r: l => l.card ? `<a href="#/card/${encodeURIComponent(l.card)}">${esc(l.titulo)}</a>` : `<a href="${esc(l.link)}" target="_blank" rel="noopener" class="muted">${esc(l.tipo)} fora do estúdio</a>` },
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
    casca("metricas", cabeca("Métricas", "Série da API da Meta, coletada todo dia. Os números de cada peça também ficam no cartão dela.") + subMetricas("") + `
      <div class="grade g2">
        <div class="bloco"><h2>Seguidores</h2><div id="g1"></div></div>
        <div class="bloco"><h2>Seguiram e deixaram de seguir, por dia</h2><div id="g2"></div></div>
        <div class="bloco"><h2>Views por dia</h2><div id="g3"></div></div>
        <div class="bloco"><h2>Alcance por dia</h2><div id="g4"></div></div>
      </div>
      <div class="grade g2 mt">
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
      <div class="bloco mt"><h2>Stories</h2><div id="g-st"></div></div>
      <div class="mt"><div class="bloco-cab"><h2>Todas as peças do feed</h2><span class="small muted">${posts.length} posts · última coleta</span></div>${tp.html}</div>`);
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

  // ------------------------------------------------------------------ métricas · conclusões em número grande
  const FORCA_ROT = { forte: "Evidência forte", moderada: "Evidência moderada", fraca: "Evidência fraca", inconclusiva: "Ainda inconclusivo", dado: "Dado medido" };
  function conclusoesHtml(aba) {
    const cs = (D.conclusoes || {})[aba] || [];
    if (!cs.length) return "";
    return `<div class="conclusoes">${cs.map(c => `<div class="bloco conc conc-${esc(c.forca)}">
      <b class="conc-n">${esc(c.numero)}</b><div class="conc-t">${esc(c.titulo)}</div>
      <p class="conc-f">${esc(c.frase)}</p><span class="chip-forca">${FORCA_ROT[c.forca] || esc(c.forca)}</span></div>`).join("")}</div>`;
  }

  // ------------------------------------------------------------------ métricas · seguidores
  function metricasSeguidores() {
    const E = D.estudo, L = E.lista || [];
    const ult = L[L.length - 1] || {};
    const comPerfil = L.filter(l => l.saiu_mediana_seguidores != null);
    const ultPerfil = comPerfil[comPerfil.length - 1];
    const soma = (ls, k) => ls.reduce((s, l) => s + (l[k] || 0), 0);
    const tempo = [["seguia_ate_3m", "Até 3 meses"], ["seguia_3a12m", "3 a 12 meses"], ["seguia_mais_12m", "Mais de 1 ano"], ["seguia_sem_data", "Sem data"]]
      .map(([k, n]) => ({ rotulo: n, valor: soma(L, k) + soma(E.exports || [], k) }));
    const tempoTot = tempo.reduce((s, t) => s + t.valor, 0);
    const pf = E.perfis || {};
    const linhaPerfil = (rot, f) => `<tr><td>${rot}</td><td class="n"><b>${f(pf.saiu)}</b></td><td class="n">${f(pf.fica)}</td></tr>`;
    const profPct = (g) => g && g.consultados ? pct(100 * g.profissionais / g.consultados) : "—";
    const nicho = (g, k) => g && g.profissionais ? pct(100 * (g[k] || 0) / g.profissionais) : "—";
    const kpi = (v, t) => `<div class="bloco kpi"><b>${v}</b><span>${t}</span></div>`;
    casca("metricas", cabeca("Métricas", "Quem sai e quem chega, pela lista diária do Muse e pelo estudo de saída. Só números agregados: os nomes ficam no e-mail diário.") + subMetricas("seguidores") + conclusoesHtml("seguidores") + `
      <h2 class="mt">Os números por trás</h2>
      <div class="kpis">
        ${kpi(num(ult.lista), `seguidores na lista de ${ult.data ? dataCurta(ult.data) : "—"}`)}
        ${kpi(num(ult.sairam), "saíram na última lista" + (ult.sairam_confirmadas != null ? ` (${num(ult.sairam_confirmadas)} confirmadas)` : " (confirma amanhã)"))}
        ${kpi(num(ult.chegaram), "chegaram na última lista")}
        ${kpi(num(ult.nao_seguem_de_volta), `de ${num(ult.seguindo)} que você segue não seguem de volta`)}
      </div>
      <div class="grade g2 mt">
        <div class="bloco"><h2>Lista do Muse: chegaram e saíram</h2><div id="gs1"></div>
          <p class="small muted">Por id, comparando a lista do dia com a anterior. Saída só conta como confirmada quando também falta na lista seguinte.</p></div>
        <div class="bloco"><h2>Série desde 16/11: chegaram e saíram</h2><div id="gs2"></div>
          <p class="small muted">Contagem antiga: quem chegou pelo export menos a variação do total. Conta saídas a menos.</p></div>
      </div>
      <div class="grade g2 mt">
        <div class="bloco"><h2>Quem sai × quem fica</h2>
          ${ultPerfil ? `<div class="tabela-wrap"><table class="t"><thead><tr><th>Lista de ${dataCurta(ultPerfil.data)}</th><th class="n">Saiu</th><th class="n">Fica</th></tr></thead><tbody>
            <tr><td>Mediana de seguidores da conta</td><td class="n"><b>${num(ultPerfil.saiu_mediana_seguidores)}</b></td><td class="n">${num(ultPerfil.fica_mediana_seguidores)}</td></tr>
            <tr><td>Contas com menos de 100 seguidores</td><td class="n"><b>${pct(ultPerfil.saiu_pct_pequenas)}</b></td><td class="n">${pct(ultPerfil.fica_pct_pequenas)}</td></tr>
            <tr><td>Verificadas</td><td class="n"><b>${pct(ultPerfil.saiu_pct_verificadas)}</b></td><td class="n">${pct(ultPerfil.fica_pct_verificadas)}</td></tr>
            <tr><td>Que você segue</td><td class="n"><b>${num(ultPerfil.sairam_que_sigo)}</b></td><td class="n">—</td></tr>
          </tbody></table></div>` : `<div class="vazio">Entra com a primeira saída confirmada (a lista do dia seguinte confirma).</div>`}
          ${pf.saiu ? `<h3 style="margin:14px 0 6px">Amostra de perfis (${E.perfis_data ? dataCurta(E.perfis_data) : ""})</h3>
          <div class="tabela-wrap"><table class="t"><thead><tr><th></th><th class="n">Saiu</th><th class="n">Fica</th></tr></thead><tbody>
            ${linhaPerfil("Consultados", g => num(g && g.consultados))}
            ${linhaPerfil("Conta profissional", profPct)}
            ${linhaPerfil("Mediana de seguidores (profissionais)", g => num(g && g.seguidores_mediana))}
            ${[["nicho_moda", "Nicho moda"], ["nicho_tech", "Nicho tech"], ["nicho_criador", "Nicho criador"], ["nicho_negocio", "Nicho negócio"]].map(([k, n]) => linhaPerfil(n, g => nicho(g, k))).join("")}
          </tbody></table></div><p class="small muted">Nicho pela bio, por palavra-chave, só de conta profissional. Amostra pequena: leitura, não resultado.</p>` : ""}
        </div>
        <div class="grid grade">
          <div class="bloco"><h2>Há quanto tempo seguia quem saiu</h2><div id="gs3"></div>
            <p class="small muted">${num(tempoTot)} saídas com tempo de follow, somando a lista do Muse e os exports completos.</p></div>
          <div class="bloco"><h2>Saída por ano em que começou a seguir</h2><div id="gs4"></div>
            <p class="small muted">Taxa de saída da base de cada ano, no último export completo. Anos com base pequena oscilam muito.</p></div>
        </div>
      </div>
      <div class="grade g2 mt">
        <div class="bloco"><h2>Idade dos seguidores</h2><div id="gs5"></div></div>
        <div class="bloco"><h2>Gênero dos seguidores</h2><div id="gs6"></div></div>
      </div>
      <p class="small muted mt">Demografia da Meta de ${E.demografia.de ? dataCurta(E.demografia.de) : "—"} a ${E.demografia.ate ? dataCurta(E.demografia.ate) : "—"}; entre parênteses, a mudança em pontos percentuais no período. Correlação, não causa.</p>`);
    Graf.divergente($("#gs1"), { dias: L.map(l => l.data), cima: { nome: "Chegaram", cor: "var(--s1)", valores: L.map(l => l.chegaram) },
      baixo: { nome: "Saíram", cor: "var(--s2)", valores: L.map(l => l.sairam_confirmadas ?? l.sairam) } });
    const dia = (E.dia || []).slice(-60);
    Graf.divergente($("#gs2"), { dias: dia.map(l => l.data), cima: { nome: "Chegaram", cor: "var(--s1)", valores: dia.map(l => l.chegaram) },
      baixo: { nome: "Saíram", cor: "var(--s2)", valores: dia.map(l => l.sairam) } });
    Graf.barras($("#gs3"), { itens: tempo.filter(t => t.valor).map(t => ({ rotulo: t.rotulo, valor: t.valor, extra: tempoTot ? pct(100 * t.valor / tempoTot) : "" })), cor: "var(--s2)" });
    Graf.barras($("#gs4"), { itens: (E.coortes || []).filter(c => c.base >= 50).map(c => ({ rotulo: `${c.ano} (base ${num(c.base)})`, valor: c.taxa_pct })), cor: "var(--s2)", formato: v => pct(v, 2) });
    const demo = (q) => (E.demografia[q] || []).map(x => ({ rotulo: x.valor, valor: x.pct, extra: `${num(x.seguidores)} seguidores · ${x.delta_pp > 0 ? "+" : ""}${num(x.delta_pp, 1)} pp` }));
    Graf.barras($("#gs5"), { itens: demo("idade"), formato: v => pct(v) });
    Graf.barras($("#gs6"), { itens: demo("genero").map(x => ({ ...x, rotulo: { M: "Masculino", F: "Feminino", U: "Não informado" }[x.rotulo] || x.rotulo })), formato: v => pct(v) });
  }

  // ------------------------------------------------------------------ métricas · horários
  function metricasHorarios() {
    const H = D.horarios, O = H.online;
    const horas = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
    const fx = (s) => s.replace("–", "–").replace("h", " h");
    const ind = (v) => v == null ? "—" : Math.round((v - 1) * 100) === 0 ? "normal" : (v > 1 ? "+" : "−") + Math.abs(Math.round((v - 1) * 100)) + "%";  // contra o normal (1,0× = 0%)
    const colsF = [
      { k: "faixa", t: "Faixa", cab: true },
      { k: "n", t: "Peças", n: true, r: l => num(l.n) },
      { k: "ind_alcance", t: "Alcance vs. normal", n: true, r: l => `${ind(l.ind_alcance)}${l.amostra_pequena ? ' <span class="muted">(pouca)</span>' : ""}` },
      { k: "acima_pct", t: "Acima das vizinhas", n: true, r: l => pct(l.acima_pct, 0) },
      { k: "envios_pct", t: "Envios %", n: true, r: l => pct(l.envios_pct, 2) },
      { k: "saves_pct", t: "Saves %", n: true, r: l => pct(l.saves_pct, 2) },
      { k: "online_pct", t: "Online (% do pico)", n: true, r: l => pct(l.online_pct, 0) },
    ];
    const tf = tabelaOrdenavel(colsF, H.por_faixa, "t-faixas");
    const rho = H.correlacao.rho;
    const celulas = [];
    H.grade_desempenho.forEach((d, i) => d.forEach((c, j) => { if (c.n >= H.amostra_min && c.ind != null) celulas.push({ ...c, rot: `${H.dias_semana[i]} ${H.faixas[j]}` }); }));
    celulas.sort((a, b) => b.ind - a.ind);
    const vered = celulas.length > 1 ? `<p class="veredito">Melhor: <b class="bom">${celulas[0].rot} (${ind(celulas[0].ind)})</b>. Pior: <b class="ruim">${celulas[celulas.length - 1].rot} (${ind(celulas[celulas.length - 1].ind)})</b>. Só células com ${H.amostra_min}+ peças.</p>` : "";
    const forca = rho == null ? "sem dado" : Math.abs(rho) < 0.1 ? "nenhuma" : Math.abs(rho) < 0.3 ? "fraca" : Math.abs(rho) < 0.5 ? "moderada" : "forte";
    casca("metricas", cabeca("Métricas", "Quando postar: a atividade dos seguidores hora a hora contra o desempenho de cada peça no horário em que saiu.") + subMetricas("horarios") + conclusoesHtml("horarios") + `
      ${H.leitura ? `<details class="sec bloco mt"><summary>Leitura completa <span class="muted">método, números e comparação com o Muse</span></summary><div class="md" style="margin-top:10px">${md(H.leitura)}</div></details>` : ""}
      <h2 class="mt">Os números por trás</h2>
      <div class="kpis">
        <div class="bloco kpi"><b>${O.pico ? `${O.pico.dia} ${O.pico.hora}h` : "—"}</b><span>pico de seguidores online${O.pico ? ` (${num(O.pico.seguidores)})` : ""}</span></div>
        <div class="bloco kpi"><b>${O.vale ? `${O.vale.dia} ${O.vale.hora}h` : "—"}</b><span>menor atividade${O.vale ? ` (${num(O.vale.seguidores)})` : ""}</span></div>
        <div class="bloco kpi"><b>${num(H.pecas)}</b><span>peças analisadas${H.de ? `, ${dataCurta(H.de)}/${H.de.slice(2, 4)} a ${dataCurta(H.ate)}/${H.ate.slice(2, 4)}` : ""}</span></div>
        <div class="bloco kpi"><b>${rho == null ? "—" : num(rho, 2)}</b><span>correlação online × alcance: ${forca} (n ${num(H.correlacao.n)})</span></div>
      </div>
      <div class="bloco mt"><h2>Onde há mais seguidores online, e como suas peças foram nessas faixas</h2>
        ${H.janelas.length ? `<div class="tabela-wrap"><table class="t"><thead><tr><th>Dia e faixa</th><th class="n">Online</th><th class="n">Alcance</th>${celular() ? "" : '<th class="n">Suas peças nesse dia e faixa</th>'}</tr></thead><tbody>
          ${H.janelas.map(j => `<tr><td><b>${j.dia}</b> <span class="nw">${j.faixa}</span></td><td class="n">${pct(j.online_pct, 0)}</td><td class="n">${ind(j.ind_alcance_faixa)}${celular() ? "" : ` <span class="muted">(n ${num(j.n_faixa)})</span>`}</td>${celular() ? "" : `<td class="n">${num(j.pecas_no_dia_e_faixa)}</td>`}</tr>`).join("")}
        </tbody></table></div>` : `<div class="vazio">Sem seguidores online coletados ainda.</div>`}</div>
      <div class="bloco mt"><h2>Quando seus seguidores estão online</h2>
        ${O.pico ? `<p class="veredito">Mais gente: <b>${O.pico.dia} ${O.pico.hora}h</b>. Menos: <b>${O.vale.dia} ${O.vale.hora}h</b>. Postar no pico <b>não</b> rendeu mais alcance.</p>` : ""}
        <div id="gh1"></div>
        <div class="legenda-calor"><span>poucos online</span><i class="grad-online"></i><span>muitos online</span></div>
        <p class="small muted">Média de ${num(O.dias)} dias (${O.de ? dataCurta(O.de) : "—"} a ${O.ate ? dataCurta(O.ate) : "—"}), hora de Brasília. Toque numa célula para ver o número.</p></div>
      <div class="bloco mt"><h2>Onde suas peças renderam mais e menos</h2>
        ${vered}
        <div id="gh2"></div>
        <div class="legenda-calor"><span class="par"><b class="sw-bom"></b>melhor que o normal</span><span class="par"><b class="sw-ruim"></b>pior que o normal</span><span class="par"><b class="sw-vazio"></b>poucas peças</span></div>
        <p class="small muted">Número = alcance contra o normal da época (as 10 peças vizinhas do mesmo formato). 0% = normal. Célula sem número tem menos de 3 peças; toque para ver.</p></div>
      <div class="grade g2 mt">
        <div class="bloco"><h2>Alcance vs. normal por faixa de horário</h2><div id="gh3"></div></div>
        <div class="bloco"><h2>Alcance vs. normal por dia da semana</h2><div id="gh4"></div></div>
      </div>
      ${H.conta && H.conta.dias ? `<div class="grade g2 mt">
        <div class="bloco"><h2>Views da conta por dia da semana</h2><div id="gh5"></div>
          <p class="small muted">Views do dia ÷ mediana da própria semana, Stories incluídos (1,0× = um dia típico da semana; entre parênteses, dias). O índice tira a mudança de patamar da conta no ano, que a mediana bruta mistura com o dia. ${dataCurta(H.conta.de)}/${H.conta.de.slice(2, 4)} a ${dataCurta(H.conta.ate)}/${H.conta.ate.slice(2, 4)}${H.conta.descartados ? `; ${H.conta.descartados} dias quebrados da Meta ficaram fora` : ""}.</p></div>
        <div class="bloco"><h2>Dias com post × sem post</h2>
          <div class="tabela-wrap"><table class="t"><thead><tr><th></th><th class="n">Dias</th><th class="n">Views × semana</th><th class="n">Interações × semana</th></tr></thead><tbody>
            ${[["Com post no feed", H.conta.com_post], ["Sem post no feed", H.conta.sem_post]].map(([r, g]) => `<tr><td>${r}</td><td class="n">${num(g.n)}</td><td class="n"><b>${ind(g.ind_views)}</b> <span class="muted">(${num(g.views)})</span></td><td class="n"><b>${ind(g.ind_interacoes)}</b> <span class="muted">(${num(g.interacoes)})</span></td></tr>`).join("")}
          </tbody></table></div>
          <p class="small muted">Dia da publicação em Brasília. As peças continuam somando nos dias seguintes, então "sem post" ainda leva o efeito do post da véspera.</p></div>
      </div>` : ""}
      <div class="bloco mt"><h2>Por formato</h2>
        <div class="tabela-wrap"><table class="t"><thead><tr><th>Formato</th><th class="n">Peças</th><th class="n">Alcance mediano</th><th>Faixa com melhor alcance relativo (${H.melhor_min}+ peças)</th></tr></thead><tbody>
        ${H.formatos.map(f => `<tr><td>${esc(f.tipo)}</td><td class="n">${num(f.n)}</td><td class="n">${num(f.alcance_mediano)}</td><td>${f.melhor ? `${fx(f.melhor)} · ${ind(f.melhor_ind)} <span class="muted">(n ${num(f.melhor_n)})</span>` : '<span class="muted">amostra pequena em todas as faixas</span>'}</td></tr>`).join("")}
        </tbody></table></div></div>
      <div class="mt"><div class="bloco-cab"><h2>Todas as faixas</h2><span class="small muted">peças com ${H.idade_min_d}+ dias; menos de ${H.amostra_min} é amostra pequena</span></div>${tf.html}</div>
      <p class="small muted mt">Correlação, não causa: o horário das peças antigas é comparado com a atividade dos últimos 30 dias, e formato, tema e gancho pesam mais que a hora. Fonte: ferramentas/horarios.py.</p>`);
    tf.ligar();
    Graf.calor($("#gh1"), { linhas: H.dias_semana, colunas: horas, valores: O.grade, passoColuna: 3,

      dica: (i, j) => `<b>${H.dias_semana[i]} ${horas[j]}h</b><div class="l">${num(O.grade[i][j])} online · ${pct(O.pct[i][j], 0)} do pico</div>` });
    const G = H.grade_desempenho, cel = celular();  // no celular, faixas nas linhas e dias nas colunas: cabe o número
    const g = (i, j) => cel ? G[j][i] : G[i][j];
    const rotDia = cel ? H.faixas.map(f => f.replace("–", "–").replace(/h$/, "h")) : H.dias_semana;
    const rotCol = cel ? H.dias_semana : H.faixas.map(f => f.slice(0, 2));
    Graf.calor($("#gh2"), { linhas: rotDia, colunas: rotCol,
      valores: rotDia.map((_, i) => rotCol.map((_, j) => g(i, j).ind)), centro: 1,
      rotulo: (i, j) => g(i, j).n >= 3 && g(i, j).ind != null ? ind(g(i, j).ind).replace("normal", "0%") : "", apagar: (i, j) => g(i, j).n < 3,
      dica: (i, j) => { const c = g(i, j), d = cel ? H.dias_semana[j] : H.dias_semana[i], f = cel ? H.faixas[i] : H.faixas[j];
        return `<b>${d} ${fx(f)}</b><div class="l">${num(c.n)} peças · alcance ${ind(c.ind)} vs. normal</div>`; } });
    Graf.barras($("#gh3"), { itens: H.por_faixa.filter(f => f.n).map(f => ({ rotulo: `${fx(f.faixa)} (${f.n})`, valor: f.ind_alcance, cor: f.amostra_pequena ? "var(--border)" : (f.ind_alcance >= 1 ? "var(--s1)" : "var(--s2)") })), formato: ind });
    Graf.barras($("#gh4"), { itens: H.por_dia.map(f => ({ rotulo: `${f.dia} (${f.n})`, valor: f.ind_alcance, cor: f.amostra_pequena ? "var(--border)" : (f.ind_alcance >= 1 ? "var(--s1)" : "var(--s2)") })), formato: ind });
    if (H.conta && H.conta.dias) Graf.barras($("#gh5"), { itens: H.conta.por_dia.map(f => ({ rotulo: `${f.dia} (${f.n})`, valor: f.ind_views, extra: `${num(f.views)} views brutas · interações ${ind(f.ind_interacoes)}` })), formato: ind });
  }

  // ------------------------------------------------------------------ decisões
  function decisoes() {
    const f = Object.assign({ est: "aguardando" }, pref.ler("decisoes", {}));
    const estados = ["aguardando", "aprovada", "recusada", "expirada", "encerrada", "todas"];
    const desenhar = () => {
      const ls = D.decisoes.filter(d => f.est === "todas" || d.estado === f.est);
      const t = tabelaOrdenavel([
        { k: "id", t: "ID", cab: true, r: l => `<span class="mono">${l.id}</span>` },
        { k: "proposta", t: "Proposta", largo: true, r: l => `<span class="small">${comLinks(l.proposta)}</span>` },
        { k: "aberta_em", t: "Aberta", r: l => dataCurta(l.aberta_em || "") },
        { k: "estado", t: "Estado", cab: true, r: l => `<span class="chip ${l.estado === "aguardando" ? "alerta" : l.estado === "aprovada" ? "ok" : ""}">${esc(l.estado)}</span>` },
        { k: "resposta", t: "Resposta", largo: true, r: l => `<span class="small muted">${comLinks(l.resposta)}</span>` }], ls, "t-dec");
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
      const t = tabelaOrdenavel([{ k: "no_id", t: "Nó", cab: true, r: l => `<span class="mono">${esc(l.no_id)}</span>` }, { k: "pai_id", t: "Pai" }, { k: "tipo", t: "Tipo", cab: true },
        { k: "enunciado", t: "Enunciado", largo: true, r: l => `<span class="small">${esc(l.enunciado)}</span>` }, { k: "metrica_principal", t: "Métrica" },
        { k: "alvo_ou_limite", t: "Alvo", largo: true, r: l => `<span class="small">${esc(l.alvo_ou_limite)}</span>` }, { k: "estado_medicao", t: "Medição" }], D.arvore, "t-arv");
      casca("docs", cabeca("Árvore de resultados") + t.html); t.ligar(); return;
    }
    const r = id.startsWith("relatorio-") ? D.relatorios.find(x => "relatorio-" + x.dia === id) : null;
    const d = r ? { titulo: "Relatório de " + dataCurta(r.dia), arquivo: `relatorios/diario/${r.dia}.md`, md: r.md } : D.docs.find(x => x.id === id);
    if (!d) { casca("docs", cabeca("Documento não encontrado") + '<a href="#/docs">Voltar</a>'); return; }
    casca("docs", `<div class="small muted"><a href="#/docs">Documentos</a> · <span class="mono">${esc(d.arquivo)}</span></div>` +
      `<div class="bloco doc-bloco mt"><div class="md">${md(d.md).replace(/\b(B-\d{3})\b(?![^<]*>)/g, m => card(m) ? `<a href="#/card/${m}">${m}</a>` : m)}</div></div>`);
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
            ${(D.painel.rotinas || []).map(r => `<tr><td>${esc(r.rotina)}</td><td class="small">${esc(r.cadencia)}</td><td>${r.ultima ? dataCurta(r.ultima.slice(0, 10)) : "—"}${r.atrasada ? ' <span class="chip alerta">atrasada</span>' : ""}</td></tr>`).join("")}</tbody></table></div></div>
          ${pref.ler("chave", null) ? `<div class="bloco"><h2>Este aparelho</h2><p class="small muted">A chave do portal está guardada aqui.</p><button class="btn" id="esquecer">Esquecer a senha neste aparelho</button></div>` : ""}
        </div>
      </div>`);
    const esq = $("#esquecer");
    if (esq) esq.addEventListener("click", () => { pref.gravar("chave", null); location.reload(); });
  }

  // ------------------------------------------------------------------ mais (celular) e app instalado
  let pedidoInstalar = null;
  window.addEventListener("beforeinstallprompt", (ev) => { ev.preventDefault(); pedidoInstalar = ev; });
  const instalado = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  function mais() {
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const item = (h, n, sub) => `<li><a href="#/${h}">${ICONES[h]}<span>${n}<small>${sub}</small></span><span class="seta">›</span></a></li>`;
    casca("mais", cabeca("Mais") + `
      <div class="bloco"><ul class="menu">
        ${item("lista", "Lista", "Todas as peças, com filtro e ordem")}
        ${item("docs", "Documentos", "Pauta, metas, relatórios, manual")}
        ${item("dados", "Dados", "De onde vem cada número e o que falta normalizar")}
      </ul></div>
      ${instalado() ? "" : `<div class="bloco mt"><h2>Instalar no celular</h2>
        ${pedidoInstalar ? `<p class="small muted" style="margin:0 0 12px">Abre como app, em tela cheia, e mostra os últimos dados mesmo sem internet.</p><button class="btn" id="instalar">Instalar o app</button>`
          : `<p class="small muted" style="margin:0">${ios ? "No Safari, toque em Compartilhar e depois em <b>Adicionar à Tela de Início</b>." : "No menu do navegador, escolha <b>Instalar app</b> ou <b>Adicionar à tela inicial</b>."} O app abre em tela cheia e mostra os últimos dados mesmo sem internet.</p>`}</div>`}
      <div class="bloco mt"><ul class="menu">
        <li><button id="m-tema" type="button">${ico('<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 0 0 16z" fill="currentColor"/>')}<span>Tema<small>${({ auto: "Do sistema", light: "Claro", dark: "Escuro" })[pref.ler("tema", "auto")]}</small></span></button></li>
        ${pref.ler("chave", null) ? `<li><button id="m-sair" type="button">${ICONES.sair}<span>Esquecer a senha neste aparelho<small>Pede a senha de novo na próxima vez</small></span></button></li>` : ""}
      </ul></div>`);
    const ins = $("#instalar");
    if (ins) ins.addEventListener("click", async () => { pedidoInstalar.prompt(); await pedidoInstalar.userChoice.catch(() => null); pedidoInstalar = null; mais(); });
    $("#m-tema").addEventListener("click", () => { $("#tema").click(); mais(); });
    const sair = $("#m-sair");
    if (sair) sair.addEventListener("click", () => { pref.gravar("chave", null); location.reload(); });
  }

  // ------------------------------------------------------------------ rotas e tema
  function rota() {
    const h = decodeURIComponent(location.hash.replace(/^#\/?/, ""));
    const [a, ...resto] = h.split("/"), arg = resto.join("/");
    try {
      const vistas = { "": visao, quadro, lista, metricas, decisoes, docs, dados, mais };
      if (a === "card") detalhe(arg);
      else if (a === "doc") doc(arg);
      else (vistas[a] || visao)(arg);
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

  let largura = window.innerWidth, eraCelular = celular();
  window.addEventListener("resize", () => {
    if (Math.abs(window.innerWidth - largura) > 80 || celular() !== eraCelular) { largura = window.innerWidth; eraCelular = celular(); if (D) rota(); }
  });

  // Atualizar sem recarregar a página (no app instalado não há "puxar para atualizar"); ao voltar para o app depois de 10 min, busca sozinho.
  let buscouEm = 0;
  const avisoRede = $(".aviso-rede");
  function marcarRede() {
    const off = doCache || !navigator.onLine;
    avisoRede.classList.toggle("ativo", off);
    avisoRede.textContent = off && D ? `Sem conexão · mostrando os dados de ${new Date(D.gerado_em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}` : "";
  }
  async function atualizar(manual) {
    const btn = $("#atualizar");
    btn.classList.add("girando"); btn.disabled = true;
    try {
      const novo = await carregar();
      const mudou = !D || novo.gerado_em !== D.gerado_em;
      D = novo; buscouEm = Date.now();
      if (mudou || manual) { const y = window.scrollY; rota(); window.scrollTo(0, y); }
    } catch (e) { if (manual) alert(e.message); }
    finally { btn.classList.remove("girando"); btn.disabled = false; marcarRede(); }
  }
  $("#atualizar").addEventListener("click", () => atualizar(true));
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && D && Date.now() - buscouEm > 6e5) atualizar(false); });
  window.addEventListener("online", () => { if (D) atualizar(false); });
  window.addEventListener("offline", marcarRede);

  carregar().then((dados) => { D = dados; buscouEm = Date.now(); window.addEventListener("hashchange", rota); rota(); marcarRede(); })
    .catch((e) => { app.innerHTML = `<div class="portao"><div class="bloco">${esc(e.message)}</div></div>`; });

  if ("serviceWorker" in navigator && window.isSecureContext) {
    window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch((e) => console.warn("service worker", e)));
  }
})();
