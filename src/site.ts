import pkg from "../package.json";

/** Endereço do código, lido do campo "repository" do package.json. Quem fizer uma cópia troca lá. */
export const REPOSITORY: string | null = (pkg as { repository?: { url?: string } }).repository?.url?.replace(/^git\+/, "").replace(/\.git$/, "") ?? null;

/** O azul da nota de 100, para a barra do navegador nas telas que começam com ele. Os mesmos valores de .hundred, em globals.css. */
export const HUNDRED = [{ media: "(prefers-color-scheme: dark)", color: "#0b5876" }, { color: "#0c6a8d" }];

/** Quem criou o Garoupa, para a aba da página inicial. O endereço da foto também está liberado em next.config.ts. */
export const CREATOR = {
  name: "Nathan Carvalho da Cunha",
  initials: "NC",
  photo: "https://avatars.githubusercontent.com/u/163904847",
  portfolio: "https://nathancarvalhodacunha.vercel.app",
  linkedin: "https://www.linkedin.com/in/nathan-carvalho-da-cunha",
  github: "https://github.com/NathanCarvalhodaCunha",
};

export const SLOGAN = "A mesma garoupa da nota de 100, agora deixando seu dinheiro 100% organizado.";
