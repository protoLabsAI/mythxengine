/**
 * First-run setup page script.
 *
 * Prompts for Anthropic API key and optional LangGraph URL,
 * persists them via IPC, then launches the main app.
 */

const apiKeyInput = document.getElementById('apiKey') as HTMLInputElement;
const langGraphInput = document.getElementById('langGraphUrl') as HTMLInputElement;
const apiKeyError = document.getElementById('apiKeyError') as HTMLElement;
const saveBtn = document.getElementById('saveBtn') as HTMLButtonElement;
const skipBtn = document.getElementById('skipBtn') as HTMLButtonElement;

function validateApiKey(key: string): boolean {
  return key.startsWith('sk-ant-') && key.length > 20;
}

async function save() {
  const apiKey = apiKeyInput.value.trim();
  const langGraphUrl = langGraphInput.value.trim();

  if (!validateApiKey(apiKey)) {
    apiKeyError.style.display = 'block';
    apiKeyInput.focus();
    return;
  }

  apiKeyError.style.display = 'none';
  saveBtn.disabled = true;
  saveBtn.textContent = 'Launching...';

  await window.electronAPI?.setApiKey(apiKey);
  if (langGraphUrl) {
    await window.electronAPI?.setLangGraphUrl(langGraphUrl);
  }
  await window.electronAPI?.completeSetup();
}

apiKeyInput.addEventListener('input', () => {
  apiKeyError.style.display = 'none';
});

saveBtn.addEventListener('click', save);

skipBtn.addEventListener('click', async () => {
  skipBtn.disabled = true;
  saveBtn.disabled = true;
  // Launch without saving any config — env vars used as fallback
  await window.electronAPI?.completeSetup();
});

// Allow Enter to submit
apiKeyInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') save();
});
langGraphInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') save();
});

export {};
