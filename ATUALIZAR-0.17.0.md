# Intencine 0.17.0 — Curtidas e comentários no feed

Cada atividade agora tem **Curtir** e **Comentários**. A curtida é única por pessoa e pode ser desfeita. Comentários aceitam até 2.000 caracteres, e o texto é exibido sem interpretar HTML.

Marque **Contém spoiler** para ocultar o comentário de outras pessoas até que escolham revelá-lo. Esta opção é independente do progresso da obra: comentários da conversa podem abordar assuntos além do episódio da atividade. O próprio autor vê o texto que publicou. A proteção das opiniões originais das sessões continua funcionando como antes.

Use **Minhas atividades** no feed para acompanhar as interações nas suas publicações. Cada pessoa pode excluir os próprios comentários; o dono da atividade também pode excluir comentários nela. Administradores não ganham acesso especial às conversas de outras bibliotecas.

## Quem pode ver

Somente o dono da atividade e seus amigos aceitos podem consultar, curtir ou comentar. A conversa é compartilhada entre os amigos do dono: um participante pode ver comentários de outro amigo dele, mesmo que os dois participantes não sejam amigos entre si. Não são mensagens privadas.

Comentários e curtidas de contas desativadas ou que deixaram de ser amigas do dono não aparecem nas novas consultas. A atividade precisa continuar existindo; excluir a obra ou sessão remove suas interações. Uma nova consulta revalida o acesso; conteúdo já exibido no navegador não pode ser recolhido retroativamente.

Os comentários aparecem em páginas de até 50 itens, com botão para consultar os anteriores. Não há notificações push nesta versão. O envio de comentários tem limite de frequência para evitar repetições excessivas.

## Atualizar no servidor

Execute um comando por vez:

```sh
cd ~/intencine-independente
git pull --ff-only origin codex/execucao-independente
sudo docker compose -f compose.standalone.yaml up -d --build
```

Se algum comando falhar, resolva antes de continuar. Recarregue a página ou feche e reabra o PWA. O endereço HTTPS e o Tailscale permanecem iguais.

As novas tabelas ficam no banco persistente do dono da atividade. O backup completo de `data/` inclui as interações; o JSON exportado da biblioteca não inclui curtidas e comentários sociais. Restaurar esse JSON substitui os registros e remove as interações vinculadas aos registros anteriores.

## Verificação

Testes HTTP verificam curtida única, remoção, autenticação, amizade obrigatória, spoilers, moderação do dono, validação e paginação. Testes de interface verificam curtir, publicar, excluir, revelar spoilers e exibir conteúdo como texto. A construção e execução no Raspberry são feitas pelos comandos acima.
