import { NextResponse } from 'next/server';
import { requireRole, toErrorResponse } from '@/lib/auth/account';
import { createContentAsset, listContentAssets } from '@/lib/content/assets';
import { generateTextContent, generateImageContent } from '@/lib/content/generate';

type AssetType = 'caption' | 'description' | 'image' | 'thumbnail' | 'campaign_pack';
const TYPES = new Set<AssetType>(['caption', 'description', 'image', 'thumbnail', 'campaign_pack']);

export async function GET() {
  try {
    const ctx = await requireRole('viewer');
    const data = await listContentAssets(ctx.account.id);
    return NextResponse.json({ data });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('agent');
    const body = await request.json().catch(() => null);
    const rawType = typeof body?.type === 'string' ? body.type : '';
    if (!TYPES.has(rawType as AssetType)) {
      return NextResponse.json({ error: 'Invalid type' }, { status: 400 });
    }
    const type = rawType as AssetType;

    const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
    const title = typeof body?.title === 'string' ? body.title : null;
    let contentText = typeof body?.content_text === 'string' ? body.content_text : null;
    let mediaUrl = typeof body?.media_url === 'string' ? body.media_url : null;
    let provider: string | null = null;
    let model: string | null = null;
    let estimatedCostUsd = 0;
    const status: 'draft' | 'approved' | 'archived' | 'failed' = 'draft';
    const metadata: Record<string, unknown> = {};

    const isMedia = type === 'image' || type === 'thumbnail';
    if (!isMedia && prompt && !contentText) {
      const textType = type as 'caption' | 'description' | 'campaign_pack';
      const gen = await generateTextContent({
        accountId: ctx.account.id,
        prompt,
        type: textType,
      });
      contentText = gen.text;
      provider = gen.provider;
      model = gen.model;
      estimatedCostUsd = gen.estimatedCostUsd;
      metadata.generated = true;
    } else if (isMedia && prompt && !mediaUrl) {
      const gen = await generateImageContent({
        prompt,
        layoutVariant: type === 'thumbnail' ? 'landscape' : 'square',
      });
      metadata.image_generation = gen;
      if (gen.status === 'ok') {
        mediaUrl = gen.url ?? null;
        provider = gen.provider ?? null;
        model = gen.model ?? null;
        metadata.generated = true;
        if (!mediaUrl && gen.b64_json) {
          try {
            const { supabaseAdmin } = await import('@/lib/flows/admin-client');
            const db = supabaseAdmin();
            const bytes = Buffer.from(gen.b64_json, 'base64');
            const path = `account-${ctx.account.id}/generated/${Date.now()}-${Math.random().toString(36).slice(2)}.png`;
            const { error: upErr } = await db.storage
              .from('chat-media')
              .upload(path, bytes, { contentType: 'image/png', upsert: true });
            if (!upErr) {
              const { data: pub } = db.storage.from('chat-media').getPublicUrl(path);
              mediaUrl = pub.publicUrl;
              metadata.storage_path = path;
            } else {
              mediaUrl = `data:image/png;base64,${gen.b64_json}`;
              metadata.upload_error = upErr.message;
            }
          } catch (e: unknown) {
            mediaUrl = `data:image/png;base64,${gen.b64_json}`;
            metadata.upload_error = e instanceof Error ? e.message : 'upload failed';
          }
        }
      } else {
        const errStatus = gen.status === 'not_configured' ? 400 : 502;
        return NextResponse.json(
          {
            error: gen.message || 'Image generation failed',
            code: gen.status,
          },
          { status: errStatus },
        );
      }
    }

    const row = await createContentAsset({
      accountId: ctx.account.id,
      createdBy: ctx.userId,
      type,
      title,
      prompt: prompt || null,
      contentText,
      mediaUrl,
      provider,
      model,
      status,
      metadata,
      estimatedCostUsd,
    });
    return NextResponse.json({ data: row }, { status: 201 });
  } catch (err) {
    return toErrorResponse(err);
  }
}
