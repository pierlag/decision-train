import '@fontsource/atkinson-hyperlegible/400.css';
import '@fontsource/atkinson-hyperlegible/700.css';
import '@fontsource/lilita-one/400.css';
import '@fontsource/mountains-of-christmas/700.css';
import '@fontsource/jetbrains-mono/400.css';
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import './styles/app.css';
import './styles/controls.css';
import './styles/map.css';
import './styles/panels.css';
import './styles/technical.css';
import { Shell } from './Shell';
import { orchestrator, runner } from './app';
import { useI18n } from './i18n';
import { GiftWelcome } from './ui/GiftWelcome';
import { useEffect, useRef, useState } from 'react';

const root = document.getElementById('root');
if (!root) throw new Error('Élément #root introuvable.');

function Launch() {
  const { t } = useI18n();
  const [phase, setPhase] = useState<'wrapped' | 'opening' | 'open'>('wrapped');
  const network = useRef<HTMLDivElement>(null);

  function unwrap() {
    if (phase !== 'wrapped') return;
    runner.start();
    orchestrator.start();
    setPhase(window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'open' : 'opening');
  }

  useEffect(() => {
    if (phase === 'open') network.current?.focus({ preventScroll: true });
    if (phase !== 'opening') return;
    // L'ouverture reste possible même si le navigateur supprime l'événement d'animation.
    const timer = window.setTimeout(() => setPhase('open'), 1100);
    return () => window.clearTimeout(timer);
  }, [phase]);

  return <>
    {phase !== 'wrapped' && <div ref={network} inert={phase === 'opening'} tabIndex={-1} role="region" aria-label={t('app.region')}><Shell /></div>}
    {phase !== 'open' && <GiftWelcome opening={phase === 'opening'} onOpen={unwrap} onFinish={() => setPhase('open')} />}
  </>;
}

// Pas de React.StrictMode : la carte ajoute des éléments au DOM de façon impérative.
createRoot(root).render(<Launch />);
