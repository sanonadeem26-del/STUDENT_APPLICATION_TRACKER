
import process from 'node:process';
import { createClient } from '@supabase/supabase-js';
import { generateApplicationDraft } from './aiProviders/ollama.js';

const MAX_APPLICATION_TYPE_LENGTH = 100;
const MAX_EXPLANATION_LENGTH = 1500;
const MAX_SUBJECT_LENGTH = 160;
const MAX_DESCRIPTION_LENGTH = 3000;
const MAX_LIST_ITEMS = 10;

function sendError(res, status, message) {
  return res.status(status).json({ error: message });
}

function cleanStringList(value) {
  if (!Array.isArray(value)) return [];

  return value
    .filter(item => typeof item === 'string')
    .map(item => item.trim())
    .filter(Boolean)
    .slice(0, MAX_LIST_ITEMS);
}

export async function generateApplicationHandler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendError(res, 405, 'Only POST requests are supported.');
  }

  const authorization =
    req.headers?.authorization ||
    req.get?.('authorization') ||
    '';

  const tokenMatch = authorization.match(/^Bearer\s+(.+)$/i);

  if (!tokenMatch) {
    return sendError(
      res,
      401,
      'Sign in again to generate an application draft.'
    );
  }

  const applicationType =
    typeof req.body?.application_type === 'string'
      ? req.body.application_type.trim()
      : '';

  const explanation =
    typeof req.body?.explanation === 'string'
      ? req.body.explanation.trim()
      : '';

  const conversation = Array.isArray(req.body?.conversation)
    ? req.body.conversation
      .filter(item =>
        item &&
        ['assistant', 'student'].includes(item.role) &&
        typeof item.content === 'string'
      )
      .slice(-12)
      .map(item => ({
        role: item.role,
        content: item.content.trim().slice(0, 1500),
      }))
    : [];

  if (
    !applicationType ||
    applicationType.length > MAX_APPLICATION_TYPE_LENGTH
  ) {
    return sendError(
      res,
      400,
      `Application type is required and must be ${MAX_APPLICATION_TYPE_LENGTH} characters or fewer.`
    );
  }

  if (
    explanation.length < 10 ||
    explanation.length > MAX_EXPLANATION_LENGTH
  ) {
    return sendError(
      res,
      400,
      `Please provide an explanation between 10 and ${MAX_EXPLANATION_LENGTH} characters.`
    );
  }

  const {
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY,
  } = process.env;

  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) {
    return sendError(
      res,
      503,
      'Application writing is not configured on the server.'
    );
  }

  try {
    const accessToken = tokenMatch[1];

    const authClient = createClient(
      SUPABASE_URL,
      SUPABASE_PUBLISHABLE_KEY,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    );

    const {
      data: authData,
      error: authError,
    } = await authClient.auth.getUser(accessToken);

    if (authError || !authData.user) {
      return sendError(
        res,
        401,
        'Your session is invalid or expired. Please sign in again.'
      );
    }

    const userClient = createClient(
      SUPABASE_URL,
      SUPABASE_PUBLISHABLE_KEY,
      {
        global: {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        },
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      }
    );

    const {
      data: student,
      error: profileError,
    } = await userClient
      .from('students')
      .select('id')
      .eq('id', authData.user.id)
      .maybeSingle();

    if (profileError) {
      return sendError(
        res,
        500,
        'Unable to verify student access. Please try again.'
      );
    }

    if (!student) {
      return sendError(
        res,
        403,
        'A student account is required to generate an application draft.'
      );
    }

    const draftContent = await generateApplicationDraft({
      applicationType,
      explanation,
      conversation,
    });

    let draft;

    try {
      draft = JSON.parse(draftContent);
    } catch {
      return sendError(
        res,
        502,
        'The AI returned an invalid draft. Please try again.'
      );
    }

    if (draft.needs_more_information === true) {
      const question =
        typeof draft.follow_up_question === 'string'
          ? draft.follow_up_question.trim().slice(0, 500)
          : '';

      if (!question) {
        return sendError(
          res,
          502,
          'The AI could not form a follow-up question. Please try again.'
        );
      }

      return res.status(200).json({
        needs_more_information: true,
        follow_up_question: question,
      });
    }

    if (draft.needs_more_information !== false) {
      return sendError(
        res,
        502,
        'The AI returned an unexpected clarification response. Please try again.'
      );
    }

    if (
      typeof draft.subject !== 'string' ||
      !draft.subject.trim() ||
      draft.subject.trim().length > MAX_SUBJECT_LENGTH ||
      typeof draft.description !== 'string' ||
      !draft.description.trim() ||
      draft.description.trim().length > MAX_DESCRIPTION_LENGTH
    ) {
      return sendError(
        res,
        502,
        'The AI returned a draft in an unexpected format. Please try again.'
      );
    }

    const allowedUrgencies = ['Low', 'Normal', 'High'];

    const urgency = allowedUrgencies.includes(draft.urgency)
      ? draft.urgency
      : 'Normal';

    return res.status(200).json({
      needs_more_information: false,
      follow_up_question: '',
      subject: draft.subject.trim(),

      // AI response uses description.
      // The frontend must save this value into applications.content.
      description: draft.description.trim(),

      urgency,
      mistakes: cleanStringList(draft.mistakes),
      suggestions: cleanStringList(draft.suggestions),
      missing_information: cleanStringList(
        draft.missing_information
      ),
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
      return sendError(
        res,
        503,
        'AI writing could not authenticate with the provider. Please contact support.'
      );
    }

    return sendError(
      res,
      502,
      'Draft generation failed. Please try again in a moment.'
    );
  }
}
