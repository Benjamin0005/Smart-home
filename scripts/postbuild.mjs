// Convierte dist/index.html en un cargador que nunca cambia.
//
// Home Assistant sirve /local/ con «Cache-Control: max-age=2678400» (31 días): el iPhone guardaba
// index.html y seguía mostrando versiones viejas. Ahora index.html no contiene los nombres de los
// archivos (que cambian en cada versión); los lee de version.json, que se pide siempre sin caché.
// Los archivos de assets/ llevan un hash en el nombre, así que guardarlos en caché es seguro.
import { readFileSync, writeFileSync } from "node:fs";

const indexPath = new URL("../dist/index.html", import.meta.url);
let html = readFileSync(indexPath, "utf8");

const js = [];
const css = [];
html = html.replace(/\s*<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/g, (_, src) => {
  js.push(src);
  return "";
});
html = html.replace(/\s*<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (_, href) => {
  css.push(href);
  return "";
});
html = html.replace(/\s*<link rel="modulepreload"[^>]*>/g, "");

if (js.length !== 1) throw new Error(`Se esperaba 1 script de entrada y hay ${js.length}`);

const loader = `
    <script>
      // Carga siempre la última versión publicada (version.json se pide sin caché).
      fetch("./version.json?t=" + Date.now(), { cache: "no-store" })
        .then(function (r) {
          if (!r.ok) throw new Error("version.json respondió " + r.status);
          return r.json();
        })
        .then(function (v) {
          v.css.forEach(function (href) {
            var l = document.createElement("link");
            l.rel = "stylesheet";
            l.href = href;
            document.head.appendChild(l);
          });
          var s = document.createElement("script");
          s.type = "module";
          s.crossOrigin = "";
          s.src = v.js;
          document.head.appendChild(s);
        })
        .catch(function (e) {
          (window.__casaShowError || alert)("No se pudo cargar Casa: " + e.message);
        });
    </script>
  </head>`;
html = html.replace("</head>", loader);

writeFileSync(indexPath, html);
writeFileSync(
  new URL("../dist/version.json", import.meta.url),
  JSON.stringify({ js: js[0], css, builtAt: new Date().toISOString() }, null, 2) + "\n",
);
console.log(`postbuild: index.html es ahora un cargador estable → ${js[0]}`);
