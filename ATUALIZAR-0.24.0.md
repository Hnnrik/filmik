# Intencine 0.24.0 — Avisos dos clubes e busca nas sugestões

## Avisos dentro do Intencine

A página **Clubes** agora tem **Avisos dos clubes**. Os demais membros ativos recebem avisos quando:

- Alguém envia uma nova sugestão de obra.
- A votação termina e a vencedora é escolhida.
- Uma nova rodada começa, por votação ou pela escolha direta permitida no clube.

Quem executou a ação recebe a confirmação habitual na tela, sem receber um aviso sobre a própria ação. Pessoas ainda convidadas não recebem esses eventos. Repetir uma sugestão já existente ou reenviar uma operação não duplica os avisos do mesmo evento.

O indicador do menu **Clubes** soma convites pendentes e avisos não lidos. Ele é consultado ao entrar e periodicamente enquanto o aplicativo está aberto. Os avisos ficam gravados no servidor para serem consultados depois. Conforme escolhido, são notificações dentro do Intencine; esta versão não usa notificações push do celular.

Use **Atualizar avisos** para consultar novidades sem sair da página. Clique em um aviso para marcá-lo como lido e abrir o clube ou a rodada correspondente. Use **Marcar todos como lidos** para limpar os avisos atuais e anteriores; novos eventos que chegarem depois não são marcados por essa ação. O histórico tem páginas de 30 avisos, acessíveis por **Avisos anteriores**.

Somente o destinatário, ainda membro do clube, consulta ou marca seus próprios avisos. Sair ou ser removido bloqueia novas consultas e os remove da contagem atual. O conteúdo inclui apenas a identificação do clube, da ação e da obra, sem opiniões ou notas das sessões. As regras de liberação das sessões continuam iguais.

## Pesquisar uma obra para sugerir

Em **Sugerir obra**, digite parte do título, do autor ou do gênero. A lista filtra sua própria biblioteca enquanto você digita, sem precisar abrir uma lista longa. Também é possível filtrar pelo tipo de mídia.

Clique em uma opção para selecionar. Pelo teclado, use as setas e Enter; Escape fecha as opções. Até 20 resultados são mostrados por vez: continue digitando para refinar. A pesquisa local não consome consultas dos catálogos externos a cada letra digitada.

Se a obra ainda não estiver na biblioteca, use **Adicionar nova obra**. A busca normal nos catálogos é aberta com o texto digitado. Você pode importar de uma API já configurada ou cadastrar manualmente. Depois de salvar, a tela volta à sugestão com a nova obra selecionada e o motivo que você já digitou preservado. O cadastro fica na sua biblioteca; enviar a sugestão continua sendo uma confirmação separada.

O cadastro manual já começa com o título digitado e o tipo escolhido. Cancelar o cadastro ou usar **Voltar à sugestão** permite retornar sem enviar uma sugestão incompleta. As permissões de API, limites da votação e proteção das bibliotecas particulares continuam iguais.

## Dados e atualização

Os avisos ficam no banco global de contas e entram no backup completo de `data/`, junto aos clubes e às votações. Não entram no JSON pessoal exportado da biblioteca. Nenhum serviço externo ou nova chave de API foi adicionado para os avisos.

Execute um comando por vez:

```sh
cd ~/intencine-independente
git pull --ff-only origin codex/execucao-independente
sudo docker compose -f compose.standalone.yaml up -d --build
```

Se algum comando falhar, resolva antes de continuar. Recarregue a página ou reabra o PWA. A atualização cria a tabela de avisos e preserva os dados existentes. O endereço HTTPS e o Tailscale continuam iguais.

## Verificação

Testes de servidor cobrem destinatários, avisos de sugestões/resultados/rodadas, ausência de duplicação, leitura privada, paginação, saída do clube e preservação de eventos novos ao marcar anteriores como lidos. Testes de interface cobrem indicador de não lidas, leitura e navegação, filtro ao digitar, seleção por teclado, cadastro manual e importação por catálogo retornando à sugestão. A construção e execução no Raspberry são feitas pelos comandos acima.
