# Intencine independente no mesmo Raspberry

Branch: `codex/execucao-independente`. O aplicativo roda em um projeto Docker separado da loja. O Tailscale pode continuar instalado pelo Umbrel. A entrada será **Tailscale Serve → Intencine → login individual**, sem passar pelo proxy nem pelo login do Umbrel.

O novo serviço escuta em `127.0.0.1:13080`, apontando para a porta interna 3080. A publicação é vinculada ao loopback do Raspberry, não ao IP da rede. O acesso pelo celular será pelo endereço HTTPS do Tailscale. A porta 13080 evita conflito com o app da loja que usa 3080.

## 1. Preparar no terminal do Raspberry

Estes comandos são para o terminal do **Umbrel/Raspberry**, não o Git Bash do Windows. Mantenha uma sessão administrativa disponível durante a migração.

```sh
cd ~
git clone --branch codex/execucao-independente --single-branch https://github.com/Hnnrik/filmik.git intencine-independente
cd ~/intencine-independente
sudo docker compose -f compose.standalone.yaml build
```

A imagem é construída no próprio Raspberry com o código desta branch. Não depende de publicar uma nova imagem no GitHub Actions. Se a pasta já existir, confira seu conteúdo antes de usar; não clone por cima de outra instalação.

Confirme as portas antes de continuar:

```sh
sudo ss -ltnp | grep ':13080 '
sudo docker ps -a --filter name=filmik --format 'table {{.Names}}\t{{.Status}}'
sudo docker ps --filter name=tailscale --format 'table {{.Names}}\t{{.Status}}'
```

O primeiro comando deve ficar sem resultados. Se a porta já estiver ocupada, escolha outra com `INTENCINE_PORT=13081` nos comandos Compose e use a mesma porta no Serve. Os exemplos seguintes pressupõem porta 13080 e o container `tailscale_web_1`; substitua o nome se o seu for diferente.

Confirme o modo de rede e guarde o encaminhamento atual para permitir retorno:

```sh
sudo docker inspect --format '{{.HostConfig.NetworkMode}}' tailscale_web_1
sudo docker exec tailscale_web_1 tailscale serve status
```

O modo deve ser `host` para acessar `127.0.0.1:13080` desta forma. Se aparecer outro modo, pare aqui e ajuste o encaminhamento conforme a instalação; não publique o backend em todas as interfaces para contornar isso. Não execute `serve reset`, pois apagaria outros encaminhamentos.

## 2. Copiar todas as contas e bibliotecas

O JSON exportado na interface é um complemento, mas não transfere contas nem configurações de API. Vamos copiar integralmente o diretório montado em `/data`, incluindo `accounts.sqlite3`, bancos das bibliotecas, capas e arquivos SQLite auxiliares.

Primeiro simule, ainda com o aplicativo atual funcionando:

```sh
sudo python3 migrate_umbrel.py --destination "$HOME/intencine-independente/data"
```

Confira a origem e o destino exibidos. Se seu container da loja tiver outro nome, acrescente `--container NOME_DO_CONTAINER`. A simulação não grava dados nem para serviços.

No Umbrel, **pare o Intencine**, sem desinstalar. Se sua versão não oferecer Parar, pare o container de origem:

```sh
sudo docker stop filmik-biblioteca_server_1
```

Não reinicie o app da loja durante a cópia ou o uso da nova instalação. Agora copie:

```sh
sudo python3 migrate_umbrel.py --destination "$HOME/intencine-independente/data" --copy
```

O script descobre a origem pelo Docker, recusa origem ativa e destino existente, verifica os bancos e ajusta o destino para UID/GID 1000. Não apaga nem modifica os dados da instalação antiga. Se a cópia falhar e deixar um destino parcial, ele não será sobrescrito automaticamente: revise ou renomeie esse destino antes de tentar de novo.

## 3. Iniciar e verificar

```sh
sudo docker compose -f compose.standalone.yaml up -d --no-build
sudo docker compose -f compose.standalone.yaml ps
curl --fail http://127.0.0.1:13080/healthz
curl -i http://127.0.0.1:13080/api/state
```

O health check deve retornar `{"ok": true}`. A consulta à biblioteca sem cookie deve retornar **401**, confirmando que o login do Intencine segue obrigatório. A nova instalação não deve pedir para criar um administrador: suas contas foram copiadas. Se aparecer configuração inicial, pare o container independente e confira a origem da migração antes de cadastrar outra conta.

## 4. Apontar o HTTPS diretamente ao Intencine

Depois de confirmar o estado atual do Serve, atualize o encaminhamento HTTPS para a porta nova:

```sh
sudo docker exec -it tailscale_web_1 tailscale serve --bg http://127.0.0.1:13080
sudo docker exec tailscale_web_1 tailscale serve status
```

Se o Serve já encaminhar outra aplicação na raiz HTTPS, esse comando mudará esse encaminhamento; preserve-o e escolha uma porta HTTPS separada se necessário. Se houver erro de porta ocupada, não pare serviços do Umbrel: revise a porta do Serve.

Abra o endereço HTTPS informado pelo comando, por exemplo `https://umbrel-1.tail28679e.ts.net`, com o Tailscale conectado. Você deve ver **o login do Intencine**, não o login do Umbrel. Entre com a conta já existente, confira obras, listas, sessões e configurações de API. Teste também uma conta padrão e o isolamento entre bibliotecas. Depois, use **Instalar aplicativo** no Android ou **Safari → Compartilhar → Adicionar à Tela de Início** no iPhone.

Os cookies são Secure por padrão nesta configuração: use HTTPS para entrar. As verificações por HTTP acima testam saúde e bloqueio, não login. Não precisa abrir portas no roteador nem usar Funnel. Os amigos precisam de acesso autorizado pelo Tailscale e de suas próprias contas no Intencine. Esta branch não altera permissões do Tailscale.

## Nova instalação sem dados anteriores

Somente se você quiser começar do zero, em vez da migração:

```sh
sudo install -d -m 700 -o 1000 -g 1000 ./data
sudo docker compose -f compose.standalone.yaml up -d --build
sudo docker compose -f compose.standalone.yaml exec intencine cat /data/setup-code.txt
```

Use o código na página HTTPS para criar o primeiro administrador. Não execute esta alternativa para substituir a migração de uma biblioteca existente.

## Manutenção e retorno

Use sempre `-f compose.standalone.yaml` nesta pasta. O `compose.yaml` original continua sendo outra configuração.

- Logs: `sudo docker compose -f compose.standalone.yaml logs --tail 100 intencine`.
- Parar: `sudo docker compose -f compose.standalone.yaml stop`.
- Reiniciar: `sudo docker compose -f compose.standalone.yaml up -d --no-build`.
- Recuperar senha: `sudo docker compose -f compose.standalone.yaml exec intencine python manage_accounts.py reset-password SEU_USUARIO`.
- Atualizar: pare e faça um backup integral de `data/`; depois use `git pull --ff-only` e `sudo docker compose -f compose.standalone.yaml up -d --build`.
- Backup completo: pare o serviço e copie `data/` integralmente para um local privado antes de iniciá-lo novamente. A pasta contém contas e credenciais.

Para voltar à instalação antiga, pare primeiro o container independente, inicie o aplicativo da loja e restaure o encaminhamento anterior do Serve (por exemplo, `http://127.0.0.1:3080`). Os dados antigos continuam como estavam na hora da cópia: novos registros feitos no independente não voltarão automaticamente. As duas instalações não sincronizam e não devem gravar na mesma pasta.

Mantenha a instalação antiga parada até validar tudo. O novo container não é atualizado pela loja nem gerenciado por ela. Se um dia desinstalar o app antigo, confirme que o diretório independente está separado e tenha um backup; não desinstale o Tailscale usado para acesso.

## Validação e referências

Os testes locais verificam cópia de contas e múltiplas bibliotecas, integridade SQLite, recusa de sobreposição e destino existente, simulação e bloqueio da cópia com o container ativo. A construção Docker e a migração real no seu Raspberry ainda precisam ser executadas conforme este roteiro.

Referências: [publicação de portas Docker](https://docs.docker.com/engine/network/port-publishing/), [container Tailscale do Umbrel](https://github.com/getumbrel/umbrel-apps/blob/master/tailscale/docker-compose.yml), [Tailscale Serve](https://tailscale.com/docs/reference/tailscale-cli/serve). Em Docker anterior à versão 28, há uma ressalva documentada para portas em loopback na mesma rede local; mantenha Docker/umbrelOS atualizados.
