# Filmik 0.7.1 — Continuação de episódios

Ao registrar uma nova sessão de série ou anime, a temporada é preenchida com a última registrada, e o episódio inicial com o seguinte ao último episódio dessa temporada. Você informa somente **Assisti até o episódio**. Por exemplo: último episódio 5, nova sessão até o 10 → intervalo 6 a 10; sem histórico → 1 a 10.

Trocar a obra ou a temporada recalcula o início. Reassistidas não mudam o ponto de continuação; marcar a sessão como reassistida começa no episódio 1. O início continua editável para exceções. Abrir uma sessão existente para edição mantém o intervalo que foi salvo.

Os dados existentes, contas, listas, status, resenhas e estrelas são preservados. Não há migração do banco nesta correção.

Para atualizar no Umbrel, publique o código e execute **Actions → Publicar Filmik → Run workflow**, selecionando a branch que recebeu esta versão. Aguarde a imagem `ghcr.io/hnnrik/filmik:0.7.1` e atualize o aplicativo pela loja, sem desinstalar. Depois recarregue a aba.

Se ainda estiver em uma versão anterior à 0.7.0, leia também [ATUALIZAR-0.7.0.md](ATUALIZAR-0.7.0.md) para criar o administrador que receberá seu catálogo atual.
