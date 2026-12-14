# APIs gratuitas do Intencine 0.8.0

Somente administradores acessam as configurações das APIs. As credenciais são compartilhadas pelo servidor para permitir buscas a todas as contas; não são enviadas aos usuários padrão. Cada conta salva as obras na sua própria biblioteca.

O aplicativo consulta os catálogos somente quando você pesquisa ou importa uma obra. Sua biblioteca, capas já salvas, listas, resenhas e sessões ficam no Raspberry. Não há download de livros, jogos ou áudio completo, nem sincronização de contas pessoais de escuta ou jogos.

## Livros: Open Library

Não precisa criar chave, conta nem cadastrar cartão. Depois de atualizar, escolha **Adicionar obra > Livro**, digite o título ou ISBN e busque.

Ao selecionar um resultado, o Intencine busca detalhes da obra e procura uma edição entre as primeiras retornadas, priorizando o português e informações mais completas. Preenche autor, ISBN, editora, ano, páginas e capa quando disponíveis. Confira a edição e o número de páginas antes de salvar; o catálogo pode ter campos ausentes ou edições diferentes da sua. É possível editar tudo ou cadastrar manualmente.

O Intencine se identifica com User-Agent e mantém intervalo entre consultas. Não usa a API para baixar o catálogo inteiro.

- Fonte: https://openlibrary.org
- Documentação: https://openlibrary.org/developers/api

## Jogos: IGDB, pela Twitch

A API IGDB é gratuita para uso não comercial. Somente esta integração nova precisa de credenciais.

1. Entre ou crie uma conta Twitch em https://www.twitch.tv.
2. Ative a autenticação em duas etapas da conta.
3. Abra https://dev.twitch.tv/console/apps e escolha **Register Your Application**.
4. Dê um nome ao aplicativo, por exemplo **Intencine Hnnrik**.
5. Se o formulário exigir OAuth Redirect URLs, informe **http://localhost**. O Intencine usa o fluxo de credenciais do aplicativo, que não redireciona seu navegador para login.
6. Selecione uma categoria adequada, como Application Integration, se disponível. O tipo de cliente deve ser **Confidential**, para permitir gerar o segredo.
7. Depois de criar, clique em **Manage**. Copie o **Client ID** e gere um **Client Secret** em **New Secret**.
8. No Intencine, abra **Configurações > Livros, jogos e música > Jogos · IGDB / Twitch**. Cole os dois valores nos campos correspondentes e clique em **Salvar IGDB**.
9. Teste em **Adicionar obra > Jogo**. Digite um título e importe. As descrições podem estar em inglês, conforme a fonte. Edite o campo de plataformas para indicar onde você joga.

Não é necessário copiar um access token: o servidor o obtém e renova automaticamente quando expira. O segredo não deve ser enviado ao chat, colocado no repositório ou compartilhado em capturas de tela. As credenciais ficam no banco da instalação e são excluídas dos backups exportados pela interface. Variáveis `IGDB_CLIENT_ID` e `IGDB_CLIENT_SECRET` no servidor, se definidas, têm prioridade sobre os valores da interface.

Se a busca retornar erro de autenticação, confira o tipo Confidential, Client ID e Client Secret. Gerar um novo segredo pode exigir substituir o anterior no Intencine.

- Guia oficial e condições: https://api-docs.igdb.com/

## Músicas e álbuns: MusicBrainz

Não precisa de chave nem conta para as consultas públicas usadas pelo Intencine. Escolha **Adicionar obra > Música** para uma gravação individual, ou **Álbum** para uma edição completa.

A busca é pelo título. Confira o artista e a edição nos resultados: podem existir versões ao vivo, remasterizações, regravações e lançamentos em vários países. Álbuns usam o identificador de uma edição (release); músicas usam o identificador de uma gravação (recording).

O Intencine preenche artista, data, duração e, para álbuns, quantidade e lista de faixas quando disponíveis. Respeita um intervalo entre consultas e se identifica ao serviço. Se houver bloqueio temporário ou indisponibilidade, aguarde e tente novamente. Cadastro manual continua disponível.

- Documentação: https://musicbrainz.org/doc/MusicBrainz_API
- Condições do uso não comercial: https://musicbrainz.org/doc/MusicBrainz_API/FAQ

## Capas musicais: Cover Art Archive

Não precisa de chave. O Intencine usa a edição do MusicBrainz para buscar a capa no Cover Art Archive, com arquivos servidos pelo Internet Archive. Algumas músicas ou edições não têm capa. Nesses casos, use **Salvar sem capa**, envie uma imagem na ficha ou tente **Buscar capa novamente** posteriormente.

O aplicativo salva uma cópia local quando consegue baixar a capa. Não redistribua arquivos de capas como uma coleção pública independente; direitos das imagens continuam pertencendo aos respectivos titulares.

- Documentação: https://musicbrainz.org/doc/Cover_Art_Archive/API

## Fontes que você já usava

- **Filmes e séries:** mantenha o API Read Access Token do TMDB em Configurações. Obtido em https://www.themoviedb.org/settings/api. Uso pessoal não comercial, sujeito às condições da fonte.
- **Animes:** a consulta pública do AniList continua sem chave.

O Intencine não exige APIs pagas de inteligência artificial e não inclui integração com IMDb comercial, RAWG, Spotify, Google Books ou Last.fm nesta versão.
