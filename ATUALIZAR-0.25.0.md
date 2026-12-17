# Intencine 0.25.0 — Busca na obra da rodada

O campo **Obra da rodada** em **Criar clube** agora usa a mesma busca ao digitar das sugestões. Pesquise por título, autor ou gênero, filtre pelo tipo de mídia e selecione com o mouse ou com as setas e Enter.

Se não encontrar a obra, use **Adicionar nova obra** para pesquisar nos catálogos ou cadastrar manualmente. Ao salvar ou cancelar, você volta à criação do clube sem perder nome, descrição ou data já preenchidos. A obra salva volta selecionada; criar o clube continua exigindo a confirmação do formulário.

A mesma busca está disponível na escolha direta de **Nova rodada**. As regras de votação continuam valendo: sugestões abertas impedem ignorar a votação. O campo de sugestões também usa o mesmo seletor e mantém suas funcionalidades anteriores.

## Atualizar no servidor

Execute um comando por vez:

```sh
cd ~/intencine-independente
git pull --ff-only origin codex/execucao-independente
sudo docker compose -f compose.standalone.yaml up -d --build
```

Se algum comando falhar, resolva antes de continuar. Depois recarregue a página ou reabra o PWA. Não há migração de dados nem alteração do acesso pelo Tailscale.

Testes de interface e PWA verificam a seleção na criação, o cadastro de uma nova obra com preservação do formulário e os fluxos existentes de sugestões e clubes. A construção e execução no Raspberry são feitas pelos comandos acima.
