# UNIC CAR – Gestão Empresarial

Sistema de gestão financeira, administrativa e operacional da UNIC CAR Locações (caminhões betoneira): frota, manutenção, ocorrências, despesas, contas a pagar, cartões, fornecedores, relatórios. Funciona no computador e no celular (PWA). Roda somente em planos gratuitos.

## Stack

- **Aplicação:** Next.js 16 em modo estático (`output: "export"`), TypeScript, Tailwind CSS
- **Banco, login e arquivos:** Supabase (Postgres, Auth, Storage) – plano gratuito
- **Hospedagem:** Vercel – plano gratuito (site estático, sem funções de servidor)
- **Rotinas:** GitHub Actions – backup semanal do banco, cópia mensal dos arquivos, prevenção de pausa

Não há servidor de aplicação: as telas consultam o Supabase direto do navegador, com a sessão do usuário. **Todas as regras de acesso e de negócio ficam no banco** (RLS, triggers e funções), então valem para qualquer acesso.

## Configuração local

```bash
npm install
cp .env.example .env.local   # URL e chave anônima (publishable) do projeto Supabase
npm run dev
```

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
```

`npm run build` gera a pasta `out/` com o site completo.

## Arquitetura do código

- `app/` – telas. Cada tela é uma função assíncrona que consulta o banco e devolve a interface; `lib/pagina.tsx` executa essa função no navegador e a repete quando algo é gravado (`recarregar()` / `revalidatePath()`).
- Registros individuais usam `?id=` (ex.: `/ordens/detalhe?id=...`), porque o site é estático.
- `app/*/actions.ts` – gravações. Rodam no navegador; o banco recusa o que o perfil não permite.
- `lib/auth.ts` – usuário logado e perfis; `components/auth/Sessao.tsx` exige login em todas as telas.
- `lib/types.ts` – tipos do banco. Use `type X = {...}`, nunca `interface` (quebra a inferência do supabase-js).

## Perfis de acesso

Administrador, Financeiro, Operacional e Diretoria. Novas contas são criadas na tela de login e só entram depois de aprovadas por um administrador, que define o perfil em **Usuários**. O quadro completo está em **Permissões** (`lib/permissions.ts`).

## Banco de dados

Migrações em `supabase/migrations/`. Testes das regras em `supabase/tests/` (rodar só em banco de teste).

Princípio central: a **despesa** é o registro único de custo (relatórios de custo somam `despesas` pela data da compra) e a **parcela** é o registro de pagamento (contas a pagar somam `parcelas`). Compras no cartão geram parcelas nas faturas dos meses seguintes; pagar a fatura apenas baixa as parcelas. Uma OS se liga a no máximo uma despesa. Conta paga não volta a pendente sem estorno do administrador, registrado na auditoria.

## Publicação na Vercel

Projeto `controle-manutencao-frota`, ligado a este repositório. A Vercel reconhece o `output: "export"` e publica a pasta `out/` sem configuração extra.

1. Variáveis de ambiente do projeto: `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_ANON_KEY` (as mesmas de hoje).
2. No Supabase (Authentication > URL Configuration), o endereço da Vercel deve estar como Site URL e em Redirect URLs (`https://<endereço>/auth/confirm`).
3. A estrutura do banco (`supabase/migrations/`) deve ser aplicada antes de publicar esta versão: as telas dependem das colunas e perfis novos.

Termos da Vercel: o plano gratuito (Hobby) é descrito como "personal or non-commercial use". Avaliar a necessidade do plano Pro se a Vercel questionar o uso.

## Rotinas automáticas (GitHub Actions)

| Rotina | Arquivo | Quando | Segredos |
|---|---|---|---|
| Manter banco ativo | `manter-banco-ativo.yml` | a cada 3 dias | `SUPABASE_URL`, `SUPABASE_ANON_KEY` |
| Backup do banco | `backup-banco.yml` | segunda, 03:00 | `SUPABASE_DB_URL`, `BACKUP_SENHA`, `BACKUP_REPO`, `BACKUP_TOKEN` |
| Backup dos arquivos | `backup-arquivos.yml` | dia 1, 04:00 | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `RCLONE_CONFIG` |

O backup do banco é criptografado e vai para um repositório **privado**; nunca para este repositório. Para restaurar:

```bash
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in unic-AAAA-MM-DD.dump.enc -out unic.dump -pass pass:'<BACKUP_SENHA>'
pg_restore --no-owner --clean --if-exists -d "<conexão do banco de destino>" unic.dump
```
