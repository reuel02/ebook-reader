import { useSyncExternalStore } from 'react'

/** Falso no iPhone, onde o app instalado já ocupa a tela toda. */
export const canFullscreen = document.fullscreenEnabled === true

const subscribe = (notify: () => void) => {
  document.addEventListener('fullscreenchange', notify)
  return () => document.removeEventListener('fullscreenchange', notify)
}

export function useFullscreen(): [boolean, () => void] {
  const isFullscreen = useSyncExternalStore(subscribe, () => document.fullscreenElement !== null)
  const toggle = () => {
    if (!canFullscreen) return
    const change = document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen()
    change.catch(() => {})
  }
  return [isFullscreen, toggle]
}
