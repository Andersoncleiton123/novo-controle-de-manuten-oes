"use client";

import { PaginaCliente } from "@/lib/pagina";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { PERMISSOES } from "@/lib/permissions";
import { PERFIS } from "@/lib/auth";

async function renderPermissoesPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-gray-900">Permissões por perfil</h1>
        <p className="text-sm text-gray-500">O que cada perfil pode fazer no sistema.</p>
      </div>
      <Card>
        <CardHeader title="Quatro perfis de acesso" subtitle="O administrador aprova cada conta e define o perfil em Usuários." />
        <CardBody className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 text-left text-xs text-gray-500">
                  <th className="px-4 py-2 font-medium">Área</th>
                  <th className="px-4 py-2 font-medium">Funcionalidade</th>
                  {PERFIS.map((p) => (
                    <th key={p.valor} className="px-4 py-2 text-center font-medium">
                      {p.nome}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {PERMISSOES.map((linha) => (
                  <tr key={linha.funcionalidade}>
                    <td className="px-4 py-2 text-gray-500">{linha.grupo}</td>
                    <td className="px-4 py-2 text-gray-900">{linha.funcionalidade}</td>
                    {PERFIS.map((p) => {
                      const v = linha[p.valor];
                      return (
                        <td key={p.valor} className={`px-4 py-2 text-center ${v === "não" ? "text-red-600" : ""}`}>
                          {v}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}

export default function PermissoesPage() {
  return <PaginaCliente render={renderPermissoesPage as never} />;
}
