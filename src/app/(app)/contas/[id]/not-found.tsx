import { Empty } from "@/components/ui/basics";
import { ButtonLink } from "@/components/ui/controls";

export default function WalletNotFound() {
  return (
    <Empty title="Essa conta não existe mais" action={<ButtonLink href="/contas">Ver contas e cartões</ButtonLink>}>
      Ela pode ter sido excluída, ou o endereço está errado.
    </Empty>
  );
}
