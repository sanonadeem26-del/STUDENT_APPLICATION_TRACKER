import process from 'node:process';

const APPLICATION_DRAFT_SCHEMA = {
  type: 'object',
  properties: {
    subject: { type: 'string' },
    description: { type: 'string' },
  },
  required: ['subject', 'description'],
  additionalProperties: false,
};

const DRAFT_INSTRUCTIONS = [
  'Write a formal, concise university application draft using only the facts explicitly provided by the student.',
  'Do not invent or infer personal details, dates, events, medical reasons, circumstances, documents, promises, or any other facts.',
  'Do not add names, student numbers, recipients, dates, or factual claims that were not provided.',
  'If information is missing, use neutral wording that does not require it. Do not add placeholders that imply facts.',
  'Return only a concise subject and a clearly structured description. The description should explain the request and politely ask for consideration without adding unsupported details.',
].join(' ');

export async function generateApplicationDraft({ applicationType, explanation }) {
  const baseUrl = (process.env.OLLAMA_BASE_URL || 'http://localhost:11434').replace(/\/+$/, '');
  const model = process.env.OLLAMA_MODEL || 'qwen3:4b';
  const response = await fetch(`${baseUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(120000),
    body: JSON.stringify({
      model,
      stream: false,
      think: false,
      format: APPLICATION_DRAFT_SCHEMA,
      messages: [
        { role: 'system', content: DRAFT_INSTRUCTIONS },
        {
          role: 'user',
          content: JSON.stringify({ application_type: applicationType, student_explanation: explanation }),
        },
      ],
    }),
  });

  if (!response.ok) {
    const error = new Error(`Ollama returned HTTP ${response.status}.`);
    error.status = response.status;
    throw error;
  }

  const result = await response.json();
  const draftContent = result?.message?.content;
  if (typeof draftContent !== 'string' || !draftContent.trim()) {
    throw new Error('Ollama returned no application draft content.');
  }

  return draftContent;
}
