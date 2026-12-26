
// import process from 'node:process';

// const APPLICATION_DRAFT_SCHEMA = {
//   type: 'object',
//   properties: {
//     needs_more_information: { type: 'boolean' },
//     follow_up_question: { type: 'string' },
//     subject: { type: 'string' },
//     description: { type: 'string' },
//     urgency: {
//       type: 'string',
//       enum: ['Low', 'Normal', 'High'],
//     },
//     mistakes: {
//       type: 'array',
//       items: { type: 'string' },
//     },
//     suggestions: {
//       type: 'array',
//       items: { type: 'string' },
//     },
//     missing_information: {
//       type: 'array',
//       items: { type: 'string' },
//     },
//   },
//   required: [
//     'needs_more_information',
//     'follow_up_question',
//     'subject',
//     'description',
//     'urgency',
//     'mistakes',
//     'suggestions',
//     'missing_information',
//   ],
//   additionalProperties: false,
// };

// const DRAFT_INSTRUCTIONS = [
//   'You are a professional university application writing assistant.',
//   'Review the student explanation and prepare a formal university application.',
//   'Before drafting, check whether the explanation contains enough information to understand the request and write it accurately.',
//   'If a key fact needed for this application type is missing, set needs_more_information to true, ask one concise, specific follow-up question, and leave subject and description empty.',
//   'For leave, attendance, fee, withdrawal, or other date-related requests, do not ask a follow-up question only to obtain a missing date. Put a clear editable placeholder such as [Add date(s)] or [Add date range] in the application description wherever the date belongs.',
//   'Do not include a complimentary closing, signature, student name, roll number, or email in the generated description. The preview adds the student signature separately.',
//   'Ask at most one follow-up question per turn. Use the conversation history and do not repeat questions already answered.',
//   'If enough information is available, set needs_more_information to false and follow_up_question to an empty string, then produce the complete draft.',
//   'Use only facts explicitly provided by the student.',
//   'Never invent or infer names, student numbers, dates, medical conditions, events, documents, circumstances, or other facts.',
//   'Generate a concise, professional subject.',
//   'Rewrite the explanation into a clear, polite, well-structured formal application.',
//   'Paragraphing is required: format the application description as at least three short, readable paragraphs (opening/request, relevant details, and closing request), separating paragraphs with a blank line. Do not return the whole application as one block.',
//   'End the application body with a polite thank-you sentence, such as: Thank you for considering my request.',
//   'Check the original explanation for spelling, grammar, unclear wording, and tone mistakes.',
//   'Put only actual issues found in the original explanation in mistakes.',
//   'Give practical improvements in suggestions.',
//   'List important details that appear necessary but were not provided in missing_information. Do not assume they are true.',
//   'Determine urgency from the facts explicitly provided. High means an explicitly time-critical or serious matter; Normal means an ordinary request; Low means a non-urgent request.',
//   'Do not classify an application as High merely because the student uses emotional language.',
//   'Do not make administrative decisions or recommend automatic approval or rejection.',
//   'If there are no mistakes, return an empty mistakes array.',
//   'If no important information is missing, return an empty missing_information array.',
//   'Return only data matching the requested JSON schema.',
// ].join(' ');

// export async function generateApplicationDraft({
//   applicationType,
//   explanation,
//   conversation = [],
// }) {
//   const baseUrl = (
//     process.env.OLLAMA_BASE_URL || 'http://localhost:11434'
//   ).replace(/\/+$/, '');

//   const model = process.env.OLLAMA_MODEL || 'qwen3:4b';

//   const response = await fetch(`${baseUrl}/api/chat`, {
//     method: 'POST',
//     headers: {
//       'Content-Type': 'application/json',
//     },
//     signal: AbortSignal.timeout(120000),
//     body: JSON.stringify({
//       model,
//       stream: false,
//       think: false,
//       format: APPLICATION_DRAFT_SCHEMA,
//       messages: [
//         {
//           role: 'system',
//           content: DRAFT_INSTRUCTIONS,
//         },
//         {
//           role: 'user',
//           content: JSON.stringify({
//             application_type: applicationType,
//             student_explanation: explanation,
//             conversation,
//           }),
//         },
//       ],
//     }),
//   });

//   if (!response.ok) {
//     const error = new Error(
//       `Ollama returned HTTP ${response.status}.`
//     );
//     error.status = response.status;
//     throw error;
//   }

//   const result = await response.json();
//   const draftContent = result?.message?.content;

//   if (
//     typeof draftContent !== 'string' ||
//     !draftContent.trim()
//   ) {
//     throw new Error('Ollama returned no application draft content.');
//   }

//   return draftContent;
// }

// export async function generateApplicationSummary(applications) {
//   const baseUrl = (process.env.OLLAMA_BASE_URL || 'http://localhost:11434').replace(/\/$/, '');
//   const model = process.env.OLLAMA_MODEL || 'qwen3:4b';
//   const response = await fetch(`${baseUrl}/api/chat`, {
//     method: 'POST',
//     headers: { 'Content-Type': 'application/json' },
//     signal: AbortSignal.timeout(120000),
//     body: JSON.stringify({
//       model,
//       stream: false,
//       think: false,
//       messages: [
//         { role: 'system', content: 'Summarize this application list for a university staff member. State total count, status breakdown, urgent items, and common request types. Keep it concise and factual. Never invent facts or include unnecessary personal data. If the list is empty, say there are no applications.' },
//         { role: 'user', content: JSON.stringify(applications) },
//       ],
//     }),
//   });
//   if (!response.ok) throw new Error(`Ollama returned HTTP ${response.status}.`);
//   const result = await response.json();
//   const summary = result?.message?.content?.trim();
//   if (!summary) throw new Error('Ollama returned an empty summary.');
//   return summary;
// }



import process from 'node:process';

const APPLICATION_DRAFT_SCHEMA = {
  type: 'object',
  properties: {
    needs_more_information: { type: 'boolean' },
    follow_up_question: { type: 'string' },
    subject: { type: 'string' },
    description: { type: 'string' },
    urgency: {
      type: 'string',
      enum: ['Low', 'Normal', 'High'],
    },
    mistakes: {
      type: 'array',
      items: { type: 'string' },
    },
    suggestions: {
      type: 'array',
      items: { type: 'string' },
    },
    missing_information: {
      type: 'array',
      items: { type: 'string' },
    },
  },
  required: [
    'needs_more_information',
    'follow_up_question',
    'subject',
    'description',
    'urgency',
    'mistakes',
    'suggestions',
    'missing_information',
  ],
  additionalProperties: false,
};

const DRAFT_INSTRUCTIONS = [
  'You are a professional university application writing assistant.',
  'Review the student explanation and prepare a formal university application.',
  'Before drafting, check whether the explanation contains enough information to understand the request and write it accurately.',
  'If a key fact needed for this application type is missing, set needs_more_information to true, ask one concise, specific follow-up question, and leave subject and description empty.',
  'For leave, attendance, fee, withdrawal, or other date-related requests, do not ask a follow-up question only to obtain a missing date. Put a clear editable placeholder such as [Add date(s)] or [Add date range] in the application description wherever the date belongs.',
  'Do not include a complimentary closing, signature, student name, roll number, or email in the generated description. The preview adds the student signature separately.',
  'Ask at most one follow-up question per turn. Use the conversation history and do not repeat questions already answered.',
  'If enough information is available, set needs_more_information to false and follow_up_question to an empty string, then produce the complete draft.',
  'Use only facts explicitly provided by the student.',
  'Never invent or infer names, student numbers, dates, medical conditions, events, documents, circumstances, or other facts.',
  'Generate a concise, professional subject.',
  'Rewrite the explanation into a clear, polite, well-structured formal application.',
  'Paragraphing is required: format the application description as at least three short, readable paragraphs (opening/request, relevant details, and closing request), separating paragraphs with a blank line. Do not return the whole application as one block.',
  'End the application body with a polite thank-you sentence, such as: Thank you for considering my request.',
  'Check the original explanation for spelling, grammar, unclear wording, and tone mistakes.',
  'Put only actual issues found in the original explanation in mistakes.',
  'Give practical improvements in suggestions.',
  'List important details that appear necessary but were not provided in missing_information. Do not assume they are true.',
  'Determine urgency from the facts explicitly provided. High means an explicitly time-critical or serious matter; Normal means an ordinary request; Low means a non-urgent request.',
  'Do not classify an application as High merely because the student uses emotional language.',
  'Do not make administrative decisions or recommend automatic approval or rejection.',
  'If there are no mistakes, return an empty mistakes array.',
  'If no important information is missing, return an empty missing_information array.',
  'Return only data matching the requested JSON schema.',
].join(' ');

const OLLAMA_BASE_URL = (
  process.env.OLLAMA_BASE_URL || 'http://localhost:11434'
).replace(/\/+$/, '');

const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'qwen3:4b';

const APPLICATION_ANALYSIS_SCHEMA = {
  type: 'object',
  properties: {
    application_summary: { type: 'string' },
    main_issue: { type: 'string' },
    detected_category: { type: 'string' },
    important_information: { type: 'array', items: { type: 'string' } },
    missing_information: { type: 'array', items: { type: 'string' } },
    unclear_details: { type: 'array', items: { type: 'string' } },
    suggested_questions: { type: 'array', items: { type: 'string' } },
    recommended_next_steps: { type: 'array', items: { type: 'string' } },
    urgency_recommendation: { type: 'string', enum: ['Low', 'Normal', 'High'] },
    urgency_reasoning: { type: 'string' },
  },
  required: [
    'application_summary',
    'main_issue',
    'detected_category',
    'important_information',
    'missing_information',
    'unclear_details',
    'suggested_questions',
    'recommended_next_steps',
    'urgency_recommendation',
    'urgency_reasoning',
  ],
  additionalProperties: false,
};

export async function analyzeApplicationText(application) {
  const response = await fetch(`${OLLAMA_BASE_URL}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(120000),
    body: JSON.stringify({
      model: OLLAMA_MODEL,
      stream: false,
      think: false,
      format: APPLICATION_ANALYSIS_SCHEMA,
      options: { temperature: 0.2 },
      messages: [
        {
          role: 'system',
          content: [
            'Analyze one university application for a staff reviewer using only the supplied text fields.',
            'Use subject and application_type as context and content as the student request.',
            'Use extracted PDF text as supporting evidence when present. Separate application claims from details explicitly shown in documents.',
            'Do not assume attachments exist or use information from documents.',
            'Do not invent facts. Distinguish information that is explicitly present, missing, or unclear.',
            'Identify relevant document evidence in important_information, missing or unclear evidence in the corresponding existing fields, and inconsistencies between the application and documents in unclear_details.',
            'Do not infer a diagnosis or medical fact that is not explicitly readable in the document.',
            'The detected category should be a concise category inferred from the request; use the application type as context, but note uncertainty when needed.',
            'Suggested questions should ask only for details that are genuinely missing or unclear. Return empty arrays when there are none.',
            'Recommended next steps are suggestions for staff review only. Never decide or imply automatic approval or rejection.',
            'Recommend urgency as Low, Normal, or High based on the application and readable document evidence. Explain the evidence-based reason in urgency_reasoning. Do not change the application decision.',
            'If document notes say OCR is unavailable or a PDF could not be read, state that limitation in unclear_details and do not guess its contents.',
            'Existing AI category and summary are unverified context. Check them against the current application text and do not treat them as facts.',
            'Return only JSON matching the requested schema.',
          ].join(' '),
        },
        {
          role: 'user',
          content: JSON.stringify({
            subject: application.subject,
            application_type: application.application_type,
            content: application.content,
            existing_ai_category: application.ai_category,
            existing_ai_summary: application.ai_summary,
            extracted_pdf_text: application.document_text || '',
            document_notes: application.document_notes || [],
          }),
        },
      ],
    }),
  });

  if (!response.ok) {
    console.error('Ollama application analysis error:', response.status);
    throw new Error(`Ollama returned HTTP ${response.status}.`);
  }

  const result = await response.json();
  const rawAnalysis = result?.message?.content;
  let analysis;
  try {
    analysis = JSON.parse(rawAnalysis);
  } catch {
    throw new Error('Ollama returned invalid application analysis.');
  }

  const requiredStrings = [
    'application_summary',
    'main_issue',
    'detected_category',
    'urgency_recommendation',
    'urgency_reasoning',
  ];
  const requiredArrays = [
    'important_information',
    'missing_information',
    'unclear_details',
    'suggested_questions',
    'recommended_next_steps',
  ];
  if (
    !analysis ||
    requiredStrings.some(key => typeof analysis[key] !== 'string') ||
    requiredArrays.some(key => !Array.isArray(analysis[key]))
  ) {
    throw new Error('Ollama returned incomplete application analysis.');
  }

  return analysis;
}

export async function generateApplicationDraft({
  applicationType,
  explanation,
  conversation = [],
}) {
  const response = await fetch(`${OLLAMA_BASE_URL}/api/chat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    signal: AbortSignal.timeout(120000),
    body: JSON.stringify({
      model: OLLAMA_MODEL,
      stream: false,
      think: false,
      format: APPLICATION_DRAFT_SCHEMA,
      messages: [
        {
          role: 'system',
          content: DRAFT_INSTRUCTIONS,
        },
        {
          role: 'user',
          content: JSON.stringify({
            application_type: applicationType,
            student_explanation: explanation,
            conversation,
          }),
        },
      ],
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error('Ollama draft error:', response.status, errorText);

    throw new Error(`Ollama returned HTTP ${response.status}.`);
  }

  const result = await response.json();
  const draftContent = result?.message?.content;

  if (
    typeof draftContent !== 'string' ||
    !draftContent.trim()
  ) {
    throw new Error('Ollama returned no application draft content.');
  }

  return draftContent;
}

// ==========================================
// AI APPLICATION SUMMARIZER
// ==========================================

export async function generateApplicationSummary(applications) {
  console.log('================================');
  console.log('AI APPLICATION SUMMARIZER');
  console.log('Model:', OLLAMA_MODEL);
  console.log('Applications:', applications.length);
  console.log('================================');

  const response = await fetch(`${OLLAMA_BASE_URL}/api/chat`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    signal: AbortSignal.timeout(300000),
    body: JSON.stringify({
      model: OLLAMA_MODEL,
      stream: false,
      think: false,
      keep_alive: '10m',
      options: {
        temperature: 0.2,
      },
      messages: [
        {
          role: 'system',
          content: `
You are an expert university administrative assistant.

Analyze the supplied student applications and create a concise,
professional report for university staff.

Include these sections:

1. TOTAL APPLICATIONS
State the total number of applications.

2. STATUS BREAKDOWN
Count applications by their current status.

3. URGENT APPLICATIONS
Identify applications marked High urgency.
Mention their subjects and statuses.

4. COMMON APPLICATION TYPES
Identify the most frequent application categories.

5. PENDING APPLICATIONS
Highlight applications that require staff attention.

6. OVERALL OBSERVATIONS
Provide useful observations about the application workload.

RULES:
- Only use information supplied in the records.
- Never invent information or statistics.
- Do not make approval or rejection decisions.
- Avoid unnecessarily exposing personal student information.
- If the application list is empty, clearly state that there are no applications.
- Use clear headings and readable formatting.
          `.trim(),
        },
        {
          role: 'user',
          content: JSON.stringify(applications),
        },
      ],
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();

    console.error(
      'OLLAMA SUMMARY HTTP ERROR:',
      response.status,
      errorText
    );

    throw new Error(
      `Ollama returned HTTP ${response.status}: ${errorText}`
    );
  }

  const result = await response.json();

  const summary = result?.message?.content?.trim();

  if (!summary) {
    console.error('OLLAMA EMPTY RESPONSE:', result);

    throw new Error('Ollama returned an empty application summary.');
  }

  console.log('Application summary generated successfully.');

  return summary;
}
