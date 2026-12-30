import { Cloud, CloudAlert, CloudOff } from 'lucide-react'
import { useState } from 'react'
import { isCloudConfigured } from '@/cloud/client'
import { useCloudState, type CloudState } from '@/cloud/state'
import { iconButton } from '@/ui/buttons'
import { CloudSheet } from './CloudSheet'

function summary({ account, phase, problem, transfers }: CloudState): [typeof Cloud, string] {
  if (!account) return [CloudOff, 'desligada']
  if (phase === 'login') return [CloudAlert, 'entre de novo']
  if (phase === 'error' || problem) return [CloudAlert, 'precisa de atenção']
  if (phase === 'offline') return [CloudOff, 'sem conexão']
  if (phase === 'syncing' || transfers.length > 0) return [Cloud, 'sincronizando']
  return [Cloud, 'em dia']
}

/** Estado da sincronização, discreto, no alto da biblioteca. */
export function CloudButton() {
  const state = useCloudState()
  const [isOpen, setIsOpen] = useState(false)
  if (!isCloudConfigured) return null
  const [Icon, label] = summary(state)
  const isBusy = state.transfers.length > 0

  return (
    <>
      <button
        type="button"
        className={iconButton}
        aria-label={`Nuvem: ${label}`}
        onClick={() => setIsOpen(true)}
      >
        <Icon
          aria-hidden
          className={`${Icon === CloudAlert ? 'text-accent' : 'text-muted'} ${isBusy ? 'motion-safe:animate-pulse' : ''}`}
        />
      </button>
      {isOpen && <CloudSheet onClose={() => setIsOpen(false)} />}
    </>
  )
}
