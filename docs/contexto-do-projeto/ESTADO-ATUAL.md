# Estado atual

## Versão local

- Versão: `0.2.25`.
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
- Pendente: instalar a 0.2.25 por cima da 0.2.24 e conferir que o perfil de dados real foi preservado.

## Busca rápida (Ctrl+K) (desde 0.2.25)

- Ctrl+K (ou o botão "Buscar" no topo da barra lateral) abre uma busca sobre cartas TCG, coleções, cartas e personagens da Anime Collection, séries e páginas. Ignora acentos e maiúsculas, aceita palavras em qualquer ordem e também busca por código do set (ex.: `LOB-EN001`).
- Enter ou clique: carta TCG abre os detalhes na coleção dela; coleção vira a ativa; personagem, carta anime e série abrem a página do personagem/série.
- Lógica em `src/lib/search/quick-search.ts`, testada por `npm run test:quick-search`.
- O diálogo de detalhes da carta agora foca o próprio painel ao abrir, e não o botão "Remover da coleção". Antes, um Enter repetido podia acionar o pedido de exclusão.
- Validado no Electron com perfil de teste: Ctrl+K, botão da barra lateral, Enter segurado por 1 s, abrir carta, coleção e página. A navegação da Anime foi coberta só pelo teste automático.

## Última validação registrada da main

- Teste manual: adicionar carta, alterar quantidade, mover no binder, trocar tema, fechar e reabrir — aprovado.
- Interface sem compartilhar/membros/login/status de sync — aprovada.
- `npm run lint` — aprovado.
- `npx tsc --noEmit` — aprovado.
- `npm run build` — aprovado.
- `npm run desktop:dev` — aprovado com Electron 44.4.5.
- `npm audit` — 0 vulnerabilidades.
- Último aplicativo instalado validado: 0.2.24, preservando o mesmo perfil de dados.
- `npm run desktop:build` — aprovado (instalador 0.2.24; listas do Limitless/PTCGL em inglês agora resolvem para imagens PT-BR via ID da TCGdex).
- Instalador 0.2.25 gerado com `electron-builder --publish never`, já com a busca Ctrl+K; o executável empacotado abriu com perfil de teste, reportou a versão 0.2.25 e a busca encontrou as cartas de teste. `test-windows-installer-config` — aprovado.

## Instalador

O último instalador gerado fica em `releases/build/DeckVault-Setup-0.2.25.exe`.

SHA-256: `D88F5DBA4E23290239FFE80EEB0C4F8C525DF591AB21200A65EFEFD3F81F8786`.

O instalador anterior (0.2.24, SHA-256 `2D60E4E6E929A08B27A88FCAA753ACFFC42C83EA355BADF84BA12A773BF22956`) foi guardado em `releases/anteriores/0.2.24/`, porque `npm run desktop:clean` apaga `releases/build`.

O instalador ainda não possui assinatura digital com certificado de publicação.

## Antes de começar uma nova alteração

1. Leia os quatro arquivos desta pasta.
2. Confira `git status` e preserve alterações existentes.
3. Determine se o pedido afeta o programa Windows, o navegador local ou ambos.
4. Teste primeiro o fluxo local correspondente.
5. Atualize este arquivo quando versão, armazenamento ou validações mudarem.
