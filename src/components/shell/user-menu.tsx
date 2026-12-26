"use client";

import { useRouter } from "next/navigation";
import { authCall } from "../auth/call";
import { BookOpenIcon, CaretDownIcon, EyeIcon, EyeSlashIcon, GearSixIcon, MoonIcon, SignOutIcon, SunIcon } from "../icons";
import { cx } from "../ui/basics";
import { openTutorial } from "../tutorial/store";
import { IconButton } from "../ui/controls";
import { Menu } from "../ui/overlays";
import { setHidden, setTheme, useHidden, useTheme } from "./prefs";

export function PrivacyToggle() {
  const hidden = useHidden();
  return (
    <IconButton data-tutorial="esconder" label={hidden ? "Mostrar valores" : "Esconder valores"} aria-pressed={hidden} onClick={() => setHidden(!hidden)}>
      {hidden ? <EyeSlashIcon size={21} /> : <EyeIcon size={21} />}
    </IconButton>
  );
}

export async function signOut() {
  await authCall("/sign-out", {});
  // Recarrega tudo de propósito: nenhum valor de quem saiu pode continuar na memória da página.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.assign("/entrar");
}

export function UserMenu({ name, email, compact }: { name: string; email: string; compact?: boolean }) {
  const router = useRouter();
  const theme = useTheme();
  const dark = theme === "dark";
  const initial = [...name.trim()][0]?.toUpperCase() ?? "?";
  return (
    <Menu
      label="Sua conta"
      items={[
        { label: "Ajustes", icon: GearSixIcon, onSelect: () => router.push("/ajustes") },
        { label: "Ver o tutorial", icon: BookOpenIcon, onSelect: openTutorial },
        { label: dark ? "Usar tema claro" : "Usar tema escuro", icon: dark ? SunIcon : MoonIcon, onSelect: () => setTheme(dark ? "light" : "dark") },
        "separator",
        { label: "Sair", icon: SignOutIcon, onSelect: () => void signOut() },
      ]}
    >
      <button type="button" data-tutorial="conta" aria-label={compact ? `Sua conta, ${name}` : undefined} className={cx("flex min-h-11 items-center gap-2.5 rounded-control p-1 text-left hover:bg-[color-mix(in_oklab,var(--surface)_50%,transparent)]", !compact && "w-full")}>
        <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-button font-bold text-on-button">{initial}</span>
        {!compact && (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{name}</span>
              <span className="block truncate text-xs text-ink-2">{email}</span>
            </span>
            <CaretDownIcon size={14} className="shrink-0 text-ink-2" aria-hidden />
          </>
        )}
      </button>
    </Menu>
  );
}
