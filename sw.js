/* GeoFon — service worker (PWA)
 *
 * O que faz:
 *  - Guarda o próprio app (index.html, ícones, manifesto) para abrir sem internet.
 *    O index.html é buscado na rede PRIMEIRO (sempre a versão nova com sinal);
 *    o guardado só é usado sem rede ou com rede muito lenta.
 *  - Guarda as bibliotecas dos CDNs (Leaflet, Turf, Firebase SDK...) — têm versão fixa.
 *  - Guarda as camadas (contornos de DMC, redes) já abertas, para mostrar sem sinal.
 *  - Guarda os quadradinhos de mapa (ruas/satélite) já vistos, com limite de espaço.
 *  - NÃO mexe em Firestore, login, Nominatim nem fotos (o Firestore tem cache próprio).
 *
 * Emergência: se uma versão deste arquivo der problema, publicar um sw.js que
 * apaga os caches e se desregistra (ver claude/pwa-planejamento-2026-12-16.md).
 */
const VERSAO_SW = '2026-12-17-1';

const CACHE_APP     = 'geofon-app-v1';
const CACHE_LIBS    = 'geofon-libs-v1';
const CACHE_CAMADAS = 'geofon-camadas-v1';
const CACHE_MAPAS   = 'geofon-mapas-v1';
const CACHES_ATUAIS = [CACHE_APP, CACHE_LIBS, CACHE_CAMADAS, CACHE_MAPAS];

const MAX_MAPAS   = 2500;   // ~50 MB de quadradinhos de mapa (média ~20 kB)
const MAX_CAMADAS = 80;     // arquivos de camada (GeoJSON) guardados
const MAPA_VALIDADE_MS = 30 * 24 * 3600 * 1000; // depois disso, atualiza em segundo plano

const ESCOPO = self.registration.scope;               // termina com "/"
const URL_INDEX = new URL('index.html', ESCOPO).href;

const APP_ARQUIVOS = [
  './', 'index.html', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png', 'icons/favicon-32.png'
];

const LIBS_PRINCIPAIS = [
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
  'https://unpkg.com/@geoman-io/leaflet-geoman-free@2.20.1/dist/leaflet-geoman.css',
  'https://unpkg.com/@geoman-io/leaflet-geoman-free@2.20.1/dist/leaflet-geoman.min.js',
  'https://unpkg.com/tokml@0.4.0/tokml.js',
  'https://cdn.jsdelivr.net/npm/leaflet.heat@0.2.0/dist/leaflet-heat.js',
  'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js',
  'https://cdn.jsdelivr.net/npm/@turf/turf@6.5.0/turf.min.js',
  'https://cdn.jsdelivr.net/npm/@tabler/icons-webfont@2.44.0/tabler-icons.min.css',
  'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js',
  'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js',
  'https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js',
  'https://www.gstatic.com/firebasejs/10.12.0/firebase-storage.js'
];

// ---------- instalação / ativação ----------
self.addEventListener('install', (ev) => {
  ev.waitUntil((async () => {
    const app = await caches.open(CACHE_APP);
    await Promise.all(APP_ARQUIVOS.map(async (a) => {
      try {
        const url = new URL(a, ESCOPO).href;
        const r = await fetch(url, { cache: 'no-cache' });
        if (r.ok) await app.put(a === './' ? URL_INDEX : url, r);
      } catch (e) { /* sem rede na instalação: fica para depois */ }
    }));
    const libs = await caches.open(CACHE_LIBS);
    await Promise.all(LIBS_PRINCIPAIS.map(async (url) => {
      try {
        if (await libs.match(url)) return;
        const r = await fetch(url, { mode: 'cors', credentials: 'omit' });
        if (r.ok) await libs.put(url, r);
      } catch (e) {}
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (ev) => {
  ev.waitUntil((async () => {
    const nomes = await caches.keys();
    await Promise.all(nomes.filter(n => n.startsWith('geofon-') && !CACHES_ATUAIS.includes(n)).map(n => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (ev) => {
  const d = ev.data || {};
  if (d.tipo === 'versao') {
    ev.source && ev.source.postMessage({ tipo: 'versao', versao: VERSAO_SW });
  } else if (d.tipo === 'limparMapas') {
    ev.waitUntil(caches.delete(CACHE_MAPAS));
  }
});

// ---------- roteamento ----------
self.addEventListener('fetch', (ev) => {
  const req = ev.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (e) { return; }

  // 1) Navegação dentro do app → rede primeiro, index guardado como reserva
  if (req.mode === 'navigate' && req.url.startsWith(ESCOPO)) {
    ev.respondWith(navegacao(req));
    return;
  }

  // 2) Arquivos do próprio site (ícones, manifesto, planilha modelo)
  if (req.url.startsWith(ESCOPO)) {
    if (url.pathname.endsWith('/sw.js')) return;
    ev.respondWith(guardadoEAtualiza(req, CACHE_APP));
    return;
  }

  const host = url.hostname;

  // 3) Bibliotecas dos CDNs (versão fixa) → guardado primeiro
  if (host === 'unpkg.com' || host === 'cdn.jsdelivr.net' ||
      (host === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/'))) {
    if (/tesseract|tessdata/i.test(url.pathname)) return; // OCR: pesado, sempre da rede
    ev.respondWith(libGuardadaPrimeiro(req));
    return;
  }

  // 4) Quadradinhos de mapa (ruas OSM e satélite ArcGIS)
  if (/(^|\.)tile\.openstreetmap\.org$/.test(host) ||
      (host === 'server.arcgisonline.com' && url.pathname.includes('/tile/'))) {
    ev.respondWith(quadradinhoMapa(req));
    return;
  }

  // 5) Arquivos de camada no Storage (GeoJSON de DMC/rede). Fotos (imagens) ficam de fora.
  if (host === 'firebasestorage.googleapis.com' && req.destination !== 'image' &&
      url.searchParams.get('alt') === 'media') {
    ev.respondWith(camada(req));
    return;
  }
  // Todo o resto (Firestore, login, Nominatim, fotos...) segue direto para a rede.
});

// ---------- estratégias ----------
function esperar(ms) { return new Promise(r => setTimeout(r, ms)); }

async function navegacao(req) {
  const app = await caches.open(CACHE_APP);
  const daRede = fetch(req, { cache: 'no-cache' }).then(async (r) => {
    const tipo = r.headers.get('content-type') || '';
    if (r.ok && tipo.includes('text/html')) await app.put(URL_INDEX, r.clone());
    return r;
  });
  const guardado = await app.match(URL_INDEX);
  if (!guardado) return daRede;
  // Com sinal: espera a rede até 6 s. Rede lenta ou ausente: abre o guardado.
  try {
    const r = await Promise.race([daRede, esperar(6000).then(() => null)]);
    if (r) return r;
  } catch (e) {}
  daRede.catch(() => {});
  return guardado;
}

async function guardadoEAtualiza(req, nomeCache) {
  const cache = await caches.open(nomeCache);
  const guardado = await cache.match(req, { ignoreSearch: true });
  const daRede = fetch(req).then(async (r) => {
    if (r.ok) await cache.put(req.url.split('?')[0], r.clone());
    return r;
  }).catch(() => null);
  if (guardado) { daRede; return guardado; }
  const r = await daRede;
  return r || Response.error();
}

async function libGuardadaPrimeiro(req) {
  const cache = await caches.open(CACHE_LIBS);
  const guardado = await cache.match(req.url);
  if (guardado) return guardado;
  try {
    // Busca em modo CORS (resposta "legível"): ocupa o espaço real no celular,
    // ao contrário das respostas opacas.
    const r = await fetch(req.url, { mode: 'cors', credentials: 'omit' });
    if (r.ok) { await cache.put(req.url, r.clone()); return r; }
    return r;
  } catch (e) {
    try { return await fetch(req); } catch (e2) { return Response.error(); }
  }
}

let _contMapas = 0;
async function quadradinhoMapa(req) {
  const cache = await caches.open(CACHE_MAPAS);
  const guardado = await cache.match(req.url);
  const buscar = async () => {
    const r = await fetch(req.url, { mode: 'cors', credentials: 'omit' });
    if (!r.ok) return r;
    const corpo = await r.blob();
    const cab = { 'content-type': r.headers.get('content-type') || 'image/png', 'x-geofon-salvo': String(Date.now()) };
    await cache.put(req.url, new Response(corpo, { status: 200, headers: cab }));
    if (++_contMapas % 50 === 0) aparar(CACHE_MAPAS, MAX_MAPAS);
    return new Response(corpo, { status: 200, headers: cab });
  };
  if (guardado) {
    const salvo = Number(guardado.headers.get('x-geofon-salvo') || 0);
    if (Date.now() - salvo > MAPA_VALIDADE_MS) buscar().catch(() => {});
    return guardado;
  }
  try { return await buscar(); }
  catch (e) {
    try { return await fetch(req); } catch (e2) { return Response.error(); }
  }
}

async function camada(req) {
  const cache = await caches.open(CACHE_CAMADAS);
  const guardado = await cache.match(req.url);
  const daRede = fetch(req.url, { mode: 'cors', credentials: 'omit', cache: 'no-cache' }).then(async (r) => {
    if (r.ok) { await cache.put(req.url, r.clone()); aparar(CACHE_CAMADAS, MAX_CAMADAS); }
    return r;
  });
  if (!guardado) {
    try { return await daRede; } catch (e) { return Response.error(); }
  }
  // Tem cópia guardada: espera a rede até 8 s; depois disso usa a cópia.
  try {
    const r = await Promise.race([daRede, esperar(8000).then(() => null)]);
    if (r && r.ok) return r;
  } catch (e) {}
  daRede.catch(() => {});
  return guardado;
}

async function aparar(nomeCache, maximo) {
  try {
    const cache = await caches.open(nomeCache);
    const chaves = await cache.keys();
    const sobra = chaves.length - maximo;
    for (let i = 0; i < sobra; i++) await cache.delete(chaves[i]);
  } catch (e) {}
}
