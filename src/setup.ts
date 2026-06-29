import { MarkEdit } from 'markedit-api';

const STORAGE_KEY = 'markedit-ai-writer';

export function loadStoredSettings(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Record<string, string>;
  } catch {
    return {};
  }
}

function saveSettings(settings: Record<string, string>) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
}

export async function runSetup() {
  const current = loadStoredSettings();

  const provider = await MarkEdit.showTextBox({
    title: `Provider: apple / openai / openai-compatible (current: "${current['provider'] ?? 'apple'}")`,
  });
  if (provider === undefined) {
    return;
  }

  const next: Record<string, string> = { ...current, provider };

  if (provider !== 'apple') {
    const apiKey = await MarkEdit.showTextBox({
      title: `API key (current: "${current['apiKey'] ? '***' : 'not set'}")`,
    });
    if (apiKey === undefined) {
      return;
    }

    const model = await MarkEdit.showTextBox({
      title: `Model name, e.g. gpt-4o (current: "${current['model'] ?? 'gpt-4o'}")`,
    });
    if (model === undefined) {
      return;
    }

    if (apiKey) {
      next['apiKey'] = apiKey;
    }
    if (model) {
      next['model'] = model;
    }

    if (provider === 'openai-compatible') {
      const baseURL = await MarkEdit.showTextBox({
        title: `Base URL, e.g. http://localhost:11434/v1 (current: "${current['baseURL'] ?? 'not set'}")`,
      });
      if (baseURL === undefined) {
        return;
      }
      if (baseURL) {
        next['baseURL'] = baseURL;
      }
    }
  }

  saveSettings(next);
  MarkEdit.showAlert({
    title: 'Settings Saved',
    message: 'Please restart MarkEdit to apply the new provider settings.',
  });
}
