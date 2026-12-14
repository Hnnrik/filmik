# Intencine 0.8.0

Filmik agora se chama **Intencine**. O nome aparece no login, na biblioteca, na aba do navegador, nas configurações, na loja e no aplicativo do Umbrel. O ícone mantém a cor verde e passa a usar a letra I. Novos backups exportados recebem o prefixo `intencine-backup`; backups antigos continuam compatíveis.

O coração de **Recomendados por mim** agora está disponível nos sete tipos: filmes, séries, animes, livros, jogos, músicas e álbuns. Funciona nos cartões e nas fichas, para adicionar ou remover da mesma lista pessoal. As recomendações continuam pertencendo à biblioteca de cada usuário.

**Músicas e álbuns** aparecem identificados como **Beta** nas abas e nos seletores de tipo, incluindo a busca e o cadastro manual. A marca é informativa: mantém as obras, listas, sessões e avaliações existentes.

## Atualizar no Umbrel

Execute **Actions → Publicar Intencine → Run workflow**, selecionando `main`. Aguarde a publicação de `ghcr.io/hnnrik/filmik:0.8.0` e atualize o aplicativo existente pelo Umbrel, sem desinstalar. Recarregue a aba para ver o nome e os novos atalhos.

Os identificadores técnicos permanecem `filmik-biblioteca`, o registro `ghcr.io/hnnrik/filmik`, a porta 3080 e os mesmos volumes, cookies e bancos. Isso permite atualizar a instalação atual e preservar contas, senhas, capas, listas, sessões e credenciais das APIs. O endereço de acesso não muda. Não é necessário criar outra loja ou migrar o banco.

Se precisar copiar o código localmente, use o conteúdo da pasta `Intencine` do ZIP sobre o clone existente `Filmik-Hnnrik-Umbrel/Filmik`, preservando `.git` e dados locais. O nome da pasta do clone não precisa mudar.

Instalações anteriores à 0.7.0 devem seguir também [ATUALIZAR-0.7.0.md](ATUALIZAR-0.7.0.md) para configurar o primeiro administrador.
