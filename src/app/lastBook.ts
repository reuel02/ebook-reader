/**
 * No iPhone, um app instalado sempre reabre na tela inicial. Guardamos aqui o
 * livro aberto para voltar direto a ele. Sair para a biblioteca limpa o valor.
 */
const KEY = 'openBook'

export function rememberOpenBook(id: string | null): void {
  try {
    if (id) localStorage.setItem(KEY, id)
    else localStorage.removeItem(KEY)
  } catch {
    // Sem localStorage, o app só perde a reabertura automática.
  }
}

export function getOpenBook(): string | null {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}
