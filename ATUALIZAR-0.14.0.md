# Intencine 0.14.0 — Revisão administrativa de novos cadastros

## Como usar

Quando alguém cadastrar uma nova obra, manualmente ou pela busca de API, os administradores passam a vê-la na área **Cadastros**, com um contador de pendências no menu. A ficha informa quem cadastrou, qual obra, o tipo de mídia e quando foi adicionada.

O aviso é interno ao aplicativo e o contador atualiza a cada 30 segundos enquanto a página está visível. Use **Atualizar** para consultar imediatamente. Os cadastros feitos pela própria conta administrativa não entram na fila dessa mesma conta, mas podem aparecer para outros administradores.

Clique em **Revisar cadastro** para abrir a ficha do autor. É possível completar título, ano, gêneros, sinopse, autor/artista/desenvolvedora, editora, ISBN, plataforma, duração, páginas, episódios, faixas, fonte/ID do catálogo e adicionar ou substituir a capa com JPG, PNG ou WebP de até 5 MB.

Ao clicar em **Salvar e concluir revisão**, a alteração é feita **na biblioteca de quem cadastrou**. Não cria uma cópia na biblioteca do administrador. Se a ficha já estiver completa, o mesmo botão permite encerrar a revisão sem alterar os dados.

O filtro padrão mostra os pendentes. Escolha **Todos, incluindo revisados** para consultar as revisões concluídas. São exibidos até 200 cadastros recentes por consulta. A conclusão é compartilhada entre administradores: uma obra revisada deixa de ser pendência para os demais.

## Limites da revisão

A edição administrativa permite apenas os dados de cadastro. Não dá acesso às sessões, comentários, marcações de spoiler, notas, status de consumo ou listas particulares do autor. Esses campos não são enviados no formulário nem podem ser alterados pela API de revisão.

O tipo de mídia fica fixo quando a obra já possui sessões. Se o autor ou outro administrador alterar a ficha depois que você a abriu, o servidor solicita reabri-la antes de salvar, evitando sobrescrever uma alteração mais recente.

As capas são salvas na pasta de dados do autor. O acesso às imagens da área administrativa exige login de administrador. Os controles de amizade e de spoilers continuam sendo usados no perfil dos amigos.

## Quais cadastros geram aviso

O recurso vale para **novas obras adicionadas depois desta atualização**, em todos os sete tipos de mídia. O aviso é gravado na mesma transação do cadastro da obra, evitando perder a pendência por uma falha posterior. Editar uma ficha existente não cria outro aviso.

Cadastros antigos não geram uma fila retroativa. Restaurar um backup não dispara avisos em massa. Se o autor excluir a obra, ela sai da fila. Contas desativadas ficam fora da fila enquanto estiverem desativadas.

## Atualizar no servidor

Na instalação independente, execute um comando por vez:

```sh
cd ~/intencine-independente
git pull --ff-only origin codex/execucao-independente
sudo docker compose -f compose.standalone.yaml up -d --build
```

Se algum comando falhar, resolva a falha antes de continuar. Recarregue o mesmo HTTPS ou feche e reabra o PWA. Entre com sua conta de administrador e abra **Cadastros**.

A atualização cria uma tabela de acompanhamento em cada biblioteca quando ela é inicializada, preservando obras, sessões e contas. A pasta `data/` continua sendo o armazenamento persistente. O backup completo dessa pasta inclui as pendências e o último administrador que concluiu cada revisão; o JSON da biblioteca não inclui a fila administrativa.

## Verificação

Testes HTTP cobrem os sete tipos de mídia, avisos de outros usuários, edição na biblioteca correta, preservação dos registros pessoais, campos proibidos, conflito de edição, capas protegidas e exclusão/restauração sem pendências duplicadas. Testes da interface verificam o contador, o formulário limitado aos metadados, a conclusão e o bloqueio da área para usuários padrão.
