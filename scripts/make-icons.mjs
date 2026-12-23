// Genera los iconos PNG de la app (sin dependencias): fondo degradado + símbolo de encendido.
// Uso: npm run icons
import { writeFileSync, mkdirSync } from "node:fs";
import { deflateSync } from "node:zlib";

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

/** ¿El punto normalizado (x, y) ∈ [-1, 1] cae dentro del símbolo de encendido? */
function symbol(x, y) {
  const r = Math.hypot(x, y);
  const angle = Math.atan2(x, -y); // 0 = arriba
  const ring = r > 0.42 && r < 0.56 && Math.abs(angle) > 0.6;
  const bar = Math.abs(x) < 0.07 && y > -0.62 && y < -0.08;
  const capTop = Math.hypot(x, y + 0.62) < 0.07;
  const capBottom = Math.hypot(x, y + 0.08) < 0.07;
  return ring || bar || capTop || capBottom;
}

function render(size) {
  const SS = 4; // supersampling para bordes suaves
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);
  for (let py = 0; py < size; py++) {
    raw[py * stride] = 0; // filtro "none"
    const t = py / size;
    const bg = [Math.round(27 - 12 * t), Math.round(58 - 38 * t), Math.round(110 - 78 * t)];
    const fg = [62, 200, 255];
    for (let px = 0; px < size; px++) {
      let hits = 0;
      for (let sy = 0; sy < SS; sy++)
        for (let sx = 0; sx < SS; sx++) {
          const x = ((px + (sx + 0.5) / SS) / size) * 2 - 1;
          const y = ((py + (sy + 0.5) / SS) / size) * 2 - 1;
          if (symbol(x, y)) hits++;
        }
      const a = hits / (SS * SS);
      const i = py * stride + 1 + px * 4;
      for (let c = 0; c < 3; c++) raw[i + c] = Math.round(bg[c] * (1 - a) + fg[c] * a);
      raw[i + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bits por canal
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

mkdirSync(new URL("../public/", import.meta.url), { recursive: true });
for (const size of [180, 512]) {
  writeFileSync(new URL(`../public/icon-${size}.png`, import.meta.url), render(size));
  console.log(`public/icon-${size}.png`);
}
