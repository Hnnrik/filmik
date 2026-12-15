# Intencine 0.12.0 — Amigos e perfis nos dois sentidos

Uma conexão aceita agora é uma **amizade**. Quem envia e quem aceita aparecem na lista **Amigos** um do outro. Os dois têm o botão **Ver perfil**, sem enviar outro pedido.

O menu, a busca, os botões e as notificações usam a nomenclatura de amizade: **Adicionar amigo**, **pedido de amizade** e **Remover amigo**. A tela tem uma única lista de amigos.

## Conexões existentes

Os vínculos já aceitos são aproveitados automaticamente nos dois sentidos. Se as duas pessoas já se seguiam no modelo antigo, aparecem uma única vez na lista Amigos. Pedidos antigos no sentido inverso, que ficaram pendentes entre pessoas já conectadas, são encerrados porque a amizade já existe. Não é necessário refazer os pedidos.

Pedidos pendentes entre pessoas que ainda não são amigas continuam exigindo aceite. Se você pesquisar alguém que já enviou um pedido, a busca orienta a responder em **Pedidos recebidos**, em vez de criar outro pedido.

## Visibilidade e remoção

Amigos podem consultar os filmes, os comentários das sessões de filmes e somente a lista **Recomendados por mim** do outro. As outras listas continuam privadas. A visita aos perfis segue sendo somente para leitura.

**Remover amigo** encerra a amizade para os dois e bloqueia novas consultas aos dois perfis e às capas compartilhadas. Aceitar novamente um pedido antigo já respondido ou cancelado não restaura a amizade. Para se reconectar, é necessário um novo pedido e um novo aceite, após o intervalo de cinco minutos.

## Atualizar no servidor

Execute no terminal do Raspberry, dentro da instalação independente:

```sh
cd ~/intencine-independente
git pull --ff-only origin codex/execucao-independente
sudo docker compose -f compose.standalone.yaml up -d --build
```

Se algum comando falhar, resolva a falha antes de continuar. Depois, recarregue o mesmo endereço HTTPS ou feche e reabra o PWA. Abra **Amigos** para ver a lista unificada. Não precisa configurar o Tailscale novamente.

Contas, códigos de perfil, obras, listas, sessões e comentários são preservados. A atualização reaproveita as tabelas existentes de conexões.

## Verificação

Testes cobrem acesso recíproco após o aceite, vínculos antigos em um ou dois sentidos, deduplicação, pedidos cruzados, remoção por qualquer participante, bloqueio de restauração por um pedido antigo e proteção das listas privadas. A interface é testada com o fluxo de aceitar um pedido recebido e abrir o perfil do novo amigo.
