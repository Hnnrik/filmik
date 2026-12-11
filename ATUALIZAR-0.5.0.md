# Filmik 0.5.0

## Novidades

- Biblioteca com filmes, séries, animes, livros, jogos, músicas e álbuns.
- Livros importados pela Open Library; jogos pela IGDB; músicas e álbuns pelo MusicBrainz, com capas do Cover Art Archive. As fontes são gratuitas para o uso pessoal previsto, respeitando suas condições.
- Livros com autor, editora, edição, ISBN e total de páginas; jogos com desenvolvedora, distribuidora e plataformas; músicas com artista, álbum de origem e duração; álbuns com edição, gravadora, duração e faixas quando disponíveis.
- Sessões de leitura com páginas inicial e final; sessões de jogos com tempo em minutos; sessões de álbuns com faixas inicial e final e botão Registrar álbum completo. Toda sessão pode informar tempo, nota de 0 a 5 estrelas e resenha.
- Progresso por páginas, faixas ou episódios únicos, sem contar repetições duas vezes. Jogos mostram horas registradas. As estatísticas anuais incluem os novos tipos; tempo explícito da sessão tem prioridade sobre a duração conhecida da obra.
- Status com nomes adequados: Quero ler/Lendo/Já lido, Quero jogar/Jogando/Zerado, Quero ouvir/Ouvindo/Já ouvido. O histórico e a regra de último status salvo são mantidos.
- Listas mistas continuam disponíveis, incluindo criação, remoção de obras e exclusão da lista sem apagar a biblioteca.

Não inclui reprodução de áudio, download de jogos ou e-books, integração de streaming ou compartilhamento multiusuário.

## Atualizar

1. Exporte um backup no Filmik atual.
2. Extraia `Filmik-0.5.0-Hnnrik-Umbrel.zip`. Envie o conteúdo da pasta Filmik ao repositório Hnnrik/filmik, substituindo os arquivos existentes. Inclua o **novo arquivo catalogs.py**, `Dockerfile`, `categories.txt`, `server.py`, a pasta `static`, os testes, os arquivos npm e a pasta oculta `.github`.
3. Faça commit/push para main e execute **Actions > Publicar Filmik > Run workflow**.
4. Aguarde a execução ficar verde e a imagem `ghcr.io/hnnrik/filmik:0.5.0` ser publicada.
5. Quando o Umbrel reconhecer a versão, escolha Atualizar no aplicativo. Não desinstale. A base e as capas continuam na mesma pasta persistente; novas colunas são criadas automaticamente.
6. Recarregue as abas antigas do aplicativo. Confira a versão em Configurações e configure a IGDB seguindo [CONFIGURAR-APIS.md](CONFIGURAR-APIS.md). Livros e música já funcionam sem credenciais novas.

## Compatibilidade e limites

Sessões, notas, resenhas, listas e metadados existentes são mantidos. Backups das versões anteriores continuam aceitos. Não restaure o backup novo em uma versão antiga que desconheça livros, jogos e música. Credenciais das APIs não vão para o backup exportado; configure-as novamente ao restaurar em outra instalação.

Uma obra com sessões não pode mudar de tipo, para evitar interpretar episódios como páginas ou faixas. Crie outra ficha se precisar de outro tipo. Trocar a obra de uma sessão continua possível.

Algumas fontes têm dados incompletos, edições diferentes ou falta de capa. Confira os dados importados e edite quando necessário. Páginas e faixas são opcionais nas sessões; se não preencher o intervalo, a nota e resenha são salvas, mas não aumentam o progresso. Registrar álbum completo usa o total de faixas e duração conhecidos, que você pode corrigir.

## Validação

Testes da API e dos adaptadores com respostas simuladas, regressão de migração/backup e testes da interface em DOM simulado. Consultas reais à Open Library e MusicBrainz e downloads de capas de livro e álbum foram exercitados neste computador. A busca real da IGDB depende de credenciais da sua conta e ainda precisa ser validada. A imagem Docker e o uso visual no Raspberry também precisam de validação após a publicação.
