import { Card, CardBody } from "@/components/ui/Card";

export function AcessoRestrito() {
  return (
    <div className="mx-auto max-w-xl space-y-5">
      <h1 className="text-xl font-semibold text-gray-900">Despesas</h1>
      <Card>
        <CardBody className="space-y-2 text-sm text-gray-700">
          <p className="font-medium text-gray-900">Acesso restrito.</p>
          <p>Esta conta ainda não foi aprovada pelo administrador para ver despesas, boletos e cartões.</p>
        </CardBody>
      </Card>
    </div>
  );
}
