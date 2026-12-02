// Exercise the applied migration with real PostgreSQL row-level security.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, expect, it } from "vitest";

const db = new PGlite();
const tables = ["familia_id_map", "bitrix_tarefas_cache", "tarefas_observacoes", "onboarding_fases", "clientes_integrantes", "clientes_perfil", "bitrix_tarefas", "loc_projecao_indices", "onboarding_checklist"];
const editable = ["familia_id_map", "tarefas_observacoes", "onboarding_fases", "clientes_integrantes", "clientes_perfil", "onboarding_checklist"];
const ids = { admin: "00000000-0000-0000-0000-000000000001", gestor: "00000000-0000-0000-0000-000000000002", consulta: "00000000-0000-0000-0000-000000000003", familia: "00000000-0000-0000-0000-000000000004", unassigned: "00000000-0000-0000-0000-000000000005", unrelated: "00000000-0000-0000-0000-000000000006" };
type Actor = keyof typeof ids | "anon" | "service_role";
beforeAll(async () => {
  await db.exec(`
    CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    GRANT USAGE ON SCHEMA public,auth TO authenticated,anon,service_role;
    CREATE TYPE public.app_role AS ENUM ('admin','gestor','consulta','familia','analista');
    CREATE TABLE public.user_roles(user_id uuid, role public.app_role);
    CREATE FUNCTION public.has_role(_user_id uuid,_role public.app_role) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT EXISTS(SELECT 1 FROM user_roles WHERE user_id=_user_id AND role=_role) $$;
    CREATE TABLE public.loc_acessos(user_id uuid, edificio_id uuid);
    GRANT SELECT ON public.loc_acessos TO authenticated;
    ALTER TABLE public.loc_acessos ENABLE ROW LEVEL SECURITY;
    CREATE POLICY loc_acessos_sel ON public.loc_acessos FOR SELECT USING (user_id=auth.uid());
  `);
  for (const [actor, id] of Object.entries(ids)) {
    if (["admin", "gestor", "consulta", "familia", "unrelated"].includes(actor)) {
      await db.query("INSERT INTO public.user_roles VALUES ($1,$2)", [id, actor === "unrelated" ? "familia" : actor]);
    }
  }
  await db.query("INSERT INTO public.loc_acessos VALUES ($1,$2)", [ids.familia, ids.admin]);
  for (const table of tables) {
    await db.exec(`CREATE TABLE public.${table}(id integer PRIMARY KEY, value text); GRANT ALL ON public.${table} TO authenticated,anon,service_role; INSERT INTO public.${table} VALUES (1,'existing');`);
    if (table !== "familia_id_map") await db.exec(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`);
  }
  const oldPolicies = [
    ["bitrix_tarefas_cache", "Usuarios autenticados podem ler cache bitrix", "SELECT"],
    ["bitrix_tarefas", "Usuários autenticados podem visualizar tarefas", "SELECT"],
    ["tarefas_observacoes", "auth_tarefas_observacoes", "ALL"],
    ["onboarding_fases", "Authenticated users can manage onboarding_fases", "ALL"],
    ["clientes_integrantes", "auth_clientes_integrantes", "ALL"],
    ["clientes_perfil", "auth_clientes_perfil", "ALL"],
    ["onboarding_checklist", "Authenticated users can manage onboarding_checklist", "ALL"],
    ["loc_projecao_indices", "loc_projecao_indices_sel", "SELECT"],
  ];
  for (const [table, name, command] of oldPolicies) {
    await db.exec(`CREATE POLICY "${name}" ON public.${table} FOR ${command} TO authenticated USING (true) ${command === "ALL" ? "WITH CHECK (true)" : ""};`);
  }
  await db.exec(`
    CREATE POLICY "Admins podem gerenciar todas as tarefas" ON public.bitrix_tarefas FOR ALL TO authenticated USING (has_role(auth.uid(),'admin'));
    CREATE POLICY "Consulta le tarefas" ON public.bitrix_tarefas FOR SELECT USING (has_role(auth.uid(),'consulta'));
    CREATE POLICY loc_projecao_indices_adm ON public.loc_projecao_indices FOR ALL TO authenticated USING (has_role(auth.uid(),'admin')) WITH CHECK (has_role(auth.uid(),'admin'));
  `);
  await db.exec(readFileSync("drizzle/migrations/0047_restrict_nine_selected_security_policies.sql", "utf8"));
}, 30000);
afterAll(async () => db.close());

async function asActor<T>(actor: Actor, run: () => Promise<T>): Promise<T> {
  await db.exec("BEGIN");
  try {
    const role = actor === "anon" || actor === "service_role" ? actor : "authenticated";
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,true)", [actor in ids ? ids[actor as keyof typeof ids] : ""]);
    await db.exec(`SET LOCAL ROLE ${role}`);
    return await run();
  } finally {
    await db.exec("ROLLBACK");
  }
}

for (const table of tables) {
  it.each(["admin", "gestor", "consulta"] as const)(`${table}: %s mantém leitura`, async (actor) => {
    const r = await asActor(actor, () => db.query(`SELECT * FROM public.${table}`));
    expect(r.rows).toEqual([{ id: 1, value: "existing" }]);
  });
  it.each(["unassigned", "unrelated", "anon"] as const)(`${table}: %s não lê nem escreve`, async (actor) => {
    const r = await asActor(actor, () => db.query(`SELECT * FROM public.${table}`));
    expect(r.rows).toEqual([]);
    await expect(asActor(actor, () => db.exec(`INSERT INTO public.${table} VALUES (2,'unauthorized')`))).rejects.toThrow();
    const u = await asActor(actor, () => db.query(`UPDATE public.${table} SET value='unauthorized' WHERE id=1 RETURNING id`));
    expect(u.rows).toEqual([]);
    const d = await asActor(actor, () => db.query(`DELETE FROM public.${table} WHERE id=1 RETURNING id`));
    expect(d.rows).toEqual([]);
  });
  it(`${table}: Consulta não insere, atualiza ou exclui`, async () => {
    await expect(asActor("consulta", () => db.exec(`INSERT INTO public.${table} VALUES (2,'write')`))).rejects.toThrow();
    expect((await asActor("consulta", () => db.query(`UPDATE public.${table} SET value='write' RETURNING id`))).rows).toEqual([]);
    expect((await asActor("consulta", () => db.query(`DELETE FROM public.${table} RETURNING id`))).rows).toEqual([]);
  });
  it(`${table}: Cliente autorizado só lê índices de projeção`, async () => {
    const r = await asActor("familia", () => db.query(`SELECT * FROM public.${table}`));
    expect(r.rows).toEqual(table === "loc_projecao_indices" ? [{ id: 1, value: "existing" }] : []);
    await expect(asActor("familia", () => db.exec(`INSERT INTO public.${table} VALUES (2,'write')`))).rejects.toThrow();
    expect((await asActor("familia", () => db.query(`UPDATE public.${table} SET value='write' RETURNING id`))).rows).toEqual([]);
    expect((await asActor("familia", () => db.query(`DELETE FROM public.${table} RETURNING id`))).rows).toEqual([]);
  });
  it.each(["admin", "gestor"] as const)(`${table}: %s mantém somente a edição permitida`, async (actor) => {
    const allowed = editable.includes(table) || (actor === "admin" && ["bitrix_tarefas", "loc_projecao_indices"].includes(table));
    if (!allowed) {
      await expect(asActor(actor, () => db.exec(`INSERT INTO public.${table} VALUES (2,'write')`))).rejects.toThrow();
      expect((await asActor(actor, () => db.query(`UPDATE public.${table} SET value='write' RETURNING id`))).rows).toEqual([]);
      expect((await asActor(actor, () => db.query(`DELETE FROM public.${table} RETURNING id`))).rows).toEqual([]);
      return;
    }
    await asActor(actor, async () => {
      await db.exec(`INSERT INTO public.${table} VALUES (2,'write')`);
      expect((await db.query(`UPDATE public.${table} SET value='changed' WHERE id=2 RETURNING value`)).rows).toEqual([{ value: "changed" }]);
      expect((await db.query(`DELETE FROM public.${table} WHERE id=2 RETURNING id`)).rows).toEqual([{ id: 2 }]);
    });
  });
  it(`${table}: sincronização privilegiada preservada`, async () => {
    await asActor("service_role", async () => {
      expect((await db.query(`SELECT * FROM public.${table}`)).rows).toEqual([{ id: 1, value: "existing" }]);
      await db.exec(`INSERT INTO public.${table} VALUES (2,'sync')`);
      expect((await db.query(`DELETE FROM public.${table} WHERE id=2 RETURNING id`)).rows).toEqual([{ id: 2 }]);
    });
  });
}