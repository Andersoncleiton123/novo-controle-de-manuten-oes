// Baixa todos os arquivos do Supabase Storage para uma pasta local (usado pelo backup mensal).
// Uso: node scripts/baixar-arquivos.mjs <pasta>
import { createClient } from "@supabase/supabase-js";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

const destino = process.argv[2] ?? "arquivos";
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

async function listar(bucket, prefixo = "") {
  const arquivos = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase.storage.from(bucket).list(prefixo, { limit: 1000, offset });
    if (error) throw error;
    for (const item of data) {
      const caminho = prefixo ? `${prefixo}/${item.name}` : item.name;
      if (item.id === null) arquivos.push(...(await listar(bucket, caminho))); // pasta
      else arquivos.push(caminho);
    }
    if (data.length < 1000) break;
  }
  return arquivos;
}

const { data: buckets, error } = await supabase.storage.listBuckets();
if (error) throw error;
let total = 0;
for (const b of buckets) {
  for (const caminho of await listar(b.name)) {
    const { data, error: e } = await supabase.storage.from(b.name).download(caminho);
    if (e) throw e;
    const arquivo = join(destino, b.name, caminho);
    await mkdir(dirname(arquivo), { recursive: true });
    await writeFile(arquivo, Buffer.from(await data.arrayBuffer()));
    total += 1;
  }
}
console.log(`${total} arquivo(s) copiados para ${destino}/`);
