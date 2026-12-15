# Intencine 0.11.0 — Ver o perfil das conexões

Na branch `codex/execucao-independente`, quem teve o pedido para seguir aceito agora pode abrir o perfil seguido. Em **Conexões → Seguidos**, clique em **Ver perfil**. Esse botão também aparece na busca por código quando você já segue a pessoa.

## Conteúdo compartilhado

O perfil tem duas abas:

- **Filmes:** todos os filmes da biblioteca da pessoa. Abrir uma ficha mostra a sinopse e as sessões desse filme, com data, status, nota de 0 a 5 e comentários.
- **Recomendados por mim:** a única lista exibida no perfil. Ela continua aceitando filmes, séries, animes, livros, jogos, músicas e álbuns. Para outros tipos, a ficha mostra os dados da obra recomendada; os comentários compartilhados nesta versão são os das sessões de filmes.

É possível buscar por título ou gênero dentro da aba. A visita é somente para consulta: não oferece edição, exclusão, cadastro de sessões ou mudanças nas listas da pessoa. Sua própria biblioteca e os filtros dela continuam independentes.

As demais listas não são compartilhadas: seus nomes e as associações das obras a elas não são enviados na resposta da API do perfil. Obras de outros tipos fora dos recomendados e comentários de sessões desses outros tipos continuam privados. Configurações de API, credenciais, backups, login e papel administrativo também não fazem parte do perfil compartilhado.

## Aprovação e revogação

O acesso depende de você **seguir a pessoa com aprovação**. Ter enviado um pedido ainda pendente, conhecer o código de perfil ou ser administrador não concede acesso ao perfil de outra conta. A relação continua sendo de mão única: se alguém segue você, isso por si só não libera o perfil dessa pessoa para você. Para visualizar o perfil dela, envie o próprio pedido e aguarde o aceite.

**As conexões já aceitas passam a permitir esta consulta após atualizar.** A tela de pedidos recebidos informa esse compartilhamento antes do aceite. Quem não quiser mais conceder acesso pode usar **Remover seguidor**; quem visita pode usar **Deixar de seguir**.

A permissão é verificada no servidor para cada consulta ao perfil e às capas. Remover o vínculo ou desativar a conta bloqueia novas consultas. Isso não apaga comentários ou imagens que a pessoa já tenha visto ou copiado enquanto estava autorizada. O PWA mantém a política de não criar cache offline desses dados.

## Atualizar no Raspberry

Na instalação independente, execute um comando por vez. Faça o backup antes de atualizar:

```sh
cd ~/intencine-independente
sudo docker compose -f compose.standalone.yaml stop
sudo install -d -m 700 "$HOME/intencine-backups"
sudo cp -a ./data "$HOME/intencine-backups/data-$(date +%Y%m%d-%H%M%S)"
git pull --ff-only
sudo docker compose -f compose.standalone.yaml up -d --build
sudo docker compose -f compose.standalone.yaml ps
```

Se algum comando falhar, resolva a falha antes de continuar. Use o mesmo HTTPS e recarregue a página ou feche e abra o PWA. Não é necessário alterar o Tailscale ou repetir a migração dos dados. Esta versão não muda a estrutura das bibliotecas ou das conexões.

## Verificação

Testes HTTP cobrem autorização, pedidos pendentes e recusados, direção do vínculo, revogação, desativação, filtros da API, capas protegidas e bloqueio de edição/exportação pelo perfil. Testes da interface cobrem abertura pela conexão e pela busca, separação de notas/comentários quando IDs coincidem entre contas, conteúdo HTML escapado, recomendados de outras mídias, perfil vazio e retorno à própria biblioteca.
