# Intencine 0.21.0 — Adicionar uma mídia do amigo à biblioteca

Abra a ficha compartilhada de uma mídia pelo grafo ou pelo perfil do amigo e use **Quero assistir**. Para livros, jogos, músicas e álbuns, o botão usa **Quero ler**, **Quero jogar** ou **Quero ouvir**.

A obra é adicionada à sua biblioteca com status quero assistir, sem preencher novamente o cadastro. O sistema copia os metadados atuais, os identificadores do catálogo e a capa local, quando disponível. Não copia listas, notas, resenhas ou sessões do amigo. Depois de adicionar, o botão muda para **Abrir minha ficha**.

Se já houver uma correspondência na sua biblioteca, a ação reutiliza sua obra e preserva título, capa, listas, sessões e status atual. A correspondência usa identificadores de catálogo ou os critérios de título/ano e ISBN já existentes no sistema. Cadastros manuais sem identidade suficiente podem não ser reconhecidos entre bibliotecas diferentes.

Repetir a importação da mesma ficha manual sem ano também é seguro quando sua identidade permanece igual. O vínculo é mantido em uma tabela local e requisições simultâneas são serializadas para evitar cópias repetidas. Se você excluir a obra importada, o vínculo é removido e poderá importá-la novamente.

## Acesso e privacidade

A importação exige login e amizade ativa, revalidados no servidor. O cliente indica somente o perfil e a obra de origem; os metadados são lidos pelo servidor, e o cliente não escolhe outro destinatário. A origem não é alterada. As ações administrativas de revisão e o registro de atividade de uma nova obra continuam funcionando.

A capa é copiada para a sua própria pasta de dados; ela não fica dependente do acesso ao perfil do amigo. Se a imagem não estiver disponível, a obra pode ser adicionada sem capa. O envio não consulta APIs externas nem exige novas credenciais.

O vínculo de importação fica no banco da sua biblioteca e entra no backup completo de `data/`. O JSON exportado preserva as obras como antes, mas não inclui esses vínculos internos. Restaurar um JSON remove os vínculos dos registros substituídos; mídias sem identidade confiável podem precisar de conferência manual para evitar duplicatas.

## Atualizar no servidor

Execute um comando por vez:

```sh
cd ~/intencine-independente
git pull --ff-only origin codex/execucao-independente
sudo docker compose -f compose.standalone.yaml up -d --build
```

Se algum comando falhar, resolva antes de continuar. Recarregue a página ou reabra o PWA. A tabela de vínculos é criada no primeiro uso da importação. O endereço HTTPS e o Tailscale continuam iguais.

## Verificação

Testes HTTP cobrem os sete tipos de mídia, cópia da capa, exclusão de dados particulares da origem, repetição de importação manual, requisições simultâneas, preservação de registros existentes, autenticação, amizade e proteção contra requisições indevidas. Testes de interface verificam o botão na ficha aberta pelo grafo, o rótulo por tipo de mídia e a abertura da própria ficha depois de adicionar. A construção e execução no Raspberry são feitas pelos comandos acima.
