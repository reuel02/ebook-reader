import { createContext } from 'react'
import type { Match } from '@/core/pdf/bookText'

/** Resultado da busca em que a pessoa está, marcado na página e no texto. */
export const FoundContext = createContext<Match | null>(null)
