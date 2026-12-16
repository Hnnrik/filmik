# Intencine 0.22.0 — Clubes e rodadas

## Criar e convidar

Abra **Clubes → Criar clube**, informe nome e descrição e escolha uma obra da sua biblioteca para a primeira rodada. Defina a data de liberação das opiniões. São aceitos filmes, séries, animes, livros, jogos, músicas e álbuns.

Os membros podem convidar seus próprios amigos, que recebem o convite na página Clubes e no indicador do menu. Aceitar exige amizade ativa com quem enviou e participação dessa pessoa no clube. Até aceitar, o convidado vê apenas o resumo do convite; não acessa membros, capas privadas ou sessões do grupo.

Ao aceitar, a obra da rodada atual é adicionada à sua biblioteca em quero assistir, com metadados e capa, se não houver uma correspondência. Se a obra já estiver na biblioteca, o sistema a reutiliza e preserva status, listas, notas e sessões anteriores. Uma conclusão antiga não marca automaticamente a nova rodada como concluída.

Depois de aceitar, a participação no clube é independente da amizade original. Os membros do clube podem consultar suas sessões vinculadas às rodadas depois da liberação, mesmo que não sejam seus amigos pessoais. Não recebem acesso à sua biblioteca inteira ou às suas listas particulares.

## Acompanhar a obra

Na rodada atual, use **Registrar sessão** para abrir o formulário normal de progresso, nota de zero a cinco estrelas, resenha e spoiler. Você pode registrar desde o início, sem esperar a data. Suas próprias notas e comentários continuam visíveis para você.

Novas sessões da mesma obra registradas pelo diário também são vinculadas às rodadas ativas de que você participa, quando o sistema confirma a identidade da obra. Isso evita que uma opinião de clube seja exposta por outro caminho. Sessões pessoais anteriores à rodada não são incorporadas retroativamente ao editar.

Registrar uma sessão com status concluído marca sua conclusão na rodada. Também há **Marcar minha conclusão**, para confirmar a participação sem criar outra sessão ou alterar o histórico pessoal. Antes da liberação, **Retomar esta rodada** desfaz essa confirmação. Uma sessão vinculada ao clube não pode ser transferida para outra mídia; editar a resenha e corrigir seu progresso continuam disponíveis.

## Quando as opiniões aparecem

As notas e os comentários exigem as duas condições:

1. A data definida para a rodada chegou.
2. Todos os participantes ativos da rodada marcaram a conclusão.

A data considera Brasília, UTC−3, e não é alterada depois de criar a rodada. Convites ainda não aceitos não fazem parte da contagem. Pessoas que saíram, foram removidas ou estão com a conta desativada deixam de fazer parte do grupo que precisa concluir.

Até a liberação, o servidor oculta as opiniões também no feed, no perfil compartilhado e nas fichas abertas pelo grafo. O botão de revelar spoiler não contorna o bloqueio do clube. As próprias opiniões do autor continuam acessíveis a ele.

Se uma sessão estiver vinculada a mais de um clube, seus comentários e notas ficam ocultos para outras pessoas até todas essas rodadas serem liberadas. Depois disso, a proteção habitual de spoilers continua valendo nos perfis e no feed. No clube, as sessões liberadas são abertas pelo botão **Ver sessões do grupo**, com aviso de que podem conter spoilers.

A liberação fica registrada e não é desfeita depois de publicar opiniões. Novos membros podem aceitar e receber a obra de uma rodada já liberada, mas não reabrem seu bloqueio. Use **Atualizar clube** para consultar novas conclusões e a liberação ao chegar a data. Não há notificação push do celular nesta versão.

## Continuar no mesmo grupo

Depois de liberar a rodada atual, qualquer membro pode usar **Nova rodada**, escolher outra obra da própria biblioteca e definir a próxima data. Os membros atuais entram na nova rodada. A obra é preparada na biblioteca de cada pessoa ao abrir essa rodada; se ela já tiver uma cópia, o sistema a reutiliza. Novas sessões de uma cópia existente também podem ser reconhecidas antes de abrir o clube.

As rodadas anteriores ficam no histórico, com páginas de dez rodadas. As sessões liberadas são consultadas em páginas de 50 itens. Somente sessões vinculadas àquela rodada aparecem na conversa do clube.

O criador pode remover membros e arquivar o clube; os outros membros podem sair. Sair mantém as obras e sessões na biblioteca pessoal, mas bloqueia novas consultas ao clube e retira suas sessões das consultas do grupo. Um clube arquivado não aceita convites nem novas rodadas ou sessões pela tela do clube; seus participantes ainda podem confirmar a conclusão das rodadas pendentes e consultar as que forem liberadas.

Há limite de 20 pessoas por clube, incluindo convites pendentes, e de 100 clubes/convites por conta. Administradores não têm acesso especial a clubes dos quais não participam.

## Dados e atualização

Clubes, convites, rodadas e conclusões ficam no banco global de contas. Cada rodada guarda uma cópia dos metadados escolhidos; as capas ficam em `data/club-covers/`, protegidas por login e participação no clube. A escolha continua disponível mesmo que quem a propôs exclua sua cópia pessoal.

As bibliotecas guardam os vínculos entre obras, sessões e rodadas. O JSON pessoal exportado inclui os vínculos das sessões e os preserva ao restaurar na mesma conta, validando que o usuário participou dessas rodadas. Ele não inclui o clube global, as outras contas ou suas conclusões. Para preservar tudo em outra instalação, é necessário o backup completo de `data/`. Backups pessoais antigos, anteriores a clubes, não têm esses vínculos.

Execute um comando por vez na instalação independente:

```sh
cd ~/intencine-independente
git pull --ff-only origin codex/execucao-independente
sudo docker compose -f compose.standalone.yaml up -d --build
```

Se algum comando falhar, resolva antes de continuar. Recarregue a página ou reabra o PWA. A atualização cria as tabelas de clubes e de vínculos de sessões, preservando os dados atuais. O endereço HTTPS e o Tailscale continuam iguais.

## Verificação

Testes HTTP cobrem convites, importação, permissões, data e quorum, novas rodadas, preservação do histórico, sessões registradas pelo diário, proteção no feed/perfil/revelação de spoiler, múltiplos clubes, exportação/restauração, capas e paginação. Testes de interface cobrem criação, aceitação, registro de sessão, bloqueio antes da liberação e consulta das sessões liberadas. A construção e execução no Raspberry são feitas pelos comandos acima.
