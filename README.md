# Intencine

**Esta branch prepara a execução independente da loja do Umbrel.** Siga [RODAR-FORA-DO-UMBREL.md](RODAR-FORA-DO-UMBREL.md) para copiar contas e bibliotecas e usar o login próprio pelo Tailscale Serve. Use `compose.standalone.yaml`; os arquivos da loja permanecem disponíveis para compatibilidade.

Aplicação pessoal de filmes, séries, animes, livros, jogos, músicas e álbuns para rodar no seu servidor, com interface em português. Compatível com Raspberry Pi 5 (ARM64). Python e SQLite, sem dependências Python externas.

Para a instalação na conta **Hnnrik**, siga [INSTALAR-NO-UMBREL.md](INSTALAR-NO-UMBREL.md). A raiz deste projeto já contém a loja e o workflow manual de publicação, configurados para `Hnnrik/filmik`. Os endereços só estarão disponíveis depois de publicar o repositório e a imagem. As instruções genéricas abaixo também permitem adaptar para outras contas.

**Versão 0.24.0:** avisos dos clubes para sugestões, resultados de votação e novas rodadas, com indicador de não lidas. A escolha de sugestões tem busca ao digitar e cadastro de novas obras com retorno ao formulário. Veja [ATUALIZAR-0.24.0.md](ATUALIZAR-0.24.0.md).

## O que está implementado

- Biblioteca com capas locais, busca, filtros por tipo e status, ordenação por ano, título e nota.
- Fichas com sinopse, categorias, progresso e capa. Nota por estrelas (0 a 5) e resenha são registradas nas sessões.
- Categorias iniciais em `categories.txt`, com criação de opções personalizadas. Categorias usam tags com busca e sugestões, sem diferenciar acentos ou maiúsculas.
- Criação de listas vazias em Minhas listas, tela própria por lista e seleção das obras sem mudar os filtros da biblioteca geral.
- Diário com data, comentário, nota da sessão, episódios, temporada e reassistidas; edição e exclusão de sessões.
- Progresso calculado a partir de episódios únicos por temporada. Reassistidas entram nas estatísticas, mas não aumentam o progresso.
- Estatísticas anuais de sessões, filmes, episódios e tempo registrado, com atividade mensal.
- Busca no TMDB e AniList; download das capas para o servidor ou envio manual de JPG, PNG e WebP (até 5 MB).
- Busca de livros na Open Library, jogos na IGDB e música no MusicBrainz com Cover Art Archive. Livros e música não precisam de chave; IGDB exige Client ID e Client Secret gratuitos da Twitch para uso não comercial.
- Campos e sessões por tipo: autor/ISBN/páginas, plataforma/tempo jogado, artista/álbum/duração/faixas. O diário mantém as estrelas de 0 a 5 e a resenha de cada sessão.
- Exportação e restauração de backup JSON com as capas (até 50 MB na restauração). O token TMDB fica fora da exportação.

Novas obras começam em Quero assistir, Quero ler, Quero jogar ou Quero ouvir, conforme o tipo. O status é escolhido na sessão: cada sessão preserva o seu status e a ficha mostra o da última sessão salva ou editada, independentemente da data de visualização. Excluir uma sessão recalcula o status a partir dos registros restantes. O total de episódios de uma série deve ser o total da obra, somando as temporadas. Informe a duração para que ela entre no cálculo de tempo. A nota exibida nos cartões é a média das sessões avaliadas, em escala de 0 a 5.

O status antes exibido como Concluído agora aparece como Já assistido, mantendo os registros antigos. Listas e categorias novas são gravadas no SQLite; o TXT fornece somente as sugestões iniciais. O backup preserva inclusive listas vazias. Os nomes de tags podem ter até 80 caracteres e não aceitam vírgulas.

## Experimentar neste computador

Requer Python 3.12 ou superior. Na pasta do projeto:

```powershell
python server.py
```

Abra http://127.0.0.1:3080. Na primeira abertura, leia `data/setup-code.txt` e use o código na página para criar seu administrador. O catálogo começa vazio; não há dados fictícios. O servidor local escuta apenas neste computador por padrão. Para encerrar, pressione Ctrl+C. Os dados ficam em `data/`.

## Instalar no Raspberry com Docker

Este caminho permite usar o Intencine antes de publicar uma loja comunitária. Não cria um ícone no Umbrel. A porta 3080 deve estar livre.

1. Copie a pasta do projeto para o Raspberry, por exemplo por SCP/SFTP. Não copie `.env` ou dados de outras instalações inadvertidamente. Habilite o acesso SSH conforme as instruções da sua versão do Umbrel.
2. No terminal do Raspberry, entre na pasta do Intencine.
3. Inicie o aplicativo:

```sh
docker compose up -d --build
```

O Docker construirá a imagem nativamente para ARM64 no Raspberry. Abra `http://IP_DO_UMBREL:3080`, substituindo `IP_DO_UMBREL` pelo endereço do seu equipamento. Obtenha o código inicial com `docker compose exec filmik cat /data/setup-code.txt` e crie o administrador pela página, escolhendo uma senha de pelo menos 10 caracteres. Se houver erro de acesso ao Docker, use o método de administração de containers disponível na sua instalação, como Portainer.

Para acompanhar e parar:

```sh
docker compose logs --tail=100 filmik
docker compose down
```

O volume `filmik-data` guarda o banco e as capas e permanece após `docker compose down`. Não use `down -v` se quiser conservar a biblioteca. Antes de atualizar, exporte um backup na interface. Para atualizar o código e reconstruir a imagem, execute novamente `docker compose up -d --build`.

Use HTTPS para acesso remoto: HTTP não cifra senhas nem sessões. O login agora é por conta individual; a antiga variável FILMIK_PASSWORD não é utilizada. Veja o guia da versão para recuperação de conta e gerenciamento de usuários.

## Instalar como aplicativo no Umbrel, com ícone

A integração segue o [modelo oficial de loja comunitária](https://github.com/getumbrel/umbrel-community-app-store). O gerador já está incluído; a loja só fica instalável depois de publicar a imagem e o repositório. Não há repositório ou imagem publicados automaticamente por este projeto.

1. Escolha dois repositórios GitHub: um para o código e outro para a loja (por exemplo `filmik-apps`).
2. Publique uma imagem Docker com suporte ARM64 no seu registry. Em um computador com Docker Buildx, autentique-se no registry e execute, substituindo `SEU_USUARIO` pelo usuário real em minúsculas:

```sh
docker buildx build --platform linux/arm64,linux/amd64 -t ghcr.io/SEU_USUARIO/filmik:0.24.0 --push .
```

Alternativamente, no próprio Raspberry, `docker build -t ghcr.io/SEU_USUARIO/filmik:0.24.0 .` e `docker push ghcr.io/SEU_USUARIO/filmik:0.24.0` publicam uma imagem ARM64. A imagem deve ficar pública para o Umbrel baixá-la sem credenciais adicionais. Tokens do registry ficam no login Docker, nunca no código ou nos arquivos da loja.

3. Gere a loja, substituindo os exemplos pelos endereços reais:

```sh
python prepare_umbrel.py --repo https://github.com/SEU_USUARIO/filmik-apps --image ghcr.io/SEU_USUARIO/filmik:0.24.0
```

4. Publique **o conteúdo** de `umbrel-store/` na raiz da branch `main` do repositório da loja. Sua estrutura será:

```text
umbrel-app-store.yml
filmik-biblioteca/
  umbrel-app.yml
  docker-compose.yml
  icon.svg
```

5. Na App Store do Umbrel, adicione a URL do repositório como loja comunitária e instale Intencine. Consulte o [suporte de lojas comunitárias](https://umbrel.com/support/apps/adding-a-community-app-store) para os menus da sua versão.
6. Abra o aplicativo pelo ícone. Siga [ATUALIZAR-0.7.0.md](ATUALIZAR-0.7.0.md) para obter o código de configuração e criar seu administrador. Depois, configure as APIs e crie as contas dos amigos em Usuários.

O pacote usa `app_proxy` para integrar a autenticação do Umbrel e monta `${APP_DATA_DIR}/data` em `/data`. Não publica a porta do serviço diretamente. Se necessário, ajuste as permissões da pasta de dados para UID/GID 1000 pelo terminal do servidor. A integração precisa de validação na versão exata do umbrelOS; ela ainda não foi instalada em um Raspberry neste ambiente.

Se já estiver usando a instalação Docker independente, exporte um backup e pare esse container antes de instalar o app Umbrel, para liberar a porta 3080. Restaure o backup dentro do aplicativo instalado. O banco não é compartilhado automaticamente entre as instalações.

## Importação de metadados

O TMDB requer **API Read Access Token**, disponível em https://www.themoviedb.org/settings/api. Salve-o em Configurações. Também pode usar a variável de ambiente `TMDB_TOKEN`, com prioridade sobre o valor salvo. O cadastro manual e as consultas públicas de animes não exigem token. As APIs podem impor limites ou ficar indisponíveis; isso não impede o acesso às obras e capas já salvas.

As resenhas são texto simples. Amigos podem consultar obras de todos os tipos, comentários de sessões e Recomendados por mim. As demais listas permanecem privadas. Comentários marcados com spoiler ficam ocultos conforme o progresso do visitante, até ele escolher revelar. Não há sincronização de contas AniList/Trakt ou streaming de filmes. O Intencine registra o que você assiste.

This product uses the TMDB API but is not endorsed or certified by TMDB. Metadados e imagens pertencem às respectivas fontes e titulares. Revise as regras de atribuição do TMDB antes de distribuir o aplicativo publicamente, incluindo o uso do logotipo aprovado.

## Backup

Em Configurações, use **Exportar backup**. O arquivo contém somente as obras, sessões, resenhas, listas e capas da conta conectada. Contas, senhas e credenciais das APIs ficam fora do JSON. Para salvar todas as contas, pare o aplicativo e faça uma cópia integral da pasta persistente de dados antes de iniciá-lo novamente. Guarde-o fora do Raspberry. A restauração substitui o catálogo atual e mantém uma cópia anterior do SQLite em `antes-restauracao-*.sqlite3`, dentro da pasta de dados. A restauração mantém o token TMDB da instalação atual.

Para bancos grandes, faça uma cópia consistente do SQLite e da pasta `covers` com o serviço parado. Os arquivos SQLite da restauração e imagens antigas permanecem no servidor e não são removidos automaticamente. O aplicativo é para uma biblioteca pessoal com um único proprietário.

## Verificação

```sh
python -m unittest discover -s tests -v
node --check static/app.js
```

Os testes usam um banco temporário e exercitam a API HTTP real, incluindo progresso, reassistidas, edição, exclusão, autenticação, backup e rollback de restauração inválida. Não exigem token nem acesso às APIs externas.

Para os testes de interação em DOM simulado, use Node 24 e execute `npm ci` e `npm test`. Essa dependência é apenas de desenvolvimento e não vai para o Raspberry na imagem Docker.
