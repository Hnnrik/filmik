# Intencine 0.13.0 — Todas as mídias e comentários com spoiler

## Perfil dos amigos

O perfil agora mostra **filmes, séries, animes, livros, jogos, músicas e álbuns**, com os comentários das sessões de cada obra. Use o seletor de tipo e a busca para filtrar. Séries/animes mostram temporada e episódios; livros/álbuns mostram intervalos de páginas/faixas quando registrados.

As amizades existentes passam a permitir a consulta de todas essas mídias. O acesso continua somente para leitura, com aprovação da amizade verificada no servidor. **Recomendados por mim continua sendo a única lista visível**. As demais listas, seus nomes e as associações das obras a elas não são enviadas ao visitante.

## Marcar spoiler

No formulário de registro ou edição da sessão, marque **Este comentário contém spoiler**. O diário da sua conta mostra um aviso junto ao comentário. Você continua vendo seus próprios textos normalmente.

Sessões antigas começam sem essa marcação. Edite os comentários antigos que contêm spoilers para protegê-los. A marcação é preservada em backups novos e ao restaurá-los; backups antigos sem esse campo continuam compatíveis e são tratados como sem marcação.

## Como o visitante vê

Comentários sem marcação aparecem normalmente. Quando marcados com spoiler:

- **Filmes, livros, jogos, músicas e álbuns:** aparecem automaticamente se o visitante já registrou a mesma obra como concluída, inclusive em uma sessão anterior. Os rótulos são Já assistido, Já lido, Zerado ou Já ouvido, conforme o tipo. Uma sessão parcial não basta.
- **Séries e animes:** o visitante precisa ter chegado ao episódio final da sessão comentada, na mesma temporada, ou a uma temporada posterior. Exemplo: comentário da T1 até o episódio 10 fica oculto para quem está na T1E5; libera na T1E10. A marca de conclusão sozinha não libera episódios posteriores ao progresso registrado.

Se ainda não tiver esse progresso, o perfil mostra um aviso e o botão **Ver comentário com spoiler**. O texto não é incluído no carregamento inicial da API nem fica apenas borrado na tela: só é consultado após a escolha de revelar. Depois é possível **Ocultar comentário** novamente. A escolha não altera seu progresso e não é salva como preferência permanente.

A verificação de amizade também acontece ao revelar: remover a amizade bloqueia novas consultas. O PWA continua sem criar cache offline das respostas.

## Reconhecimento entre bibliotecas

Os IDs locais das obras nunca são usados para deduzir que duas pessoas viram a mesma mídia. A comparação usa tipo e identificador da mesma fonte de catálogo, como TMDB, AniList, Open Library, IGDB ou MusicBrainz. Para livros, ISBN pode identificar registros manuais. Sem identificadores de catálogo, são necessários título e ano iguais, e os autores/criadores não podem divergir quando ambos estiverem preenchidos.

Se os registros tiverem nomes/anos diferentes, forem edições distintas ou não houver informação suficiente para confirmar a correspondência, o spoiler permanece oculto. O visitante ainda pode escolher revelá-lo. Não há consultas externas adicionais às APIs para verificar progresso.

## Atualizar no Raspberry

Na instalação independente, execute um comando por vez:

```sh
cd ~/intencine-independente
git pull --ff-only origin codex/execucao-independente
sudo docker compose -f compose.standalone.yaml up -d --build
```

Se algum comando falhar, resolva a falha antes de continuar. Recarregue o mesmo endereço HTTPS ou feche e reabra o PWA.

A atualização adiciona automaticamente uma coluna de marcação de spoiler às sessões, mantendo os registros existentes. Bibliotecas de amigos ainda não abertas desde a atualização continuam legíveis; a coluna será adicionada quando a própria conta acessar. Seus códigos, amizades, listas, notas e comentários são preservados. Não é necessário repetir a migração ou configurar o Tailscale novamente.

## Verificação

Os testes cobrem todas as mídias, notas/comentários por conta, marcação/edição, backups antigos e novos, proteção do texto na API, revelação explícita, revogação de amizade, progresso por temporada/episódio, conclusão histórica, colisões de IDs locais e falta de identificação confiável. A interface é testada com filtros por tipo, revelação/ocultação, falha de autorização e texto HTML escapado.
