import { Badge } from "@/components/ui/Badge";
import type { Situacao } from "@/lib/planilha-dados";

const COR: Record<Situacao, string> = {
  pago: "bg-green-100 text-green-800",
  vencido: "bg-red-100 text-red-800",
  hoje: "bg-amber-100 text-amber-800",
  aberto: "bg-gray-100 text-gray-700",
};
const TEXTO: Record<Situacao, string> = { pago: "Pago", vencido: "Vencido", hoje: "Vence hoje", aberto: "Em aberto" };

export function SituacaoBadge({ situacao, entrada }: { situacao: Situacao; entrada?: boolean }) {
  return <Badge className={COR[situacao]}>{entrada && situacao === "pago" ? "Recebido" : TEXTO[situacao]}</Badge>;
}

const ALT_COR = {
  pendente: "bg-blue-100 text-blue-800",
  gravado: "bg-indigo-100 text-indigo-800",
  conflito: "bg-red-100 text-red-800",
} as const;
const ALT_TEXTO = {
  pendente: "Alterado no sistema · aguardando o PC",
  gravado: "Na cópia \"alterado\"",
  conflito: "Não localizado na planilha",
} as const;

export function AlteracaoBadge({ status, novo }: { status: keyof typeof ALT_COR | null; novo?: boolean }) {
  if (!status) return null;
  return (
    <Badge className={ALT_COR[status]}>
      {novo && status === "pendente" ? "Lançado no sistema · aguardando o PC" : ALT_TEXTO[status]}
    </Badge>
  );
}
