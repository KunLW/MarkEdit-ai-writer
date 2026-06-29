import { MarkEdit, type LanguageModelResponse } from 'markedit-api';
import { instructions, generationOptions, provider, apiKey, model, baseURL } from './settings';

type ResponseCallback = (response: LanguageModelResponse) => void;

export interface LLMAvailability {
  unavailableReason?: string;
}

export interface LLMSession {
  availability(): Promise<LLMAvailability>;
  isResponding(): Promise<boolean>;
  respondTo(prompt: string): Promise<LanguageModelResponse>;
  streamResponseTo(prompt: string, callback: ResponseCallback): void;
}

export async function createSession(): Promise<LLMSession> {
  if (provider === 'apple') {
    return createAppleSession();
  }
  return createOpenAISession();
}

async function createAppleSession(): Promise<LLMSession> {
  const lm = MarkEdit.languageModel('Apple-Foundation-Models');
  const session = await lm.createSession({ instructions });

  return {
    availability: () => lm.availability(),
    isResponding: () => session.isResponding(),
    respondTo: prompt => session.respondTo(prompt, generationOptions),
    streamResponseTo: (prompt, callback) => session.streamResponseTo(prompt, generationOptions, callback),
  };
}

function createOpenAISession(): LLMSession {
  let responding = false;

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (apiKey) {
    headers['Authorization'] = `Bearer ${apiKey}`;
  }

  const temperature = generationOptions.temperature;
  const maxTokens = generationOptions.maximumResponseTokens;

  async function callAPI(prompt: string, stream: boolean, callback: ResponseCallback): Promise<void> {
    const body: Record<string, unknown> = {
      model,
      messages: [
        { role: 'system', content: instructions },
        { role: 'user', content: prompt },
      ],
      stream,
    };

    if (temperature !== undefined) {body['temperature'] = temperature;}
    if (maxTokens !== undefined) {body['max_tokens'] = maxTokens;}

    let response: Response;
    try {
      response = await fetch(`${baseURL}/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      });
    } catch (e) {
      callback({ error: String(e), done: true });
      return;
    }

    if (!response.ok) {
      let detail = `HTTP ${response.status}`;
      try {
        const data = await response.json() as { error?: { message?: string } };
        if (data.error?.message) {detail += `: ${data.error.message}`;}
      } catch {
        // ignore parse error, use status only
      }
      callback({ error: detail, done: true });
      return;
    }

    if (!stream) {
      const data = await response.json() as { choices?: { message?: { content?: string } }[] };
      const content = data.choices?.[0]?.message?.content ?? '';
      callback({ content, done: true });
      return;
    }

    // SSE streaming
    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    let accumulated = '';
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) {break;}

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        if (!line.startsWith('data: ')) {continue;}
        const data = line.slice(6).trim();
        if (data === '[DONE]') {
          callback({ done: true });
          return;
        }
        try {
          const parsed = JSON.parse(data) as { choices?: { delta?: { content?: string } }[] };
          const delta = parsed.choices?.[0]?.delta?.content;
          if (delta) {
            accumulated += delta;
            callback({ content: accumulated, done: false });
          }
        } catch {
          // ignore malformed SSE lines
        }
      }
    }

    callback({ done: true });
  }

  return {
    availability: async () => ({}),
    isResponding: async () => responding,

    respondTo: async prompt => {
      responding = true;
      let result: LanguageModelResponse = { done: true };
      await callAPI(prompt, false, r => { result = r; });
      responding = false;
      return result;
    },

    streamResponseTo: (prompt, callback) => {
      responding = true;
      void callAPI(prompt, true, r => {
        if (r.done) {responding = false;}
        callback(r);
      });
    },
  };
}
