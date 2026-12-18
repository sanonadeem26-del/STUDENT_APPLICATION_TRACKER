import process from 'node:process';
import { createClient } from '@supabase/supabase-js';
import { generateApplicationDraft } from './aiProviders/ollama.js';

const MAX_APPLICATION_TYPE_LENGTH = 100;
const MAX_EXPLANATION_LENGTH = 1500;
const MAX_SUBJECT_LENGTH = 160;
const MAX_DESCRIPTION_LENGTH = 3000;

function sendError(res, status, message) {
  return res.status(status).json({ error: message });
}

export async function generateApplicationHandler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendError(res, 405, 'Only POST requests are supported.');
  }

  const authorization = req.headers?.authorization || req.get?.('authorization') || '';
  const tokenMatch = authorization.match(/^Bearer\s+(.+)$/i);
  if (!tokenMatch) return sendError(res, 401, 'Sign in again to generate an application draft.');

  const applicationType = typeof req.body?.application_type === 'string' ? req.body.application_type.trim() : '';
  const explanation = typeof req.body?.explanation === 'string' ? req.body.explanation.trim() : '';
  if (!applicationType || applicationType.length > MAX_APPLICATION_TYPE_LENGTH) {
    return sendError(res, 400, `Application type is required and must be ${MAX_APPLICATION_TYPE_LENGTH} characters or fewer.`);
  }
  if (explanation.length < 10 || explanation.length > MAX_EXPLANATION_LENGTH) {
    return sendError(res, 400, `Please provide an explanation between 10 and ${MAX_EXPLANATION_LENGTH} characters.`);
  }

  const { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = process.env;
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
    return sendError(res, 503, 'Application writing is not configured on the server.');
  }
  try {
    const authClient = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authData, error: authError } = await authClient.auth.getUser(tokenMatch[1]);
    if (authError || !authData.user) return sendError(res, 401, 'Your session is invalid or expired. Please sign in again.');

    const userClient = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      global: { headers: { Authorization: `Bearer ${tokenMatch[1]}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: student, error: profileError } = await userClient
      .from('students')
      .select('id')
      .eq('id', authData.user.id)
      .maybeSingle();
    if (profileError) return sendError(res, 500, 'Unable to verify student access. Please try again.');
    if (!student) return sendError(res, 403, 'A student account is required to generate an application draft.');
    const draftContent = await generateApplicationDraft({
      applicationType,
      explanation,
    });

    let draft;
    try {
      draft = JSON.parse(draftContent);
    } catch {
      return sendError(res, 502, 'The AI returned an invalid draft. Please try again.');
    }
    if (typeof draft.subject !== 'string' || !draft.subject.trim()
      || draft.subject.trim().length > MAX_SUBJECT_LENGTH
      || typeof draft.description !== 'string' || !draft.description.trim()
      || draft.description.trim().length > MAX_DESCRIPTION_LENGTH) {
      return sendError(res, 502, 'The AI returned a draft in an unexpected format. Please try again.');
    }

    return res.status(200).json({
      subject: draft.subject.trim(),
      description: draft.description.trim(),
    });
  } catch (error) {
    const safeMessage = String(error?.message ?? '')
      .replace(/sk-[A-Za-z0-9_-]+/g, '[redacted-key]')
      .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
      .slice(0, 500);
    console.error('Application draft request failed', {
      name: error?.name ?? 'UnknownError',
      status: error?.status ?? null,
      code: error?.code ?? null,
      message: safeMessage,
    });
    if (error?.status === 401 || error?.status === 403) {
      return sendError(res, 503, 'AI writing could not authenticate with the provider. Please contact support.');
    }
    return sendError(res, 502, 'Draft generation failed. Please try again in a moment.');
  }
}
