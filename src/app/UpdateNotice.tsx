import { useRegisterSW } from 'virtual:pwa-register/react'
import { secondaryButton } from '@/ui/buttons'

/** Só aparece na biblioteca: uma atualização nunca interrompe a leitura. */
export function UpdateNotice() {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW()
  if (!needRefresh) return null
  return (
    <div
      role="status"
      className="mt-3 flex items-center justify-between gap-4 rounded-xl border border-line bg-surface p-3 pl-4"
    >
      Há uma versão nova do app.
      <button type="button" className={secondaryButton} onClick={() => void updateServiceWorker(true)}>
        Atualizar
      </button>
    </div>
  )
}
