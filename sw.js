// Service worker do Portal do Estúdio. `portal.py publicar` troca "dev" pelo hash dos arquivos do site,
// o que faz o navegador instalar a versão nova e apagar o cache antigo.
const VERSAO = "8f70a2104b";
const CACHE = "portal-" + VERSAO;
const BASE = ["./", "estilo.css?v=" + VERSAO, "graficos.js?v=" + VERSAO, "app.js?v=" + VERSAO, "manifest.webmanifest",
  "icone-192.png", "icone-512.png", "apple-touch-icon.png",
  "https://cdnjs.cloudflare.com/ajax/libs/marked/12.0.2/marked.min.js",
  "https://cdnjs.cloudflare.com/ajax/libs/dompurify/3.1.6/purify.min.js"];

self.addEventListener("install", (ev) => {
  // Um arquivo que falhe não impede a instalação; ele entra no cache na primeira vez que for pedido.
  ev.waitUntil(caches.open(CACHE).then((c) => Promise.all(BASE.map((u) => c.add(new Request(u, { cache: "reload" })).catch(() => null))))
    .then(() => self.skipWaiting()));
});

self.addEventListener("activate", (ev) => {
  ev.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("portal-") && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function redePrimeiro(req, marcar) {
  const c = await caches.open(CACHE);
  try {
    const r = await fetch(req, { cache: "no-store" });
    if (r.ok) c.put(req, r.clone());
    return r;
  } catch (e) {
    const guardada = await c.match(req, { ignoreSearch: true });
    if (!guardada) throw e;
    if (!marcar) return guardada;
    const h = new Headers(guardada.headers); h.set("X-Portal-Cache", "1");
    return new Response(await guardada.blob(), { status: 200, headers: h });
  }
}
async function cachePrimeiro(req) {
  const c = await caches.open(CACHE);
  const guardada = await c.match(req);
  if (guardada) return guardada;
  const r = await fetch(req);
  if (r.ok || r.type === "opaque") c.put(req, r.clone());
  return r;
}
async function cacheEAtualiza(req) {
  const c = await caches.open(CACHE);
  const guardada = await c.match(req);
  const rede = fetch(req).then((r) => { if (r.ok || r.type === "opaque") c.put(req, r.clone()); return r; }).catch(() => guardada);
  return guardada || rede;
}

self.addEventListener("fetch", (ev) => {
  const req = ev.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const aqui = url.origin === self.location.origin;
  if (aqui && url.pathname.endsWith("/dados.json")) return; // no Mac os dados vêm em claro e nunca vão para o cache
  if (aqui && url.pathname.endsWith("/dados.enc.json")) { ev.respondWith(redePrimeiro(req, true)); return; }
  if (req.mode === "navigate") { ev.respondWith(redePrimeiro(new Request("./"), false).catch(() => caches.match("./"))); return; }
  if (aqui && url.searchParams.has("v")) { ev.respondWith(cachePrimeiro(req)); return; }
  if (url.hostname === "cdnjs.cloudflare.com") { ev.respondWith(cachePrimeiro(req)); return; }
  if (url.hostname.endsWith("fonts.googleapis.com") || url.hostname.endsWith("fonts.gstatic.com")) { ev.respondWith(cacheEAtualiza(req)); return; }
  if (aqui) ev.respondWith(redePrimeiro(req, false));
});
