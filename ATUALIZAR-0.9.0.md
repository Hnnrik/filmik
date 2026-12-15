# Intencine 0.9.0 — Instalar como aplicativo (PWA)

Esta versão adiciona o manifesto de instalação, ícones PNG de 192 e 512 pixels, ícone adaptável para Android e ícone para iPhone/iPad. O Intencine pode abrir em janela própria, com ícone na tela inicial. O endereço e as contas continuam sendo os da sua instalação.

## Atualizar

1. Execute **Actions → Publicar Intencine → Run workflow**, selecionando `main`.
2. Aguarde a imagem `ghcr.io/hnnrik/filmik:0.9.0` e atualize o aplicativo existente no Umbrel, sem desinstalar.
3. Recarregue a página do Intencine pelo endereço **HTTPS** que abre o aplicativo.

Contas, senhas, bibliotecas, capas, listas, sessões e credenciais das APIs são preservadas. Não há migração do banco.

## Instalar no celular

O endereço precisa usar HTTPS com certificado válido e apontar para a raiz do Intencine, por exemplo `https://SEU-ENDERECO/`. Um endereço HTTPS com uma porta específica também pode funcionar. Ele precisa abrir o próprio Intencine, não apenas o painel do Umbrel. A instalação não cria esse encaminhamento nem ativa HTTPS no servidor.

Depois de abrir o Intencine e entrar na sua conta, há um botão **Instalar aplicativo** no rodapé. Quando o navegador oferece a instalação nativa, o botão abre a confirmação; nos demais casos, mostra as instruções:

- **Android:** abra no Chrome. No menu do navegador, procure **Instalar aplicativo** ou **Adicionar à tela inicial**. Confirme a instalação quando oferecida.
- **iPhone/iPad:** abra no Safari. Use **Compartilhar → Adicionar à Tela de Início** e confirme a opção de abrir como aplicativo, se exibida.
- **Computador:** use a opção de instalação do navegador compatível ou o botão no rodapé.

Os nomes e a disponibilidade das opções variam conforme o navegador. Se o link abrir dentro de outro aplicativo, use a opção de abri-lo no Chrome ou Safari. Em janela já instalada, o botão de instalação fica oculto. Pode ser necessário entrar na conta novamente na janela instalada.

Em `http://100.x.x.x:3080`, o acesso pelo navegador continua funcionando, mas a instalação completa como PWA depende de HTTPS. `localhost` é uma exceção de desenvolvimento no próprio computador; no celular, ele não representa seu Raspberry.

## Acesso e privacidade

O PWA mantém o login e as permissões existentes. Compartilhar o endereço não cria uma conta nem concede acesso à rede. Um nome de domínio sem IP e sem porta visíveis não é uma barreira de acesso: as permissões do Tailscale e o login continuam relevantes.

Se o endereço for privado do Tailscale, o celular precisa alcançar essa rede, inclusive depois de instalar. Cada amigo deve usar sua própria conta de usuário padrão no Intencine. Esta atualização não altera regras do Tailscale, compartilhamento de dispositivos, proxy do Umbrel ou exposição à internet.

## Conexão e atualizações

O aplicativo precisa de conexão com o servidor. O service worker não cria cache offline de páginas, APIs, capas, backups ou credenciais. A navegação busca a versão atual no servidor; se a conexão falhar, mostra somente uma mensagem genérica e um link para tentar novamente. As sessões continuam sendo controladas pelo servidor, com logout e expiração existentes.

Os arquivos estáticos necessários à instalação são públicos, como já era a tela de login. Dados de biblioteca e capas continuam exigindo autenticação. A proteção CSP e os cabeçalhos `no-store` são mantidos.

## Verificação

Testes HTTP verificam manifesto, tipos de conteúdo, dimensões dos ícones, arquivos públicos e bloqueio de dados privados. Testes da interface de instalação e do service worker cobrem HTTPS, orientação para HTTP, aviso nativo, instalação concluída, dispensa, janela instalada, rede indisponível e ausência de interceptação de APIs/capas.

Não foi feita uma instalação real em Android/iPhone neste ambiente; confirme o funcionamento no seu endereço HTTPS depois da publicação.

Referência: [requisitos de instalação de PWA — MDN](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable).
