import { addBooks } from './helpers'
import { expect, test, type Page } from './test'

const books = (page: Page) => page.getByRole('list', { name: 'Livros' }).getByRole('listitem')
const chip = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Coleção' }).getByText(name, { exact: true })

test('cria, filtra, edita e exclui uma coleção', async ({ page }) => {
  await page.goto('/')
  await addBooks(page, 'romance', 'estrada', 'curto')
  await expect(books(page)).toHaveCount(3)

  await page.getByRole('button', { name: 'Criar uma coleção' }).click()
  await expect(page.getByLabel('Nome')).toBeFocused()
  await page.keyboard.type('Ficção')
  await page.getByRole('checkbox', { name: 'A Estrada' }).check()
  await page.getByRole('checkbox', { name: 'O Romance de Teste' }).check()
  await page.getByRole('button', { name: 'Salvar', exact: true }).click()
  await expect(books(page)).toHaveCount(2)

  // Pela ficha do livro, com uma coleção nova.
  await chip(page, 'Todos os livros').click()
  await expect(books(page)).toHaveCount(3)
  await page.getByRole('button', { name: 'Detalhes de A Estrada' }).click()
  await page.getByRole('checkbox', { name: 'Ficção' }).uncheck()
  await page.getByLabel('Pôr em uma nova coleção').fill('Viagens')
  await page.getByRole('button', { name: 'Salvar', exact: true }).click()
  await chip(page, 'Viagens (1)').click()
  await expect(books(page)).toHaveCount(1)
  await expect(books(page)).toContainText('A Estrada')

  await page.reload()
  await chip(page, 'Ficção (1)').click()
  await expect(books(page)).toContainText('O Romance de Teste')
  await page.getByRole('button', { name: 'Editar a coleção Ficção' }).click()
  await page.getByLabel('Nome').fill('Romances')
  await page.getByRole('button', { name: 'Salvar', exact: true }).click()
  await chip(page, 'Romances (1)').click()
  await page.getByRole('button', { name: 'Editar a coleção Romances' }).click()
  await page.getByRole('button', { name: 'Excluir coleção' }).click()
  await page.getByRole('button', { name: 'Excluir coleção' }).click()
  await expect(chip(page, 'Romances (1)')).toBeHidden()
  await expect(books(page)).toHaveCount(3)
})
