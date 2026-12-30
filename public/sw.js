/*
 * Meu Capital — Service Worker leve para instalabilidade PWA no Android/Chrome.
 * Intencionalmente NÃO armazena dados financeiros nem cria cache offline complexo,
 * garantindo sempre os dados reais e a versão mais recente do aplicativo.
 */
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  // Pass-through direto pela rede (sem interceptar nem cachear requisições de API/Supabase).
  if (event.request.method !== "GET") return;
  return;
});
