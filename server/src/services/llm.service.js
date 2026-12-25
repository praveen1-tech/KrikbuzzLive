const env = require('../config/env');

function hasLlmConfigured() {
  return Boolean(env.geminiApiKey || env.groqApiKey || env.openrouterApiKey);
}

async function callGemini({ systemPrompt, userPrompt, temperature = 0.2, maxOutputTokens = 256 }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    env.geminiModel
  )}:generateContent?key=${encodeURIComponent(env.geminiApiKey)}`;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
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
    throw new Error(`Gemini HTTP ${res.status}`);
  }

  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  return typeof text === 'string' ? text.trim() : null;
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
    throw new Error(`LLM HTTP ${res.status}`);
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
      return await callGemini({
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
