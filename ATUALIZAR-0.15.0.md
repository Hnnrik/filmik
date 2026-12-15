# Intencine 0.15.0 — Foto de perfil

Cada usuário, padrão ou administrador, pode escolher a própria foto. Abra **Configurações → Minha conta → Foto de perfil**, selecione uma imagem e clique em **Salvar foto**. Para trocar, selecione outra; para voltar à identificação com a inicial do nome, use **Remover foto**.

São aceitas imagens JPG, PNG e WebP de até 10 MB no seletor. A imagem é recortada no centro e ajustada no navegador para um quadrado de 256 × 256 pixels. Depois de salvar, aparece como uma foto circular no topo da conta, na busca de perfis, nos amigos, nos pedidos de amizade e no perfil compartilhado.

## Privacidade e armazenamento

- A imagem exige login para ser consultada. Pode aparecer para usuários autenticados que encontrem seu código ou recebam seu pedido, assim como seu nome e seu código de perfil. Não é necessário ser amigo para ver essa identificação básica; o conteúdo da biblioteca continua obedecendo à amizade.
- A API de envio e remoção altera somente a foto da conta autenticada. Ela não aceita indicar outra conta ou um endereço externo de imagem.
- O servidor valida o PNG pequeno gerado pelo navegador, limita dimensões e descompressão e remove os blocos de metadados, como texto e EXIF. A foto original não é enviada ao servidor.
- As imagens ficam na pasta persistente `data/avatars/`, e a referência fica no banco de contas. Ao trocar ou remover, o arquivo anterior é excluído se nenhuma outra conta estiver usando a mesma imagem.
- O acesso à foto de uma conta desativada é bloqueado. Fotos não entram no cache offline do PWA e as respostas usam `no-store`.

O backup completo da pasta `data/` inclui fotos e referências. O JSON exportado da biblioteca não inclui dados da conta nem sua foto. Restaurar uma biblioteca não altera a foto da conta.

## Atualizar no servidor

Execute um comando por vez na instalação independente:

```sh
cd ~/intencine-independente
git pull --ff-only origin codex/execucao-independente
sudo docker compose -f compose.standalone.yaml up -d --build
```

Se algum comando falhar, resolva a falha antes de continuar. Recarregue o mesmo endereço HTTPS ou feche e reabra o PWA. A atualização adiciona uma referência opcional à foto no banco de contas, preservando códigos de perfil, senhas, amizades e bibliotecas. Contas sem foto exibem a inicial do nome.

## Verificação

Testes HTTP cobrem envio, autenticação, proteção contra alteração de outra conta, remoção, arquivos compartilhados, limpeza de metadados e imagens inválidas ou grandes. Testes da interface cobrem preparação do recorte, envio, atualização da identificação, remoção e exibição em amigos, pedidos e perfil.
