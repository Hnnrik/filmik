# Filmik 0.6.0 — Recomendados por mim

## Como usar

A atualização cria automaticamente a lista **Recomendados por mim**, mesmo sem obras. Ela aparece primeiro em **Minhas listas**. Se já existir uma lista com esse nome, ela é reaproveitada, sem duplicação.

Na biblioteca e nas listas, cada cartão de filme tem um coração no canto superior direito:

- **Coração vazio:** clique para adicionar o filme a Recomendados por mim.
- **Coração preenchido:** o filme já está recomendado; clique novamente para removê-lo dessa lista.

Também é possível abrir a ficha e clicar em **Recomendar este filme**. O botão muda para **Recomendado por mim** e permite desfazer a recomendação. Não é necessário abrir o seletor de listas ou registrar uma sessão.

A ação mantém as outras listas do filme, suas sessões, status, resenhas, notas e capa. A lista pode continuar vazia. Ela funciona como as outras listas e entra no backup exportado.

Se você excluir a lista, a exclusão será respeitada ao reiniciar o aplicativo. Usar o coração de um filme novamente recria a lista. Restaurar um backup sem essa lista também pode removê-la; o atalho volta a criá-la quando usado.

Os atalhos aparecem nos filmes. Livros, jogos, músicas, álbuns, séries e animes mantêm o gerenciamento normal de listas; todos os recursos da versão anterior continuam disponíveis. Este recurso organiza a sua seleção pessoal e não publica ou compartilha automaticamente a lista com outras pessoas.

## Atualizar

1. Exporte um backup no Filmik atual.
2. Extraia `Filmik-0.6.0-Hnnrik-Umbrel.zip` e copie o conteúdo da pasta Filmik sobre os arquivos do seu repositório correto. Na sua estrutura local, o clone ligado ao GitHub é `Filmik-Hnnrik-Umbrel/Filmik`, e não a pasta acima.
3. Inclua os arquivos da pasta oculta `.github` e as alterações em `filmik-biblioteca`. Não apague a pasta `.git` do clone nem envie dados pessoais ou `.env`.
4. Dentro do clone, faça commit/push na main e execute **Actions > Publicar Filmik > Run workflow** no GitHub.
5. Aguarde a publicação de `ghcr.io/hnnrik/filmik:0.6.0`. Quando a loja do Umbrel reconhecer a versão, use Atualizar no aplicativo. Não desinstale.
6. Recarregue a aba do Filmik e confira a lista padrão em Minhas listas e os corações nos cartões dos filmes.

O Filmik continua na mesma pasta persistente do Raspberry. A atualização preserva os dados e cria a lista padrão uma única vez. As credenciais das APIs não precisam ser configuradas novamente.

## Verificação

Testes da API HTTP e da interface em DOM simulado cobrem criação da lista sem duplicações, adição e remoção com um clique, preservação das outras listas, backup e exclusão intencional. A imagem Docker e a apresentação visual precisam ser validadas no seu Raspberry após publicar a atualização.
