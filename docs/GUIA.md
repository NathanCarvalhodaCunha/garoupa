# Guia de instalação do Garoupa

| Caminho | Bom para | Banco de dados |
|---|---|---|
| [No seu computador](#no-seu-computador) | Você, ou a casa toda na mesma rede | Já vem dentro |
| [Docker](#docker) | Um servidor em casa ou alugado | PostgreSQL, criado junto |
| [Vercel](#vercel) | Acessar de qualquer lugar sem cuidar de servidor | PostgreSQL na nuvem |

Em todos eles, cada pessoa cria a própria conta e só vê os próprios dados.

## No seu computador

Precisa do [Node.js](https://nodejs.org/) 22.18 ou mais novo. Na pasta do projeto:

```bash
npm install
npm run build
npm start
```

Abra http://localhost:3000 e crie sua conta. No primeiro acesso, um tutorial mostra como usar cada tela. Os celulares e computadores da mesma rede entram por `http://` seguido do IP desta máquina, por exemplo `http://192.168.0.10:3000`. Se não abrir, libere a porta 3000 no firewall.

Tudo fica na pasta `.data`: o banco e a chave que assina os logins. O banco embutido aceita um programa por vez, então pare o Garoupa antes de rodar `npm run exemplo` ou `npm run senha`.

## Docker

1. Copie `.env.example` para `.env` e preencha `BETTER_AUTH_SECRET` e `POSTGRES_PASSWORD`, cada um com uma sequência longa e aleatória.
2. Suba:

   ```bash
   docker compose up -d
   ```

3. Abra http://localhost:3000.

### Com endereço próprio

Fora da rede de casa, use sempre HTTPS. No `.env`:

```
APP_URL=https://financas.exemplo.com
PORTA=127.0.0.1:3000
```

Na frente, ponha um proxy que cuide do certificado. Com o [Caddy](https://caddyserver.com/), este `Caddyfile` basta:

```
financas.exemplo.com {
	reverse_proxy 127.0.0.1:3000
}
```

Com outro proxy, confira três coisas: ele repassa o cabeçalho `Host`, **substitui** o `X-Forwarded-For` pelo IP de quem acessa (é por ele que o Garoupa limita as tentativas de senha) e aceita envios de até 10 MB.

Depois de mudar `APP_URL`, rode `docker compose up -d --build`.

## Vercel

1. Faça um fork deste repositório e importe em [vercel.com/new](https://vercel.com/new).
2. Em **Storage**, crie um PostgreSQL, como o Neon, e ligue ao projeto. Escolha São Paulo para o banco e também para as funções, em **Settings > Functions**.
3. Em **Settings > Environment Variables**, crie `BETTER_AUTH_SECRET` com uma sequência aleatória de 32 caracteres ou mais.
4. Faça o deploy de novo. As tabelas são criadas nele.

O endereço é descoberto sozinho. Defina `APP_URL` só se quiser escolher um entre vários domínios.

## Fechar os cadastros

Por padrão, quem abrir o endereço pode criar uma conta. Para usar só com as pessoas que já entraram, defina `CADASTROS=fechados` e reinicie.

## Quanto cabe em cada conta

Até 50 mil transações, 10 mil movimentos de investimentos, 10 mil de metas, 200 fixos, 200 categorias, 200 investimentos, 100 contas e 100 metas. São décadas de anotações, e o teto impede que uma pessoa só encha o banco de todas. Para mudar, edite `src/server/services/limits.ts`.

## Esqueci a senha

Com `SMTP_URL` e `EMAIL_FROM` preenchidos, o link chega por e-mail. Sem eles, quem cuida do servidor gera o link:

```bash
npm run senha -- voce@exemplo.com
```

- **Docker:** `docker compose exec app node senha.cjs voce@exemplo.com`
- **Vercel:** rode `npm run senha` no seu computador, com um `.env` que tenha o `DATABASE_URL` do projeto, `APP_URL` com o endereço do site e qualquer `BETTER_AUTH_SECRET` de 32 caracteres ou mais (não precisa ser o do site). Apague esse `.env` ao terminar, para o `npm run dev` não usar o banco do site.

O link vale por 1 hora e uma vez só, e os outros links deixam de valer quando a senha muda. Por e-mail, saem até 5 por hora para o mesmo endereço e 100 por dia no total. O comando não tem esse limite.

### Enviar o link pelo Gmail

1. Escolha a conta que vai enviar. Quem recebe vê o endereço dela, então vale criar uma só para isso.
2. Nessa conta, ligue a [verificação em duas etapas](https://support.google.com/accounts/answer/185839?hl=pt-BR) e crie uma [senha de app](https://myaccount.google.com/apppasswords). São 16 letras, que só aparecem uma vez.
3. Defina as duas variáveis, trocando `conta` e `senhadeapp`. O `%40` faz o papel do `@`, e a senha de app vai sem espaços:

   ```
   SMTP_URL=smtps://conta%40gmail.com:senhadeapp@smtp.gmail.com:465
   EMAIL_FROM=Garoupa <conta@gmail.com>
   ```

4. Reinicie o Garoupa. Na Vercel, faça o deploy de novo.

Se o e-mail não chegar, procure "O e-mail não foi enviado" no registro do servidor: o motivo está ali. Ao trocar a senha da conta do Google, as senhas de app deixam de valer. Crie outra e atualize `SMTP_URL`.

## Atualizar

As tabelas se atualizam sozinhas quando o sistema inicia. Faça uma cópia de segurança antes.

- **No seu computador:** `git pull`, `npm install`, `npm run build` e `npm start`.
- **Docker:** `git pull` e `docker compose up -d --build`.
- **Vercel:** sincronize o seu fork com o repositório original.

## Cópia de segurança

Cada pessoa pode baixar a própria **cópia completa** em Ajustes. Ela entra numa conta vazia, neste ou em outro Garoupa.

Para copiar o servidor inteiro:

- **No seu computador:** pare o Garoupa e copie a pasta `.data`.
- **Docker:** grave o banco num arquivo e traga para fora do contêiner:

  ```bash
  docker compose exec db pg_dump -U garoupa -f /tmp/garoupa.sql garoupa
  docker compose cp db:/tmp/garoupa.sql .
  ```

  Para restaurar numa instalação nova, suba só o banco antes do resto:

  ```bash
  docker compose up -d --wait db
  docker compose cp garoupa.sql db:/tmp/garoupa.sql
  docker compose exec db psql -U garoupa -d garoupa -f /tmp/garoupa.sql
  docker compose up -d
  ```

Guarde também o `.env`.
