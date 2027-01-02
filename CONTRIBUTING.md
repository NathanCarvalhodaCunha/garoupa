# Como contribuir com o Garoupa

Toda ajuda é bem-vinda: relatar um erro, sugerir algo ou mandar código. Para uma mudança grande, abra uma issue antes, para combinarmos o caminho.

## Rodar

```bash
npm install
npm run exemplo   # opcional: conta com dados fictícios
npm run dev
```

Antes de abrir o pull request:

```bash
npm run lint
npm run typecheck
npm test
```

Os testes do servidor usam um banco na memória. Para rodar os mesmos num PostgreSQL, defina `TEST_DATABASE_URL`. Use um servidor só para isso, porque eles criam e apagam bancos.

## Onde mexer

| Quero mudar | Fica em |
|---|---|
| Uma regra: fatura, recorrência, imposto, parcela | `src/domain`, com teste em `tests/domain` |
| A leitura de extratos | `src/domain/import` |
| As palavras que escolhem a categoria sozinhas | `src/domain/categories.ts` |
| O que é gravado ou buscado | `src/server/services`, com teste em `tests/server` |
| Uma tela | `src/app` e `src/components` |
| O tutorial do primeiro acesso | `src/components/tutorial/steps.ts`, e a marca `data-tutorial` no que o passo destaca |

Se um extrato do seu banco não for lido, abra uma issue com um exemplo. **Troque antes nomes, valores e números de conta por dados inventados.**

## Combinados

- Dinheiro é sempre um número inteiro de centavos. Datas são texto, no formato `AAAA-MM-DD`.
- `src/domain` não importa nada do banco nem da interface.
- Toda consulta passa por um serviço que recebe o `Ctx` e filtra por `userId`. Dado de uma pessoa nunca aparece para outra. Os testes falham se um comando esquece esse filtro.
- Criou uma ação do servidor? Escreva o ataque dela em `tests/server/idor.test.ts`, com o identificador de outra pessoa. Sem ele, os testes falham.
- O que chega do navegador é validado com Zod antes de chegar ao serviço.
- Gravar linhas novas passa por `withRoom`, em `src/server/services/limits.ts`, que conta quanto ainda cabe na conta da pessoa.
- Dos endereços da biblioteca de login, só respondem os da lista em `src/server/auth-route.ts`. Precisou de outro? Inclua ali e em `tests/server/auth-route.test.ts`.
- Nomes no código em inglês. Telas, endereços e comentários em português.
- Mudou `src/server/db/schema.ts`? Rode `npm run db:generate` e envie junto o arquivo criado em `drizzle/`.
- Dados de exemplo e de teste são sempre inventados.
