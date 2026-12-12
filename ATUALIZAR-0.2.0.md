# Atualizar o Filmik para 0.2.0

## Novidades

- 44 categorias iniciais em `categories.txt`: ação, aventura, mistério, ficção científica e outras. Categorias personalizadas são salvas no SQLite.
- Categorias e listas com sugestões ao digitar, seleção em tags e botão `+ Criar nome` para opções novas. A busca ignora acentos e maiúsculas; tags podem ser removidas com ×.
- Listas criadas diretamente em Minhas listas, mesmo sem obras.
- Cada lista abre em uma subtela de Minhas listas, com busca própria, botão Adicionar obras e opção Cadastrar nova obra. O cadastro feito dentro da lista já vem com essa lista selecionada.
- O seletor de obras mantém as marcações quando você muda a busca. Desmarcar uma obra remove somente sua associação à lista.
- Biblioteca geral com filtro por categoria, combinado com os filtros existentes.
- O texto Concluído passa a ser Já assistido. Os registros antigos continuam com o mesmo significado e histórico.
- Backup inclui listas vazias e categorias personalizadas. Backups anteriores continuam sendo aceitos.

## Publicar a atualização

1. No Filmik atual, abra Configurações e exporte um backup antes de atualizar.
2. Extraia o ZIP desta versão. Substitua os arquivos do repositório `Hnnrik/filmik` pelo conteúdo da pasta Filmik extraída. Não envie o ZIP em si ou a pasta Filmik como uma subpasta.
3. Inclua os arquivos novos `categories.txt`, `package.json`, `package-lock.json` e os testes. Substitua também `.github/workflows/publish.yml`, `Dockerfile`, `server.py`, `prepare_umbrel.py`, `static/app.js`, `static/style.css` e os manifestos de `filmik-biblioteca`.
4. Faça commit/push para a branch main. Se usar o navegador e não conseguir enviar o workflow oculto, edite `.github/workflows/publish.yml` no GitHub e cole o conteúdo atualizado do arquivo do pacote.
5. Execute Actions > Publicar Filmik > Run workflow. Aguarde ficar verde: os testes Python e da interface precisam passar antes da imagem ser publicada. A imagem agora será `ghcr.io/hnnrik/filmik:0.2.0`, além de `latest`.
6. No Umbrel, espere a loja reconhecer a versão 0.2.0 e use Atualizar no Filmik. A loja pode levar algum tempo para atualizar. Não desinstale o aplicativo para atualizar.
7. Abra o aplicativo e confira a versão 0.2.0 em Configurações. Se uma aba antiga continuar aberta, recarregue-a.

A pasta persistente `/data` e o identificador `filmik-biblioteca` são os mesmos. A inicialização cria a tabela de categorias/listas e reconhece as listas que já existiam nas fichas. Não apaga o banco, capas, notas, resenhas, sessões ou o token TMDB. A permissão corrigida na sua instalação permanece na mesma pasta; não é necessário repetir o comando de ajuste.

## Testar antes de publicar

Python 3.12+ para a API e Node 24 com npm para os testes da interface (dependência apenas de desenvolvimento, fora da imagem Docker):

```sh
python -m unittest discover -s tests -v
npm ci --no-audit --no-fund
npm test
```

Os testes de interface usam DOM simulado, cobrindo digitação, seleção, teclado, criação de listas, navegação, filtros e salvamento. Eles não substituem uma conferência visual no navegador ou a validação real da imagem no Raspberry.
