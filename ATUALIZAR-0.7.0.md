# Filmik 0.7.0 — Contas e bibliotecas individuais

O coração de Recomendados por mim agora aparece nos cartões e fichas de filmes, livros, jogos, músicas e álbuns. Cada conta tem suas próprias obras, capas, listas, sessões, status, resenhas e estrelas de 0 a 5.

## Perfis

- **Usuário padrão:** gerencia a própria biblioteca, usa as buscas das APIs, recomenda obras, exporta/restaura seu backup e altera sua senha.
- **Administrador:** tem os mesmos recursos na própria biblioteca e também configura as APIs e gerencia contas em Usuários. Pode criar usuários, mudar o perfil, desativar/reativar e redefinir senhas.

Não há cadastro público. As credenciais das APIs são compartilhadas pelo servidor para as buscas, mas somente administradores podem configurá-las. O painel administrativo não mostra bibliotecas de outras contas. Quem administra o servidor e seus arquivos continua tendo acesso técnico aos dados; eles não são criptografados individualmente.

## Atualizar sua instalação no Umbrel

1. Exporte seu backup no Filmik atual. Preserve também uma cópia da pasta persistente de dados com o aplicativo parado.
2. Extraia `Filmik-0.7.0-Hnnrik-Umbrel.zip`. Copie o conteúdo da pasta Filmik sobre os arquivos do clone correto: na sua estrutura anterior, `Filmik-Hnnrik-Umbrel/Filmik`. Inclua `.github` e `filmik-biblioteca`. Preserve `.git` e não envie `.env` nem dados pessoais.
3. Faça commit e push na branch usada pela loja. Execute **Actions > Publicar Filmik > Run workflow** no GitHub. O workflow é manual: apenas dar push não publica a imagem.
4. Aguarde a publicação de `ghcr.io/hnnrik/filmik:0.7.0`. Quando a loja reconhecer a versão, atualize o aplicativo pelo Umbrel, sem desinstalar.
5. Abra o Filmik. Ele exibirá **Criar administrador**. No terminal do Umbrel, execute:

```sh
sudo docker exec filmik-biblioteca_server_1 cat /data/setup-code.txt
```

6. Cole o código na página e escolha seu usuário, nome e senha de 10 a 128 caracteres. Não há senha padrão. O código só pode ser usado uma vez e deixa de valer depois da criação.
7. **O primeiro administrador recebe todo o catálogo existente**, incluindo listas, sessões, capas e configurações das APIs. Crie as outras contas em **Usuários**; elas começam com bibliotecas vazias e sua própria lista Recomendados por mim.

Não compartilhe o código inicial: ele permite criar a conta que recebe seu catálogo. Se o terminal disser que o arquivo não existe e o administrador já foi criado, isso é esperado; use o login normal.

O login do Filmik é independente do login do Umbrel. A proteção do proxy do Umbrel foi preservada; criar uma conta Filmik não libera automaticamente o acesso de um amigo através desse proxy ou da sua rede. Não forneça sua conta administrativa do Umbrel aos amigos.

## Sessões e senhas

As senhas são armazenadas com PBKDF2-SHA256, sal individual e 600 mil iterações. As sessões duram até sete dias e usam cookie HttpOnly/SameSite. Sair invalida a sessão atual; trocar ou redefinir senha, mudar perfil e desativar uma conta revoga as sessões anteriores dessa conta. Há limitação de tentativas de login. O último administrador ativo não pode ser desativado ou rebaixado.

Para acesso remoto, use HTTPS. HTTP não cifra senhas nem cookies. Atrás de um proxy que informa `X-Forwarded-Proto: https`, o cookie recebe Secure. Também é possível definir `FILMIK_SECURE_COOKIE=1` quando o acesso for exclusivamente HTTPS; esse modo não permite login por HTTP. A antiga variável `FILMIK_PASSWORD` não controla mais o acesso.

Se esquecer a senha, no terminal confiável do servidor:

```sh
sudo docker exec -it filmik-biblioteca_server_1 python manage_accounts.py reset-password SEU_USUARIO
```

O comando pede a nova senha duas vezes, reativa a conta e encerra suas sessões. Ele não muda o perfil nem imprime a senha. Usuários padrão também podem pedir a redefinição ao administrador.

## Backup

O JSON exportado contém somente a biblioteca da conta conectada. Restaurar substitui somente a biblioteca dessa conta. Contas, hashes de senha e credenciais das APIs não entram nesse JSON.

Para um backup completo do servidor, pare o aplicativo e copie toda a pasta persistente de dados, depois inicie-o novamente. Ela inclui `accounts.sqlite3`, o catálogo original, capas e o diretório `libraries` com os dados das outras contas. Guarde essa cópia em local privado. As versões anteriores a 0.7.0 não oferecem esta proteção por login: evite voltar a elas depois de habilitar contas individuais.

## Executar fora do Umbrel

Com `python server.py`, leia o código em `data/setup-code.txt`. Com o Compose independente, use `docker compose exec filmik cat /data/setup-code.txt`. O processo de criação na página é o mesmo.

## Verificação

Os testes cobrem isolamento entre bibliotecas e capas, bloqueio de configurações e contas para usuários padrão, migração do catálogo existente, login, logout, expiração, troca de senha, perfis, recomendações e regressões das funções anteriores. A imagem Docker e o funcionamento no Raspberry precisam ser confirmados após a publicação; não foi possível construir a imagem sem um daemon Docker neste ambiente.
