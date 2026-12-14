# Migrações do banco do Portal Certame360 (Camada Zero)

Fundação do Passo 1 do roteiro: **Camada Zero Mínima**, conforme o pacote aprovado pelo Lucas em 13/12.

> **Aplicação manual, sempre.** Cada arquivo é aplicado **pelo administrador, no editor SQL do Supabase**,
> um de cada vez e na ordem. Nada aqui é aplicado automaticamente: nenhum deploy, GitHub Action,
> agente ou script roda estes arquivos. Ter o arquivo neste repositório **não** significa que ele já está no banco.

## Convenção

| Regra | Como é |
|---|---|
| Nome | `NNN_descricao.sql`, numeração sequencial de três dígitos (`001`, `002`…), descrição em minúsculas com `_` |
| Ordem | Aplicar em ordem crescente; um arquivo pode depender dos anteriores (ex.: `002` usa a função criada no `001`) |
| Cabeçalho | Todo arquivo começa com o aviso de aplicação manual, o objetivo, as dependências e o que **não** faz |
| Verificação prévia | Todo arquivo começa conferindo a estrutura atual (tabelas e tipos) e **para com erro** se ela não for a esperada, sem alterar nada |
| Transação | O corpo roda dentro de `begin; … commit;`: se uma linha falhar, nada fica pela metade |
| Desfazer | Todo arquivo termina com um bloco **DESFAZER**, comentado, que remove exatamente o que o arquivo criou |
| Dados sensíveis | Proibido CPF, RG, CNH, senha, token ou qualquer credencial em tabela, coluna, comentário ou dado de exemplo. Acessos são só **referência ao cofre** (`cofre://…`), nunca o segredo |
| Tabelas existentes | Só acréscimos compatíveis (`add column if not exists`, índices). Nada é renomeado, apagado ou tornado obrigatório nas tabelas que o Portal no ar já usa |

## Registro do que foi aplicado

Ao aplicar um arquivo, o administrador anota aqui a data e quem aplicou. Até haver anotação, considere **não aplicado**.

| Arquivo | Conteúdo | Aplicado em | Por |
|---|---|---|---|
| `001_empresa_id.sql` | Empresa como eixo de isolamento: funções de acesso, índices, relatório de isolamento | — | — |
| `002_pessoas_papeis.sql` | Pessoa com papéis (uma pessoa, vários papéis) | — | — |
| `003_orgaos_cnpj.sql` | Órgão por CNPJ ligado ao ente federativo | — | — |
| `004_documentos_validade_dependencias.sql` | Validade do documento da empresa e grafo documento → atos | — | — |
| `005_cadastros_mestres.sql` | Vínculos essenciais (CREA/CAU, OrçaFascio, órgãos, portais) com referência ao cofre | — | — |
| `006_prazos_regime_juridico.sql` | Tabela de prazos por regime jurídico (vazia) e registro de prazo lido da fonte | — | — |

## Pendência: retrato do esquema atual

Estas migrações foram escritas a partir do que o código do Portal (`index.html`) lê e grava, **sem acesso ao banco**.
Tipos, restrições, gatilhos e regras de acesso (RLS) das tabelas existentes não foram vistos.
Por isso cada arquivo verifica a estrutura antes de agir.

**Para depois:** o Lucas exporta o esquema atual do Supabase (só a estrutura, sem dados) e esse retrato
entra aqui como referência (`000_base_atual.sql` ou `esquema_atual.sql`). Até lá, esse arquivo **não existe** de propósito.

## Premissas verificadas por cada arquivo

- `empresas.id`, `perfis.id`, `perfis.empresa_id`, `documentos.id` e `orgaos.id` são do tipo `uuid`.
- `documentos.validade` é `date` ou `timestamp`.
- Se alguma premissa falhar, o arquivo para na verificação prévia e informa o motivo. Nesse caso, ajuste o arquivo antes de aplicar.

## Fora do escopo da Camada Zero

Motores, relógio de prazos, alertas, lint e telas novas no Portal. Também nada ligado a login, cadastro de usuário ou
credenciais da L-100, que estão congelados. Estas migrações **não alteram** a tabela `perfis`; só a leem.
