import { useLayoutEffect, useState, type RefObject } from 'react'
import type { Area } from '@/core/reader/layout'

export function useElementSize(ref: RefObject<HTMLElement | null>): Area | null {
  const [size, setSize] = useState<Area | null>(null)
  useLayoutEffect(() => {
    const element = ref.current!
    const observer = new ResizeObserver(() => {
      const next = { width: element.clientWidth, height: element.clientHeight }
      setSize((old) => (old?.width === next.width && old.height === next.height ? old : next))
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref])
  return size
}
