# Intencine 0.20.0 — Capas e agrupamento automático no grafo

As mídias do grafo agora aparecem como pequenas capas, com contorno na cor da relação. Se a obra não tiver capa ou a imagem falhar, um símbolo ocupa seu lugar e o título continua disponível. As fotos dos perfis, o arraste, o zoom e os controles de movimento continuam funcionando.

## Abrir a ficha

Clique na capa ou no botão do título abaixo do desenho para abrir a ficha em um modal, sem sair do grafo:

- Se a mídia corresponde a uma obra já presente na sua biblioteca, abre sua própria ficha, com as ações habituais.
- Se ainda não está na sua biblioteca, abre a ficha compartilhada pelo amigo, com metadados e sessões daquela obra. Ela é somente para consulta e mantém a proteção de spoilers.

Os títulos no painel de relações também abrem a ficha. Arrastar uma capa não aciona a abertura do modal. Consultar uma ficha de amigo revalida a amizade; remover a amizade ou desativar a conta bloqueia novas consultas.

Capas de amigos usam a rota autenticada de capas compartilhadas. Quando o amigo não tem capa e há uma correspondência com sua biblioteca, o grafo pode usar sua própria capa. As fichas compartilhadas não revelam listas particulares, notas ou resenhas privadas da biblioteca; os comentários e notas das sessões seguem as mesmas regras do perfil compartilhado.

## Agrupamento

O padrão é **Automático (acima de 12 títulos)**:

- Até 12 títulos únicos na seleção: todas as capas aparecem individualmente.
- Acima de 12: o desenho agrupa pelo primeiro gênero de cada obra, mantendo individuais os gêneros com apenas um título. Uma mídia compartilhada com vários amigos é contada uma vez, quando o sistema confirma que é a mesma obra.
- Clique em um gênero para expandir suas capas. Os demais gêneros continuam agrupados.
- Use **Reagrupar gêneros** para recolher os grupos expandidos.

Você também pode escolher **Por gênero** para agrupar qualquer quantidade, ou **Todas as capas** para desativar o agrupamento. Os filtros e limites de relações continuam valendo. O agrupamento usa apenas os títulos retornados pela consulta atual; não aumenta os limites do servidor.

Um grupo pode conter relações de tipos diferentes. Nesse caso, a ligação usa o indicador **Relações variadas**, e o painel detalha cada relação. A contagem do grupo representa títulos únicos, não a soma de amigos que possuem as mesmas mídias. Ao trocar filtros e atualizar o grafo, os grupos voltam ao estado recolhido.

## Atualizar no servidor

Execute um comando por vez:

```sh
cd ~/intencine-independente
git pull --ff-only origin codex/execucao-independente
sudo docker compose -f compose.standalone.yaml up -d --build
```

Se algum comando falhar, resolva antes de continuar. Depois recarregue a página ou reabra o PWA. Não há migração de dados nem alteração do endereço HTTPS ou do Tailscale.

## Verificação

Testes de servidor cobrem capas protegidas, reaproveitamento da própria capa, correspondência com a própria ficha, consulta de uma única obra, autenticação, remoção de amizade e ocultação de spoilers. Testes de interface cobrem capas, falha de imagem, abertura de fichas próprias e compartilhadas, agrupamento automático no limite de 12 títulos, expansão, reagrupar e contagem sem duplicar relações. A construção e execução no Raspberry precisam ser realizadas pelos comandos acima.
