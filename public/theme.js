// Aplica o tema salvo antes da primeira pintura, para a tela não piscar.
// Mantenha a chave e as cores iguais às de src/features/settings/prefs.ts.
;(function () {
  var theme
  try {
    theme = JSON.parse(localStorage.getItem('prefs') || '{}').theme
  } catch {
    theme = undefined
  }
  if (!theme) theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  document.documentElement.dataset.theme = theme
  var colors = { light: '#f4f5f2', sepia: '#efe4cd', dark: '#141817' }
  document.querySelector('meta[name="theme-color"]').content = colors[theme] || colors.light
})()
