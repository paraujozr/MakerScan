self.addEventListener("fetch", event => {
  if (event.request.mode !== "navigate") return;
  event.respondWith(fetch(event.request).catch(() => new Response(
    `<!doctype html><html lang="pt-BR"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>MakerScan</title><body style="background:#101314;color:white;font:17px system-ui;padding:10vw">
    <h1>MakerScan</h1><p>Sem conexão com o laboratório. Confira o Wi-Fi e o servidor do balcão.</p>
    <a style="color:#ff89b2" href="/">Tentar novamente</a></body></html>`,
    {headers: {"Content-Type":"text/html; charset=utf-8"}}
  )));
});
