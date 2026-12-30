import { describe, expect, it } from 'vitest'
import { findAll, foldQuery, foldText, snippetOf } from '@/core/text/search'

const search = (text: string, query: string) =>
  findAll(foldText(text), foldQuery(query)).map(([from, to]) => text.slice(from, to))

describe('busca no texto', () => {
  it('ignora maiúsculas e acentos, nos dois lados', () => {
    expect(search('A Memória e a memoria', 'MEMÓRIA')).toEqual(['Memória', 'memoria'])
    expect(search('coração', 'coracao')).toEqual(['coração'])
  })

  it('devolve o intervalo certo no texto original', () => {
    const text = 'Não há ação sem reação.'
    expect(findAll(foldText(text), foldQuery('acao'))).toEqual([
      [7, 11],
      [18, 22],
    ])
  })

  it('atravessa quebras de linha e espaços repetidos', () => {
    expect(search('a estrada\nsubia   devagar', 'estrada subia devagar')).toEqual([
      'estrada\nsubia   devagar',
    ])
  })

  it('acha palavras partidas no fim da linha', () => {
    expect(search('o velho compa-\nnheiro chegou', 'companheiro')).toEqual(['compa-\nnheiro'])
    expect(search('o velho compa\u00ad\n nheiro', 'velho companheiro')).toEqual([
      'velho compa\u00ad\n nheiro',
    ])
  })

  it('acha palavras com hífen, partidas nele ou não', () => {
    for (const text of ['um guarda-chuva', 'um guarda-\nchuva']) {
      expect(search(text, 'guarda-chuva')).toHaveLength(1)
      expect(search(text, 'guardachuva')).toHaveLength(1)
    }
  })

  it('não junta travessões nem números', () => {
    expect(search('entre 1990-1995', '1990-1995')).toEqual(['1990-1995'])
    expect(search('- Vamos\n- Já', 'vamos ja')).toEqual([])
  })

  it('entende ligaduras, aspas tipográficas e acentos soltos', () => {
    expect(search('o ﬁm da oﬁcina', 'oficina')).toEqual(['oﬁcina'])
    expect(search('d’água', "d'agua")).toEqual(['d’água'])
    expect(search('ac¸a˜o', 'ação')).toEqual(['ac¸a˜o'])
    expect(search('memo\u0301ria', 'memória')).toEqual(['memo\u0301ria'])
  })

  it('não acha nada numa busca vazia', () => {
    expect(search('texto', '  ')).toEqual([])
  })
})

describe('trecho em contexto', () => {
  const text = `${'palavra '.repeat(20)}o com-\npanheiro de\nviagem ${'depois '.repeat(30)}`
  const range = findAll(foldText(text), 'companheiro')[0]!

  it('mostra o que vem em volta, corrido e sem cortar palavras', () => {
    const { before, match, after } = snippetOf(text, range)
    expect(before).toMatch(/^…(palavra )+o $/)
    expect(match).toBe('companheiro')
    expect(after).toMatch(/^ de viagem (depois )*depois…$/)
  })

  it('não põe reticências nas pontas da página', () => {
    expect(snippetOf('só isto', [0, 2])).toEqual({ before: '', match: 'só', after: ' isto' })
  })
})
