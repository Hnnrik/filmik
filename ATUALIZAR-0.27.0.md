# Intencine 0.27.0 — Visual âmbar

A interface recebeu uma revisão de cores, espaçamentos e alinhamentos. O destaque principal agora é laranja âmbar, acompanhado de fundos escuros quentes, bordas em tons de bronze e texto claro.

## Organização

- Conteúdo com largura máxima e centralização dentro da área principal.
- Títulos e estatísticas centralizados, com espaçamento mais uniforme.
- Cards de mídia com moldura, cantos arredondados, sombra discreta e títulos em até duas linhas.
- Grades centralizadas quando há poucos cards, sem esticar uma única obra pela largura inteira.
- Cards de listas e clubes mais equilibrados; feed e painéis de configuração centralizados.
- Formulários e resenhas mantêm leitura alinhada à esquerda. Títulos dos modais, avaliações por estrelas e botões de ação receberam centralização.
- Cabeçalho, filtros e navegação ajustados para telas menores. No celular, as coleções usam duas colunas, e menus de navegação podem ser deslizados horizontalmente.

O grafo mantém cores distintas para os tipos de relação, com o âmbar nos controles e no destaque dos perfis. O fundo de abertura do PWA acompanha a nova paleta.

## Acessibilidade e verificação

Foram preservados os indicadores de foco pelo teclado e o suporte à preferência de movimento reduzido. Botões de favorito e de avaliação mantêm áreas de interação maiores. Textos longos e controles recebem tratamento para caber em telas menores.

Os pares principais de texto/fundo foram medidos acima de 4,5:1 de contraste, incluindo texto normal, texto secundário, botões primários, placeholders e tags.

As prévias da biblioteca, do clube e do formulário de sessão foram conferidas no navegador em larguras de 390 px e 1440 px, com dados fictícios. Não houve rolagem horizontal da página nesses cenários; menus e listas com rolagem própria continuam disponíveis. Os 94 testes existentes de interface e PWA também passaram.

## Atualizar no servidor

Execute um comando por vez:

```sh
cd ~/intencine-independente
git pull --ff-only origin codex/execucao-independente
sudo docker compose -f compose.standalone.yaml up -d --build
```

Se algum comando falhar, resolva antes de continuar. Depois recarregue a página ou feche e reabra o PWA. Esta revisão não exige migração dos dados. O endereço HTTPS e o acesso pelo Tailscale continuam iguais. A construção e execução no Raspberry são feitas pelos comandos acima.
