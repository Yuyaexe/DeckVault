# DeckVault

Programa para Windows que organiza sua coleção de cartas de **Yu-Gi-Oh!**, **Pokémon**, **Digimon**, **One Piece** e **Riftbound**. Não precisa de conta: seus dados ficam no seu computador.

## Baixar e instalar

**[Baixar a versão mais recente](https://github.com/Yuyaexe/DeckVault/releases/latest)**

1. Na página da versão, em *Assets*, baixe o arquivo `DeckVault-Setup-….exe`.
2. Abra o arquivo e conclua a instalação.
3. O instalador não tem assinatura digital, então o Windows pode mostrar um aviso. Confirme só se você baixou o arquivo desta página.

O programa procura versões novas ao abrir, baixa em segundo plano e oferece reiniciar para instalar.

## O que dá para fazer

- **Coleção:** várias coleções, com visão em grade, binder (arraste para reordenar), tabela e compacta.
- **Busca rápida:** `Ctrl+K` encontra cartas, coleções, personagens e páginas.
- **Importar:** decklists em texto, YDK, YDKE, DigimonCard.io e CSV.
- **Exportar:** decklist em texto, CSV, YDK e YDKE, com opção de levar só as cartas que faltam comprar.
- **Página da wishlist:** gera uma página com fotos, busca e filtros, para salvar como arquivo ou publicar no GitHub Pages ([como publicar](docs/guia-do-usuario/PUBLICAR-WISHLIST.md)).
- **Anime Collection:** coleção separada por série e personagem.
- **Compras:** histórico de compras do CardTrader, usando o seu token ([como configurar](docs/guia-do-usuario/CARDTRADER.md)).
- **Mercado:** links de cada carta para as lojas. O DeckVault não mostra preços.
- **Atividade:** o que mudou nos últimos 7 dias, com desfazer para alterações simples.
- **Backup:** baixa e restaura tudo em um arquivo JSON.

### Proxy Print

Monta um PDF em A4, com 9 cartas por folha, a partir de uma lista.

- **Preview da folha:** mostra como a página vai sair, com zoom.
- **Edição da carta:** troque a arte clicando na carta.
- **DON!! de One Piece:** escolha entre as artes disponíveis ou envie a sua imagem.
- **Guias de corte:** jogo da velha, só nas margens, cantos ou contorno, com cor e espessura.
- **Upscaling:** Bicubic ou Lanczos, até 600 DPI.

Na impressora, use **Tamanho real** ou **100%**. Com "Ajustar à página", as cartas saem do tamanho errado.

## Faça backup

Suas cartas existem só no seu computador. Baixe um backup em **Configurações → Backup** e guarde uma cópia em outro lugar.

Para trocar de PC, restaure o arquivo na mesma tela. A restauração junta as cartas às coleções existentes de mesmo nome. Veja o [guia de backup](docs/guia-do-usuario/BACKUP-E-RESTAURACAO.md).

## De onde vêm as cartas

| Jogo | Catálogo e imagens | Links de lojas |
|------|--------------------|----------------|
| Yu-Gi-Oh! | [YGOPRODeck](https://ygoprodeck.com/) | TCGPlayer, Liga Yu-Gi-Oh!, MyP Cards, CardTrader |
| Pokémon | [Pokémon TCG API](https://pokemontcg.io/) e [TCGdex](https://tcgdex.dev/) | CardTrader, TCGPlayer, Cardmarket |
| Digimon | [DigimonCard.io](https://digimoncard.io/) | CardTrader, TCGPlayer, Cardmarket |
| One Piece | [OPTCG API](https://optcgapi.com/) e [Limitless](https://onepiece.limitlesstcg.com/) | CardTrader, TCGPlayer |
| Riftbound | [RiftHunt](https://rifthunt.com/) | CardTrader, TCGPlayer |

As imagens públicas de One Piece trazem a marca "SAMPLE". Buscar cartas e carregar imagens novas precisa de internet.

## Para desenvolver

Precisa do Node.js 20 ou mais novo.

```bash
npm install
npm run dev            # abre em http://localhost:3000
npm run lint           # ESLint
npm run desktop:dev    # abre o programa Windows localmente
npm run desktop:build  # gera o instalador em releases/build/
```

No Windows, `DeckVault.bat` abre a versão do navegador. Ela guarda os dados separados do programa instalado.

Os testes são os scripts `test:*` do `package.json`, por exemplo `npm run test:print-layout`.

O programa usa Next.js, React e Electron, com os dados em IndexedDB. Os comandos `tauri:*` são da versão anterior e precisam do Rust.

**Token do CardTrader:** no desenvolvimento, pode vir da variável `CARDTRADER_API_TOKEN`. Um servidor web de produção só mostra o histórico de compras com `DECKVAULT_ALLOW_CARDTRADER_PURCHASES=1`.

### Publicar uma versão

1. Aumente `version` no `package.json` e rode `npm run desktop:build`.
2. Crie uma Release no GitHub com a tag da versão, por exemplo `v0.2.37`, marcada como *latest*.
3. Envie o `.exe`, o `.exe.blockmap` e o `latest.yml`. Sem o `latest.yml`, a atualização automática não encontra a versão.

Mais detalhes em [docs/INDEX.md](docs/INDEX.md).

## Fora do projeto

Contas, sincronização na nuvem, coleções compartilhadas, gráficos de preço e trocas não fazem parte do DeckVault.
