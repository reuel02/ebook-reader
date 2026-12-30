import { randomBytes } from 'node:crypto'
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

/** Uma frase por número, para achar qualquer ponto do livro pelo texto. */
const SENTENCES = [
  'A estrada subia devagar entre as montanhas silenciosas',
  'O companheiro de viagem contava histórias antigas da cidade',
  'Ninguém lembrava quando a biblioteca tinha fechado as portas',
  'A madrugada trazia um vento carregado de memórias distantes',
]
export const sentence = (n: number) => `${SENTENCES[n % SENTENCES.length]!} ${n}.`

/**
 * Livro com cara de livro: cabeçalho, número de página, recuo, palavras
 * hifenizadas e parágrafos que passam de uma página para outra.
 */
function typesetBook(pdf: Pdf) {
  const left = 60
  const width = 300
  const bottom = 500
  let y = 0
  let page = 0
  const newPage = () => {
    pdf.addPage()
    page++
    pdf.fontSize(8)
    pdf.text(page % 2 ? 'A ESTRADA' : 'Beto Autor', left, 40, { lineBreak: false })
    pdf.text(String(page), 205, 550, { lineBreak: false })
    pdf.fontSize(11)
    y = 80
  }
  const line = (text: string, x: number, isLast: boolean) => {
    if (y > bottom) newPage()
    // Espalha as palavras para a linha chegar à margem, como num texto justificado.
    const spare = left + width - x - pdf.widthOfString(text)
    const wordSpacing = isLast ? 0 : spare / Math.max(1, text.split(' ').length - 1)
    pdf.text(text, x, y, { lineBreak: false, wordSpacing })
    y += 15
  }
  const paragraph = (text: string) => {
    let current = ''
    let x = left + 15
    for (const word of text.split(' ')) {
      const joined = current ? `${current} ${word}` : word
      const room = left + width - x
      if (pdf.widthOfString(joined) <= room) {
        current = joined
        continue
      }
      let cut = 0
      for (let i = 2; i < word.length - 2; i++) {
        const isSyllable = /[aeiou]/.test(word[i - 1]!) && /^\p{L}{3,}$/u.test(word.slice(i))
        if (isSyllable && pdf.widthOfString(`${current} ${word.slice(0, i)}-`) <= room) cut = i
      }
      line(cut ? `${current} ${word.slice(0, cut)}-` : current, x, false)
      current = word.slice(cut)
      x = left
    }
    line(current, x, true)
  }

  let n = 0
  for (let chapter = 1; chapter <= 3; chapter++) {
    newPage()
    pdf.outline.addItem(`Capítulo ${chapter}`)
    pdf.fontSize(20).text(`Capítulo ${chapter}`, left, 100, { lineBreak: false })
    pdf.fontSize(11)
    y = 150
    for (let i = 0; i < 30; i++) {
      const sentences = Array.from({ length: 2 + ((i * 3) % 7) }, () => sentence(n++))
      paragraph(sentences.join(' '))
    }
    if (chapter === 1) {
      pdf.addPage()
      page++
      pdf.rect(80, 150, 260, 200).fill('#456').fillColor('#000')
    }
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
  await write('estrada', { info: { Title: 'A Estrada', Author: 'Beto Autor' } }, typesetBook)
  // Maior que os 6 MB de cada pedaço enviado à nuvem.
  await write('pesado', { info: { Title: 'Livro Pesado' } }, (pdf) => {
    textPages(pdf, 3, 'Pesado')
    pdf.file(randomBytes(14_000_000), { name: 'peso.bin' })
  })
  writeFileSync(fixture('corrompido'), 'isto não é um PDF')
}
