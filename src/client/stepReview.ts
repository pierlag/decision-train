import type { Answer, DecisionOutcome, DecisionRequest, ScoreAnswer } from '../shared/decision/contract';
import { LANGS, m, MsgError, t, tx } from '../shared/i18n';
import type { Lang, Txt } from '../shared/i18n';
import { comparisonInput, IMPACT_QUESTIONS, VERDICT_QUESTION, verdictRequest } from '../shared/sim/comparison';
import { MAX_POLICY, POLICY_IDS, policyName, policyText } from '../shared/sim/policy';
import { interpret } from '../shared/sim/questions';
import type { BuiltRequest } from '../shared/sim/questions';
import type { OpenDecision } from '../shared/sim/types';
import { getLang } from './i18n';
import type { Runner } from './runner';
import { createStore } from './store';

type Slot = 0 | 1;
export interface Trial {
  built: BuiltRequest;
  answers: Record<string, Answer>;
  choice: string;
  votes: {id:string; label:Txt; probability:number|null}[];
  summary: Txt;
  reason: Txt;
  /** Prédiction de Decision sur l’effet de l’action recommandée par cette consigne. */
  impact: ScoreAnswer | null;
  /** Consigne réellement envoyée (texte saisi) et durée de l’appel Azure. */
  prompt: string;
  durationMs: number;
}
export interface Verdict {
  choice: 'A' | 'B';
  probabilities: {A: number | null; B: number | null};
  confidence: number | null;
}
/** Troisième appel : entrées et réponses brutes, pour la vue détail. */
export interface VerdictCall {
  request: DecisionRequest;
  answers: Record<string, Answer>;
  durationMs: number;
}
interface Review {
  ticket: OpenDecision | null;
  prompts: [string,string];
  trials: Trial[];
  verdict: Verdict | null;
  verdictCall: VerdictCall | null;
  busy: boolean;
  /** Message rédigé par l’application (suit la langue) ou texte déjà localisé reçu du serveur ; vide = aucune erreur. */
  error: Txt;
}
const empty = (): Review => ({ticket:null, prompts:['',''], trials:[], verdict:null, verdictCall:null, busy:false, error:''});

export interface StepPreset {
  label: string;
  text: string;
}

const optionPrompt = (d: OpenDecision, o: OpenDecision['options'][number], lang: Lang): string =>
  t(lang, 'step.preset.option', {place:tx(lang,d.place), label:tx(lang,o.label), id:o.id});

/** Consignes d’exemple d’un arbitrage : les préréglages du métaprompt, puis une consigne par option autorisée. */
export function stepPresets(d: OpenDecision, lang: Lang): StepPreset[] {
  return [
    ...POLICY_IDS.map(id => ({label:policyName(id,lang), text:policyText(id,lang)})),
    ...d.options.map(o => ({label:tx(lang,o.label), text:optionPrompt(d,o,lang)})),
  ];
}

/** Position d’un texte parmi les exemples, quelle que soit la langue dans laquelle il a été écrit ; -1 si le texte est personnalisé. */
function presetIndex(d: OpenDecision, text: string): number {
  for (const l of LANGS) {
    const i = stepPresets(d,l).findIndex(p=>p.text===text);
    if (i>=0) return i;
  }
  return -1;
}

/** Nom de l’exemple dont le texte a été envoyé (même après un changement de langue) ; `null` si la consigne est personnalisée. */
export function stepPresetLabel(d: OpenDecision, text: string, lang: Lang): string | null {
  const i = presetIndex(d,text);
  return i<0 ? null : stepPresets(d,lang)[i].label;
}

/** Un exemple suit la langue de l’interface ; un texte saisi à la main n’est jamais modifié. */
export function translateStepPrompt(d: OpenDecision, text: string, lang: Lang): string {
  const i = presetIndex(d,text);
  return i<0 ? text : stepPresets(d,lang)[i].text;
}

export class StepReview {
  readonly store = createStore<Review>(empty());
  private flight: AbortController | null = null;
  constructor(private runner: Runner, private policy: () => string, private available: () => boolean,
    private evaluate: (request: DecisionRequest, signal: AbortSignal) => Promise<DecisionOutcome>,
    private autoCompare = false, private lang: () => Lang = getLang) {}

  sync(): void {
    const ticket = this.runner.stepTicket ?? null;
    if (this.store.get().ticket === ticket) return;
    this.flight?.abort();
    this.flight = null;
    const next = empty();
    if (ticket) {
      const lang = this.lang();
      next.ticket = ticket;
      const current = this.policy();
      /* B part de l’option que le contrôleur local n’aurait pas prise : la comparaison montre un vrai contraste. */
      const presets = stepPresets(ticket,lang).filter(p=>p.text!==current);
      const contrast = ticket.options.find(o=>o.id!==String(ticket.localAnswer));
      const wanted = contrast ? tx(lang,contrast.label) : null;
      next.prompts = [current, (presets.find(p=>p.label===wanted) ?? presets.at(-1)!).text];
    }
    this.store.set(next);
    if (ticket && this.autoCompare && this.available()) queueMicrotask(()=>void this.compare());
  }

  /** Changement de langue : les exemples affichés dans les deux champs sont traduits, les essais déjà reçus restent tels qu’envoyés. */
  relocalize(): void {
    const {ticket, prompts} = this.store.get();
    if (!ticket) return;
    const lang = this.lang();
    const next: [string,string] = [translateStepPrompt(ticket,prompts[0],lang), translateStepPrompt(ticket,prompts[1],lang)];
    if (next[0]!==prompts[0] || next[1]!==prompts[1]) this.store.patch({prompts:next});
  }

  edit(slot: Slot, text: string): void {
    const s = this.store.get();
    if (!s.ticket) return;
    /* Modifier une consigne annule l’essai en cours : le résultat affiché correspond toujours au texte visible. */
    if (s.busy) { this.flight?.abort(); this.flight = null; }
    const prompts: [string,string] = [...s.prompts];
    prompts[slot] = text;
    this.store.patch({prompts, trials:[], verdict:null, verdictCall:null, busy:false, error:''});
  }

  async compare(): Promise<void> {
    const { ticket, prompts, busy } = this.store.get();
    if (!ticket || ticket !== this.runner.stepTicket || busy) return;
    if (!this.available()) { this.store.patch({error:m('step.err.azureUnavailable')}); return; }
    const [a,b] = prompts.map(p=>p.trim());
    if (!a || !b || a===b || Math.max(a.length,b.length)>MAX_POLICY) {
      this.store.patch({error:m('step.err.invalidPrompts')}); return;
    }
    const lang = this.lang();
    const ctl = new AbortController();
    this.flight = ctl;
    this.store.patch({busy:true, trials:[], verdict:null, verdictCall:null, error:''});
    const timer = setTimeout(()=>ctl.abort(),30000);
    const live = () => this.flight === ctl && this.runner.stepTicket === ticket;
    const ask = async (request: DecisionRequest) => {
      const out = await this.evaluate(request,ctl.signal);
      if (!live()) return null;
      if (ctl.signal.aborted) throw new MsgError(m('step.err.timeout'));
      if (!out.ok) throw new Error(out.error.message);
      return out;
    };
    try {
      const frozen = this.runner.sim.forkForReplay();
      const builds = [a,b].map(p=>comparisonInput(frozen,ticket,p,lang));
      const replies = await Promise.all(builds.map(x=>ask(x.request)));
      if (replies.some(r=>!r)) return;
      const trials: Trial[] = builds.map((built,i)=>{
        const {answers, durationMs} = replies[i]!;
        const answer = answers[ticket.id];
        if (!answer || (ticket.kind==='priority' ? answer.type!=='choice' : answer.type!=='noul')) throw new MsgError(m('step.err.incompatible'));
        const record = interpret(frozen.forkForReplay(),built,answers)[0]?.record;
        if (!record?.modelVote) throw new MsgError(m('step.err.noChoice'));
        return {built, answers, choice:record.modelVote.choice, votes:record.modelVote.options, summary:record.summary, reason:record.reason, impact:null,
          prompt:[a,b][i], durationMs};
      });
      this.store.patch({trials});
      const label = (id: string) => tx(lang, ticket.options.find(o=>o.id===id)?.label ?? id);
      const vRequest = verdictRequest(builds[0].request,ticket, trials.map((tr,i)=>({prompt:[a,b][i], action:label(tr.choice)})), lang);
      const vOut = await ask(vRequest);
      if (!vOut) return;
      const verdictAnswers = vOut.answers;
      this.store.patch({verdictCall:{request:vRequest, answers:verdictAnswers, durationMs:vOut.durationMs}});
      const v = verdictAnswers[VERDICT_QUESTION];
      if (!v || v.type!=='choice' || (v.choice!=='A' && v.choice!=='B')) throw new MsgError(m('step.err.noVerdict'));
      const withImpact = trials.map((tr,i)=>{ const s = verdictAnswers[IMPACT_QUESTIONS[i]]; return {...tr, impact:s?.type==='score' ? s : null}; });
      this.store.patch({trials:withImpact, verdict:{choice:v.choice, confidence:v.confidence,
        probabilities:{A:v.probabilities.A ?? null, B:v.probabilities.B ?? null}}});
    } catch (e) {
      if (this.flight===ctl) this.store.patch({error:e instanceof MsgError ? e.msg : e instanceof Error ? e.message : m('step.err.failed')});
    } finally {
      clearTimeout(timer);
      if (this.flight===ctl) { this.flight=null; this.store.patch({busy:false}); }
    }
  }

  apply(expected: OpenDecision, slot: Slot | 'local'): void {
    const {ticket, trials} = this.store.get();
    if (ticket !== expected || this.runner.stepTicket !== expected) return;
    const sim = this.runner.sim;
    const trial = slot==='local' ? undefined : trials[slot];
    if (slot !== 'local' && (!trial || trial.built.tick !== sim.tick || trial.built.arbitrationEpoch !== sim.arbitrationEpoch)) {
      this.store.patch({error:m('step.err.stale')}); return;
    }
    this.flight?.abort();
    this.flight = null;
    const record = trial ? interpret(sim,trial.built,trial.answers)[0]?.record : sim.applyDecision(ticket.id,ticket.localAnswer,'local');
    if (!record) { this.store.patch({busy:false, error:m('step.err.notApplied')}); return; }
    record.stepApproval = slot==='local' ? 'local' : slot===0 ? 'A' : 'B';
    this.runner.publish();
    this.runner.setRunning(true);
    this.sync();
  }
}
