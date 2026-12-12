# Filmik 0.4.0

## Listas

Abra Minhas listas e escolha uma lista. Cada obra agora tem um botão **Remover da lista**. O botão remove somente essa associação: mantém a obra, capas, notas, sessões e associações com outras listas. A lista continua existindo mesmo quando fica vazia.

Na mesma tela, **Excluir lista** pede confirmação e exclui a lista inteira e suas associações. As obras continuam na biblioteca e em suas outras listas. A lista excluída não reaparece depois de reiniciar o app.

## Status nas sessões

Uma obra nova, manual ou importada, sempre começa em **Quero assistir**. O cadastro e a edição de metadados não mostram o seletor de status.

Para mudar o status, use **Registrar sessão**. O formulário mostra o campo **Status nesta sessão**, inicialmente com o status atual da obra. Ao salvar:

- A sessão guarda o status escolhido, junto com data, nota por estrelas e resenha.
- O histórico da sessão exibe esse status; novas sessões não alteram os status das anteriores.
- A ficha e os filtros usam o status da sessão salva ou editada por último, mesmo quando a data de visualização é retroativa. Exemplo: cadastrar hoje uma sessão de janeiro como Pausado torna esse o status atual.
- Editar uma sessão torna a sessão editada a última salva para o status atual.
- Excluir a última sessão com status recupera o status da sessão anterior. Sem sessões com status, a ficha volta a Quero assistir nas obras novas, ou ao status preservado antes da atualização nas obras antigas.
- Se mover uma sessão para outra obra, os status das duas obras são recalculados.

Sessões antigas não guardavam um status histórico. Elas aparecem com **Status não registrado**, em vez de inventar uma informação. O status atual que já existia na ficha é preservado na atualização. Você pode editar uma sessão antiga para registrar o status correto.

Os backups incluem o status de cada sessão e a ordem em que foram salvas. Esta versão continua aceitando backups das versões anteriores. Não restaure um backup desta versão em uma versão anterior para evitar perder os campos novos.

## Atualizar

1. Exporte um backup no Filmik atual, em Configurações.
2. Extraia `Filmik-0.4.0-Hnnrik-Umbrel.zip`. Envie o conteúdo da pasta Filmik ao repositório Hnnrik/filmik, substituindo os arquivos existentes, inclusive `.github/workflows/publish.yml` e os arquivos de `filmik-biblioteca`.
3. Faça commit/push na branch main e execute Actions > Publicar Filmik > Run workflow.
4. Aguarde a execução ficar verde e a publicação da imagem `ghcr.io/hnnrik/filmik:0.4.0`.
5. Quando a loja do Umbrel reconhecer a versão, use Atualizar no Filmik. Não desinstale o aplicativo. A base é atualizada automaticamente na mesma pasta persistente.
6. Recarregue as abas antigas do navegador. Confira a versão 0.4.0 em Configurações.

Os testes cobrem API HTTP, migração do banco antigo, preservação das listas e obras, históricos, edição/exclusão de sessões e interações da interface em DOM simulado. A imagem Docker e a interface visual precisam ser validadas no Raspberry depois da publicação.
