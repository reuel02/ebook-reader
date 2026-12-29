import { useSyncExternalStore } from 'react'
import type { Fit } from '@/core/reader/layout'
import type { HighlightColor } from '@/data/schema'

export type Theme = 'light' | 'sepia' | 'dark'

/** Preferências deste aparelho. Ficam no localStorage para valer já na 1ª pintura. */
export interface Prefs {
  /** Ausente enquanto a pessoa não escolher: segue o tema do sistema. */
  theme?: Theme
  flow: 'paged' | 'scroll'
  fit: Fit
  cropMargins: boolean
  keepAwake: boolean
  /** Letra do modo texto. */
  textFont: 'serif' | 'sans'
  /** Em pixels. */
  textSize: number
  textSpacing: 'tight' | 'normal' | 'loose'
  textMargins: 'narrow' | 'medium' | 'wide'
  sort: 'recent' | 'title' | 'progress'
  /** Última cor usada; é a cor de quem toca direto em "Anotar". */
  highlightColor: HighlightColor
  /** Já viu a dica de como mostrar os controles. */
  seenReaderHint: boolean
}

const KEY = 'prefs'

export const MIN_TEXT_SIZE = 14
export const MAX_TEXT_SIZE = 34
export const clampTextSize = (size: number) =>
  Math.min(MAX_TEXT_SIZE, Math.max(MIN_TEXT_SIZE, size))

// Mantenha igual a public/theme.js.
const THEME_COLORS: Record<Theme, string> = {
  light: '#f4f5f2',
  sepia: '#efe4cd',
  dark: '#141817',
}

function read(): Prefs {
  const defaults: Prefs = {
    flow: 'paged',
    fit: window.innerWidth < 768 ? 'width' : 'page',
    cropMargins: false,
    keepAwake: true,
    textFont: 'serif',
    textSize: 19,
    textSpacing: 'normal',
    textMargins: 'medium',
    sort: 'recent',
    highlightColor: 'yellow',
    seenReaderHint: false,
  }
  try {
    return { ...defaults, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Prefs>) }
  } catch {
    return defaults
  }
}

let prefs = read()
const listeners = new Set<() => void>()

export function setPrefs(changes: Partial<Prefs>): void {
  prefs = { ...prefs, ...changes }
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs))
  } catch {
    // Sem localStorage a escolha vale só até fechar o app.
  }
  if (changes.theme) applyTheme(changes.theme)
  listeners.forEach((notify) => notify())
}

export const getPrefs = () => prefs

export function usePrefs(): Prefs {
  return useSyncExternalStore(
    (notify) => {
      listeners.add(notify)
      return () => listeners.delete(notify)
    },
    () => prefs,
  )
}

export const currentTheme = () => document.documentElement.dataset.theme as Theme

function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme
  document
    .querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    ?.setAttribute('content', THEME_COLORS[theme])
}
