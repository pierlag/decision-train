import { LANGS, LANG_NAME } from '../../shared/i18n';
import { setLang, useI18n } from '../i18n';

/** Sélecteur FR / EN : le choix est mémorisé par le navigateur et appliqué à toute l’interface. */
export function LangSwitch() {
  const { lang, t } = useI18n();
  return (
    <div className="seg lang-switch" role="group" aria-label={t('lang.label')}>
      {LANGS.map((l) => (
        <button key={l} type="button" className="seg-btn" lang={l} aria-pressed={lang === l} aria-label={LANG_NAME[l]} title={LANG_NAME[l]} onClick={() => setLang(l)}>
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
