# Marginália

Leitor pessoal de livros em PDF: PWA offline-first, em português do Brasil. Uso
principal no iPhone (app instalado), também no computador. Código, textos,
commits e comentários em português; nomes de código em inglês.

## Comandos

| Comando | O que faz |
|---|---|
| `npm run dev` | Servidor de desenvolvimento |
| `npm run check` | Lint, typecheck, testes unitários e build |
| `npm run build && npm run e2e` | Testes de navegador, sobre o build (`-- --project=celular` ou `desktop`) |
| `npm run e2e:cloud -- --project=celular` | Testes da nuvem, contra um Supabase real em Docker |
| `node scripts/icons.mjs` | Refaz os PNGs a partir de `public/icon.svg` |

O projeto `webkit` do Playwright (motor do Safari) só roda no CI. Ele não
substitui o teste em um iPhone real. Os PDFs de teste são gerados em
`tests/.fixtures`; apague a pasta se mudar `tests/e2e/fixtures.ts`. Nunca coloque
livros reais no repositório: ele é público.

## Estrutura

- `src/core`: lógica sem React (PDF, texto, medidas). As funções puras têm teste unitário.
- `src/data`: Dexie. `schema.ts` é o modelo de dados; os demais arquivos, as operações.
- `src/cloud`: conversa com o Supabase (conta, sincronização, arquivos).
- `src/features`: telas (`library`, `reader`, `cloud`, `settings`).
- `supabase`: banco, regras de acesso e o passo a passo para ligar a nuvem (`README.md`).
- `src/app`: rotas e integração com a plataforma. `src/ui`: componentes comuns.

## Decisões de arquitetura

- **Sincronização:** todo registro sincronizável é gravado por `saveSynced`, que
  atualiza `updatedAt` e marca a linha em `dirty`, guardando em `base` como ela
  estava na última sincronização. Exclusão é sempre lógica (`deletedAt`). Tabelas
  "só neste aparelho" não passam por isso.
- **Ordem da sincronização** (`cloud/sync.ts`): recebe (`pull_changes`), depois
  envia (`push_changes`). O servidor só grava por cima da revisão que o aparelho
  conhecia; se mudou, devolve a atual e o app junta as duas.
- **Conflitos** (`data/merge.ts`): junção campo a campo contra a `base`. No mesmo
  campo, vale o mais recente. Notas divergentes ficam as duas, uma embaixo da
  outra. Editar prevalece sobre excluir; no livro, só título e autor contam.
- **Revisões:** dadas por um gatilho, com um contador travado por usuário. Não
  troque por uma sequência: revisões fora de ordem fariam mudanças se perderem.
- **Campo novo sincronizado:** migração nova em `supabase/migrations`, tipo em
  `schema.ts` e conferência em `data/records.ts`. Os nomes viram snake_case sozinhos.
- **Arquivos na nuvem** (`cloud/files.ts`): `<usuário>/<livro>.pdf` e `.jpg`. O que
  existe lá é sempre lido do armazenamento; `cloudFiles` é só a última lista. O
  envio é retomável (TUS). Os PDFs só descem quando a pessoa pede.
- **Nuvem opcional:** sem as variáveis de `.env.example` no build, ela não aparece.
- **ID do livro vem do hash do arquivo**, então o mesmo PDF em dois aparelhos é o
  mesmo registro. Readicionar um livro excluído traz de volta progresso e notas.
- **Texto canônico** (`core/text/pageText.ts`): base das âncoras. Mudou o
  resultado, inclusive por atualização do PDF.js? Aumente `EXTRACTION_VERSION`.
  Limpeza e refluxo ficam numa camada acima (`core/reflow`), nunca nele.
- **Posição de leitura:** página + altura relativa + posição no texto canônico.
- **Âncoras** (`core/text/anchor.ts`): intervalo no texto canônico + trecho +
  contexto. Se o texto da página mudar, o trecho é procurado de novo.
- **Destaques na tela** (`features/reader/highlights.ts`): medidos na camada de
  texto invisível e pintados em porcentagem da página, então o zoom não os refaz.
  `runs[i]` da camada corresponde ao trecho `i` do texto canônico.
- **Modo texto** (`core/reflow`, puro e testado com páginas diagramadas em
  `tests/unit/reflow.test.ts`): linhas → cabeçalhos e rodapés fora → parágrafos →
  seções. Cada `Piece` é um pedaço intacto do texto canônico com sua posição; na
  tela vira um elemento com `data-p` (página) e `data-o` (posição). Seleção,
  destaques e posição de leitura dependem disso: nunca altere o texto de um pedaço.
- **Seções** (`sections.ts`): começam nos capítulos do sumário e têm até 20
  páginas; só a atual e as vizinhas existem na tela. O parágrafo que atravessa a
  divisa fica inteiro na primeira.
- **Telas do modo texto:** paginado usa colunas CSS, uma por tela. Na rolagem, a
  seção em leitura tem lugar fixo e as outras se acomodam em volta, porque o
  Safari não segura o texto quando algo acima muda de altura.
- **Busca no livro** (`core/text/search.ts`, `core/pdf/bookText.ts`): compara sem
  acentos, maiúsculas, hifens e quebras de linha, e devolve intervalos do texto
  canônico. O texto lido fica em `pageTexts`, só neste aparelho; cabeçalhos e
  rodapés ficam de fora. Não acha frases que atravessam páginas. O resultado atual
  chega às páginas por `FoundContext`.
- **Tempo de leitura** (`core/reader/session.ts`): `ReadingClock` conta entre sinais
  de uso, no máximo 3 minutos sem nenhum, e para com o app fora da tela. Uma sessão
  não atravessa a meia-noite nem uma pausa de 30 minutos. Ritmo em `pace.ts`,
  dias e sequência em `stats.ts`.
- **Coleções** (`data/collections.ts`): o ID da ligação vem do par livro e coleção,
  então marcar o mesmo livro em dois aparelhos não duplica.
- **Backup** (`data/backup.ts`): junta, nunca substitui. Vale o registro mais
  recente; o que foi excluído aqui volta, menos livros. Campo novo num registro
  sincronizado precisa entrar também em `data/records.ts`.
- **PDF.js:** sempre a versão `legacy` (a padrão exige Safari muito recente), lida
  aos pedaços do Blob. O desenho fica na thread principal; o modo em worker do
  PDF.js 6.5 é novo e não foi testado no iPhone.
- **Memória:** só a página atual e as vizinhas têm canvas, com limite de pixels
  (`maxCanvasPixels`). Ao descartar um canvas, chame `releaseCanvas`.
- **Reabertura:** no iPhone o app instalado sempre abre em `/`; `app/lastBook.ts`
  leva de volta ao livro que estava aberto.
- **Service worker** em modo `prompt`: atualização nunca interrompe a leitura.
- **supabase-js** depois de uma falha de rede passa um minuto sem renovar a sessão;
  por isso `getAccess` descarta o cliente e cria outro.
- **CSP** em `vercel.json`, aplicada também no `vite preview`. Ao usar um serviço
  externo, libere o endereço lá.
- **TypeScript 6**, porque o `typescript-eslint` ainda não aceita o 7.
- **`@playwright/test` fixo em 1.63.0**, a versão do navegador do ambiente de nuvem.

## Convenções

- Cores só pelos tokens de `index.css`, válidos nos três temas. Exceções: a fita
  da capa e as amostras do seletor de tema.
- Em `Sheet`, use `data-autofocus` no lugar de `autoFocus`.
- Áreas de toque de no mínimo 44px (`min-h-11`) e respeito às safe areas.
- O tema é aplicado antes da pintura por `public/theme.js`; mantenha-o igual a
  `features/settings/prefs.ts`.

## Fases

1. Base de leitura: pronta
2. Marcações, painel, exportação e backup em JSON: pronta
3. Modo texto: pronta
4. Nuvem (Supabase, login com e-mail e senha): pronta. Limite do plano gratuito: 50 MB por arquivo, 1 GB no total
5. Busca no livro, coleções, estatísticas e polimento: **pronta, aguardando aprovação**
