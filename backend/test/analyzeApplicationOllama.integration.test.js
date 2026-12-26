import 'dotenv/config';
import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeApplicationText } from '../aiProviders/ollama.js';

const model = process.env.OLLAMA_MODEL || 'qwen3:4b';

function assertAnalysisShape(result) {
  for (const key of [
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
  ]) assert.ok(Object.hasOwn(result, key), `Missing analysis field: ${key}`);
  assert.ok(['Low', 'Normal', 'High'].includes(result.urgency_recommendation));
}

test('qwen analyzes an application without an attachment', { timeout: 180000 }, async () => {
  assert.equal(model, 'qwen3:4b');
  const result = await analyzeApplicationText({
    application_type: 'Medical leave',
    subject: 'Request for five days of leave',
    content: 'I request five days of leave for a medical appointment. No document is attached.',
    ai_category: null,
    ai_summary: null,
    document_text: '',
    document_notes: [],
  });
  assertAnalysisShape(result);
});

test('qwen receives extracted PDF evidence with application text', { timeout: 180000 }, async () => {
  assert.equal(model, 'qwen3:4b');
  const result = await analyzeApplicationText({
    application_type: 'Medical leave',
    subject: 'Request for five days of leave',
    content: 'I request five days of leave for a medical appointment and attached a supporting note.',
    ai_category: null,
    ai_summary: null,
    document_text: 'Synthetic test PDF: the note recommends rest for five days. No diagnosis is stated.',
    document_notes: [],
  });
  assertAnalysisShape(result);
  const evidence = [
    result.application_summary,
    ...result.important_information,
    ...result.unclear_details,
  ].join(' ').toLowerCase();
  assert.match(evidence, /five days|5 days/);
});
