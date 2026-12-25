const env = require('../config/env');

function hasLlmConfigured() {
  return Boolean(env.geminiApiKey || env.groqApiKey || env.openrouterApiKey);
}

async function readErrorDetail(res) {
  try {
    const body = await res.json();
    return body?.error?.message || body?.message || '';
  } catch {
    return '';
  }
}

function extractInteractionText(data) {
  if (Array.isArray(data?.steps)) {
    const texts = [];
    for (const step of data.steps) {
      if (step?.type === 'model_output' && Array.isArray(step.content)) {
        for (const block of step.content) {
          if (block?.type === 'text' && typeof block.text === 'string') {
            texts.push(block.text);
          }
        }
      }
    }
    if (texts.length > 0) return texts.join('\n').trim();
  }

  // Fallback for legacy outputs / generateContent shapes
  if (Array.isArray(data?.outputs)) {
    const texts = data.outputs
      .filter((item) => item?.type === 'text' && typeof item.text === 'string')
      .map((item) => item.text);
    if (texts.length > 0) return texts.join('\n').trim();
  }

  const candidateText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  return typeof candidateText === 'string' ? candidateText.trim() : null;
}

function useInteractionsApi() {
  return (
    env.geminiApiKey.startsWith('AQ.') ||
    env.geminiModel.startsWith('gemini-4') ||
    env.geminiModel.startsWith('gemini-3')
  );
}

async function callGeminiInteractions({ systemPrompt, userPrompt, maxOutputTokens = 256 }) {
  const res = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': env.geminiApiKey,
    },
    signal: AbortSignal.timeout(env.aiTimeoutMs),
    body: JSON.stringify({
      model: env.geminiModel,
      system_instruction: systemPrompt,
      input: userPrompt,
      generation_config: {
        max_output_tokens: maxOutputTokens,
      },
    }),
  });

  if (!res.ok) {
    const detail = await readErrorDetail(res);
    throw new Error(`Gemini HTTP ${res.status}${detail ? `: ${detail}` : ''}`);
  }

  const data = await res.json();
  return extractInteractionText(data);
}

async function callGeminiGenerateContent({ systemPrompt, userPrompt, temperature = 0.2, maxOutputTokens = 256 }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    env.geminiModel
  )}:generateContent`;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': env.geminiApiKey,
    },
    signal: AbortSignal.timeout(env.aiTimeoutMs),
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig: {
        temperature,
        maxOutputTokens,
      },
    }),
  });

  if (!res.ok) {
    const detail = await readErrorDetail(res);
    throw new Error(`Gemini HTTP ${res.status}${detail ? `: ${detail}` : ''}`);
  }

  const data = await res.json();
  return extractInteractionText(data);
}

async function callOpenAiCompatible({ url, apiKey, model, systemPrompt, userPrompt, temperature = 0.2, maxTokens = 256 }) {
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    signal: AbortSignal.timeout(env.aiTimeoutMs),
    body: JSON.stringify({
      model,
      temperature,
      max_tokens: maxTokens,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  if (!res.ok) {
    const detail = await readErrorDetail(res);
    throw new Error(`LLM HTTP ${res.status}${detail ? `: ${detail}` : ''}`);
  }

  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content;
  return typeof text === 'string' ? text.trim() : null;
}

/**
 * Call the first configured LLM provider (Gemini, Groq, or OpenRouter).
 * Returns null if no provider is configured or if the remote call fails.
 */
async function generateText({ systemPrompt, userPrompt, temperature = 0.2, maxTokens = 256 }) {
  if (!hasLlmConfigured()) return null;

  try {
    if (env.geminiApiKey) {
      if (useInteractionsApi()) {
        return await callGeminiInteractions({
          systemPrompt,
          userPrompt,
          maxOutputTokens: maxTokens,
        });
      }
      return await callGeminiGenerateContent({
        systemPrompt,
        userPrompt,
        temperature,
        maxOutputTokens: maxTokens,
      });
    }
    if (env.groqApiKey) {
      return await callOpenAiCompatible({
        url: 'https://api.groq.com/openai/v1/chat/completions',
        apiKey: env.groqApiKey,
        model: env.groqModel,
        systemPrompt,
        userPrompt,
        temperature,
        maxTokens,
      });
    }
    if (env.openrouterApiKey) {
      return await callOpenAiCompatible({
        url: 'https://openrouter.ai/api/v1/chat/completions',
        apiKey: env.openrouterApiKey,
        model: env.openrouterModel,
        systemPrompt,
        userPrompt,
        temperature,
        maxTokens,
      });
    }
  } catch (err) {
    console.error('LLM request failed:', err.message);
  }

  return null;
}

module.exports = {
  hasLlmConfigured,
  generateText,
};
