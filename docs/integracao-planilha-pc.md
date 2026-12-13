# Integração da planilha com o sistema web — instruções para o agendamento do PC

Planilha: `C:\Users\UnicCar\NextCloud\🚛 Uniccar\Novo Processo de Despesas\Pagamentos e Recebimentos - lançamentos.xlsx`
Sistema: `https://controle-manutencao-frota.vercel.app`
Autenticação: o mesmo token já usado hoje, no cabeçalho `Authorization: Bearer <token>`.
Todas as chamadas usam JSON em UTF-8 (`Content-Type: application/json; charset=utf-8`).

O agendamento atual ("Enviar vencimentos - sistema web", a cada 5 minutos) passa a fazer duas coisas.

## 1. Enviar a planilha inteira (substitui o envio de vencimentos)

Mesma regra de hoje: só envia se a planilha mudou ou se já passou 1 hora desde o último envio.

1. Abra a planilha **somente leitura** pelo Excel (COM).
2. Na aba `DESPESAS`, use a tabela `Tabela1`:
   - `colunas`: os títulos do cabeçalho da tabela, na ordem, de todas as colunas da tabela.
   - `linhas`: uma entrada por linha de dados da tabela, com `linha` = número da linha na planilha e `valores` = os valores das células na mesma ordem de `colunas`.
     - Use `.Value2`: as datas chegam como número de série do Excel, e o sistema converte.
     - Números vão como número.
     - Pule a linha de TOTAL e as linhas em branco.
3. `condicoes`: as linhas preenchidas da aba `DADOS VARIAVEIS`, colunas B e C, como `{ "nome": B, "parcelas": C }`.
4. Envie `POST /api/planilha/linhas`:

```json
{
  "arquivo": "Pagamentos e Recebimentos - lançamentos.xlsx",
  "colunas": ["TIPO", "CUSTOS/ENTRADA", "DATA", "..."],
  "condicoes": [{ "nome": "BOLETO 6X", "parcelas": 6 }],
  "linhas": [{ "linha": 8, "valores": ["D", "TSR9H16", 46120, "..."] }]
}
```

5. A resposta traz `ok`, `linhas_recebidas`, `colunas_reconhecidas` e `colunas_extras`. Mostre a primeira resposta ao Anderson, para conferir se todas as colunas foram reconhecidas.
6. Pare de chamar `/api/planilha/vencimentos`. O sistema agora calcula os vencimentos a partir da planilha inteira.

## 2. Gravar as alterações feitas no sistema numa cópia da planilha

Em toda rodada:

1. Chame `GET /api/planilha/alteracoes`. Se `tem_novas` for `false`, não faça nada.
2. Se for `true`:
   1. **Nunca altere a planilha original.** Copie-a para `...\Novo Processo de Despesas\alterado\Pagamentos e Recebimentos - lançamentos (alterado AAAA-MM-DD HHMM).xlsx`. Crie a pasta `alterado` se ela não existir.
   2. Abra a **cópia** pelo Excel e localize a `Tabela1` na aba `DESPESAS`. Monte o mapa título da coluna → coluna.
   3. Se `coluna_data_pagamento_existe` for `false` e alguma alteração usar a coluna de `coluna_data_pagamento`, acrescente essa coluna no fim da Tabela1, com esse título e formato de data.
   4. Aplique **todas** as alterações da lista, na ordem. A lista é sempre completa em relação à planilha original, então cada arquivo "alterado" contém tudo que ainda não foi passado para a original.
      - `tipo = "editar"`:
        - A linha certa é a `linha` informada, se os valores dela baterem com todos os campos de `chave`.
        - Critérios de comparação: texto sem espaços extras e sem diferenciar maiúsculas; datas pelo dia; números com 2 casas.
        - Se não bater, procure na tabela a única linha que bate com a `chave`. Se não achar nenhuma, ou achar mais de uma, o resultado é `conflito`, com uma mensagem explicando o motivo.
        - Grave cada item de `campos` (título → valor) na célula correspondente.
      - `tipo = "novo"`:
        - Use a primeira linha vazia da Tabela1 acima da linha de TOTAL, ou seja, sem fornecedor, valor da compra e vencimento.
        - Se não houver linha vazia, acrescente uma linha na tabela (`ListRows.Add`).
        - Preencha os `campos`.
      - Regras de gravação, para os dois tipos:
        - Datas chegam como `AAAA-MM-DD`: grave como data do Excel, não como texto.
        - Valores chegam como número.
        - `""` significa limpar a célula.
        - Não escreva na coluna `VALOR PARCELA` nem em outra coluna com fórmula; a fórmula da tabela calcula sozinha.
      - Pinte de amarelo claro as células alteradas.
   5. Crie ou substitua a aba `Alterações do sistema` com uma linha por campo alterado: data e hora, tipo (editar/novo), linha da planilha, fornecedor, coluna, valor anterior, valor novo e resultado.
   6. Salve, feche e encerre o Excel, liberando os objetos COM.
   7. Mantenha só os 10 arquivos mais recentes na pasta `alterado`.
   8. Envie `POST /api/planilha/alteracoes/confirmar`:

```json
{
  "arquivo": "alterado\\Pagamentos e Recebimentos - lançamentos (alterado 2026-12-15 1430).xlsx",
  "resultados": [
    { "id": "<id da alteração>", "status": "gravado", "linha": 2486 },
    { "id": "<id>", "status": "conflito", "mensagem": "linha 812 não bate com a chave e nenhuma outra linha corresponde" }
  ]
}
```

3. Quando alguém passar as alterações para a planilha original, seja copiando o arquivo "alterado" por cima, seja digitando, o próximo envio completo mostra isso ao sistema. As alterações saem da lista sozinhas.

## Erros

Se alguma chamada falhar, registre no log e avise no resumo diário. Não tente de novo mais de uma vez na mesma rodada.
