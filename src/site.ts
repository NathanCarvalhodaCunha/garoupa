import pkg from "../package.json";

/** Endereço do código, lido do campo "repository" do package.json. Quem fizer uma cópia troca lá. */
export const REPOSITORY: string | null = (pkg as { repository?: { url?: string } }).repository?.url?.replace(/^git\+/, "").replace(/\.git$/, "") ?? null;
