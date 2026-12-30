import { normalize } from "./text";
import type { EntryKind, Note } from "./types";

export interface DefaultCategory {
  slug: string;
  name: string;
  kind: EntryKind;
  icon: string;
  color: Note;
  /** Palavras que costumam aparecer em gastos desse tipo, sem acento. */
  words: string[];
}

export const DEFAULT_CATEGORIES: DefaultCategory[] = [
  { slug: "mercado", name: "Mercado", kind: "expense", icon: "basket", color: "beija-flor", words: ["mercado", "supermercado", "feira", "hortifruti", "acougue", "padaria", "carrefour", "assai", "atacadao", "pao de acucar", "extra", "sacolao", "atacarejo", "mercearia", "emporio", "quitanda", "peixaria"] },
  { slug: "restaurante", name: "Comer fora", kind: "expense", icon: "fork", color: "onca", words: ["almoco", "jantar", "lanche", "restaurante", "ifood", "rappi", "pizza", "pizzaria", "hamburguer", "cafe", "bar", "cerveja", "sorvete", "acai", "mcdonalds", "burger king", "delivery", "marmita", "salgado", "churrasco", "lanchonete", "confeitaria", "doceria", "cafeteria", "churrascaria", "sushi"] },
  { slug: "moradia", name: "Moradia", kind: "expense", icon: "house", color: "garoupa", words: ["aluguel", "condominio", "iptu", "financiamento", "reforma", "moveis", "sofa", "geladeira", "fogao", "colchao", "encanador", "eletricista", "leroy merlin", "material de construcao"] },
  { slug: "contas", name: "Contas da casa", kind: "expense", icon: "plug", color: "mico", words: ["luz", "energia", "agua", "gas", "internet", "wifi", "celular", "telefone", "vivo", "claro", "tim", "enel", "sabesp", "cpfl", "cemig", "recarga", "copel", "equatorial", "sanepar", "copasa", "comgas"] },
  { slug: "transporte", name: "Transporte", kind: "expense", icon: "car", color: "tartaruga", words: ["uber", "99", "taxi", "onibus", "metro", "trem", "gasolina", "combustivel", "etanol", "posto", "estacionamento", "pedagio", "ipva", "oficina", "mecanico", "pneu", "bilhete unico", "passagem", "combustiveis", "sem parar", "veloe", "locadora"] },
  { slug: "saude", name: "Saúde", kind: "expense", icon: "heart", color: "arara", words: ["farmacia", "remedio", "medico", "consulta", "exame", "dentista", "plano de saude", "academia", "drogaria", "drogasil", "psicologo", "terapia", "hospital", "smartfit", "clinica", "laboratorio", "otica", "fisioterapia", "unimed", "droga raia"] },
  { slug: "educacao", name: "Educação", kind: "expense", icon: "book", color: "garca", words: ["curso", "faculdade", "matricula", "mensalidade", "escola", "livro", "livros", "material escolar", "udemy", "alura", "ingles", "universidade", "apostila", "livraria", "papelaria", "colegio", "creche"] },
  { slug: "lazer", name: "Lazer", kind: "expense", icon: "game", color: "garca", words: ["cinema", "show", "ingresso", "jogo", "steam", "playstation", "xbox", "nintendo", "viagem", "hotel", "airbnb", "passeio", "festa", "parque", "teatro", "praia", "clube", "museu", "boliche"] },
  { slug: "assinaturas", name: "Assinaturas", kind: "expense", icon: "screen", color: "arara", words: ["netflix", "spotify", "youtube", "prime video", "amazon prime", "disney", "hbo", "max", "globoplay", "assinatura", "icloud", "google one", "chatgpt", "claude", "deezer", "crunchyroll", "apple com bill", "paramount"] },
  { slug: "compras", name: "Compras", kind: "expense", icon: "bag", color: "tartaruga", words: ["roupa", "camisa", "camiseta", "calca", "tenis", "sapato", "vestido", "shopee", "shein", "mercado livre", "amazon", "magalu", "renner", "riachuelo", "eletronico", "fone", "notebook", "loja", "mercadolivre", "americanas", "casas bahia", "aliexpress", "shopping"] },
  { slug: "beleza", name: "Cuidados pessoais", kind: "expense", icon: "scissors", color: "onca", words: ["cabelo", "barbeiro", "barbearia", "salao", "manicure", "unha", "sobrancelha", "perfume", "maquiagem", "cosmetico"] },
  { slug: "pets", name: "Pets", kind: "expense", icon: "paw", color: "mico", words: ["pet", "racao", "veterinario", "petshop", "banho e tosa", "petz", "cobasi", "veterinaria"] },
  { slug: "presentes", name: "Presentes e doações", kind: "expense", icon: "gift", color: "beija-flor", words: ["presente", "doacao", "vaquinha", "dizimo", "oferta"] },
  { slug: "impostos", name: "Impostos e taxas", kind: "expense", icon: "receipt", color: "lobo-guara", words: ["imposto", "das", "mei", "irpf", "taxa", "tarifa", "multa", "juros", "anuidade", "cartorio", "iof", "darf"] },
  { slug: "outros", name: "Outros", kind: "expense", icon: "dots", color: "lobo-guara", words: [] },
  { slug: "salario", name: "Salário", kind: "income", icon: "briefcase", color: "garoupa", words: ["salario", "pagamento", "holerite", "decimo terceiro", "13o", "ferias", "adiantamento", "bolsa", "estagio", "vale"] },
  { slug: "freela", name: "Trabalho extra", kind: "income", icon: "laptop", color: "garca", words: ["freela", "freelance", "projeto", "cliente", "servico", "bico", "comissao", "site"] },
  { slug: "vendas", name: "Vendas", kind: "income", icon: "tag", color: "beija-flor", words: ["venda", "vendi", "olx", "enjoei"] },
  { slug: "rendimentos", name: "Rendimentos", kind: "income", icon: "chart", color: "mico", words: ["rendimento", "dividendo", "dividendos", "juros", "cashback", "aluguel recebido"] },
  { slug: "reembolso", name: "Reembolsos e presentes", kind: "income", icon: "gift", color: "onca", words: ["reembolso", "devolucao", "estorno", "presente", "mesada", "pensao"] },
  { slug: "outras-receitas", name: "Outras entradas", kind: "income", icon: "dots", color: "lobo-guara", words: [] },
];

const BY_SLUG = new Map(DEFAULT_CATEGORIES.map((c) => [c.slug, c]));

export interface CategoryHint {
  id: string;
  kind: EntryKind;
  slug: string | null;
  name: string;
}

/**
 * Escolhe a categoria de uma descrição. Primeiro o que a própria pessoa já
 * usou para algo igual, depois o nome da categoria, por último as palavras comuns.
 */
export function suggestCategory(
  description: string,
  kind: EntryKind,
  categories: CategoryHint[],
  history: ReadonlyMap<string, string>,
): string | null {
  const text = normalize(description);
  if (!text) return null;
  const candidates = categories.filter((c) => c.kind === kind);

  const learned = history.get(`${kind}:${text}`);
  if (learned && candidates.some((c) => c.id === learned)) return learned;

  const padded = ` ${text.replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ")} `;
  const byName = candidates.find((c) => padded.includes(` ${normalize(c.name)} `));
  if (byName) return byName.id;

  let best: { id: string; size: number } | null = null;
  for (const category of candidates) {
    for (const word of category.slug ? (BY_SLUG.get(category.slug)?.words ?? []) : []) {
      if (padded.includes(` ${word} `) && (!best || word.length > best.size)) best = { id: category.id, size: word.length };
    }
  }
  return best?.id ?? null;
}
