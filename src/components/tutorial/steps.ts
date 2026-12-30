import { PencilSimpleIcon, type Icon } from "../icons";
import { NAV } from "../shell/routes";

export interface Step {
  /** O que fica em destaque: tudo que tiver esta marca em `data-tutorial`. */
  mark: string;
  title: string;
  text: string;
  /** No celular e no tablet, quando o lugar ou o gesto é outro. */
  small?: string;
  /** Só aparece se a conta tiver o que mostrar. */
  optional?: boolean;
  /** Frase que o tutorial escreve sozinho no campo. */
  types?: string;
  /** Mostra o formulário de nova transação por cima da tela. */
  form?: boolean;
}

export interface Part {
  name: string;
  icon: Icon;
  href: string;
  steps: Step[];
}

const screen = (href: string, steps: Step[]): Part => {
  const { label, icon } = NAV.find((item) => item.href === href)!;
  return { name: label, icon, href, steps };
};

/** O tutorial inteiro. Tela nova no menu entra aqui também (tests/components/tutorial.test.ts confere). */
export const PARTS: Part[] = [
  screen("/painel", [
    {
      mark: "circulo", title: "Quanto ainda dá para gastar",
      text: "O número grande é o que sobra até o fim do mês, já sem as contas que ainda vão vencer. O círculo é o mês inteiro, e o risco nele marca o dia de hoje.",
    },
    {
      mark: "partes", title: "As partes do mês",
      text: "O que perdeu a cor já foi gasto. O claro ainda vai vencer, o dourado está guardado e o resto está livre. Escolha um nome para ver de onde vem o valor.",
    },
    {
      mark: "vencimentos", title: "O que vence nos próximos 10 dias",
      text: "O que está para sair e para entrar. Quando um pagamento depende de você, aparece um botão ao lado dele para confirmar, e o saldo muda na hora.",
    },
    {
      mark: "avisos", title: "O que vale olhar", optional: true,
      text: "Limite estourado, conta atrasada, preço que subiu. Cada aviso leva à tela onde dá para resolver.",
    },
    {
      mark: "ritmo", title: "Rápido demais ou no ritmo?", optional: true,
      text: "A linha cheia soma os gastos deste mês, dia a dia. A tracejada é a sua média. Se a cheia passar por cima, você está gastando mais rápido que o normal.",
    },
    {
      mark: "meses", title: "Os outros meses",
      text: "As setas abrem os meses que passaram e os que vêm, já com as contas fixas e as parcelas. Elas aparecem em outras telas também.",
    },
  ]),
  {
    name: "Anotar", icon: PencilSimpleIcon, href: "/painel",
    steps: [
      {
        mark: "escrever", title: "Anote escrevendo", types: "mercado 82,50 ontem no débito",
        text: "Escreva como falaria. O valor, o dia, a conta e a categoria saem da frase. Confira embaixo do campo e salve.",
      },
      {
        mark: "botao", title: "Ou pelo formulário",
        text: "“Nova transação” está em todas as telas. No teclado, a tecla N abre o formulário, e Ctrl+K leva a qualquer tela.",
        small: "O botão “+” está em todas as telas e abre o formulário completo.",
      },
      {
        mark: "tipo", title: "Gasto, receita ou transferência", form: true,
        text: "Transferência é dinheiro que só mudou de lugar, como do banco para a carteira. Por isso não conta como gasto.",
      },
      {
        mark: "repeticao", title: "Uma vez, parcelado ou fixo", form: true,
        text: "Parcelado divide a compra nos próximos meses. Fixo é o que se repete, como o aluguel: você anota uma vez e ele volta sozinho.",
      },
    ],
  },
  screen("/transacoes", [
    {
      mark: "filtros", title: "Ache qualquer lançamento",
      text: "A busca procura em todos os meses. Os filtros separam por tipo, categoria e conta, e “Só pendentes” mostra o que falta confirmar.",
    },
    {
      mark: "lancamentos", title: "Errou? É só abrir", optional: true,
      text: "Escolha um lançamento para mudar o valor, a data ou a categoria. Os três pontinhos ao lado excluem, pulam ou voltam para pendente.",
    },
  ]),
  screen("/fixos", [
    {
      mark: "fixos", title: "O que se repete todo mês",
      text: "Salário, aluguel, luz, assinaturas. Com eles cadastrados, você sabe quanto entra, quanto sai e quanto do mês já tem dono.",
    },
    {
      mark: "calendario", title: "O calendário dos vencimentos", optional: true,
      text: "Cada dia mostra o que vence nele. Escolha um para ver os valores.",
    },
    {
      mark: "confirmar", title: "Com ou sem a sua confirmação", optional: true,
      text: "O que é pago sozinho entra como pago no dia. O resto espera em “Falta confirmar” até você dizer que pagou. Os três pontinhos editam, pausam ou excluem.",
    },
    {
      mark: "novo-fixo", title: "Cadastre os seus",
      text: "Diga o valor, o próximo vencimento e de quanto em quanto tempo se repete. Vale também para o que você investe todo mês. O que tem data para acabar, como um curso, para sozinho.",
    },
  ]),
  screen("/contas", [
    {
      mark: "contas", title: "Onde está o seu dinheiro",
      text: "Banco, carteira, poupança, vale. Abra uma conta para ver o extrato dela. Se o saldo não bater com o do banco, use “Editar ou ajustar saldo” nos três pontinhos.",
    },
    {
      mark: "cartoes", title: "A fatura se monta sozinha",
      text: "Cada compra cai na fatura certa pelo dia de fechamento. Aqui ficam a fatura atual, o limite que sobra e o botão para pagar.",
    },
    {
      mark: "criar-contas", title: "Criar e transferir",
      text: "Cadastre suas contas e seus cartões, ou passe dinheiro de uma conta para outra.",
    },
  ]),
  screen("/parcelas", [
    {
      mark: "parcelas", title: "Quanto falta de cada compra",
      text: "Cada compra parcelada mostra o que falta e o mês em que acaba. Abra uma para ver todas as parcelas.",
    },
    {
      mark: "peso", title: "O peso nos próximos meses", optional: true,
      text: "As parcelas já ocupam os meses que vêm. Veja quando elas diminuem antes de assumir outra.",
    },
    {
      mark: "a-vista", title: "À vista ou parcelado?",
      text: "Digite os dois preços. A conta diz o que sai mais barato, pensando também no que o dinheiro rende enquanto espera.",
    },
  ]),
  screen("/orcamento", [
    {
      mark: "teto", title: "Quanto o mês pode custar",
      text: "O mês vale tudo que entra. Se preferir, defina um teto menor e já deixe uma sobra reservada.",
    },
    {
      mark: "limites", title: "Um limite para cada categoria",
      text: "A barra mostra quanto já foi, e o risco nela marca o dia de hoje. Quando um limite chega perto do fim, o Painel avisa.",
    },
    {
      mark: "categorias", title: "As categorias são suas",
      text: "Escolha uma para dar um limite ou mudar o nome, o ícone e a cor. Se faltar alguma, use “Nova categoria”.",
    },
  ]),
  screen("/metas", [
    {
      mark: "metas", title: "Um círculo para cada plano",
      text: "Ele ganha cor conforme você guarda. A frase embaixo diz quanto falta e, com prazo, quanto guardar por mês para chegar lá.",
    },
    {
      mark: "nova-meta", title: "Crie a sua",
      text: "Dê um nome, um valor e, se quiser, um prazo. Se o dinheiro estiver aplicado, a meta acompanha o investimento.",
    },
  ]),
  screen("/investimentos", [
    {
      mark: "investimentos", title: "Quanto rendeu, já sem o imposto",
      text: "CDB, Tesouro e poupança rendem todo dia com as taxas do Banco Central. Abra um para ver a conta inteira, aplicar mais ou resgatar.",
    },
    {
      mark: "futuro", title: "Quanto pode virar",
      text: "Diga quanto guarda por mês e por quantos anos. O gráfico compara deixar rendendo com só guardar.",
    },
  ]),
  screen("/analises", [
    {
      mark: "entrou-saiu", title: "Mês a mês",
      text: "O que entrou e o que saiu em cada mês. No alto da tela dá para trocar entre 6, 12 e 24 meses.",
    },
    {
      mark: "para-onde", title: "Para onde o dinheiro vai", optional: true,
      text: "Escolha uma categoria para acompanhar só ela. Mais abaixo ficam o que já está comprometido, o dia da semana que pesa mais e as maiores compras.",
    },
  ]),
  screen("/importar", [
    {
      mark: "arquivo", title: "Traga o extrato do banco",
      text: "Baixe o extrato ou a fatura em OFX ou CSV e solte aqui. O que você já anotou fica de fora, nada entra sem você confirmar e, se errar, dá para desfazer.",
    },
  ]),
  screen("/ajustes", [
    {
      mark: "aparencia", title: "Do seu jeito",
      text: "Escolha o tema claro ou escuro e a cor do círculo. Nesta tela também ficam o seu nome, a senha e os aparelhos conectados.",
    },
    {
      mark: "dados", title: "Os dados são seus",
      text: "Baixe tudo em planilha ou numa cópia completa, que volta para cá ou entra em outro Garoupa. Daqui também dá para recomeçar do zero.",
    },
    {
      mark: "esconder", title: "Alguém olhando a tela?",
      text: "O olho borra todos os valores. Use de novo para mostrar.",
    },
    {
      mark: "conta", title: "O tutorial fica aqui",
      text: "No menu da sua conta você troca o tema, sai e abre o tutorial de novo, inteiro ou só a parte que quiser.",
    },
  ]),
];

/** Os passos em fila, cada um sabendo de qual parte e de qual tela é. */
export const STEPS = PARTS.flatMap(({ href, steps }, part) => steps.map((step) => ({ ...step, part, href })));

/** Onde cada parte começa na fila. */
export const firstOf = (part: number) => STEPS.findIndex((step) => step.part === part);
