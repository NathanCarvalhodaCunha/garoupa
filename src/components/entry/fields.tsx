"use client";

import { METHOD_LABEL, METHODS, type Method } from "@/domain/types";
import type { CategoryView } from "@/server/services/categories";
import type { WalletView } from "@/server/services/wallets";
import { Field, Select } from "../ui/controls";

interface Common {
  error?: string | null;
  hint?: React.ReactNode;
}

export const WalletField = ({ label, wallets, value, onChange, empty, nameOf = (w) => w.name, ...rest }: Common & { label: string; wallets: WalletView[]; value: string; onChange: (id: string) => void; empty?: string; nameOf?: (wallet: WalletView) => string }) => (
  <Field label={label} {...rest}>
    {(p) => (
      <Select {...p} value={value} onChange={(e) => onChange(e.target.value)}>
        {empty && <option value="">{empty}</option>}
        {wallets.map((w) => <option key={w.id} value={w.id}>{nameOf(w)}</option>)}
      </Select>
    )}
  </Field>
);

export const CategoryField = ({ options, value, onChange, ...rest }: Common & { options: CategoryView[]; value: string | null; onChange: (id: string | null) => void }) => (
  <Field label="Categoria" {...rest}>
    {(p) => (
      <Select {...p} value={value ?? ""} onChange={(e) => onChange(e.target.value || null)}>
        <option value="">Sem categoria</option>
        {options.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </Select>
    )}
  </Field>
);

export const MethodField = ({ value, onChange }: { value: Method; onChange: (method: Method) => void }) => (
  <Field label="Forma">
    {(p) => <Select {...p} value={value} onChange={(e) => onChange(e.target.value as Method)}>{METHODS.filter((m) => m !== "credit").map((m) => <option key={m} value={m}>{METHOD_LABEL[m]}</option>)}</Select>}
  </Field>
);
