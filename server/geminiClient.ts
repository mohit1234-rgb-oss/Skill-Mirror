import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';

export const PRIMARY_GEMINI_MODEL = 'gemini-4-hydrogen';
export const FALLBACK_GEMINI_MODEL = 'gemini-3.5-flash-lite';

export type GeminiErrorCategory = 'quota' | 'invalid-key' | 'other';

const PRIMARY_COOLDOWN_MS = 5 * 60 * 1000;
const primaryCooldownByKey = new Map<string, number>();

function getApiKeyHash(key: string): string {
  return crypto.createHash('sha256').update(key).digest('hex').slice(0, 16);
}

export function hasConfiguredGeminiApiKey(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY' && key.length >= 12);
}

export function getGeminiClient(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY' || key.length < 12) {
    return null;
  }
  return new GoogleGenAI({
    apiKey: key,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export function classifyGeminiError(err: unknown): GeminiErrorCategory {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  const status =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : NaN;

  if (
    status === 429 ||
    msg.includes('429') ||
    msg.includes('resource_exhausted') ||
    msg.includes('rate limit') ||
    msg.includes('quota')
  ) {
    return 'quota';
  }

  if (
    status === 400 ||
    status === 403 ||
    msg.includes('api_key_invalid') ||
    msg.includes('permission_denied') ||
    msg.includes('api key not valid') ||
    msg.includes('invalid api key')
  ) {
    return 'invalid-key';
  }

  return 'other';
}

type InteractionCreateParams = Parameters<GoogleGenAI['interactions']['create']>[0] & {
  stream?: false;
};
type InteractionRequestOptions = Parameters<GoogleGenAI['interactions']['create']>[1];
type RawInteractionReturn = Awaited<ReturnType<GoogleGenAI['interactions']['create']>>;
export type InteractionResponse = Exclude<RawInteractionReturn, AsyncIterable<unknown>>;

export async function runGeminiInteractionWithFallback(params: {
  ai: GoogleGenAI;
  timeoutMs: number;
  buildRequest: (model: string, isFallbackModel: boolean) => InteractionCreateParams;
}): Promise<{ interaction: InteractionResponse; modelUsed: string }> {
  const rawKey = process.env.GEMINI_API_KEY?.trim() || '';
  const keyHash = rawKey ? getApiKeyHash(rawKey) : '';
  const now = Date.now();
  const primaryInCooldown = Boolean(keyHash && (primaryCooldownByKey.get(keyHash) ?? 0) > now);

  const models: Array<{ model: string; isFallback: boolean }> = primaryInCooldown
    ? [{ model: FALLBACK_GEMINI_MODEL, isFallback: true }]
    : [
        { model: PRIMARY_GEMINI_MODEL, isFallback: false },
        { model: FALLBACK_GEMINI_MODEL, isFallback: true },
      ];

  let lastError: unknown;

  for (let i = 0; i < models.length; i += 1) {
    const { model, isFallback } = models[i];
    const hasMoreModels = i < models.length - 1;
    const attemptTimeoutMs = hasMoreModels ? Math.min(params.timeoutMs, 8000) : params.timeoutMs;
    const controller = new AbortController();
    let timeoutHandle: ReturnType<typeof setTimeout> | undefined;

    try {
      const requestOptions: InteractionRequestOptions = {
        signal: controller.signal,
        // Fail fast on the primary model when fallback is available instead of stalling on SDK 429 retries.
        maxRetries: hasMoreModels ? 0 : 1,
      };
      const reqPromise = params.ai.interactions.create(
        params.buildRequest(model, isFallback),
        requestOptions,
      );
      reqPromise.catch(() => {
        // Prevent unhandled rejection if timeout fires first.
      });
      const timeoutPromise = new Promise<never>((_resolve, reject) => {
        timeoutHandle = setTimeout(() => {
          controller.abort();
          reject(new Error(`Gemini request (${model}) timed out after ${attemptTimeoutMs}ms`));
        }, attemptTimeoutMs);
      });
      const interaction = (await Promise.race([reqPromise, timeoutPromise])) as InteractionResponse;
      if (isFallback && keyHash) {
        primaryCooldownByKey.set(keyHash, Date.now() + PRIMARY_COOLDOWN_MS);
      }
      return { interaction, modelUsed: model };
    } catch (err) {
      lastError = err;
      const category = classifyGeminiError(err);
      if (hasMoreModels && (category === 'quota' || category === 'other')) {
        if (keyHash) {
          primaryCooldownByKey.set(keyHash, Date.now() + PRIMARY_COOLDOWN_MS);
        }
        continue;
      }
      throw err;
    } finally {
      if (timeoutHandle !== undefined) clearTimeout(timeoutHandle);
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Gemini interaction failed.');
}
