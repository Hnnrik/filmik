# Instalar Intencine no Umbrel de Hnnrik

Este pacote está configurado para **https://github.com/Hnnrik/filmik** e **ghcr.io/hnnrik/filmik:0.9.0**. Esses endereços só funcionarão após você criar o repositório e publicar a imagem. O aplicativo roda no Raspberry Pi 5; o GitHub distribui o código e a imagem.

Se você já usa o Intencine, siga primeiro [ATUALIZAR-0.7.0.md](ATUALIZAR-0.7.0.md), preservando sua instalação e seus dados.

## 1. Criar o repositório

Entre no GitHub como Hnnrik e abra https://github.com/new.

- Owner: **Hnnrik**.
- Repository name: **filmik**.
- Visibility: **Public**.
- Crie o repositório. Não envie tokens TMDB, senhas, arquivos `.env` ou sua pasta `data`.

Se o repositório `filmik` já existir com outro projeto, não substitua os arquivos: escolha outro nome e ajuste os endereços antes de continuar.

## 2. Enviar os arquivos

Extraia `Intencine-0.9.0-Hnnrik-Umbrel.zip` no computador. Abra a pasta `Intencine` extraída.

No repositório, escolha **uploading an existing file** (repositório vazio) ou **Add file > Upload files**. Arraste o conteúdo de dentro da pasta `Intencine`, não a pasta inteira, para a página. Salve com **Commit changes** na branch **main**.

Na raiz do repositório devem aparecer `Dockerfile`, `server.py`, `static`, `tests`, `umbrel-app-store.yml` e `filmik-biblioteca`, entre os outros arquivos. Se aparecer uma única pasta `Intencine`, os arquivos foram enviados um nível abaixo do correto.

**Inclua a pasta `.github`, que pode ficar oculta no Windows.** No Explorador, habilite Exibir > Mostrar > Itens ocultos. Se o GitHub recusar arquivos de workflow no upload, envie os outros arquivos e use **Add file > Create new file**. No nome, escreva `.github/workflows/publish.yml`; copie o conteúdo do arquivo de mesmo nome do pacote e salve na branch main.

## 3. Construir a imagem automaticamente

No repositório, abra **Actions**. Se o GitHub pedir para habilitar workflows, habilite. Escolha **Publicar Intencine > Run workflow**, selecione **main** e confirme **Run workflow**.

Aguarde a execução ficar verde. Ela roda os testes e publica uma imagem para ARM64 (Raspberry Pi 5) e AMD64. Não é necessário instalar Docker no seu Windows e não é necessário criar um token pessoal: o workflow usa o `GITHUB_TOKEN` temporário da própria execução.

Se a execução falhar, abra a etapa vermelha para ler o erro. Não avance para a instalação antes de a publicação terminar com sucesso.

## 4. Permitir que o Umbrel baixe a imagem

No perfil GitHub **Hnnrik**, abra **Packages** e selecione **filmik**. Em **Package settings**, procure **Change visibility**, na seção **Danger Zone**, e marque **Public**. Confirme o nome solicitado.

O pacote Docker pode nascer privado mesmo quando o repositório é público. Tornar somente o repositório público não basta. O pacote deve mostrar a versão `0.9.0` e estar público antes de continuar. Não coloque credenciais do GitHub nos arquivos do Umbrel.

## 5. Instalar no Umbrel

Abra o endereço pelo qual você já acessa seu Umbrel e faça login.

Abra **App Store > menu ⋯ > Community App Stores** (ou Lojas comunitárias). Adicione:

```text
https://github.com/Hnnrik/filmik
```

Abra a loja **Intencine**, escolha **Intencine** e clique em **Install / Instalar**. Ao terminar, abra pelo ícone na tela inicial.

Se aparecer erro de download da imagem, confira a execução do Actions, a versão `0.9.0` e a visibilidade pública do pacote. A porta 3080 deve estar livre; se já estiver executando o Intencine por Docker independente, exporte um backup e pare essa instalação antes.

Se o app não iniciar por erro de permissão em `/data`, é necessário verificar o proprietário da pasta de dados no servidor, usando o terminal do Umbrel. O serviço roda como UID/GID 1000. Não mude permissões de outras pastas nem edite arquivos internos do umbrelOS para contornar o erro.

## 6. Configurar o catálogo

No Intencine, abra **Configurações**, cole seu **API Read Access Token** do TMDB e salve. Use **Adicionar obra** para buscar e importar filmes e séries. A busca de animes não requer esse token.

Exporte um backup pelo aplicativo depois de cadastrar suas primeiras obras. A integração ainda precisa ser validada no seu Raspberry e na sua versão exata do umbrelOS.

## Próximas versões

O workflow manual publica a versão inicial `0.9.0`. Para uma atualização, altere a versão no manifesto `filmik-biblioteca/umbrel-app.yml`, a tag da imagem no Compose da loja e as tags/labels do workflow antes de publicar. Evite substituir uma versão já distribuída: use uma versão nova para que o Umbrel identifique a atualização.


## Primeiro acesso e contas

Após instalar, siga [ATUALIZAR-0.7.0.md](ATUALIZAR-0.7.0.md) para obter o código inicial no terminal e criar seu administrador. Não existe senha padrão. O administrador cria as outras contas em Usuários; cada pessoa tem sua própria biblioteca.
