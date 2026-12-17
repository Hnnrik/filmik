# Intencine 0.26.0 — Busca de obra nas sessões

O campo **Obra** ao registrar ou editar uma sessão comum agora permite pesquisar digitando, usando o mesmo seletor dos clubes e sugestões. Busque por título, autor ou gênero, filtre por tipo e selecione com o mouse ou as setas e Enter.

Ao escolher outra obra, o formulário atualiza o status e os campos próprios da mídia, incluindo a continuação de episódios de séries e animes. Data, nota e comentário já preenchidos são mantidos. Se você digitar outra busca, é necessário selecionar uma opção antes de salvar, evitando registrar na obra anterior por engano.

Nas sessões abertas por indicação ou clube, e ao editar uma sessão já vinculada a clube, a obra continua fixa para preservar o vínculo. O cadastro de novas obras continua disponível na Biblioteca; a escolha da obra da sessão busca os títulos já cadastrados.

## Atualizar no servidor

Execute um comando por vez:

```sh
cd ~/intencine-independente
git pull --ff-only origin codex/execucao-independente
sudo docker compose -f compose.standalone.yaml up -d --build
```

Se algum comando falhar, resolva antes de continuar. Recarregue a página ou reabra o PWA. Não há migração de dados ou alteração do acesso pelo Tailscale.

Testes de interface verificam a escolha por busca, atualização de episódios/status, preservação dos campos preenchidos e bloqueio do envio sem uma obra selecionada, além dos fluxos anteriores de sessões, clubes, indicações e PWA. A construção e execução no Raspberry são feitas pelos comandos acima.
