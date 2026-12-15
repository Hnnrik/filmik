# Intencine 0.10.0 — Perfis e conexões

Disponível na branch `codex/execucao-independente`, para a instalação independente que você já migrou no Raspberry.

## Como usar

Abra **Conexões** no menu. Cada conta recebe automaticamente um código permanente de oito caracteres, exibido como `ABCD-EFGH`. Copie seu código e compartilhe com outra pessoa que tenha conta **neste mesmo servidor**. O código identifica seu perfil; não é senha, código de recuperação nem autorização de entrada na rede.

Na busca, informe o código completo da outra pessoa, com ou sem hífen e sem diferenciar maiúsculas. O resultado mostra somente o nome de exibição e o código, sem catálogo, login de usuário, perfil administrativo ou credenciais.

1. Clique em **Solicitar seguir**.
2. A outra pessoa recebe um pedido em **Conexões → Pedidos recebidos**, além de uma notificação interna e um contador no menu.
3. Ela pode **Aceitar** ou **Recusar**. Somente depois de aceitar, o perfil dela entra nos **Seguidos** de quem enviou o pedido. Para a pessoa que aceitou, quem enviou passa a aparecer em **Seguidores**.
4. Quem enviou também recebe uma notificação interna quando o pedido é aceito.

Seguir é uma relação de mão única: aceitar não faz a pessoa seguir você de volta automaticamente. Se quiserem seguir um ao outro, cada um precisa enviar seu próprio pedido, e o outro precisa aceitar.

Você pode cancelar um pedido ainda pendente, deixar de seguir alguém, remover um seguidor ou marcar notificações como lidas. Um pedido duplicado não cria outra notificação. Depois de recusar, cancelar ou remover o vínculo, há uma espera de cinco minutos para solicitar novamente à mesma pessoa. Buscas e envio de pedidos têm limites por conta para evitar abuso.

As notificações são **dentro do aplicativo**, com atualização do contador a cada 30 segundos enquanto ele estiver visível. Use **Atualizar** na página de conexões para consultar o estado atual. Não há notificações push do sistema operacional nem envio por e-mail.

## Privacidade e atualização das contas

As bibliotecas continuam individuais. Seguir alguém não compartilha obras, listas, recomendações, sessões ou resenhas. Esse recurso cria o vínculo entre perfis; não há uma página pública de biblioteca nesta versão. Configurações de API e gestão de contas continuam exclusivas de administradores.

Perfis desativados não aparecem na busca nem nas listas de conexões. Cada pedido só pode ser aceito ou recusado pelo destinatário, e cancelado por quem o enviou. As notificações e os vínculos são consultados dentro da conta autenticada.

A atualização adiciona códigos e tabelas de conexões ao banco `accounts.sqlite3`. O código é atribuído uma única vez, inclusive nas contas existentes. Senhas, sessões de login, obras e dados das bibliotecas são preservados. O backup JSON da biblioteca não inclui códigos, vínculos nem notificações; o backup completo da pasta `data/` inclui esses dados.

## Atualizar a instalação independente

Execute **no terminal do Raspberry**, um comando por vez. Não é necessário repetir a migração da loja nem mudar o Serve:

```sh
cd ~/intencine-independente
sudo docker compose -f compose.standalone.yaml stop
sudo install -d -m 700 "$HOME/intencine-backups"
sudo cp -a ./data "$HOME/intencine-backups/data-$(date +%Y%m%d-%H%M%S)"
git pull --ff-only
sudo docker compose -f compose.standalone.yaml up -d --build
sudo docker compose -f compose.standalone.yaml ps
```

Se algum comando falhar, resolva a falha antes de continuar. O backup fica fora da pasta do repositório e deve ser guardado em local privado. Se o Git informar alterações locais ou divergência, não use `reset --hard`: confira as mudanças antes de atualizar.

Abra o HTTPS que já usa e recarregue a página ou feche e reabra o PWA. O primeiro início após a atualização cria os códigos das contas existentes e as novas tabelas de forma automática. O endereço de acesso e as permissões do Tailscale não mudam.

## Verificação

Os testes cobrem migração de contas antigas, estabilidade e colisão de códigos, busca exata, autorização das respostas, pedidos duplicados, aceite/recusa/cancelamento, notificações por conta, limites, remoção de seguidores e preservação da privacidade das bibliotecas. Testes da interface verificam pesquisa, envio, aceite, recusa, notificações e nomes escapados contra HTML injetado.
