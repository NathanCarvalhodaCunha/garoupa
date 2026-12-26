import Link from "next/link";
import { Suspense } from "react";
import { Engraving } from "@/components/brand/engraving";
import { Wordmark } from "@/components/brand/logo";
import { EntryWindows } from "@/components/entry/windows";
import { NewButton, SideLinks, SideNav, TabBar, Tabs } from "@/components/shell/nav";
import { PrivacyToggle, UserMenu } from "@/components/shell/user-menu";
import { Tutorial } from "@/components/tutorial/tutorial";
import { Skeleton } from "@/components/ui/basics";
import { getBook } from "@/server/page";
import { isUntouched } from "@/server/services/preferences";
import { getCtx, getPrefs, requireUser } from "@/server/session";

async function Account({ compact }: { compact?: boolean }) {
  const { name, email } = await requireUser();
  return <UserMenu name={name} email={email} compact={compact} />;
}

const Windows = async () => <EntryWindows book={await getBook()} />;

/** O tutorial abre sozinho no primeiro acesso, seja qual for a tela. */
async function FirstSteps() {
  const [user, prefs, book] = await Promise.all([requireUser(), getPrefs(), getBook()]);
  const first = !prefs.tutorialSeen;
  return <Tutorial first={first} sample={prefs.sample} untouched={first && (await isUntouched(await getCtx()))} name={user.name.split(" ")[0]} book={book} />;
}

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <a href="#conteudo" className="sr-only z-50 rounded-control bg-ink px-4 py-2 text-page focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Pular para o conteúdo</a>
      <Engraving />
      <div className="lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)]">
        <aside className="no-print sticky top-0 hidden h-dvh flex-col px-4 py-5 lg:flex">
          <div className="mb-4 flex items-center justify-between">
            <Link href="/painel" className="flex rounded-control px-2"><Wordmark /></Link>
            <PrivacyToggle />
          </div>
          <NewButton className="w-full" />
          <Suspense fallback={<SideLinks pathname="" />}><SideNav /></Suspense>
          <div className="border-t border-line pt-3"><Suspense fallback={<Skeleton className="h-11" />}><Account /></Suspense></div>
        </aside>
        <div className="min-w-0">
          <header className="no-print flex items-center justify-between px-4 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-6 lg:hidden">
            <Link href="/painel" className="flex rounded-control"><Wordmark /></Link>
            <div className="flex items-center gap-1">
              <PrivacyToggle />
              <Suspense fallback={<Skeleton className="size-9 rounded-full" />}><Account compact /></Suspense>
            </div>
          </header>
          <main id="conteudo" className="mx-auto max-w-[76rem] px-4 pt-5 pb-28 sm:px-6 lg:px-8 lg:pt-7 lg:pb-12">{children}</main>
        </div>
      </div>
      <Suspense fallback={<Tabs pathname="" />}><TabBar /></Suspense>
      <Suspense fallback={null}><Windows /></Suspense>
      <Suspense fallback={null}><FirstSteps /></Suspense>
    </>
  );
}
