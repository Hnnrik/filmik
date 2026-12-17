# Intencine 0.23.0 — Sugestões e votação nos clubes

Dentro de cada clube, a seção **Escolha da próxima rodada** permite sugerir títulos e votar enquanto a rodada atual ainda está em andamento. Funciona com todos os tipos de mídia disponíveis na biblioteca.

## Sugerir e votar

Use **Sugerir obra**, escolha uma mídia da sua biblioteca e, se desejar, explique por que gostaria de acompanhá-la, sem spoilers. A sugestão guarda uma cópia dos metadados e da capa no clube; não copia listas, notas ou resenhas pessoais e não adiciona a obra às bibliotecas dos outros membros nesse momento.

Sugestões reconhecidas como a mesma obra são reutilizadas, sem dividir os votos entre cópias. A identificação usa os mesmos critérios de catálogo, título/ano e ISBN já adotados pelo sistema. Cadastros manuais sem identidade suficiente podem continuar separados. Repetir uma sugestão da mesma ficha também é seguro. Há limite de cinco sugestões por pessoa e 30 sugestões abertas por votação.

Cada membro tem **um voto para a próxima rodada**. Votar em outra obra troca o voto anterior; **Retirar meu voto** deixa você sem voto. Sugerir uma obra não registra um voto automaticamente. O clube mostra as contagens de cada opção e o total de pessoas que votaram, sem publicar uma lista de escolhas individuais; cada pessoa vê qual é o próprio voto.

O autor pode retirar sua sugestão, e o criador do clube pode moderar as sugestões. Retirá-la a remove da votação e desconsidera seus votos. Sugestões e votos de pessoas que saíram, foram removidas ou estão desativadas deixam de ser considerados nas consultas atuais. Convites pendentes não participam.

## Escolher a próxima rodada

O criador pode usar **Encerrar votação e iniciar rodada** quando:

1. A rodada atual já estiver liberada, mantendo a regra de data e conclusão de todos.
2. Houver pelo menos um voto válido.
3. Uma única obra tiver a maior quantidade de votos.

Em caso de empate, os membros precisam mudar ou retirar votos para desempatar. O criador não consegue escolher uma opção menos votada pelo formulário ou pela API. Se a liderança mudar antes da confirmação, o servidor pede que o clube seja atualizado.

Não é obrigatório esperar todos votarem: o formulário mostra quantos votaram e informa que a votação será encerrada naquele momento. O criador confirma a obra vencedora e define a data de liberação das opiniões da nova rodada.

Com sugestões abertas, o botão antigo **Nova rodada** não permite ignorar a votação. Se não houver sugestões ativas, o fluxo direto anterior continua disponível. Encerrar a votação cria uma única rodada, prepara a obra na biblioteca de quem iniciou e mantém a preparação dos demais membros ao abrir a nova rodada, preservando registros existentes.

A votação seguinte começa vazia e os votos anteriores não são carregados para ela. O clube mostra o resumo da última escolha por votação, e a obra escolhida aparece no histórico de rodadas. As opções que não venceram podem ser sugeridas novamente em outra votação.

## Privacidade e armazenamento

Somente membros ativos consultam sugestões e votos do clube. O criador tem a ação de encerramento; administradores de fora do clube não têm acesso especial. Clubes arquivados permitem consultar os dados, mas não aceitam novas sugestões ou votos.

As sugestões, votos e resumos ficam no banco global de contas, junto aos clubes. As capas usam o armazenamento autenticado de clubes. A escolha permanece disponível mesmo que a ficha pessoal de quem sugeriu seja excluída. O backup completo de `data/` inclui esses dados; o JSON pessoal exportado da biblioteca não inclui a votação compartilhada.

Use **Atualizar clube** para consultar mudanças feitas pelos outros membros. Esta versão não adiciona notificações push do celular nem novas credenciais de API.

## Atualizar no servidor

Execute um comando por vez:

```sh
cd ~/intencine-independente
git pull --ff-only origin codex/execucao-independente
sudo docker compose -f compose.standalone.yaml up -d --build
```

Se algum comando falhar, resolva antes de continuar. Recarregue a página ou reabra o PWA. A atualização cria as tabelas de sugestões, votos e resultados, preservando clubes, rodadas e bibliotecas atuais. O endereço HTTPS e o Tailscale continuam iguais.

## Verificação

Testes de servidor cobrem troca e retirada de voto, duplicatas, permissões, membros removidos, clubes arquivados, empate, ausência de votos, liderança alterada, impedimento de ignorar a votação, cópia da vencedora e concorrência no encerramento. Testes de interface cobrem sugestão, voto, troca, retirada, moderação e confirmação da obra/data, incluindo bloqueios por empate e perfil de membro comum. A construção e execução no Raspberry são feitas pelos comandos acima.
