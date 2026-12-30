import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { changePassword, signOut } from '@/cloud/account'
import { DownloadError, downloadBook, MAX_CLOUD_FILE } from '@/cloud/files'
import { useCloudState, type CloudState, type Transfer } from '@/cloud/state'
import { syncNow } from '@/cloud/sync'
import { db } from '@/data/db'
import { formatBytes } from '@/features/library/format'
import { primaryButton, quietButton, secondaryButton } from '@/ui/buttons'
import { field } from '@/ui/field'
import { Sheet } from '@/ui/Sheet'
import { SignInForm } from './SignInForm'

export function CloudSheet({ onClose }: { onClose: () => void }) {
  const { account, phase } = useCloudState()
  const [isChangingPassword, setIsChangingPassword] = useState(false)

  if (!account) {
    return (
      <Sheet title="Entrar na sua conta" onClose={onClose}>
        <SignInForm intro="Seus livros, anotações e progresso ficam guardados na nuvem e aparecem nos seus outros aparelhos." />
      </Sheet>
    )
  }
  if (phase === 'login') {
    return (
      <Sheet title="Entre de novo" onClose={onClose}>
        <SignInForm
          email={account.email}
          intro="Sua sessão acabou. Nada se perdeu: o que você fez neste aparelho será enviado depois que você entrar."
        />
      </Sheet>
    )
  }
  if (isChangingPassword) {
    return (
      <Sheet title="Trocar senha" onClose={onClose}>
        <PasswordForm email={account.email} onDone={() => setIsChangingPassword(false)} />
      </Sheet>
    )
  }
  return (
    <Sheet title="Nuvem" onClose={onClose}>
      <Overview onChangePassword={() => setIsChangingPassword(true)} />
    </Sheet>
  )
}

function statusText({ phase, lastSync }: CloudState): string {
  if (phase === 'syncing') return 'Sincronizando…'
  if (phase === 'error') return 'A nuvem respondeu com um erro. O app vai tentar de novo.'
  if (phase === 'offline') {
    return navigator.onLine
      ? 'A nuvem não respondeu. Se a sua internet estiver funcionando, o projeto no Supabase pode estar pausado: entre em supabase.com e reative-o.'
      : 'Sem internet. Continue lendo: tudo será enviado quando a conexão voltar.'
  }
  return lastSync
    ? `Em dia. Última sincronização: ${new Date(lastSync).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}.`
    : 'Ainda não sincronizado.'
}

function Overview({ onChangePassword }: { onChangePassword: () => void }) {
  const state = useCloudState()
  const { account, phase, problem, transfers } = state
  const [message, setMessage] = useState('')
  const library = useLiveQuery(async () => {
    const [books, files, cloud] = await Promise.all([
      db.books.toArray(),
      db.files.toCollection().primaryKeys(),
      db.cloudFiles.toArray(),
    ])
    const [local, remote] = [new Set(files), new Set(cloud.filter((f) => f.hasPdf).map((f) => f.bookId))]
    const active = books.filter((b) => !b.deletedAt)
    return {
      titles: new Map(active.map((b) => [b.id, b.title])),
      missing: active.filter((b) => !local.has(b.id) && remote.has(b.id)),
      tooBig: active.filter((b) => b.fileSize > MAX_CLOUD_FILE).length,
    }
  })

  const downloadAll = async () => {
    setMessage('')
    try {
      for (const book of library?.missing ?? []) await downloadBook(book)
    } catch (error) {
      setMessage(error instanceof DownloadError ? error.message : 'Não foi possível baixar tudo.')
    }
  }

  const isDownloading = transfers.some((t) => t.kind === 'download')
  const missingSize = library?.missing.reduce((sum, b) => sum + b.fileSize, 0) ?? 0

  return (
    <div className="flex flex-col gap-4 p-4">
      <div>
        <p className="truncate font-medium">{account?.email}</p>
        <p role="status" className="mt-1 text-pretty text-muted">
          {statusText(state)}
        </p>
        {problem && <p className="mt-2 text-pretty text-accent">{problem}</p>}
        {!!library?.tooBig && (
          <p className="mt-2 text-sm text-pretty text-muted">
            {library.tooBig === 1 ? 'Um livro passa' : `${library.tooBig} livros passam`} de 50 MB. O
            PDF fica só no aparelho em que foi adicionado, mas as anotações e o progresso sincronizam.
          </p>
        )}
      </div>

      {transfers.length > 0 && (
        <ul aria-label="Transferências" className="flex flex-col gap-3">
          {transfers.map((t) => (
            <TransferRow
              key={`${t.kind}/${t.bookId}`}
              transfer={t}
              title={library?.titles.get(t.bookId) ?? 'Livro'}
            />
          ))}
        </ul>
      )}

      <button
        type="button"
        className={primaryButton}
        disabled={phase === 'syncing'}
        onClick={() => void syncNow()}
      >
        Sincronizar agora
      </button>
      {!!library?.missing.length && (
        <button
          type="button"
          className={secondaryButton}
          disabled={isDownloading}
          onClick={() => void downloadAll()}
        >
          Baixar {library.missing.length === 1 ? 'o livro que falta' : `os ${library.missing.length} livros que faltam`} (
          {formatBytes(missingSize)})
        </button>
      )}
      <p role="alert" className="text-pretty text-accent empty:hidden">
        {message}
      </p>
      <div className="grid grid-cols-2 gap-3">
        <button type="button" className={quietButton} onClick={onChangePassword}>
          Trocar senha
        </button>
        <button type="button" className={quietButton} onClick={() => void signOut()}>
          Sair
        </button>
      </div>
      <p className="text-sm text-pretty text-muted">
        Ao sair, os livros e as anotações continuam neste aparelho.
      </p>
    </div>
  )
}

function TransferRow({ transfer, title }: { transfer: Transfer; title: string }) {
  const verb = transfer.kind === 'upload' ? 'Enviando' : 'Baixando'
  return (
    <li>
      <p className="flex justify-between gap-3 text-sm">
        <span className="truncate">
          {verb} {title}
        </span>
        <span className="text-muted tabular-nums">{Math.round(transfer.fraction * 100)}%</span>
      </p>
      <div aria-hidden className="mt-1 h-1 overflow-hidden rounded-full bg-line">
        <div className="h-full bg-accent" style={{ width: `${transfer.fraction * 100}%` }} />
      </div>
    </li>
  )
}

const MIN_PASSWORD = 10

function PasswordForm({ email, onDone }: { email: string; onDone: () => void }) {
  const [password, setPassword] = useState('')
  const [isBusy, setIsBusy] = useState(false)
  const [error, setError] = useState('')

  return (
    <form
      className="flex flex-col gap-4 p-4"
      onSubmit={(e) => {
        e.preventDefault()
        setIsBusy(true)
        void changePassword(password).then((problem) => {
          setIsBusy(false)
          if (problem) setError(problem)
          else onDone()
        })
      }}
    >
      {/* Para o gerenciador de senhas saber de qual conta se trata. */}
      <input type="email" autoComplete="username" value={email} readOnly hidden />
      <label className="text-sm text-muted">
        Senha nova, com {MIN_PASSWORD} caracteres ou mais
        <input
          data-autofocus
          className={field}
          type="password"
          autoComplete="new-password"
          minLength={MIN_PASSWORD}
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      <p role="alert" className="text-pretty text-accent empty:hidden">
        {error}
      </p>
      <div className="grid grid-cols-2 gap-3">
        <button type="button" className={secondaryButton} onClick={onDone}>
          Cancelar
        </button>
        <button type="submit" className={primaryButton} disabled={isBusy}>
          Trocar senha
        </button>
      </div>
    </form>
  )
}
