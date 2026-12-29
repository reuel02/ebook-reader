import { useEffect } from 'react'

export const canKeepAwake = 'wakeLock' in navigator

/** Mantém a tela acesa enquanto o livro está aberto. */
export function useWakeLock(enabled: boolean): void {
  useEffect(() => {
    if (!enabled || !canKeepAwake) return
    let lock: WakeLockSentinel | undefined
    let stopped = false
    // O sistema solta a trava quando o app sai da tela; pede de novo na volta.
    const request = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const next = await navigator.wakeLock.request('screen')
        if (stopped) await next.release()
        else lock = next
      } catch {
        // Economia de bateria pode recusar. A leitura segue normalmente.
      }
    }
    const onChange = () => void request()
    onChange()
    document.addEventListener('visibilitychange', onChange)
    return () => {
      stopped = true
      document.removeEventListener('visibilitychange', onChange)
      void lock?.release()
    }
  }, [enabled])
}
