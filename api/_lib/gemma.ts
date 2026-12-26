import { z } from 'zod';

const UnitEnum = z.enum(['kg', 'g', 'l', 'ml', 'pcs', 'dozen', 'packet', 'box', 'carton']);

export const BillExtractSchema = z.object({
  document_type: z.enum(['printed_bill', 'handwritten_list', 'shelf_photo', 'product_box', 'unknown']).catch('unknown'),
  items: z.array(z.object({
    raw_text: z.string().max(200),
    name_guess: z.string().max(120),
    quantity: z.number().nonnegative().nullable(),
    unit: UnitEnum.nullable().catch(null),
    confidence: z.number().min(0).max(1).catch(0.5),
  })).max(80),
  warnings: z.array(z.string()).default([]),
});

export type BillExtractResult = z.infer<typeof BillExtractSchema>;

export const SmartAddSchema = z.object({
  names: z.object({
    hi: z.string(),
    en: z.string(),
    hinglish: z.string(),
  }),
  aliases: z.array(z.string()).default([]),
  category: z.enum([
    'staples', 'oil_ghee', 'pulses', 'spices', 'snacks', 'biscuits',
    'beverages', 'dairy', 'personal_care', 'household',
    'stationery_paper', 'stationery_writing',
    'hardware_tools', 'hardware_fasteners', 'electrical', 'other',
  ]).catch('other'),
  base_unit: z.enum(['g', 'ml', 'pcs']).catch('pcs'),
  uncertain: z.boolean().default(false),
});

export type SmartAddResult = z.infer<typeof SmartAddSchema>;

export function cleanJsonOutput(raw: string): string {
  let cleaned = raw.trim();
  // Strip ```json and ``` markdown code blocks if present
  if (cleaned.includes('```')) {
    const match = cleaned.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
    if (match) cleaned = match[1].trim();
  }
  // If there's reasoning text before or after the JSON, slice from first '{' to last '}'
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    return cleaned.slice(firstBrace, lastBrace + 1).trim();
  }
  return cleaned.trim();
}

const status = {
  configuration: 503, invalid_key: 503, permission_denied: 503, key_restricted: 503,
  model_unavailable: 503, request_rejected: 502, rate_limit: 429, timeout: 504,
  network: 502, provider_unavailable: 503, blocked: 422, truncated: 502,
  empty_response: 502, invalid_output: 502, unexpected: 500,
} as const;
type Code = keyof typeof status;

class ServiceError extends Error {
  constructor(readonly code: Code) { super(code); }
}

export function failure(error: unknown) {
  const code = error instanceof ServiceError ? error.code : 'unexpected';
  return { status: status[code], code };
}

async function classify(response: Response): Promise<Code> {
  const {status: http} = response;
  if (http === 429) return 'rate_limit';
  if (http === 404) return 'model_unavailable';
  if (http === 401) return 'invalid_key';
  if (http >= 500) return 'provider_unavailable';
  const body = await response.json().catch(() => null);
  const details = body?.error?.details;
  if (Array.isArray(details)) {
    for (const detail of details) {
      if (detail?.reason === 'API_KEY_INVALID' || detail?.reason === 'API_KEY_EXPIRED') return 'invalid_key';
      if (/^API_KEY_.*BLOCKED$/.test(detail?.reason ?? '')) return 'key_restricted';
    }
  }
  return http === 403 ? 'permission_denied' : 'request_rejected';
}

export async function callGeminiApi<T>(
  schema: z.ZodType<T>,
  prompt: string,
  base64Data?: string,
  mimeType: string = 'image/jpeg'
): Promise<T> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new ServiceError('configuration');
  }

  const primaryModel = process.env.GEMMA_MODEL?.trim().replace(/^models\//, '') || 'gemma-4-26b-a4b-it';
  const fallbackModel = process.env.GEMMA_FALLBACK_MODEL?.trim().replace(/^models\//, '') || 'gemma-4-31b-it';
  const textTimeout = Math.max(1000, Math.min(13000, Number(process.env.GEMMA_TIMEOUT_MS) || 13000));
  // Leave headroom for the fallback and response serialization in the 60s image function.
  const imageTimeout = Math.max(15000, Math.min(38000, Number(process.env.GEMMA_IMAGE_TIMEOUT_MS) || 38000));

  const parts: any[] = [{ text: prompt }];
  if (base64Data) {
    // Strip header if data URI is passed
    const cleanBase64 = base64Data.replace(/^data:image\/[a-z]+;base64,/, '');
    parts.push({
      inline_data: {
        mime_type: mimeType,
        data: cleanBase64,
      },
    });
  }

  const requestBody = {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      temperature: 0,
      maxOutputTokens: base64Data ? 8192 : 2048,
    },
  };

  const executeCall = async (model: string): Promise<T> => {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    const controller = new AbortController();
    const timeoutMs = base64Data ? (model === primaryModel ? imageTimeout : 15000) : textTimeout;
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(requestBody),
        signal: controller.signal,
      });

      if (!response.ok) throw new ServiceError(await classify(response));
      const json = await response.json();
      const candidate = json.candidates?.[0];
      if (json.promptFeedback?.blockReason || candidate?.finishReason === 'SAFETY') throw new ServiceError('blocked');
      if (candidate?.finishReason === 'MAX_TOKENS') throw new ServiceError('truncated');
      const parts = candidate?.content?.parts;
      const answer = Array.isArray(parts) ? parts
        .filter(part => !part?.thought && typeof part?.text === 'string')
        .map(part => part.text).join('') : '';
      if (!answer.trim()) throw new ServiceError('empty_response');
      try {
        return schema.parse(JSON.parse(cleanJsonOutput(answer)));
      } catch {
        throw new ServiceError('invalid_output');
      }
    } catch (error) {
      if (error instanceof ServiceError) throw error;
      throw new ServiceError(controller.signal.aborted ? 'timeout' : 'network');
    } finally {
      clearTimeout(timeout);
    }
  };

  for (const model of new Set([primaryModel, fallbackModel])) {
    try {
      return await executeCall(model);
    } catch (error) {
      const {code} = failure(error);
      console.warn('gemma.request', { code, attempt: model === primaryModel ? 'primary' : 'fallback' });
      if (model === fallbackModel || ['invalid_key','permission_denied','key_restricted','blocked'].includes(code)) throw error;
    }
  }
  throw new ServiceError('configuration');
}
