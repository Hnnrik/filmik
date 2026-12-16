# Intencine 0.18.0 — Grafo e indicações diretas

## Em comum

A nova página **Em comum** mostra um grafo entre você, seus amigos e as mídias. As relações têm cores e rótulos:

- **Queremos ver em comum:** a obra está em quero assistir nas duas bibliotecas.
- **Já vimos em comum:** as duas pessoas têm a obra concluída ou uma sessão anterior com conclusão. Reassistir não apaga essa relação.
- **O amigo quer ver:** o amigo tem a obra em quero assistir, mesmo sem uma correspondência na sua biblioteca.

Os mesmos critérios se aplicam a livros, jogos, músicas e álbuns. Use os filtros de mídia, amigo, gênero e relação. Por padrão aparecem até 20 relações entre até cinco amigos, agrupadas pelo primeiro gênero da obra. É possível desagrupar e limitar entre 10 e 50 relações e até dez amigos. Uma obra presente em vários amigos compartilha um nó quando o sistema consegue confirmar que é a mesma mídia. O agrupamento separa gêneros por tipo de relação.

Clique nos nós ou nos botões abaixo do desenho para explorar títulos e abrir o perfil do amigo. Os botões também permitem explorar pelo teclado, sem depender das cores. O desenho pode ser rolado no celular.

A correspondência usa o mesmo critério da proteção de spoilers: tipo de mídia e identificador de catálogo; para livros, ISBN quando aplicável; na ausência dos identificadores, título e ano, verificando o criador quando disponível. Identificadores conflitantes não são unidos. Cadastros manuais sem ano podem aparecer separados por falta de confirmação.

Para manter consultas limitadas, são analisadas até 3.000 obras recentes por biblioteca e dez amigos por consulta. Um aviso indica cortes; selecione outro amigo ou refine os filtros para explorar mais. O limite de relações pode esconder parte das conexões de um título. O grafo não revela listas particulares, comentários, notas nem credenciais.

## Indicar para um amigo

Abra uma obra da sua biblioteca e use **Indicar para um amigo**. Escolha o destinatário entre seus amigos aceitos. Isso funciona para todos os tipos de mídia e é separado do coração da lista Recomendados por mim.

Na página **Indicações**, alterne entre **Recebidas** e **Enviadas**. Um indicador mostra quantas estão pendentes, atualizado ao acessar e periodicamente enquanto o aplicativo está aberto. Não são notificações push do celular.

O destinatário pode responder:

- **Quero assistir/ler/jogar/ouvir:** adiciona uma cópia dos metadados à própria biblioteca em quero assistir. Se já houver uma obra correspondente, reutiliza a existente e preserva seu status, suas sessões e listas.
- **Já assisti/li/joguei/ouvi:** prepara a obra e abre o formulário normal de sessão, com nota de zero a cinco estrelas, comentário, progresso e proteção de spoilers. A indicação só fica respondida depois de salvar uma sessão válida. Se fechar o formulário, ela continua pendente; a obra preparada permanece na biblioteca e pode ser reutilizada ao tentar novamente.
- **Não quero assistir/ler/jogar/ouvir:** exige um motivo de até 1.000 caracteres. O motivo aparece para quem enviou e quem recebeu, sem adicionar a obra à biblioteca.

As opções respeitam o vocabulário de cada mídia. A lista de indicações tem páginas de 30 itens. Enviar novamente a mesma obra enquanto a indicação está pendente retorna a indicação existente. Há limite de frequência para envios.

## Privacidade e dados

Somente os dois participantes, com amizade ativa, acessam a indicação e a resposta. Administradores não ganham acesso especial. Desfazer a amizade ou desativar uma conta bloqueia novas consultas e respostas. Obras já aceitas continuam na biblioteca de quem recebeu.

A indicação guarda uma cópia dos metadados no momento do envio. A aceitação pode copiar a capa local, se ela ainda estiver disponível. Não copia listas, notas, resenhas ou sessões do remetente. Identificadores de catálogo são preservados na obra aceita para o reconhecimento entre bibliotecas.

As indicações ficam no banco global de contas; o backup completo de `data/` as inclui. O JSON pessoal da biblioteca não inclui essas conversas. Restaurar uma biblioteca não restaura o histórico global de indicações; obras sem identidade confiável podem precisar de conferência manual para evitar duplicatas.

## Atualizar no servidor

Execute um comando por vez:

```sh
cd ~/intencine-independente
git pull --ff-only origin codex/execucao-independente
sudo docker compose -f compose.standalone.yaml up -d --build
```

Se houver erro, resolva antes do próximo comando. Depois recarregue a página ou reabra o PWA. A atualização cria as tabelas de indicações, preservando os dados existentes. O endereço HTTPS e a configuração do Tailscale permanecem iguais.

## Verificação

Testes de servidor cobrem identificação de obras, filtros, limites, privacidade, amizade obrigatória, todos os tipos de mídia, aceitação, recusa, paginação, preservação de bibliotecas e confirmação por sessão. Testes de interface cobrem exploração do grafo, filtros, seleção do destinatário, envio do motivo e abertura/salvamento da sessão. A construção e a execução no Raspberry precisam ser realizadas com os comandos acima.
