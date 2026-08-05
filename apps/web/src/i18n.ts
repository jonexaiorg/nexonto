import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import enUS from './locales/en-US.json';
import zhCN from './locales/zh-CN.json';

const languageKey = 'nexonto.language';
const preferred = localStorage.getItem(languageKey);
const initialLanguage = preferred === 'zh-CN' || preferred === 'en-US' ? preferred : 'en-US';

void i18n.use(initReactI18next).init({
  resources: { 'en-US': { translation: enUS }, 'zh-CN': { translation: zhCN } },
  lng: initialLanguage,
  fallbackLng: 'en-US',
  interpolation: { escapeValue: false },
  returnNull: false,
  saveMissing: import.meta.env.DEV,
  missingKeyHandler: (_languages, _namespace, key) => {
    if (import.meta.env.DEV) console.warn(`Missing translation: ${key}`);
  },
});

export async function setLanguage(language: 'en-US' | 'zh-CN'): Promise<void> {
  localStorage.setItem(languageKey, language);
  await i18n.changeLanguage(language);
  document.documentElement.lang = language;
}

document.documentElement.lang = initialLanguage;
export default i18n;
