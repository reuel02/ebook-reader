import type { PDFDocumentProxy } from 'pdfjs-dist'
import { useEffect, useMemo, useState } from 'react'
import { loadLinesBetween } from '@/core/pdf/pageLines'
import type { FlowBlock } from '@/core/reflow/blocks'
import type { PageLines } from '@/core/reflow/lines'
import { buildSection, pagesNeeded, planSections, type Section } from '@/core/reflow/sections'
import type { TextPoint } from '@/data/schema'

/** Páginas por seção: pouco para montar rápido, muito para emendar raramente. */
const MAX_PAGES = 20

export interface SectionContent {
  blocks: FlowBlock[]
  /** Páginas lidas para montar a seção, incluindo algumas vizinhas. */
  pages: ReadonlyMap<number, PageLines>
}

export interface Sections {
  plan: readonly Section[]
  load: (index: number) => Promise<SectionContent>
}

function createSections(
  doc: PDFDocumentProxy,
  pageCount: number,
  chapters: readonly number[],
): Sections {
  const plan = planSections(pageCount, chapters, MAX_PAGES)
  const cache = new Map<number, Promise<SectionContent>>()
  return {
    plan,
    load(index) {
      let promise = cache.get(index)
      if (!promise) {
        promise = loadLinesBetween(doc, ...pagesNeeded(plan[index]!, pageCount)).then((pages) => ({
          blocks: buildSection(plan, index, pageCount, pages),
          pages,
        }))
        cache.set(index, promise)
      }
      return promise
    },
  }
}

export function useSections(
  doc: PDFDocumentProxy,
  pageCount: number,
  chapters: readonly number[],
): Sections {
  return useMemo(() => createSections(doc, pageCount, chapters), [doc, pageCount, chapters])
}

/** Conteúdo das seções entre `first` e `last`, conforme fica pronto. */
export function useSectionContents(
  sections: Sections,
  first: number,
  last: number,
): ReadonlyMap<number, SectionContent> {
  const [contents, setContents] = useState<ReadonlyMap<number, SectionContent>>(new Map())
  useEffect(() => {
    let cancelled = false
    for (let i = Math.max(0, first); i <= Math.min(last, sections.plan.length - 1); i++) {
      void sections.load(i).then((content) => {
        if (cancelled) return
        setContents((old) => {
          if (old.has(i)) return old
          const kept = [...old].filter(([n]) => n >= first - 1 && n <= last + 1)
          return new Map([...kept, [i, content]])
        })
      })
    }
    return () => {
      cancelled = true
    }
  }, [sections, first, last])
  return contents
}

/**
 * Seção em que um ponto está. O começo de uma página pode ter ficado na seção
 * anterior, quando traz o fim de um parágrafo dela.
 */
export async function findSection(
  { plan, load }: Sections,
  point: TextPoint,
  isPageStart: boolean,
): Promise<number> {
  const found = plan.findLastIndex((s) => s.first <= point.page)
  const index = Math.max(0, found)
  if (index === 0 || (isPageStart && plan[index]!.isChapter && plan[index]!.first === point.page)) {
    return index
  }
  const { blocks } = await load(index - 1)
  const isInPrevious = blocks.some(
    (block) =>
      block.kind !== 'figure' &&
      block.pieces.some((p) => p.page === point.page && p.start + p.text.length > point.offset),
  )
  return isInPrevious ? index - 1 : index
}
