# Filmik 0.3.0

## Capas

A seleção de uma obra importada agora mostra uma prévia da capa. Ao salvar, o servidor baixa e armazena a imagem junto da obra. Se a busca inicial não trouxer a URL, o servidor tenta obter a capa pela referência TMDB ou AniList. O download identifica o aplicativo e solicita JPG, PNG ou WebP; redirecionamentos são aceitos somente entre hosts HTTPS dos catálogos autorizados.

Para obras já cadastradas sem capa, abra a ficha e clique em **Buscar capa novamente**. Não precisa excluir nem cadastrar a obra de novo. Esse botão aparece em obras que possuem uma referência de catálogo. Em cadastros manuais, envie uma imagem em Editar ficha.

Se o catálogo não tiver imagem ou a conexão ao serviço falhar, o aplicativo mostra o erro. Você pode tentar novamente, enviar uma imagem ou marcar Salvar sem capa. A prévia usa a imagem remota; depois de salvar, a biblioteca usa a cópia local.

O download de uma capa real pública do TMDB foi validado neste computador. A rede do seu Raspberry e seu token precisam ser conferidos na instalação real se a falha persistir.

## Cadastro e sessões

- O cadastro da obra contém título, tipo, ano, status, categorias, informações de episódios/duração, sinopse e capa. Não pede nota, resenha ou listas.
- Avaliações e resenhas novas ficam somente na sessão, acessível por Registrar sessão na ficha ou no diário.
- A avaliação usa cinco estrelas clicáveis, de 0 a 5. Zero é uma avaliação válida; Sem avaliação é uma opção separada. É possível usar o teclado nas estrelas.
- Notas antigas das sessões são exibidas proporcionalmente: 8/10 passa a 4/5, sem alteração dos valores originais no banco.
- As notas e resenhas que antes estavam diretamente nas fichas são preservadas em uma seção de consulta chamada Avaliação anterior. Elas não entram nas médias das sessões e não são transformadas em sessões fictícias.
- Os cartões mostram a média das sessões avaliadas da obra. A média geral da biblioteca também usa as sessões, na escala de 0 a 5.
- Listas são criadas e gerenciadas em Minhas listas. O cadastro iniciado dentro de uma lista mantém a associação a essa lista, sem pedir uma seleção adicional. Editar uma ficha mantém suas associações existentes.

## Atualizar sem perder dados

1. Exporte um backup em Configurações no Filmik atual.
2. Extraia `Filmik-0.3.0-Hnnrik-Umbrel.zip` e envie o conteúdo da pasta Filmik ao repositório Hnnrik/filmik, substituindo os arquivos existentes. Inclua a pasta oculta `.github`, `categories.txt`, `package.json` e `package-lock.json`.
3. Faça commit/push na main e execute Actions > Publicar Filmik > Run workflow.
4. Espere a execução ficar verde e a imagem `ghcr.io/hnnrik/filmik:0.3.0` ser publicada. Depois use Atualizar no Filmik pelo Umbrel quando a loja reconhecer a versão.
5. Recarregue as abas antigas do aplicativo e confira a versão em Configurações. Abra uma ficha sem capa e use Buscar capa novamente.

O banco e as capas permanecem na mesma pasta persistente. Não desinstale o app para atualizar. A correção de permissão já aplicada na pasta de dados é mantida.

Os backups novos declaram a escala das notas. Esta versão aceita os backups antigos de 0 a 10 e os novos de 0 a 5. Evite restaurar um backup novo em uma versão anterior do Filmik, que não conhece essa declaração de escala.

## Verificação

Os testes cobrem a API HTTP, redirecionamentos das imagens, salvamento e recuperação de capas, escala das notas, compatibilidade de backups e interações em DOM simulado. O Docker e a interface visual ainda precisam de validação real no Raspberry após a publicação.
