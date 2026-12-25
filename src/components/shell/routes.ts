import {
  ChartBarIcon, ChartLineUpIcon, ChartPieSliceIcon, GearSixIcon, HouseIcon, ListBulletsIcon, RepeatIcon, StackIcon, TargetIcon, UploadSimpleIcon,
  WalletIcon, type Icon,
} from "../icons";

export interface Route {
  href: string;
  label: string;
  icon: Icon;
  /** Outras palavras que levam a esta tela na busca. */
  words: string;
  group: 0 | 1 | 2 | 3;
}

export const NAV: Route[] = [
  { href: "/painel", label: "Painel", icon: HouseIcon, words: "inicio visao geral resumo", group: 0 },
  { href: "/transacoes", label: "Transações", icon: ListBulletsIcon, words: "historico gastos receitas extrato buscar", group: 0 },
  { href: "/fixos", label: "Fixos", icon: RepeatIcon, words: "contas a pagar assinaturas salario aluguel calendario vencimentos", group: 0 },
  { href: "/contas", label: "Contas e cartões", icon: WalletIcon, words: "saldo fatura banco carteira credito transferir", group: 1 },
  { href: "/parcelas", label: "Parcelas", icon: StackIcon, words: "parcelamentos dividido prestacoes", group: 1 },
  { href: "/orcamento", label: "Orçamento", icon: ChartPieSliceIcon, words: "limite categorias teto", group: 1 },
  { href: "/metas", label: "Metas", icon: TargetIcon, words: "objetivos guardar sonho reserva", group: 2 },
  { href: "/investimentos", label: "Investimentos", icon: ChartLineUpIcon, words: "cdb tesouro acoes rendimento simulador juros compostos", group: 2 },
  { href: "/analises", label: "Análises", icon: ChartBarIcon, words: "graficos relatorio comparar fluxo", group: 2 },
  { href: "/importar", label: "Importar extrato", icon: UploadSimpleIcon, words: "ofx csv banco arquivo", group: 3 },
  { href: "/ajustes", label: "Ajustes", icon: GearSixIcon, words: "perfil senha tema exportar excluir conta configuracoes", group: 3 },
];
