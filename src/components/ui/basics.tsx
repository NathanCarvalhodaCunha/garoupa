import { formatMoney, type Cents } from "@/domain/money";
import type { Note, WalletKind } from "@/domain/types";
import { BankIcon, CATEGORY_ICONS, ChartLineUpIcon, CreditCardIcon, MoneyIcon, TicketIcon, VaultIcon, type Icon } from "../icons";

export const cx = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(" ");

/** Cor de uma cédula para usar em `style`. Os nomes são os dos animais. */
export const tone = (note: Note) => ({ "--tone": `var(--c-${note})` }) as React.CSSProperties;

export function Money({ value, whole, sign, className }: { value: Cents; whole?: boolean; sign?: boolean; className?: string }) {
  return <span className={cx("fig", className)}>{formatMoney(value, { whole, sign })}</span>;
}

/** O valor em destaque de um quadro. `className` define o tamanho (--size), e quem está em volta precisa ser um @container. */
export function BigMoney({ value, className }: { value: Cents; className: string }) {
  const text = formatMoney(value);
  return <p className={cx("fig-xl fig-fit leading-none", className)} style={{ "--chars": text.length } as React.CSSProperties}>{text}</p>;
}

/** Valor no meio de uma frase. Não chama atenção, mas também some em "Esconder valores". */
export const Amount = ({ value, whole }: { value: Cents; whole?: boolean }) => <span className="money">{formatMoney(value, { whole })}</span>;

/** O mesmo para uma frase que já chega pronta, com os valores dentro. */
export const WithAmounts = ({ text }: { text: string }) =>
  text.split(/([+−-]?R\$\s?[\d.]+(?:,\d{2})?)/).map((part, i) => (i % 2 ? <span key={i} className="money">{part}</span> : part));

export function Panel({ title, aside, children, className, id, mark }: {
  title?: React.ReactNode; aside?: React.ReactNode; children: React.ReactNode; className?: string; id?: string;
  /** Nome que o tutorial usa para pôr este quadro em destaque. */
  mark?: string;
}) {
  return (
    <section id={id} data-tutorial={mark} className={cx("rounded-panel bg-surface p-4 sm:p-5", className)}>
      {title && (
        <header className="mb-3 flex min-h-7 flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <h2 className="text-lg">{title}</h2>
          {aside && <div className="text-sm text-ink-2 [&_a]:tap">{aside}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

export function PageHeader({ title, children, lead, mark }: {
  title: React.ReactNode; children?: React.ReactNode; lead?: React.ReactNode;
  /** Nome que o tutorial usa para pôr os botões em destaque. */
  mark?: string;
}) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-2xl">{title}</h1>
        {lead && <p className="mt-1 max-w-[62ch] text-ink-2">{lead}</p>}
      </div>
      {children && <div data-tutorial={mark} className="flex flex-wrap items-center gap-2 rounded-control">{children}</div>}
    </header>
  );
}

export function Empty({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-2 py-6">
      <p className="text-lg font-semibold">{title}</p>
      {children && <p className="max-w-[56ch] text-ink-2">{children}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

/** Ícone sobre um fundo tingido com a cor da categoria ou conta. */
export function Badge({ icon: Glyph, note, size = "md" }: { icon: Icon; note: Note; size?: "sm" | "md" }) {
  return (
    <span
      aria-hidden
      style={tone(note)}
      className={cx(
        "grid shrink-0 place-items-center rounded-control bg-[color-mix(in_oklab,var(--tone)_18%,var(--surface))] text-[color-mix(in_oklab,var(--tone)_72%,var(--ink))]",
        // Nas telas mais estreitas o nome precisa mais do espaço do que o ícone.
        size === "sm" ? "size-7" : "size-9 max-[22rem]:hidden",
      )}
    >
      <Glyph size={size === "sm" ? 16 : 20} weight="regular" />
    </span>
  );
}

/** O nome vem do banco, onde uma cópia pode ter posto qualquer texto. Até "constructor", que todo objeto tem. */
const iconOf = (name: string) => CATEGORY_ICONS[Object.hasOwn(CATEGORY_ICONS, name) ? name : "tag"].icon;

export const CategoryBadge = ({ category, size }: { category: { icon: string; color: Note } | null | undefined; size?: "sm" | "md" }) => (
  <Badge icon={iconOf(category?.icon ?? "tag")} note={category?.color ?? "lobo-guara"} size={size} />
);

/** Investimento fixo, na mesma cor da parte guardada do círculo do mês. */
export const InvestmentBadge = () => <Badge icon={ChartLineUpIcon} note="mico" />;

export const WALLET_ICONS: Record<WalletKind, Icon> = {
  checking: BankIcon, savings: VaultIcon, cash: MoneyIcon, benefit: TicketIcon, credit_card: CreditCardIcon,
};

export const WalletBadge = ({ wallet, size }: { wallet: { kind: WalletKind; color: Note }; size?: "sm" | "md" }) => (
  <Badge icon={WALLET_ICONS[wallet.kind]} note={wallet.color} size={size} />
);

/** Barra de progresso com a ponta arredondada só no fim, e um risco opcional. */
export function Meter({ value, mark, note = "garoupa", over, label }: { value: number; mark?: number; note?: Note; over?: boolean; label: string }) {
  const width = Math.min(100, Math.max(0, value * 100));
  return (
    <div
      role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(width)} aria-valuetext={`${Math.round(value * 100)}%`}
      style={tone(over ? "onca" : note)}
      className="relative h-2.5 rounded-r-[4px] bg-[color-mix(in_oklab,var(--tone)_18%,var(--surface))]"
    >
      <div className="h-full rounded-r-[4px] bg-(--tone)" style={{ width: `${width}%` }} />
      {mark !== undefined && mark > 0 && mark < 1 && <div aria-hidden className="absolute -inset-y-1 w-px bg-ink" style={{ left: `${mark * 100}%` }} />}
    </div>
  );
}

export const Skeleton = ({ className }: { className?: string }) => <div aria-hidden className={cx("skeleton", className)} />;

export function PageSkeleton() {
  return (
    <div role="status" aria-label="Carregando" className="grid gap-4 xl:grid-cols-[1.7fr_1fr]">
      <Skeleton className="h-72" />
      <Skeleton className="h-72" />
      <Skeleton className="h-52" />
      <Skeleton className="h-52" />
    </div>
  );
}
