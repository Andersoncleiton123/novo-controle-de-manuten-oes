import { NextResponse } from "next/server";

export function tokenDoPedido(request: Request): string | null {
  const auth = request.headers.get("authorization") ?? "";
  return auth.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() || null;
}

export function semToken() {
  return NextResponse.json({ error: "Falta o cabeçalho Authorization: Bearer <token>." }, { status: 401 });
}

export function erroDoBanco(error: { code?: string; message: string }) {
  if (error.code === "28000") return NextResponse.json({ error: "Token inválido." }, { status: 401 });
  return NextResponse.json({ error: error.message }, { status: 400 });
}
