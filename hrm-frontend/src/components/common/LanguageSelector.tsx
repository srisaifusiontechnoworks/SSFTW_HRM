import { Globe } from 'lucide-react';
import { useI18n, type SupportedLang } from '../../i18n/I18nContext';

export function LanguageSelector() {
  const { lang, setLang, t } = useI18n();

  return (
    <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 min-h-[44px]">
      <Globe className="h-4 w-4 text-slate-600 shrink-0" />
      <select
        aria-label={t('app.language')}
        value={lang}
        onChange={(e) => setLang(e.target.value as SupportedLang)}
        className="bg-transparent text-sm font-medium text-slate-800 focus:outline-none cursor-pointer"
      >
        <option value="en">English</option>
        <option value="ta">தமிழ்</option>
        <option value="hi">हिन्दी</option>
      </select>
    </div>
  );
}
