import { decrypt } from '@/lib/whatsapp/encryption';
import {
  sendMediaMessage,
  sendTemplateMessage,
  sendTextMessage,
  type MediaKind,
} from '@/lib/whatsapp/meta-api';
import {
  renderTemplateBody,
  templateBodyParams,
  templateContentText,
  templateHeaderMediaUrl,
} from '@/lib/whatsapp/template-body';
import type { SendTimeParams } from '@/lib/whatsapp/template-send-builder';
import type { MessageTemplate } from '@/types';

/**
 * Returns true for placeholder / dummy tokens used by the local seed workspace.
 * Any real token encrypted and stored via Settings or Channels returns false so
 * live Meta Cloud API calls execute even when Supabase env vars are absent.
 */
export function isDummyTokenValue(value: string | null | undefined): boolean {
  if (!value) return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (trimmed === 'dummy-encrypted-token' || trimmed === 'dummy-token') {
    return true;
  }
  return trimmed.toLowerCase().startsWith('dummy');
}

export interface ResolvedWhatsAppCredentials {
  simulated: boolean;
  accessToken: string;
  corrupted: boolean;
}

export function resolveWhatsAppCredentials(
  config: { access_token?: string | null } | null | undefined,
  options?: { isSimulatedThread?: boolean },
): ResolvedWhatsAppCredentials {
  if (options?.isSimulatedThread) {
    return { simulated: true, accessToken: '', corrupted: false };
  }
  if (!config || !config.access_token || isDummyTokenValue(config.access_token)) {
    return { simulated: true, accessToken: '', corrupted: false };
  }

  try {
    const decrypted = decrypt(config.access_token);
    if (!decrypted || isDummyTokenValue(decrypted)) {
      return { simulated: true, accessToken: '', corrupted: false };
    }
    return { simulated: false, accessToken: decrypted, corrupted: false };
  } catch {
    return { simulated: false, accessToken: '', corrupted: true };
  }
}

export function isLocalTemplateRow(templateRow?: MessageTemplate | null): boolean {
  const metaId = templateRow?.meta_template_id?.trim() ?? '';
  if (!metaId) return false;
  return metaId.startsWith('local-') || metaId.startsWith('dry-run-');
}

export function isMetaTemplateUnavailableError(err: unknown): boolean {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? Number((err as { code?: unknown }).code)
      : NaN;
  if ([132000, 132001, 132005, 132012, 132015, 132016, 135000].includes(code)) {
    return true;
  }
  const msg = (err instanceof Error ? err.message : String(err ?? '')).toLowerCase();
  return (
    msg.includes('template name does not exist') ||
    msg.includes('does not exist in the translation') ||
    msg.includes('template is paused') ||
    msg.includes('template has been paused') ||
    msg.includes('template is disabled') ||
    msg.includes('not approved') ||
    msg.includes('has been rejected') ||
    msg.includes('#132001') ||
    msg.includes('#132000')
  );
}

export function renderTemplateAsFreeformText(args: {
  templateRow?: MessageTemplate | null;
  templateName: string;
  templateParams?: string[];
  templateMessageParams?: unknown;
  fallbackContentText?: string | null;
}): string {
  const {
    templateRow,
    templateName,
    templateParams,
    templateMessageParams,
    fallbackContentText,
  } = args;

  const bodyParams = templateBodyParams(templateParams, templateMessageParams);
  const body =
    templateContentText(templateRow ?? null, bodyParams, fallbackContentText) ?? '';

  const structured =
    templateMessageParams && typeof templateMessageParams === 'object'
      ? (templateMessageParams as SendTimeParams)
      : undefined;

  let headerLine = '';
  if (templateRow?.header_type === 'text' && templateRow.header_content) {
    const headerParams = structured?.headerText ? [structured.headerText] : [];
    const renderedHeader = renderTemplateBody(
      templateRow.header_content,
      headerParams,
    ).trim();
    if (renderedHeader && !body.startsWith(renderedHeader)) {
      headerLine = `*${renderedHeader}*`;
    }
  }

  const footerLine =
    templateRow?.footer_text &&
    templateRow.footer_text.trim() &&
    !body.includes(templateRow.footer_text.trim())
      ? templateRow.footer_text.trim()
      : '';

  const parts = [headerLine, body.trim(), footerLine].filter(Boolean);
  if (parts.length > 0) return parts.join('\n\n');
  return templateName;
}

function headerMediaKindFromTemplate(
  row?: MessageTemplate | null,
): Exclude<MediaKind, 'audio'> | null {
  if (
    row?.header_type === 'image' ||
    row?.header_type === 'video' ||
    row?.header_type === 'document'
  ) {
    return row.header_type;
  }
  return null;
}

export async function deliverWhatsAppTemplateOrFallback(args: {
  phoneNumberId: string;
  accessToken: string;
  to: string;
  templateName: string;
  language?: string;
  template?: MessageTemplate | null;
  params?: string[];
  messageParams?: unknown;
  fallbackContentText?: string | null;
  contextMessageId?: string;
}): Promise<{ messageId: string; sentAsFreeform: boolean }> {
  const {
    phoneNumberId,
    accessToken,
    to,
    templateName,
    language = 'en_US',
    template,
    params,
    messageParams,
    fallbackContentText,
    contextMessageId,
  } = args;

  const sendAsFreeform = async (): Promise<{ messageId: string; sentAsFreeform: boolean }> => {
    const renderedText = renderTemplateAsFreeformText({
      templateRow: template,
      templateName,
      templateParams: params,
      templateMessageParams: messageParams,
      fallbackContentText,
    });
    const mediaUrl = templateHeaderMediaUrl(template ?? null, messageParams);
    const mediaKind = headerMediaKindFromTemplate(template);

    if (mediaUrl && mediaKind) {
      const mediaRes = await sendMediaMessage({
        phoneNumberId,
        accessToken,
        to,
        kind: mediaKind,
        link: mediaUrl,
        caption: renderedText.slice(0, 1024),
        contextMessageId,
      });
      return { messageId: mediaRes.messageId, sentAsFreeform: true };
    }

    const textRes = await sendTextMessage({
      phoneNumberId,
      accessToken,
      to,
      text: renderedText,
      contextMessageId,
    });
    return { messageId: textRes.messageId, sentAsFreeform: true };
  };

  if (isLocalTemplateRow(template)) {
    return sendAsFreeform();
  }

  try {
    const res = await sendTemplateMessage({
      phoneNumberId,
      accessToken,
      to,
      templateName,
      language,
      template: template ?? undefined,
      messageParams: (messageParams as SendTimeParams | undefined) ?? undefined,
      params: params ?? [],
      contextMessageId,
    });
    return { messageId: res.messageId, sentAsFreeform: false };
  } catch (err) {
    if (isMetaTemplateUnavailableError(err) && (template || fallbackContentText)) {
      return sendAsFreeform();
    }
    throw err;
  }
}
