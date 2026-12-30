import { useState } from 'react'
import { signIn } from '@/cloud/account'
import { primaryButton, secondaryButton } from '@/ui/buttons'
import { field } from '@/ui/field'

interface SignInFormProps {
  email?: string
  intro: string
}

export function SignInForm({ email: knownEmail = '', intro }: SignInFormProps) {
  const [email, setEmail] = useState(knownEmail)
  const [password, setPassword] = useState('')
  const [isBusy, setIsBusy] = useState(false)
  const [error, setError] = useState('')
  const [isOtherAccount, setIsOtherAccount] = useState(false)

  const submit = async (merge = false) => {
    setIsBusy(true)
    setError('')
    const result = await signIn(email.trim(), password, merge)
    setIsBusy(false)
    if (result.kind === 'error') setError(result.message)
    setIsOtherAccount(result.kind === 'other-account')
  }

  if (isOtherAccount) {
    return (
      <div className="flex flex-col gap-4 p-4">
        <p className="text-pretty">
          Os livros e anotações deste aparelho são de outra conta. Quer juntar tudo à conta{' '}
          <strong>{email}</strong>?
        </p>
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            className={secondaryButton}
            onClick={() => setIsOtherAccount(false)}
          >
            Cancelar
          </button>
          <button
            type="button"
            className={primaryButton}
            disabled={isBusy}
            onClick={() => void submit(true)}
          >
            Juntar
          </button>
        </div>
      </div>
    )
  }

  return (
    <form
      className="flex flex-col gap-4 p-4"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <p className="text-pretty text-muted">{intro}</p>
      <label className="text-sm text-muted">
        E-mail
        <input
          className={field}
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </label>
      <label className="text-sm text-muted">
        Senha
        <input
          className={field}
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      <p role="alert" className="text-pretty text-accent empty:hidden">
        {error}
      </p>
      <button type="submit" className={primaryButton} disabled={isBusy}>
        {isBusy ? 'Entrando…' : 'Entrar'}
      </button>
    </form>
  )
}
