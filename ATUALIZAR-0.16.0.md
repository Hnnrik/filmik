# Intencine 0.16.0 — Nome de exibição e feed dos amigos

Em **Configurações → Minha conta**, cada usuário pode alterar seu nome de exibição. O login, a senha e o código de perfil continuam iguais. Amigos, perfis e feed mostram o nome e a foto atuais.

O novo **Feed** mostra obras adicionadas e sessões dos amigos com amizade aceita, para filmes, séries, animes, livros, jogos, músicas e álbuns. Exibe o status, o progresso, a nota e a opinião da sessão, quando disponíveis. Comentários com spoiler seguem a mesma proteção do perfil: o servidor oculta o texto até o progresso permitir ou a pessoa escolher revelá-lo.

O feed não inclui atividades próprias, de desconhecidos ou de contas desativadas, nem nomes ou conteúdos de listas particulares. No perfil compartilhado, somente a lista de recomendados continua visível. Administradores seguem as mesmas regras de amizade para consultar o feed.

As atividades aparecem da mais recente para a mais antiga, em páginas de 20 itens. Use **Carregar mais** e **Atualizar feed**. Editar uma sessão atualiza sua atividade sem criar outra; excluir a sessão ou obra remove a atividade correspondente. Remover uma amizade bloqueia novas consultas às atividades dessa pessoa.

Novas atividades usam o momento do cadastro ou da edição da sessão. O histórico anterior é reconstruído usando a data de cadastro da obra e a data informada na sessão, pois o momento original de registro nem sempre estava disponível. Bibliotecas antigas de amigos podem ser lidas sem alteração até seu próximo acesso.

As atividades consultam os registros atuais: não guardam cópias antigas das opiniões. Correções administrativas de metadados não criam atividades. Não há notificações do celular nesta versão.

## Atualizar no servidor

Execute um comando por vez:

```sh
cd ~/intencine-independente
git pull --ff-only origin codex/execucao-independente
sudo docker compose -f compose.standalone.yaml up -d --build
```

Se algum comando falhar, resolva antes de continuar. Recarregue a página ou feche e reabra o PWA. O endereço HTTPS e a configuração do Tailscale continuam os mesmos.

A atualização cria uma tabela de atividades em cada biblioteca, preservando obras, contas, amizades e sessões. O backup completo de `data/` inclui essa tabela; o JSON pessoal mantém seu formato e a restauração reconstrói o histórico a partir das obras e sessões restauradas.

## Verificação

171 testes passaram: 110 de servidor e 61 de interface/PWA. Incluem alteração do próprio nome, autenticação, amizades, paginação, histórico, remoção, edição, isolamento entre bibliotecas e proteção de spoilers no feed. A construção e execução no Raspberry precisam ser realizadas pelos comandos acima.
