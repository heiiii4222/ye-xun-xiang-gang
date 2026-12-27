import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { eq } from "drizzle-orm";
import * as schema from "./schema";

// One save slot per viewer. The client owns game logic; the server only
// persists the versioned state blob so progress survives closing the Space.
function saveId(ctx: Ctx): string | null {
  const v = ctx.viewer;
  if (!v) return null; // signed-out guest: no slot, never the owner row
  if (v.source === "local") return v.isOwner ? "owner" : `local:${v.userId}`;
  if (v.source === "peer") return `peer:${v.museId}`;
  return v.isOwner ? "owner" : `share:${v.shareId}`;
}

export const Actions = {
  getSave: defineAction({
    description: "Returns the player's saved game state, or null for a new player.",
    request: z.object({}),
    response: z.object({
      state: z.string().nullable(),
      updated_at: z.string().nullable(),
    }),
    async handler(ctx) {
      const id = saveId(ctx);
      if (!id) return { state: null, updated_at: null };
      const db = ctx.db<typeof schema>();
      const [row] = await db
        .select()
        .from(schema.saves)
        .where(eq(schema.saves.id, id))
        .limit(1);
      return {
        state: row?.state ?? null,
        updated_at: row?.updatedAt.toISOString() ?? null,
      };
    },
  }),

  putSave: defineAction({
    description: "Persists the player's versioned game state.",
    request: z.object({ state: z.string().min(2).max(200_000) }),
    response: z.object({ ok: z.boolean(), updated_at: z.string() }),
    async handler(ctx, args) {
      // Validate it is JSON with a version field before storing.
      let parsed: unknown;
      try {
        parsed = JSON.parse(args.state);
      } catch {
        throw new Error("存檔格式唔正確");
      }
      // 伺服器只驗形狀（唔識遊戲規則）：物件 + 已知版本號。
      // 欄位級驗證同遷移喺 client migrate() 做，讀入嗰陣逐欄重建。
      // 版本上限同 client CURRENT_SAVE_VERSION 同步（而家 v2）：
      // 未來版存檔唔准經呢個版寫入覆寫，舊版遷移後寫返 v2。
      const version = (parsed as { version?: unknown } | null)?.version;
      if (
        typeof parsed !== "object" ||
        parsed === null ||
        Array.isArray(parsed) ||
        typeof version !== "number" ||
        !Number.isInteger(version) ||
        version < 1 ||
        version > 2
      ) {
        throw new Error("存檔缺少版本號");
      }
      const id = saveId(ctx);
      if (!id) return { ok: false, updated_at: new Date().toISOString() };
      const db = ctx.db<typeof schema>();
      const now = new Date();
      await db
        .insert(schema.saves)
        .values({ id, state: args.state, updatedAt: now })
        .onConflictDoUpdate({
          target: schema.saves.id,
          set: { state: args.state, updatedAt: now },
        });
      return { ok: true, updated_at: now.toISOString() };
    },
  }),

  deleteSave: defineAction({
    description: "Deletes the player's save so they can start a new character.",
    request: z.object({}),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx) {
      const id = saveId(ctx);
      if (!id) return { ok: false };
      const db = ctx.db<typeof schema>();
      await db.delete(schema.saves).where(eq(schema.saves.id, id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),
} satisfies ActionsModule;
