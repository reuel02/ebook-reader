import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef } from 'react'
import { db } from '@/data/db'
import type { LibraryBook } from './libraryView'

/** Capa com a fita de marcar página: quanto mais lido, mais comprida. */
export function Cover({ item }: { item: LibraryBook }) {
  const cover = useLiveQuery(() => db.covers.get(item.book.id), [item.book.id])
  const image = useRef<HTMLImageElement>(null)
  const blob = cover?.blob

  useEffect(() => {
    if (!blob || !image.current) return
    const url = URL.createObjectURL(blob)
    image.current.src = url
    return () => URL.revokeObjectURL(url)
  }, [blob])

  return (
    <div className="relative aspect-[2/3] overflow-hidden rounded-sm bg-line shadow-[0_1px_2px_rgb(0_0_0/0.2),0_4px_12px_rgb(0_0_0/0.12)]">
      {blob ? (
        <img ref={image} alt="" className="size-full object-cover object-top" />
      ) : (
        <span className="flex size-full items-center p-2 text-center font-serif text-sm">
          {item.book.title}
        </span>
      )}
      {item.percent !== null && (
        <span
          aria-hidden
          data-testid="ribbon"
          className="absolute top-0 right-[10%] w-[11%] bg-[#a8324a] [clip-path:polygon(0_0,100%_0,100%_100%,50%_calc(100%-0.4rem),0_100%)]"
          style={{ height: `${10 + item.percent * 0.8}%` }}
        />
      )}
    </div>
  )
}
