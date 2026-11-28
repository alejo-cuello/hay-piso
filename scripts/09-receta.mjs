// Builds the recipe package:
//   receta/RECETA-COMPLETA.md   the recipe plus every reference file inline: one file to copy and paste
//   receta/hay-piso-receta/     folder to carry: RECETA.md, codigo/ (reference code) and data/ (processed data)
import { readFileSync, writeFileSync, readdirSync, statSync, mkdirSync, cpSync, rmSync } from 'node:fs';
import { join, relative, extname } from 'node:path';
import { RAIZ } from './lib/io.mjs';

const CODIGO = ['package.json', '.env.example', 'Dockerfile', '.dockerignore', 'server.mjs', 'servidor', 'app', 'tests', 'scripts'];
const SALTEAR = (p) => p.includes(`${join('app', 'vendor')}`) || p.includes('node_modules');
const LENGUAJE = { '.js': 'js', '.mjs': 'js', '.json': 'json', '.css': 'css', '.html': 'html', '.example': 'bash', '': 'dockerfile' };

function archivos(ruta) {
  const abs = join(RAIZ, ruta);
  if (!statSync(abs).isDirectory()) return [ruta];
  return readdirSync(abs).sort().flatMap((n) => archivos(join(ruta, n))).filter((p) => !SALTEAR(p));
}

const lista = CODIGO.flatMap(archivos);
const receta = readFileSync(join(RAIZ, 'receta', 'RECETA.md'), 'utf8');

// ---- Single file
let completo = `${receta}\n\n---\n\n# Anexo: código de referencia\n\nCada archivo con su ruta. MapLibre (\`app/vendor/maplibre-gl.js\` y \`.css\`, versión 4.7.1) no se incluye: se baja de \`https://unpkg.com/maplibre-gl@4.7.1/dist/\`.\n`;
let lineas = 0;
for (const p of lista) {
  const texto = readFileSync(join(RAIZ, p), 'utf8').replace(/\s+$/, '');
  lineas += texto.split('\n').length;
  const cerca = texto.includes('```') ? '````' : '```';
  completo += `\n## \`${p.replaceAll('\\', '/')}\`\n\n${cerca}${LENGUAJE[extname(p)] ?? ''}\n${texto}\n${cerca}\n`;
}
writeFileSync(join(RAIZ, 'receta', 'RECETA-COMPLETA.md'), completo);

// ---- Folder to carry
const destino = join(RAIZ, 'receta', 'hay-piso-receta');
rmSync(destino, { recursive: true, force: true });
mkdirSync(join(destino, 'codigo'), { recursive: true });
writeFileSync(join(destino, 'RECETA.md'), receta);
for (const c of CODIGO) cpSync(join(RAIZ, c), join(destino, 'codigo', c), { recursive: true });
cpSync(join(RAIZ, 'data'), join(destino, 'data'), { recursive: true });
for (const d of ['validacion-registro.md', 'fuentes-descartadas.md']) cpSync(join(RAIZ, 'docs', d), join(destino, d));

const peso = (dir) => readdirSync(dir).reduce((s, n) => {
  const p = join(dir, n);
  return s + (statSync(p).isDirectory() ? peso(p) : statSync(p).size);
}, 0);
console.log(`RECETA-COMPLETA.md: ${lista.length} archivos de código, ${lineas} líneas, ${Math.round(completo.length / 1024)} KB`);
console.log(`hay-piso-receta/: ${Math.round(peso(destino) / 1024 / 1024 * 10) / 10} MB (${relative(RAIZ, destino)})`);
