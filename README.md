# Garoupa

![GitHub repo size](https://img.shields.io/github/repo-size/NathanCarvalhodaCunha/garoupa?style=for-the-badge)
![GitHub language count](https://img.shields.io/github/languages/count/NathanCarvalhodaCunha/garoupa?style=for-the-badge)
![GitHub forks](https://img.shields.io/github/forks/NathanCarvalhodaCunha/garoupa?style=for-the-badge)
![GitHub open issues](https://img.shields.io/github/issues/NathanCarvalhodaCunha/garoupa?style=for-the-badge)
![GitHub open pull requests](https://img.shields.io/github/issues-pr/NathanCarvalhodaCunha/garoupa?style=for-the-badge)

<a href="https://garoupa.vercel.app"><img src=".github/preview.png" alt="Garoupa preview"></a>

> Personal finance system for Brazil, open source and easy to host yourself. It brings together accounts, credit cards, recurring bills, budget, goals and investments, and shows how much of the month is still free to spend. The name comes from the grouper on the R$ 100 bill. The interface is in Brazilian Portuguese.

🌐 **Live at [garoupa.vercel.app](https://garoupa.vercel.app).** Sign-up is free and open to anyone. The first login opens a guided tutorial that goes through every screen with fictional data.

## ✅ Features

- [x] Sign-up and login for any number of people, each one with their own private data
- [x] Guided tutorial on the first login: it goes through every screen, says how to use each one and can be reopened at any part
- [x] Dashboard with the month as an engraved ring, like the ones printed on banknotes: it loses its ink as the money is spent, next to what is left and how much that gives per day
- [x] Quick entry in plain Portuguese: `mercado 82,50 ontem no débito` becomes an expense with amount, date, account and category
- [x] Recurring income, bills and investments, from weekly to yearly, with automatic payment, a calendar and a warning when a price goes up
- [x] Credit cards with closing and due dates, invoices, instalments and a calculator that compares paying in cash with paying in instalments
- [x] Budget by category, with a warning before the limit is reached
- [x] Goals and investments (CDB, LCI, LCA, Tesouro Direto, savings, funds and stocks), using the daily rates of the Brazilian Central Bank and with income tax already deducted
- [x] Charts of spending, income and net worth by period
- [x] Bank statement import (OFX and CSV) with automatic categories, no duplicates and undo
- [x] Export to CSV and a full copy of the data that can be restored in another installation
- [x] Light and dark themes, a button that hides every amount, and a layout made for the phone first
- [x] Runs with no configuration on an embedded database, or on PostgreSQL with Docker or Vercel

## 🛠 Technologies

![Next.js](https://img.shields.io/badge/Next.js-000000?style=for-the-badge&logo=nextdotjs&logoColor=white) ![React](https://img.shields.io/badge/React-20232A?style=for-the-badge&logo=react&logoColor=61DAFB) ![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white) ![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white) ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=for-the-badge&logo=postgresql&logoColor=white) ![Drizzle](https://img.shields.io/badge/Drizzle-C5F74F?style=for-the-badge&logo=drizzle&logoColor=black) ![Zod](https://img.shields.io/badge/Zod-3E67B1?style=for-the-badge&logo=zod&logoColor=white) ![Vitest](https://img.shields.io/badge/Vitest-6E9F18?style=for-the-badge&logo=vitest&logoColor=white) ![Docker](https://img.shields.io/badge/Docker-2496ED?style=for-the-badge&logo=docker&logoColor=white)

Also: Better Auth for login, PGlite as the embedded database, Radix UI primitives, Phosphor icons and the Archivo typeface. The charts and the engraved ring are drawn in SVG, with no chart library.

## 💻 Prerequisites

Before you begin, make sure you have:

- [Node.js](https://nodejs.org/) 22.18 or newer (24 and 26 also work)
- [Git](https://git-scm.com/) installed

No database is needed: one is created in the `.data` folder the first time the system runs.

## 🚀 Installing Garoupa

To install Garoupa, follow these steps:

Linux and macOS:

```bash
git clone https://github.com/NathanCarvalhodaCunha/garoupa.git
cd garoupa
npm install
```

Windows:

```powershell
git clone https://github.com/NathanCarvalhodaCunha/garoupa.git
cd garoupa
npm install
```

## ☕ Using Garoupa

Start the development server, open http://localhost:3000 and create an account:

```bash
npm run dev
```

To look around with five months of fictional data, run `npm run exemplo` before starting the server. It creates an account and prints its login.

| Command | What it does |
|---|---|
| `npm run dev` | development server with hot reload |
| `npm run build` and `npm start` | production version, which other devices on the same network can open |
| `npm run exemplo` | creates the example account, only on the embedded database |
| `npm run senha -- you@example.com` | prints a link to create a new password, for when no email server is configured |
| `npm test` | runs the automated tests |
| `npm run lint` and `npm run typecheck` | check the code |
| `npm run db:generate` | writes a migration after a change in the database schema |
| `npm run db:migrate` | updates the tables of a PostgreSQL database |

To put it online with Docker or Vercel, back up the data or close the sign-ups, see the guide in Portuguese, [`docs/GUIA.md`](docs/GUIA.md). Every setting is explained in [`.env.example`](.env.example).

## 📁 Project structure

```
├── src/
│   ├── app/          # routes: landing page, login and the signed-in screens
│   ├── components/   # interface, charts and the engraved ring
│   ├── domain/       # business rules as pure functions: invoices, recurrence, taxes, statement import
│   └── server/       # login, database schema, services and server actions
├── drizzle/          # database migrations
├── scripts/          # command line tasks
├── tests/            # tests of the business rules and of the server
└── docs/GUIA.md      # installation and publishing guide (Portuguese)
```

The rules in `src/domain` know nothing about the database or the interface. Every query goes through a service in `src/server/services` that receives the signed-in user, and the tests check that no one can read or change another person's data. The same server tests run on the embedded database and on PostgreSQL.

## 📫 Contributing to Garoupa

To contribute to Garoupa, follow these steps:

1. Fork this repository.
2. Create a branch: `git checkout -b <branch_name>`.
3. Make your changes and commit them: `git commit -m '<commit_message>'`
4. Push to the original branch: `git push origin <branch_name>`
5. Create the pull request.

Alternatively, see the GitHub documentation on [creating a pull request](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/creating-a-pull-request). The conventions of the code are in [CONTRIBUTING.md](CONTRIBUTING.md), in Portuguese.

## 🤝 Contributors

<table>
  <tr>
    <td align="center">
      <a href="https://github.com/NathanCarvalhodaCunha" title="Nathan Carvalho da Cunha on GitHub">
        <img src="https://github.com/NathanCarvalhodaCunha.png" width="100" alt="Nathan Carvalho da Cunha's GitHub photo"/><br>
        <sub>
          <b>Nathan Carvalho da Cunha</b>
        </sub>
      </a>
    </td>
  </tr>
</table>

## 📝 License

This project is under the MIT license. See [LICENSE](LICENSE) for details.
