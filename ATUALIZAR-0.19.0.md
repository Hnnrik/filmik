# Intencine 0.19.0 — Grafo interativo com fotos

A página **Em comum** agora exibe fotos circulares nos nós dos amigos e no seu nó central. Quem não tem foto usa a inicial do nome. Se uma imagem não carregar, a inicial continua disponível.

## Interações

- Arraste as fotos, os gêneros e os títulos para reorganizar os nós. As linhas acompanham o movimento.
- Os nós se acomodam com uma simulação de forças que aproxima conexões e afasta sobreposições. O seu perfil permanece no centro do desenho.
- Arraste o fundo para navegar pela área do grafo.
- Use a roda do mouse, dois dedos no celular ou os botões **＋** e **−** para ampliar e afastar. O zoom fica limitado entre 45% e 300%.
- Clique em um nó para destacar suas conexões e consultar os títulos relacionados abaixo. Arrastar não abre a seleção por engano.
- Use **Centralizar e reorganizar** para recuperar a visão inicial.
- Use **Pausar movimento** para trabalhar com uma disposição estática. Arraste e zoom continuam disponíveis com a animação pausada.

Os botões abaixo do desenho oferecem os mesmos dados e seleção pelo teclado. Os nós do desenho também aceitam Enter ou espaço. As fotos aparecem igualmente nos botões de amigos.

O movimento começa pausado quando o dispositivo está configurado para reduzir animações. Nesse caso, use **Ativar movimento** somente se desejar. A simulação para ao estabilizar ou atingir seu limite de duração; também interrompe ao sair da página ou quando a próxima atualização detecta o aplicativo em segundo plano. Reorganizar, arrastar ou ativar o movimento permite retomá-la.

Os filtros, limites, agrupamento por gênero e regras de identificação de obras da versão anterior continuam disponíveis. Fotos usam as mesmas rotas autenticadas já existentes: não foi adicionado serviço externo de imagens, biblioteca de grafos ou compartilhamento adicional de dados.

## Atualizar no servidor

Execute um comando por vez:

```sh
cd ~/intencine-independente
git pull --ff-only origin codex/execucao-independente
sudo docker compose -f compose.standalone.yaml up -d --build
```

Se algum comando falhar, resolva antes de continuar. Recarregue a página ou feche e reabra o PWA. Não há migração de dados nesta versão; o endereço e o acesso pelo Tailscale continuam iguais.

## Verificação

Testes de interface verificam fotos, recorte circular, inicial quando a imagem falha, zoom, arraste com atualização das linhas, seleção sem clique acidental, navegação pelo fundo, centralização, gesto com dois dedos e respeito à preferência de movimento reduzido. Os testes existentes de filtros, agrupamento, indicações e PWA também foram executados. A construção e execução no Raspberry são feitas pelos comandos acima.
