/* Logo e foto de capa da página pública. Guardadas no banco (tabela shop_images, com RLS por estabelecimento).
   O tipo vem dos primeiros bytes do arquivo, nunca do nome nem do cabeçalho enviado pelo navegador. */
import type { Db } from '../db/db.ts';
import type { Ctx } from './accounts.ts';
import { must } from './accounts.ts';
import { invalid } from '../lib/core.ts';

export type ImageKind = 'logo' | 'cover';
export const IMAGE_MAX: Record<ImageKind, number> = { logo: 200 * 1024, cover: 600 * 1024 };
/** Caminho público: /b/:slug/img/logo e /b/:slug/img/capa. */
export const IMAGE_PATH: Record<ImageKind, string> = { logo: 'logo', cover: 'capa' };
export const kindFromPath = (p: string): ImageKind | null => p === 'logo' ? 'logo' : p === 'capa' ? 'cover' : null;
export const isKind = (v: unknown): v is ImageKind => v === 'logo' || v === 'cover';

/** JPEG (FF D8 FF), PNG (assinatura de 8 bytes) ou WebP (RIFF....WEBP). Qualquer outra coisa: null. */
export function sniffImage(b: Uint8Array): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((x, i) => b[i] === x)) return 'image/png';
  const ascii = (a: number, z: number) => String.fromCharCode(...b.subarray(a, z));
  if (b.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
  return null;
}

const audit = (q: any, ctx: Ctx, action: string, meta: object) =>
  q.exec(`insert into audit_log (shop_id, user_id, action, entity, entity_id, meta) values ($1,$2,$3,'shop',$4,$5)`, [ctx.shop.id, ctx.user.id, action, ctx.shop.id, JSON.stringify(meta)]);

export async function saveImage(db: Db, ctx: Ctx, kind: unknown, file: unknown) {
  must(ctx, 'page.manage');
  if (!isKind(kind)) throw invalid('Imagem inválida.');
  const label = kind === 'logo' ? 'O logo' : 'A foto de capa';
  if (!(file instanceof File) || file.size === 0) throw invalid(`Escolha um arquivo para ${kind === 'logo' ? 'o logo' : 'a foto de capa'}.`);
  if (file.size > IMAGE_MAX[kind]) throw invalid(`${label} pode ter até ${IMAGE_MAX[kind] / 1024} KB e este arquivo tem ${Math.ceil(file.size / 1024)} KB. Diminua a foto e tente de novo.`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = sniffImage(bytes);
  if (!mime) throw invalid('Use uma foto em JPG, PNG ou WebP.');
  await db.tenant(ctx.shop.id, async (q) => {
    await q.exec(`insert into shop_images (shop_id, kind, mime, bytes, updated_at) values ($1,$2,$3,$4,now())
      on conflict (shop_id, kind) do update set mime = excluded.mime, bytes = excluded.bytes, updated_at = now()`, [ctx.shop.id, kind, mime, bytes]);
    await audit(q, ctx, 'page.image_updated', { kind, mime, size: bytes.length });
  });
}

export async function removeImage(db: Db, ctx: Ctx, kind: unknown) {
  must(ctx, 'page.manage');
  if (!isKind(kind)) throw invalid('Imagem inválida.');
  await db.tenant(ctx.shop.id, async (q) => {
    if (await q.exec('delete from shop_images where shop_id = $1 and kind = $2', [ctx.shop.id, kind])) await audit(q, ctx, 'page.image_removed', { kind });
  });
}

/** Versão de cada imagem (segundos desde 1970 do updated_at), usada no ?v= da URL. Sem imagem: ausente. */
export async function imageVersions(db: Db, shopId: string): Promise<Partial<Record<ImageKind, number>>> {
  const rows = await db.tenant(shopId, (q) => q.all('select kind, extract(epoch from updated_at)::bigint v from shop_images'));
  return Object.fromEntries(rows.map((r) => [r.kind, Number(r.v)]));
}

export async function loadImage(db: Db, shopId: string, kind: ImageKind) {
  const r = await db.tenant(shopId, (q) => q.one('select mime, bytes, extract(epoch from updated_at)::bigint v from shop_images where kind = $1', [kind]));
  return r ? { mime: r.mime as string, bytes: r.bytes as Uint8Array, v: Number(r.v) } : null;
}

/* ---------- foto de cada profissional (tabela professional_photos) ---------- */
export const PHOTO_MAX = 150 * 1024;
export const isUuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

export async function saveProPhoto(db: Db, ctx: Ctx, proId: string, file: unknown) {
  must(ctx, 'team.manage');
  if (!isUuid(proId)) throw invalid('Profissional não encontrado.');
  if (!(file instanceof File) || file.size === 0) throw invalid('Escolha a foto do profissional.');
  if (file.size > PHOTO_MAX) throw invalid(`A foto pode ter até ${PHOTO_MAX / 1024} KB e este arquivo tem ${Math.ceil(file.size / 1024)} KB. Diminua a foto e tente de novo.`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = sniffImage(bytes);
  if (!mime) throw invalid('Use uma foto em JPG, PNG ou WebP.');
  await db.tenant(ctx.shop.id, async (q) => {
    // o profissional precisa ser deste estabelecimento (a RLS já esconde os dos outros)
    if (!(await q.one('select 1 from professionals where id = $1', [proId]))) throw invalid('Profissional não encontrado.');
    await q.exec(`insert into professional_photos (professional_id, shop_id, mime, bytes, updated_at) values ($1,$2,$3,$4,now())
      on conflict (professional_id) do update set mime = excluded.mime, bytes = excluded.bytes, updated_at = now()`, [proId, ctx.shop.id, mime, bytes]);
    await audit(q, ctx, 'team.photo_updated', { professional_id: proId, mime, size: bytes.length });
  });
}

export async function removeProPhoto(db: Db, ctx: Ctx, proId: string) {
  must(ctx, 'team.manage');
  if (!isUuid(proId)) return;
  await db.tenant(ctx.shop.id, async (q) => {
    if (await q.exec('delete from professional_photos where professional_id = $1', [proId])) await audit(q, ctx, 'team.photo_removed', { professional_id: proId });
  });
}

/** Versão da foto de cada profissional (id → segundos do updated_at), para o ?v= da URL. */
export async function proPhotoVersions(db: Db, shopId: string): Promise<Record<string, number>> {
  const rows = await db.tenant(shopId, (q) => q.all('select professional_id id, extract(epoch from updated_at)::bigint v from professional_photos'));
  return Object.fromEntries(rows.map((r) => [r.id, Number(r.v)]));
}

export async function loadProPhoto(db: Db, shopId: string, proId: string) {
  const r = await db.tenant(shopId, (q) => q.one('select mime, bytes, extract(epoch from updated_at)::bigint v from professional_photos ph join professionals p on p.id = ph.professional_id where ph.professional_id = $1 and p.active', [proId]));
  return r ? { mime: r.mime as string, bytes: r.bytes as Uint8Array, v: Number(r.v) } : null;
}
