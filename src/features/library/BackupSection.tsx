import { useRef, useState } from 'react'
import { BackupError, exportBackup, importBackup, type ImportSummary } from '@/data/backup'
import { secondaryButton } from '@/ui/buttons'
import { saveFile } from '@/ui/saveFile'

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

function describe({ changed, books, annotations, skipped }: ImportSummary): string {
  const unread = skipped
    ? ` ${count(skipped, 'registro ilegível ficou', 'registros ilegíveis ficaram')} de fora.`
    : ''
  if (changed === 0) return `Tudo o que está neste backup já estava aqui.${unread}`
  return `Backup importado: ${count(books, 'livro', 'livros')} e ${count(annotations, 'anotação', 'anotações')}. Adicione os PDFs de novo se eles não estiverem neste aparelho.${unread}`
}

export function BackupSection({ canExport }: { canExport: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState('')

  const importFile = async (file: File) => {
    try {
      setMessage(describe(await importBackup(await file.text())))
    } catch (error) {
      setMessage(
        error instanceof BackupError
          ? error.message
          : 'Não foi possível importar este backup. Nada foi alterado.',
      )
    }
  }

  const exportFile = async () => {
    try {
      const backup = await exportBackup()
      const day = new Date().toLocaleDateString('sv-SE')
      await saveFile(`marginalia-${day}.json`, JSON.stringify(backup), 'application/json')
      setMessage('')
    } catch {
      setMessage('Não foi possível salvar o backup. Tente de novo.')
    }
  }

  return (
    <section aria-label="Backup" className="mt-10 border-t border-line pt-5 md:max-w-xl">
      <h2 className="font-medium">Backup</h2>
      <p className="mt-1 text-sm text-pretty text-muted">
        Guarda anotações, progresso e dados dos livros em um arquivo. Os PDFs não entram: mantenha
        uma cópia deles.
      </p>
      <div className="mt-3 flex flex-wrap gap-3">
        {canExport && (
          <button type="button" className={secondaryButton} onClick={() => void exportFile()}>
            Salvar backup
          </button>
        )}
        <button type="button" className={secondaryButton} onClick={() => input.current?.click()}>
          Importar backup
        </button>
      </div>
      <input
        ref={input}
        type="file"
        accept="application/json,.json"
        hidden
        data-testid="backup-input"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) void importFile(file)
          e.target.value = ''
        }}
      />
      <p role="status" className="mt-3 text-pretty empty:hidden">
        {message}
      </p>
    </section>
  )
}
