import { Card, CardBody } from "@/components/ui/Card";

// Despesas, boletos e cartões não ficam em acesso livre: o banco só libera para usuário logado e aprovado.
export function LoginNecessario() {
  return (
    <div className="mx-auto max-w-xl space-y-5">
      <h1 className="text-xl font-semibold text-gray-900">Despesas</h1>
      <Card>
        <CardBody className="space-y-2 text-sm text-gray-700">
          <p className="font-medium text-gray-900">Esta área exige login.</p>
          <p>
            O sistema está com o acesso livre ativo (sem login). Dados financeiros, boletos e cartões só podem ser
            usados com login obrigatório e usuário aprovado pelo administrador.
          </p>
          <p>Peça ao administrador para ativar o login obrigatório e entre com seu e-mail e senha.</p>
        </CardBody>
      </Card>
    </div>
  );
}
