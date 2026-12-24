# Publicar a wishlist

O DeckVault cria uma página com fotos, busca e filtros das cartas de uma coleção. Você manda o link e a pessoa abre no navegador, sem instalar nada.

## Preparar uma única vez

1. No GitHub, crie um repositório **público** só para as wishlists, por exemplo `wishlists`, com **Add a README file** marcado.
2. Nesse repositório, abra **Settings > Pages**, escolha **Deploy from a branch**, branch `main`, pasta `/ (root)`, e salve.
3. Crie um token em **Settings > Developer settings > Fine-grained tokens**. Em **Repository access**, escolha só esse repositório. Em **Permissions**, dê **Contents: Read and write**.
4. No DeckVault, abra **Configurações > Páginas da wishlist**, informe `usuario/wishlists`, cole o token e clique em **Conectar**.

O token tem validade. Quando vencer, gere outro e cole no mesmo lugar.

## Publicar

1. Abra a coleção e clique em **Exportar**.
2. Se quiser, marque **Exportar apenas não compradas**.
3. Clique em **Criar página**, confira o nome e clique em **Publicar wishlist**.
4. O link já fica copiado. Espere o aviso de que a página está no ar antes de enviar.

A página não se atualiza sozinha. Publicar de novo com o mesmo nome troca o conteúdo do mesmo link; outro nome cria outro link.

**Salvar arquivo HTML** gera a mesma página em um arquivo, sem precisar do GitHub.

## O que fica público

- Aparecem nome, foto, set, número, raridade, jogo e quantidade. Preços, notas e token não vão para a página.
- O link mostra o seu usuário do GitHub.
- **Tirar do ar** desativa o link, mas as versões antigas continuam no histórico do repositório.
- As fotos são carregadas dos sites de cartas e precisam de internet.
