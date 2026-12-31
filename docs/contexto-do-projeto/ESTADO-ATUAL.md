# Estado atual

## Versão local

- Versão: `0.2.37`.
- Uso principal: programa Windows.
- Uso secundário: navegador local.
- Armazenamento principal: IndexedDB local.
- O produto atual é local-only.
- Electron atualizado para `44.4.5`, com `npm audit` sem vulnerabilidades conhecidas.

## IndexedDB

- O store principal `deckvault-demo`, o store de UI `deckvault-ui` e o idioma `deckvault-locale` usam IndexedDB.
- Preferências de busca, binder/grid, banner e tema também usam IndexedDB.
- O histórico de Activity mantém apenas os últimos 7 dias e é limpo automaticamente ao abrir o app e periodicamente enquanto ele fica aberto.
- Dados antigos do `localStorage` são migrados automaticamente e só são removidos depois de uma gravação bem-sucedida no IndexedDB.
- Um gate de hidratação impede que o estado padrão sobrescreva dados persistidos durante a abertura.

## Arquitetura local atual

- Login/signup/reset e todas as rotas cloud `/api/app/*` foram removidos.
- Supabase, PostgreSQL/Drizzle, compartilhamento, membros, invites e sync foram removidos.
- CardTrader continua ativo sem depender de usuário Supabase.
- `useAppData`, mutações, Activity, backup e Anime Collection operam localmente.
- O antigo `src/lib/demo/store.ts` monolítico foi dividido em módulos de Activity, coleção, Anime, helpers, tipos e migrações; o arquivo principal agora só monta o store.
- O índice de cartas compradas é reutilizado entre overlays da mesma resposta, evitando reconstrução repetida.
- O cache de imagens usa leituras `readonly`, agrupa atualizações de recência e reduz a frequência de prune; resoluções simultâneas do mesmo passcode são deduplicadas.
- A busca Pokémon usa a Pokémon TCG API como fonte primária e TCGdex como fallback. Após falha transitória/timeout da fonte primária, um circuit breaker curto usa TCGdex diretamente para evitar repetir a espera; o fallback usa paginação nativa de 48 cartas.
- O fluxo atual foi validado com lint, TypeScript, build, Electron desktop e teste manual.

## Proteção de dados (desde 0.2.25)

- O backup JSON agora inclui o campo opcional `layout`: ordem das coleções, ordem das cartas, bolsos do binder TCG e bolsos do binder Anime. Backups antigos sem `layout` continuam restaurando e mantêm a organização atual. Quando a restauração junta abas (formato CT), o `layout` é descartado porque os ids mudam.
- Se uma gravação no IndexedDB falhar, uma faixa vermelha fixa avisa que as alterações estão só na memória e oferece o download de um backup. Ela some quando uma gravação seguinte funciona.
- Electron: só uma cópia do programa abre por vez (a segunda foca a janela aberta). Se a porta 3000 estiver ocupada por outro programa, o app mostra um erro claro em vez de abrir o servidor errado. A porta continua fixa porque o IndexedDB depende da origem `http://127.0.0.1:3000`.
- Links para outros sites abrem no navegador padrão, não dentro da janela do DeckVault.
- `.next/` e `releases/` deixaram de ser versionados no git.
- A janela de erro ao iniciar mostra só a mensagem legível; o stack trace fica em `deckvault-startup.log`.
- Validado: `npx tsc --noEmit`, ESLint dos arquivos alterados, `test:purchases`, `test:performance-optimizations` e um teste de ida e volta do backup.
- Validado no Electron com perfil de teste separado (`--user-data-dir`): porta ocupada, instância única, restaurar e exportar backup com binder, fechar e reabrir, e faixa de falha de gravação (IndexedDB bloqueado via depuração remota).

## Busca rápida (Ctrl+K) (desde 0.2.25)

- Ctrl+K (ou o botão "Buscar" no topo da barra lateral) abre uma busca sobre cartas TCG, coleções, cartas e personagens da Anime Collection, séries e páginas. Ignora acentos e maiúsculas, aceita palavras em qualquer ordem e também busca por código do set (ex.: `LOB-EN001`).
- Enter ou clique: carta TCG abre os detalhes na coleção dela; coleção vira a ativa; personagem, carta anime e série abrem a página do personagem/série.
- Lógica em `src/lib/search/quick-search.ts`, testada por `npm run test:quick-search`.
- O diálogo de detalhes da carta agora foca o próprio painel ao abrir, e não o botão "Remover da coleção". Antes, um Enter repetido podia acionar o pedido de exclusão.
- Validado no Electron com perfil de teste: Ctrl+K, botão da barra lateral, Enter segurado por 1 s, abrir carta, coleção e página. A navegação da Anime foi coberta só pelo teste automático.

## Página da wishlist (GitHub Pages) (desde 0.2.26)

- Exportar > **Criar página** gera um HTML único com fotos, busca e filtros, das coleções TCG e da Anime Collection. Pode ser salvo como arquivo ou publicado em um repositório público do GitHub do usuário.
- HTML em `src/features/wishlist/services/wishlist-page.ts`; publicação em `electron/wishlist-pages.cjs`. O marcador da página existe nos dois arquivos e precisa ser igual.
- O token fica em `wishlist-pages.json` no perfil do programa, criptografado com `safeStorage`. Não vai para o IndexedDB, para o backup JSON nem para a interface.
- Uma página existente que não foi criada pelo DeckVault nunca é sobrescrita.
- Validado: `npm run test:wishlist-page`, TypeScript, ESLint, build e Electron com perfil de teste e GitHub simulado (conectar, token recusado, publicar, entrar no ar, tirar do ar). Página conferida no navegador com 1.683 cartas, em tamanho desktop e celular.
- Publicado com uma conta real do GitHub em 2026-12-24.
- O endereço do GitHub Pages diferencia maiúsculas no nome do repositório. Desde a 0.2.27, o programa usa sempre o nome exato informado pelo GitHub.

## One Piece (desde 0.2.32)

- One Piece entrou nos jogos do app: busca no Quick Add e no Proxy Print, e cartas na coleção. Novo jogo em `DEMO_GAMES` (id final `...005`), sem migração de dados.
- Fonte: `optcgapi.com` (gratuita, sem chave). O catálogo inteiro (cerca de 4 MB) é baixado uma vez, fica 24 h na memória e é pesquisado localmente, por nome ou número (`OP10-065`). Código em `card-api/onepiece.adapter.ts`.
- Edições que só o Limitless lista (cartas de premiação) e imagens de promos sem foto vêm da página da carta em `onepiece.limitlesstcg.com`, cruzadas pelo produto do TCGplayer para não repetir. Ficam 24 h na memória; se o site falhar, valem só as edições do catálogo. Desde a 0.2.33.
- Cartas DON!! (187 na optcgapi, 183 com imagem) agrupadas por personagem; como não têm número, o nome na lista é `DON!! Usopp`. No Proxy, adicionar uma DON!! coloca 10 cópias e a janela de edições oferece todas as DON!! com filtro (desde a 0.2.34). Artes fora do catálogo entram por Upload image.
- Upscaling no PDF (Nenhum, Bicubic, Lanczos): amplia no próprio computador, para 600 DPI, imagens menores que isso (`src/lib/proxy-print/upscale.ts`). A escolha fica nas preferências; o padrão é Nenhum.
- PDF em A4 real, em milímetros: a 100% a carta sai no tamanho certo (até a 0.2.34 a folha era criada com 1167 × 1650 mm). Desde a 0.2.35. Guias de corte em `print-layout.ts`: jogo da velha (só entre as cartas), só nas margens (não deixa cor na carta), cantos e contorno, com cor, espessura e tracejado. A sangria existiu na 0.2.35 e na 0.2.36 e foi removida porque o usuário não gostou; não recolocar sem pedido. Jogo da velha e margens desde a 0.2.37.
- O preview do Proxy abre em "Folha A4" (`ProxySheetPreview.tsx`), com o mesmo layout, guias e upscaling do PDF, e dois níveis de zoom; "Binder" continua disponível. Desde a 0.2.36.
- Proxy Print: cada carta mostra quantas edições tem; em One Piece, o clique abre um seletor com imagem, edição e raridade. A escolha é gravada na linha da lista (`| url`) e vale para as cópias daquela linha. Para misturar edições, use linhas separadas (`3 ...` e `1 ...`).
- Trocar a edição mantém a página do binder. Voltar a uma edição anterior funciona também em Pokémon e Riftbound.
- Sem o catálogo, o deck ainda é impresso, só com a arte normal. As imagens públicas de One Piece têm a marca "SAMPLE".
- Teste: `npm run test:onepiece`.

## Comparar carrinhos (removido)

- Existiu da 0.2.28 à 0.2.30 e foi removido por completo na 0.2.31, a pedido do usuário. Não trazer de volta sem ele pedir.

## Última validação registrada da main

- Teste manual: adicionar carta, alterar quantidade, mover no binder, trocar tema, fechar e reabrir — aprovado.
- Interface sem compartilhar/membros/login/status de sync — aprovada.
- `npm run lint` — aprovado.
- `npx tsc --noEmit` — aprovado.
- `npm run build` — aprovado.
- `npm run desktop:dev` — aprovado com Electron 44.4.5.
- `npm audit` — 0 vulnerabilidades.
- Último aplicativo instalado validado: 0.2.37 em 2026-12-31, por cima da 0.2.36, com backup verificado antes, perfil idêntico e dados lidos em uma cópia.
- Instalação anterior validada: 0.2.31 em 2026-12-25, por cima da 0.2.30, com backup verificado antes, perfil idêntico e dados lidos em uma cópia.
- Instalação anterior validada: 0.2.30 em 2026-12-25, por cima da 0.2.29, com backup verificado antes, perfil idêntico e dados lidos em uma cópia.
- Instalação anterior validada: 0.2.29 em 2026-12-25, por cima da 0.2.28. O perfil real ficou idêntico ao backup feito antes, e o programa instalado leu todos os dados em uma cópia.
- Instalação anterior: 0.2.28 em 2026-12-25, pelo usuário, com `app.asar` idêntico ao build. A página Comparar carrinhos, o câmbio e a The Jam responderam no programa instalado. Não foi feito backup automático antes dessa instalação.
- Instalação anterior validada: 0.2.27 em 2026-12-24, instalada por cima da 0.2.26. O perfil real ficou idêntico ao backup feito antes, e o programa instalado leu todos os dados em uma cópia.
- `npm run desktop:build` — aprovado (instalador 0.2.24; listas do Limitless/PTCGL em inglês agora resolvem para imagens PT-BR via ID da TCGdex).
- Instalador 0.2.25 gerado com `electron-builder --publish never`, já com a busca Ctrl+K; o executável empacotado abriu com perfil de teste, reportou a versão 0.2.25 e a busca encontrou as cartas de teste. `test-windows-installer-config` — aprovado.
- Instalador 0.2.26 gerado com `electron-builder --publish never`, com a página da wishlist; o executável empacotado abriu com perfil de teste, reportou 0.2.26, gerou o HTML e recebeu do GitHub real a recusa de um token inválido.

## Instalador

O último instalador gerado fica em `releases/build/DeckVault-Setup-0.2.37.exe`.

SHA-256: `292228AA1F7DBF9D10C7724F0EE2ED8454977036695A6AEEDB7C7BBB97826A28`.

Os instaladores anteriores foram guardados em `releases/anteriores/0.2.31/` (SHA-256 `B7378BA3ADD6D862F2C42E60F6EFAEA8FA18158E19E34F9B8DFFCD6665BC8B87`), `releases/anteriores/0.2.27/` (SHA-256 `A1A76F5806F7BE95EF80D860397C12B991807EEFADF76CC7285E4F3C5B38934B`), `releases/anteriores/0.2.26/` (SHA-256 `2A8754808FDCB69CA74F9CA096FF2D41A8AF78F16188CCBF8AF3A952205DF207`), `releases/anteriores/0.2.25/` (SHA-256 `D88F5DBA4E23290239FFE80EEB0C4F8C525DF591AB21200A65EFEFD3F81F8786`) e `releases/anteriores/0.2.24/` (SHA-256 `2D60E4E6E929A08B27A88FCAA753ACFFC42C83EA355BADF84BA12A773BF22956`), porque `npm run desktop:clean` apaga `releases/build`. Os da 0.2.28 à 0.2.30 foram apagados a pedido do usuário.

O instalador ainda não possui assinatura digital com certificado de publicação.

## Antes de começar uma nova alteração

1. Leia os quatro arquivos desta pasta.
2. Confira `git status` e preserve alterações existentes.
3. Determine se o pedido afeta o programa Windows, o navegador local ou ambos.
4. Teste primeiro o fluxo local correspondente.
5. Atualize este arquivo quando versão, armazenamento ou validações mudarem.
