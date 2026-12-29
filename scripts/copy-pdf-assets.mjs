// Copia para public/ os arquivos que o PDF.js busca em tempo de execução
// (decodificadores wasm, fontes padrão, cmaps e perfis de cor).
import { cpSync, mkdirSync, rmSync } from 'node:fs'

const source = new URL('../node_modules/pdfjs-dist/', import.meta.url)
const target = new URL('../public/pdfjs/', import.meta.url)

rmSync(target, { recursive: true, force: true })
mkdirSync(target, { recursive: true })
for (const dir of ['wasm', 'standard_fonts', 'cmaps', 'iccs']) {
  cpSync(new URL(`${dir}/`, source), new URL(`${dir}/`, target), {
    recursive: true,
    filter: (path) => !path.includes('quickjs'),
  })
}
