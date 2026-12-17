# Intencine 0.28.0

O ícone agora usa âmbar no navegador, login e aplicativo instalado. Os arquivos PNG incluem versões de 192 e 512 pixels, ícone maskable com fundo opaco e ícone Apple de 180 pixels. Os endereços novos permitem que o navegador detecte a mudança; a identidade do aplicativo foi preservada.

Os cards do diário mostram data destacada, capa com acesso à ficha, nota de 0 a 5 estrelas, status e marcadores da sessão. O comentário tem uma área própria e os controles de editar e excluir continuam disponíveis. O histórico na ficha também recebe o novo visual.

## Atualizar no Raspberry

```bash
cd ~/intencine-independente
git pull --ff-only origin codex/execucao-independente
sudo docker compose -f compose.standalone.yaml up -d --build
```

Abra novamente o aplicativo conectado ao Tailscale. A atualização do servidor não força a troca imediata do ícone na tela inicial: o navegador controla essa atualização. No Chrome recente, confira a opção de revisar atualização do aplicativo se ela aparecer. Se o iPhone continuar com o ícone anterior, remova o atalho da tela inicial e adicione novamente pelo Safari; pode ser necessário entrar novamente. Isso não exclui a biblioteca guardada no servidor.

Não há migração do banco nesta versão. A autenticação e as regras de privacidade permanecem em vigor.

Referência: [atualizações de identidade de aplicativos no Chrome](https://developer.chrome.com/blog/improvements-to-web-app-updates).
