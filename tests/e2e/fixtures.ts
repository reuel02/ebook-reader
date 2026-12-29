import { createWriteStream, existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { finished } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import PDFDocument from 'pdfkit'

const dir = fileURLToPath(new URL('../.fixtures/', import.meta.url))
export const fixture = (name: string) => `${dir}${name}.pdf`

const PARAGRAPH =
  'Era uma manhã clara e a leitura seguia sem pressa, linha após linha, enquanto a cidade acordava do outro lado da janela. '

type Pdf = InstanceType<typeof PDFDocument>

async function write(name: string, options: PDFKit.PDFDocumentOptions, draw: (pdf: Pdf) => void) {
  if (existsSync(fixture(name))) return
  const pdf = new PDFDocument({ size: 'A5', margin: 60, autoFirstPage: false, ...options })
  const stream = pdf.pipe(createWriteStream(fixture(name)))
  draw(pdf)
  pdf.end()
  await finished(stream)
}

function textPages(pdf: Pdf, count: number, title: string) {
  for (let n = 1; n <= count; n++) {
    pdf.addPage()
    if (n % 10 === 1) pdf.outline.addItem(`Capítulo ${(n - 1) / 10 + 1}`)
    pdf.fontSize(18).text(`${title}, página ${n}`).moveDown()
    pdf.fontSize(11).text(PARAGRAPH.repeat(6), { align: 'justify' })
  }
}

/** Gera os PDFs de teste; nenhum livro real entra no repositório. */
export default async function setup() {
  mkdirSync(dir, { recursive: true })
  await write('romance', { info: { Title: 'O Romance de Teste', Author: 'Ana Autora' } }, (pdf) =>
    textPages(pdf, 40, 'Romance'),
  )
  await write('longo', { info: { Title: 'Livro Longo' } }, (pdf) => textPages(pdf, 600, 'Longo'))
  await write('curto', {}, (pdf) => textPages(pdf, 3, 'Curto'))
  await write('senha', { userPassword: 'segredo' }, (pdf) => textPages(pdf, 2, 'Secreto'))
  await write('digitalizado', { info: { Title: 'Livro Digitalizado' } }, (pdf) => {
    for (let n = 1; n <= 5; n++) {
      pdf.addPage()
      for (let y = 80; y < 500; y += 18) pdf.rect(60, y, 300, 6).fill('#333')
    }
  })
  writeFileSync(fixture('corrompido'), 'isto não é um PDF')
}
