import '../styles/gift.css';
import { useI18n } from '../i18n';
import { LangSwitch } from './LangSwitch';

function Parcel({ destination }: { destination: string }) {
  return <svg className="gift-art" viewBox="0 0 460 284" aria-hidden="true" focusable="false">
    <defs>
      <pattern id="gift-paper" width="32" height="32" patternUnits="userSpaceOnUse" patternTransform="rotate(10)">
        <path d="m8 6-4 5h2l-4 5h12l-4-5h2zM8 16v3" fill="none" stroke="#ffd5aa" opacity=".34" strokeWidth="1.1"/>
        <circle cx="23" cy="24" r="1" fill="#ffdfc8" opacity=".5"/>
      </pattern>
      <path id="gift-front" d="m96 125 174 23v114L96 235z"/>
      <path id="gift-star" d="m0-7 1.7 5.3L7 0 1.7 1.7 0 7l-1.7-5.3L-7 0l5.3-1.7z"/>
    </defs>
    <g fill="var(--brass)" opacity=".8">
      <use href="#gift-star" x="48" y="146"/><use href="#gift-star" x="381" y="70"/>
      <circle cx="73" cy="76" r="1.7"/><circle cx="414" cy="146" r="1.5"/><circle cx="57" cy="209" r="1"/>
    </g>
    <ellipse cx="227" cy="251" rx="150" ry="15" fill="#06151c" opacity=".65"/>
    <g className="gift-parcel">
      <path d="m96 125 80-41 173 24-79 40z" fill="#66372b"/>
      <g className="gift-engine" fill="#428769" stroke="#193932" strokeWidth="2.5" strokeLinejoin="round">
        <path d="M170 127h93v10h-93z" fill="#ca5843"/>
        <path d="M177 126v-31h28v12h34q10 0 10 10v9z"/>
        <path d="M173 94h34v6h-34zm55 12V93h-3v-4h14v4h-3v13z" fill="#eac576"/>
        <path d="M183 102h10v10h-10z" fill="#ffe1a0"/>
        <path d="m249 119 12 9h-12z" fill="#bb4e3a"/>
        {[183,204,232,248].map(x=><circle key={x} cx={x} cy="137" r="7" fill="#243b40" stroke="#e0b362"/>)}
      </g>
      <g className="gift-box">
        <use href="#gift-front" fill="#b63f38"/><use href="#gift-front" fill="url(#gift-paper)"/>
        <path d="m270 148 79-40v112l-79 42z" fill="#85332d"/>
        <path d="m270 148 79-40v112l-79 42z" fill="url(#gift-paper)" opacity=".72"/>
        <path d="m212 140 21 3v113l-21-3z" fill="#e7ae4f"/><path d="m216 141 3 .4v113l-3-.4z" fill="#ffe1a0"/>
        <path d="m304 131 15-8v113l-15 8z" fill="#c48b3c"/>
        <g transform="matrix(1 .145 0 1 108 164)">
          <path d="M4 0h83v44H0V4z" fill="#f3e5c4"/>
          <path d="M5 5h77v34H5z" fill="none" stroke="#a98a65" strokeDasharray="3 2"/>
          <text x="44" y="18" textAnchor="middle" fill="#81402c" fontFamily="Georgia, serif" fontSize="9" letterSpacing="2">EXPRESS</text>
          <text x="44" y="32" textAnchor="middle" fill="#42362d" fontFamily="Georgia, serif" fontSize="11" fontWeight="bold">{destination}</text>
        </g>
      </g>
      <g className="gift-lid">
        <path d="m88 115 83-42 186 25-83 43z" fill="#dd6352"/>
        <path d="m88 115 186 26v19L88 133z" fill="#cc5043"/>
        <path d="m274 141 83-43v18l-83 44z" fill="#98382e"/>
        <path d="m94 130 175 24m11-1 72-37" fill="none" stroke="#f2906c" strokeWidth="1.2"/>
        <path d="m210 132 83-43 22 3-83 43v18l-22-3z" fill="#f0be65"/>
        <path d="m214 133 84-43 3 .5-84 43v17l-3-.4z" fill="#ffe6aa"/>
        <path d="m121 98 15-8 186 26v18l-16 8v-19z" fill="#dfa64e"/>
        <g strokeLinejoin="round">
          <path d="M227 112c-33-4-70-18-67-40 4-24 47-5 67 40z" fill="#d19039" stroke="#ffd789" strokeWidth="3"/>
          <path d="M222 107c-23-23-48-36-54-29-4 8 25 22 54 29z" fill="#97502a"/>
          <path d="M226 112c-1-35 22-74 41-68 25 8 1 53-41 68z" fill="#edb554" stroke="#ffdf95" strokeWidth="3"/>
          <path d="M233 103c16-34 28-53 34-48 8 8-7 32-34 48z" fill="#9d592c"/>
          <path d="M228 107c-14-2-29 1-49 14l11 1-2 8c14-8 28-14 40-15zm5 1c15 0 24 6 36 17l-10-1-2 7c-8-10-16-15-27-17z" fill="#e5a749"/>
          <path d="M217 103q9-8 18 2l-1 10-13 3z" fill="#ffda87" stroke="#c58b3b" strokeWidth="2"/>
        </g>
      </g>
    </g>
  </svg>;
}

export function GiftWelcome({ opening, onOpen, onFinish }: { opening: boolean; onOpen: () => void; onFinish: () => void }) {
  const { t } = useI18n();
  return <section className={`gift-welcome${opening ? ' is-opening' : ''}`} aria-labelledby="gift-title"
    onAnimationEnd={e => { if (opening && e.target === e.currentTarget && e.animationName === 'gift-reveal') onFinish(); }}>
    <div className="gift-scene">
      <h1 id="gift-title">{t('app.name')}</h1>
      <button type="button" className="gift-open" aria-disabled={opening} onClick={onOpen}>
        <Parcel destination={t('gift.destination')} />
        <span className="gift-ticket">{t('gift.open')} <span aria-hidden="true">→</span></span>
      </button>
    </div>
    <div className="gift-lang"><LangSwitch /></div>
  </section>;
}
