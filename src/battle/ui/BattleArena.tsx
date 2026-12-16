"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { TYPE_INFO, rarityOf, typeMultiplier } from '../../../lib/game';
import { GUARD_COST, MOVES } from '../data/moves';
import { PASSIVES } from '../data/passives';
import { STATUSES } from '../data/statuses';
import { VENUES } from '../data/venues';
import { activeOf, canGuard, moveOptions, RULES, switchTargets, ultimateThreshold, type MoveOption } from '../engine';
import type { BattleDriver, DriverSnapshot, MatchResult } from '../protocol';
import type { Action, BattleEvent, BattleState, Fighter, SideId, StatKey } from '../types';
import { applyEvent } from '../view';
import { describeEvent } from './log';
import { isMuted, setMuted, sfx } from './sound';
import './baston.css';

type QueueItem =
  | { kind: 'event'; e: BattleEvent; apply: boolean }
  | { kind: 'sync'; snap: DriverSnapshot };

interface Floater {
  id: number;
  side: SideId;
  /** Slot visé ; s'il n'est pas actif, le nombre s'affiche sur le banc. */
  slot: number;
  text: string;
  tone: 'dmg' | 'crit' | 'heal' | 'info' | 'bad' | 'good';
}
interface Anim {
  name: string;
  key: number;
}
interface Cine {
  side: SideId;
  fighter: Fighter;
  name: string;
}

const other = (s: SideId): SideId => (s === 'a' ? 'b' : 'a');
const STAT_LABEL: Record<StatKey, string> = { atk: 'ATQ', def: 'DEF', spd: 'VIT' };
const typeColor = (f: Fighter) => TYPE_INFO[f.type]?.color ?? '#888';
const REASON: Record<NonNullable<MoveOption['reason']>, string> = {
  energie: "Pas assez d'énergie",
  recharge: 'En recharge',
  hype: 'Hype insuffisante',
  chauffe: 'Chauffé : pas de soutien',
};

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setReduced(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return reduced;
}

// ---------------------------------------------------------------------------
// Petits composants

export function FighterCard({ f, size, className = '' }: { f: Fighter; size?: 'mini' | 'big'; className?: string }) {
  return (
    <div
      className={`bst-card${f.holo ? ' bst-holo' : ''}${size ? ` bst-card-${size}` : ''} ${className}`}
      data-r={f.rarity}
      style={{ ['--type' as any]: typeColor(f) }}
    >
      <div className="bst-photo" style={f.imageUrl ? { backgroundImage: `url("${f.imageUrl}")` } : undefined}>
        {!f.imageUrl && <span className="bst-initial">{(f.name || '?').trim().charAt(0).toUpperCase()}</span>}
      </div>
      {f.holo && <div className="bst-holo-sheen" />}
      {size !== 'mini' && (
        <>
          <span className="bst-card-type">{f.type}</span>
          <span className="bst-card-name">{f.name}</span>
        </>
      )}
    </div>
  );
}

function HpBar({ f }: { f: Fighter }) {
  const pct = Math.max(0, Math.min(100, (f.hp / f.maxHp) * 100));
  const tone = pct > 50 ? 'ok' : pct > 20 ? 'mid' : 'low';
  return (
    <div className="bst-hp" data-tone={tone} role="img" aria-label={`${f.hp} PV sur ${f.maxHp}`}>
      <i className="bst-hp-ghost" style={{ width: `${pct}%` }} />
      <i className="bst-hp-fill" style={{ width: `${pct}%` }} />
    </div>
  );
}

function Plate({
  state,
  side,
  mine,
  floaters,
  onTip,
}: {
  state: BattleState;
  side: SideId;
  mine: boolean;
  floaters: Floater[];
  onTip: (text: string) => void;
}) {
  const s = state.sides[side];
  const f = activeOf(s);
  const threshold = ultimateThreshold(state);
  const ready = s.hype >= threshold;
  const mods = (Object.keys(f.mods) as StatKey[]).filter((k) => f.mods[k] !== 0);
  return (
    <div className={`bst-plate${mine ? ' bst-plate-you' : ''}`}>
      <div className="bst-plate-head">
        <span className="bst-plate-name">{f.name}</span>
        <span className="bst-plate-lvl">Niv. {f.level}</span>
      </div>
      <div className="bst-plate-sub">
        <button
          type="button"
          className="bst-type-chip"
          style={{ background: typeColor(f) }}
          onClick={() => onTip(`${f.type} · ${PASSIVES[f.type].name} : ${PASSIVES[f.type].desc}`)}
        >
          {f.type}
        </button>
        <span className="bst-plate-owner">{mine ? 'Toi' : s.name}</span>
      </div>
      <HpBar f={f} />
      <div className="bst-hp-num">
        {f.hp} / {f.maxHp} PV
      </div>
      {(f.statuses.length > 0 || mods.length > 0) && (
        <div className="bst-chips">
          {f.statuses.map((st) => (
            <button
              type="button"
              key={st.id}
              className={`bst-status${STATUSES[st.id].negative ? ' bst-neg' : ' bst-pos'}`}
              onClick={() => onTip(`${STATUSES[st.id].emoji} ${STATUSES[st.id].name} : ${STATUSES[st.id].desc}`)}
              aria-label={`${STATUSES[st.id].name}, ${st.turns} tours`}
            >
              {STATUSES[st.id].emoji}
              <b>{st.id === 'videur' && st.value ? st.value : st.turns}</b>
            </button>
          ))}
          {mods.map((k) => (
            <span key={k} className={`bst-mod${f.mods[k] > 0 ? ' bst-pos' : ' bst-neg'}`}>
              {STAT_LABEL[k]} {f.mods[k] > 0 ? '▲'.repeat(f.mods[k]) : '▼'.repeat(-f.mods[k])}
            </span>
          ))}
        </div>
      )}
      <div className={`bst-hype${ready ? ' bst-hype-ready' : ''}`} aria-label={`Hype ${s.hype} sur ${threshold}`}>
        <i style={{ width: `${Math.min(100, (s.hype / threshold) * 100)}%` }} />
        <span>{ready ? 'MOMENT DE GLOIRE' : `HYPE ${s.hype}`}</span>
      </div>
      <div className="bst-plate-foot">
        <div className="bst-energy" aria-label={`Énergie ${s.energy} sur ${RULES.maxEnergy}`}>
          {Array.from({ length: RULES.maxEnergy }, (_, i) => (
            <i key={i} className={i < s.energy ? 'on' : ''} />
          ))}
        </div>
        <div className="bst-bench">
          {s.team
            .filter((m) => m.slot !== s.active)
            .map((m) => (
              <div key={m.slot} className={`bst-bench-slot${m.fainted ? ' bst-ko' : ''}`}>
                <FighterCard f={m} size="mini" />
                <div className="bst-bench-hp">
                  <i style={{ width: `${(m.hp / m.maxHp) * 100}%` }} />
                </div>
                {floaters
                  .filter((fl) => fl.side === side && fl.slot === m.slot)
                  .map((fl) => (
                    <span key={fl.id} className={`bst-floater bst-floater-mini bst-f-${fl.tone}`}>
                      {fl.text}
                    </span>
                  ))}
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}

function Confetti() {
  const bits = useMemo(
    () =>
      Array.from({ length: 44 }, (_, i) => ({
        left: (i * 37) % 100,
        delay: ((i * 53) % 30) / 10,
        dur: 2.4 + ((i * 17) % 20) / 10,
        hue: (i * 47) % 360,
        rot: (i * 71) % 360,
      })),
    [],
  );
  return (
    <div className="bst-confetti" aria-hidden>
      {bits.map((b, i) => (
        <i
          key={i}
          style={{
            left: `${b.left}%`,
            animationDelay: `${b.delay}s`,
            animationDuration: `${b.dur}s`,
            background: `hsl(${b.hue} 95% 60%)`,
            ['--rot' as any]: `${b.rot}deg`,
          }}
        />
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// L'arène

export interface BattleArenaProps {
  driver: BattleDriver;
  onExit: (result: MatchResult | null) => void;
  title?: string;
}

export default function BattleArena({ driver, onExit, title }: BattleArenaProps) {
  const you = driver.you;
  const foe = other(you);
  const reduced = useReducedMotion();

  const [view, setView] = useState<BattleState | null>(null);
  const [idle, setIdle] = useState(true);
  const [meta, setMeta] = useState<{ waiting: boolean; foeSubmitted: boolean; deadline: number | null }>({ waiting: false, foeSubmitted: false, deadline: null });
  const [result, setResult] = useState<MatchResult | null>(null);
  const [showEnd, setShowEnd] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const [anims, setAnims] = useState<Record<SideId, Anim>>({ a: { name: '', key: 0 }, b: { name: '', key: 0 } });
  const [guards, setGuards] = useState<Record<SideId, boolean>>({ a: false, b: false });
  const [floaters, setFloaters] = useState<Floater[]>([]);
  const [caption, setCaption] = useState('');
  const [banner, setBanner] = useState<{ text: string; tone: string; key: number } | null>(null);
  const [cine, setCine] = useState<Cine | null>(null);
  const [intro, setIntro] = useState(false);
  const [shake, setShake] = useState(0);
  const [alarm, setAlarm] = useState(0);
  const [tip, setTip] = useState('');

  const [log, setLog] = useState<string[]>([]);
  const [logOpen, setLogOpen] = useState(false);
  const [sheet, setSheet] = useState<'switch' | 'forfeit' | null>(null);
  const [fast, setFast] = useState(false);
  const [mute, setMute] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const gen = useRef(0);
  const viewRef = useRef<BattleState | null>(null);
  const queue = useRef<QueueItem[]>([]);
  const running = useRef(false);
  const alive = useRef(true);
  const skip = useRef<(() => void) | null>(null);
  const fastRef = useRef(false);
  const reducedRef = useRef(false);
  const uid = useRef(1);
  const gotFirst = useRef(false);
  const logRef = useRef<HTMLDivElement>(null);
  fastRef.current = fast;
  reducedRef.current = reduced;

  useEffect(() => setMute(isMuted()), []);

  const wait = useCallback((ms: number) => {
    const d = ms / (fastRef.current ? 2.2 : 1) / (reducedRef.current ? 1.6 : 1);
    if (d <= 0) return Promise.resolve();
    const my = gen.current;
    return new Promise<void>((res) => {
      const t = setTimeout(done, d);
      function done() {
        clearTimeout(t);
        if (skip.current === done) skip.current = null;
        // Une boucle d'une ancienne session (démontage) ne reprend jamais.
        if (gen.current === my) res();
      }
      skip.current = done;
    });
  }, []);

  const float = useCallback((side: SideId, slot: number, text: string, tone: Floater['tone']) => {
    const id = uid.current++;
    setFloaters((l) => [...l.slice(-7), { id, side, slot, text, tone }]);
    setTimeout(() => alive.current && setFloaters((l) => l.filter((x) => x.id !== id)), 1100);
  }, []);
  const anim = useCallback((side: SideId, name: string) => {
    setAnims((a) => ({ ...a, [side]: { name, key: a[side].key + 1 } }));
  }, []);
  const flashBanner = useCallback((text: string, tone: string) => {
    const key = uid.current++;
    setBanner({ text, tone, key });
    setTimeout(() => alive.current && setBanner((b) => (b?.key === key ? null : b)), 1100);
  }, []);

  /** Joue les effets d'un événement et renvoie sa durée à l'écran (ms). */
  const play = useCallback(
    async (e: BattleEvent, v: BattleState) => {
      const isActive = (side: SideId, slot: number) => v.sides[side].active === slot;
      switch (e.t) {
        case 'start':
          setIntro(true);
          sfx.intro();
          await wait(2800);
          setIntro(false);
          return;
        case 'synergy':
          flashBanner(e.text.split(' : ')[0], e.side === you ? 'good' : 'bad');
          return wait(850);
        case 'turn':
          setGuards({ a: false, b: false });
          sfx.turn();
          return wait(e.n === 1 ? 300 : 380);
        case 'switch':
          setGuards((g) => ({ ...g, [e.side]: false }));
          anim(e.side, 'enter');
          sfx.enter();
          return wait(750);
        case 'guard':
          setGuards((g) => ({ ...g, [e.side]: true }));
          sfx.block();
          return wait(480);
        case 'move':
          if (e.ultimate) {
            setCine({ side: e.side, fighter: v.sides[e.side].team[e.fighter], name: e.name });
            sfx.ult();
            await wait(1900);
            setCine(null);
          }
          if (MOVES[e.move]?.category === 'frappe') {
            anim(e.side, 'lunge');
            sfx.swing();
            return wait(420);
          }
          anim(e.side, 'cast');
          sfx.buff();
          return wait(520);
        case 'miss':
          float(other(e.side), v.sides[other(e.side)].active, e.reason === 'esquive' ? 'ESQUIVE !' : 'RATÉ', 'info');
          if (e.reason === 'esquive') anim(other(e.side), 'dodge');
          sfx.miss();
          return wait(650);
        case 'cant':
          anim(e.side, 'wobble');
          float(e.side, e.fighter, e.reason === 'endormi' ? '💤' : e.reason === 'pls' ? '🫠' : e.reason === 'bourre' ? '🍺 oups' : '…', 'info');
          sfx.debuff();
          return wait(750);
        case 'damage': {
          const active = isActive(e.side, e.fighter);
          float(e.side, e.fighter, `−${e.amount}`, e.crit ? 'crit' : 'dmg');
          if (!active) return wait(260);
          if (e.source === 'fin') {
            anim(e.side, 'hit');
            return wait(300);
          }
          anim(e.side, e.blocked ? 'block' : 'hit');
          if (e.blocked) sfx.block();
          else sfx.hit(e.crit);
          if (e.source === 'move') {
            if (!e.blocked) setShake((n) => n + 1);
            if (e.crit) flashBanner('COUP CRITIQUE !', 'crit');
            else if (e.eff > 0) flashBanner('SUPER EFFICACE !', 'good');
            else if (e.eff < 0) flashBanner('Pas très efficace…', 'meh');
          }
          return wait(e.crit || e.eff !== 0 ? 760 : 560);
        }
        case 'heal':
          float(e.side, e.fighter, `+${e.amount}`, 'heal');
          if (isActive(e.side, e.fighter)) {
            anim(e.side, 'heal');
            sfx.heal();
            return wait(520);
          }
          return wait(200);
        case 'status': {
          const st = STATUSES[e.status];
          float(e.side, e.fighter, `${st.emoji} ${st.name}`, st.negative ? 'bad' : 'good');
          sfx.status();
          return wait(560);
        }
        case 'statusEnd':
          return wait(160);
        case 'mod':
          float(e.side, e.fighter, `${STAT_LABEL[e.stat]} ${e.stages > 0 ? '▲'.repeat(e.stages) : '▼'.repeat(-e.stages)}`, e.stages > 0 ? 'good' : 'bad');
          if (e.stages > 0) sfx.buff();
          else sfx.debuff();
          return wait(420);
        case 'hype':
          if (e.value >= ultimateThreshold(v)) {
            flashBanner(e.side === you ? 'MOMENT DE GLOIRE PRÊT !' : `${v.sides[e.side].name} est chaud bouillant !`, 'hype');
            sfx.ready();
            return wait(700);
          }
          return;
        case 'energy':
          return;
        case 'passive':
          return wait(600);
        case 'faint':
          if (isActive(e.side, e.fighter)) anim(e.side, 'faint');
          sfx.faint();
          setShake((n) => n + 1);
          return wait(1050);
        case 'suddenDeath':
          setAlarm((n) => n + 1);
          flashBanner(`FIN DE SOIRÉE ×${e.level}`, 'alarm');
          sfx.siren();
          return wait(1150);
        case 'venue':
        case 'text':
          return wait(750);
        case 'end':
          return wait(500);
        default:
          return;
      }
    },
    [anim, float, flashBanner, wait, you],
  );

  const pump = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    const my = gen.current;
    setIdle(false);
    while (gen.current === my && queue.current.length) {
      const item = queue.current.shift()!;
      if (item.kind === 'sync') {
        const s = item.snap;
        viewRef.current = structuredClone(s.state);
        setView(viewRef.current);
        setMeta({ waiting: s.waitingForFoe, foeSubmitted: s.foeSubmitted, deadline: s.deadline });
        setSending(false);
        if (s.state.phase === 'over') {
          setResult(s.result);
          setGuards({ a: false, b: false });
          await wait(500);
          if (gen.current !== my) return;
          const w = s.state.winner;
          if (w === you) sfx.win();
          else if (w !== 'draw') sfx.lose();
          setShowEnd(true);
        }
        continue;
      }
      const v = viewRef.current;
      if (!v) continue;
      const line = describeEvent(item.e, v);
      if (item.apply) {
        applyEvent(v, item.e);
        setView({ ...v, sides: { a: { ...v.sides.a }, b: { ...v.sides.b } } });
      }
      if (line) {
        setLog((l) => [...l, line]);
        if (item.e.t !== 'turn' && item.e.t !== 'start') setCaption(line);
      }
      await play(item.e, v);
    }
    if (gen.current !== my) return;
    running.current = false;
    setIdle(true);
  }, [play, wait, you]);

  useEffect(() => {
    alive.current = true;
    gotFirst.current = false;
    const unsub = driver.subscribe((snap) => {
      if (!gotFirst.current) {
        gotFirst.current = true;
        viewRef.current = structuredClone(snap.state);
        setView(viewRef.current);
        const freshMatch = snap.state.turn === 1 && snap.state.phase === 'choose' && snap.events.length > 0 && snap.events.length < 14 && snap.events[0].t === 'start';
        if (freshMatch) {
          for (const e of snap.events) queue.current.push({ kind: 'event', e, apply: false });
        } else {
          const lines = snap.events.map((e) => describeEvent(e, snap.state)).filter(Boolean) as string[];
          setLog(lines);
          setCaption(snap.state.phase === 'over' ? '' : 'Reprise du combat.');
        }
        queue.current.push({ kind: 'sync', snap });
      } else {
        setMeta((m) => ({ ...m, foeSubmitted: snap.foeSubmitted }));
        for (const e of snap.events) queue.current.push({ kind: 'event', e, apply: true });
        queue.current.push({ kind: 'sync', snap });
      }
      void pump();
    });
    return () => {
      alive.current = false;
      gen.current += 1;
      unsub();
      queue.current = [];
      running.current = false;
      setIntro(false);
      setCine(null);
      skip.current?.();
    };
  }, [driver, pump]);

  useEffect(() => {
    if (!meta.deadline) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [meta.deadline]);
  useEffect(() => {
    if (logOpen) logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [logOpen, log.length]);
  useEffect(() => {
    if (!tip) return;
    const t = setTimeout(() => setTip(''), 3600);
    return () => clearTimeout(t);
  }, [tip]);

  const send = useCallback(
    async (action: Action) => {
      if (sending) return;
      setSheet(null);
      setError('');
      setSending(true);
      sfx.select();
      try {
        if (action.kind === 'forfeit') await driver.forfeit();
        else await driver.act(action);
      } catch (err: any) {
        setError(err?.message || 'Action refusée, réessaie.');
        setSending(false);
      }
    },
    [driver, sending],
  );

  if (!view) {
    return (
      <div className="bst-arena bst-loading">
        <div className="bst-spinner" />
        <p>La baston se prépare…</p>
      </div>
    );
  }

  const venue = VENUES[view.venue];
  const over = view.phase === 'over';
  const mySide = view.sides[you];
  const foeSide = view.sides[foe];
  const me = activeOf(mySide);
  const them = activeOf(foeSide);
  const awaitingMe = view.awaiting[you] && !over;
  const waiting = meta.waiting || sending;
  const canAct = idle && awaitingMe && !waiting;
  const mustReplace = view.phase === 'replace' && awaitingMe;
  const options = moveOptions(view, you);
  const guardOk = canGuard(view, you);
  const targets = switchTargets(view, you);
  const secondsLeft = meta.deadline ? Math.max(0, Math.round((meta.deadline - now) / 1000)) : null;
  const clock =
    secondsLeft === null
      ? null
      : secondsLeft >= 3600
        ? `${Math.floor(secondsLeft / 3600)} h ${Math.floor((secondsLeft % 3600) / 60)} min`
        : `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}`;
  const won = view.winner === you;
  const draw = view.winner === 'draw';
  const eloMine = result ? (you === 'a' ? result.eloDelta : -result.eloDelta) : 0;

  const fighterSlot = (side: SideId) => {
    const s = view.sides[side];
    const f = activeOf(s);
    const a = anims[side];
    return (
      <div className={`bst-slot bst-slot-${side === you ? 'you' : 'foe'}`}>
        <div className="bst-shadow" />
        <div key={`${f.slot}-${a.key}`} className={`bst-actor${a.name ? ` bst-anim-${a.name}` : ''}${f.fainted ? ' bst-fainted' : ''}`}>
          <FighterCard f={f} />
          {guards[side] && !f.fainted && <div className="bst-guard" aria-hidden>🛡️</div>}
          {f.statuses.some((st) => st.id === 'videur') && <div className="bst-bubble" aria-hidden />}
          {f.statuses.some((st) => st.id === 'endormi') && <div className="bst-zzz" aria-hidden>💤</div>}
          {f.fainted && <div className="bst-crack" aria-hidden />}
        </div>
        {floaters
          .filter((fl) => fl.side === side && fl.slot === s.active)
          .map((fl, i) => (
            <span key={fl.id} className={`bst-floater bst-f-${fl.tone}`} style={{ ['--dx' as any]: `${((fl.id * 37) % 50) - 25}px`, ['--dy' as any]: `${-i * 6}px` }}>
              {fl.text}
            </span>
          ))}
      </div>
    );
  };

  const moveButton = (m: MoveOption) => {
    const tm = m.def.category === 'frappe' && !them.fainted ? typeMultiplier(me.type, them.type) : 1;
    const ult = !!m.def.ultimate;
    const reason = m.reason === 'recharge' ? `Recharge : ${m.cooldown} tour${m.cooldown > 1 ? 's' : ''}` : m.reason === 'hype' ? `Hype ${mySide.hype}/${ultimateThreshold(view)}` : m.reason ? REASON[m.reason] : '';
    return (
      <button
        type="button"
        key={m.id}
        className={`bst-move${ult ? ' bst-move-ult' : ''}${ult && m.usable ? ' bst-move-ready' : ''}${m.def.category === 'soutien' ? ' bst-move-sup' : ''}`}
        style={{ ['--type' as CSSProperties as any]: typeColor(me) } as CSSProperties}
        disabled={!canAct || !m.usable}
        onClick={() => send({ kind: 'move', move: m.id })}
      >
        <span className="bst-move-top">
          <span className="bst-move-name">{ult ? `★ ${m.name}` : m.name}</span>
          {tm > 1 && <span className="bst-eff bst-eff-up" aria-label="Super efficace">▲</span>}
          {tm < 1 && <span className="bst-eff bst-eff-down" aria-label="Pas très efficace">▼</span>}
        </span>
        <span className="bst-move-meta">
          {ult ? <b>Moment de gloire</b> : <b>{m.def.cost > 0 ? `⚡${m.def.cost}` : 'Gratuit'}</b>}
          <span>{m.def.category === 'frappe' ? (m.def.power > 0 ? `💥 ${m.def.power}` : '🎲') : '✨ Soutien'}</span>
          {(m.def.priority ?? 0) > 0 && <span>⏩</span>}
        </span>
        <span className="bst-move-desc">{reason && !m.usable ? reason : m.def.desc}</span>
      </button>
    );
  };

  return (
    <div className={`bst-arena${reduced ? ' bst-reduced' : ''}`} style={{ ['--backdrop' as any]: venue.backdrop }} data-venue={view.venue}>
      <div className="bst-backdrop" aria-hidden>
        <span className="bst-venue-emoji">{venue.emoji}</span>
        <div className="bst-floor" />
      </div>
      {alarm > 0 && <div key={alarm} className="bst-alarm" aria-hidden />}
      {view.suddenDeath > 0 && !over && <div className="bst-alarm-steady" aria-hidden />}

      <div className="bst-frame">
        <header className="bst-top">
          <button type="button" className="bst-icon" onClick={() => (over ? onExit(result) : setSheet('forfeit'))} aria-label={over ? 'Quitter' : 'Abandonner'}>
            {over ? '✕' : '🏳️'}
          </button>
          <button type="button" className="bst-top-title" onClick={() => setTip(`${venue.emoji} ${venue.name} · ${venue.rule} Bonus de dégâts : ${venue.boosts.join(' et ')}.`)}>
            <b>{title ?? `${mySide.name} vs ${foeSide.name}`}</b>
            <span>
              {venue.emoji} {venue.name} · Tour {view.turn}
              {view.suddenDeath > 0 ? ' · 🚨' : ''}
            </span>
          </button>
          <button type="button" className={`bst-icon${fast ? ' bst-on' : ''}`} onClick={() => setFast((f) => !f)} aria-pressed={fast} aria-label="Vitesse ×2">
            ×2
          </button>
          <button
            type="button"
            className="bst-icon"
            onClick={() => {
              setMuted(!mute);
              setMute(!mute);
            }}
            aria-pressed={mute}
            aria-label={mute ? 'Activer le son' : 'Couper le son'}
          >
            {mute ? '🔇' : '🔊'}
          </button>
          <button type="button" className={`bst-icon${logOpen ? ' bst-on' : ''}`} onClick={() => setLogOpen((o) => !o)} aria-pressed={logOpen} aria-label="Journal du combat">
            📜
          </button>
        </header>

        <div key={shake} className={`bst-stage${shake ? ' bst-shake' : ''}`} onClick={() => skip.current?.()}>
          <div className="bst-row bst-row-foe">
            <Plate state={view} side={foe} mine={false} floaters={floaters} onTip={setTip} />
            {fighterSlot(foe)}
          </div>
          <div className="bst-mid">
            {banner && (
              <div key={banner.key} className={`bst-banner bst-banner-${banner.tone}`}>
                {banner.text}
              </div>
            )}
            <p className="bst-caption" aria-live="polite">
              {tip || caption}
            </p>
          </div>
          <div className="bst-row bst-row-you">
            {fighterSlot(you)}
            <Plate state={view} side={you} mine floaters={floaters} onTip={setTip} />
          </div>
        </div>

        <div className="bst-panel">
          {error && <div className="bst-error">{error}</div>}
          {over ? (
            <button type="button" className="bst-wide" onClick={() => setShowEnd(true)}>
              Voir le résultat
            </button>
          ) : mustReplace ? (
            <div className="bst-wait">
              <b>{me.name} est K.O.</b>
              <button type="button" className="bst-wide" disabled={!canAct} onClick={() => setSheet('switch')}>
                Choisir un remplaçant
              </button>
            </div>
          ) : !awaitingMe && idle ? (
            <div className="bst-wait">
              <div className="bst-dots">
                <i />
                <i />
                <i />
              </div>
              <b>{foeSide.name} choisit son remplaçant…</b>
              {clock && <span className="bst-clock">⏱ {clock}</span>}
            </div>
          ) : meta.waiting && idle ? (
            <div className="bst-wait">
              <div className="bst-dots">
                <i />
                <i />
                <i />
              </div>
              <b>En attente de {foeSide.name}…</b>
              {clock && <span className="bst-clock">⏱ {clock}</span>}
            </div>
          ) : (
            <>
              {(meta.foeSubmitted || clock) && idle && (
                <div className="bst-hint">
                  {meta.foeSubmitted && <span>⚡ {foeSide.name} a déjà choisi</span>}
                  {clock && <span className={secondsLeft !== null && secondsLeft <= 10 ? 'bst-hurry' : ''}>⏱ {clock}</span>}
                </div>
              )}
              <div className="bst-moves">
                {options.filter((m) => !m.def.ultimate).map(moveButton)}
                {options.filter((m) => m.def.ultimate).map(moveButton)}
              </div>
              <div className="bst-actions">
                <button type="button" className="bst-act" disabled={!canAct || !guardOk} onClick={() => send({ kind: 'guard' })}>
                  🛡️ Garde <small>⚡{GUARD_COST} · −70 % de dégâts</small>
                </button>
                <button type="button" className="bst-act" disabled={!canAct || targets.length === 0} onClick={() => setSheet('switch')}>
                  🔄 Changer <small>{me.statuses.some((st) => st.id === 'ghoste') ? 'Ghosté : impossible' : `${targets.length} en réserve`}</small>
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {logOpen && (
        <div className="bst-sheet-wrap" onClick={() => setLogOpen(false)}>
          <div className="bst-sheet bst-log" onClick={(e) => e.stopPropagation()}>
            <div className="bst-sheet-head">
              <h3>Journal du combat</h3>
              <button type="button" className="bst-icon" onClick={() => setLogOpen(false)} aria-label="Fermer">
                ✕
              </button>
            </div>
            <div className="bst-log-list" ref={logRef}>
              {log.map((l, i) => (
                <p key={i} className={l.startsWith('—') ? 'bst-log-turn' : ''}>
                  {l}
                </p>
              ))}
            </div>
          </div>
        </div>
      )}

      {sheet === 'switch' && (
        <div className="bst-sheet-wrap" onClick={() => !mustReplace && setSheet(null)}>
          <div className="bst-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="bst-sheet-head">
              <h3>{mustReplace ? 'Qui prend la relève ?' : 'Changer de combattant'}</h3>
              <button type="button" className="bst-icon" onClick={() => setSheet(null)} aria-label="Fermer">
                ✕
              </button>
            </div>
            {!mustReplace && <p className="bst-sheet-note">Changer prend ton tour : le nouveau combattant encaisse l'attaque adverse.</p>}
            <div className="bst-team">
              {mySide.team
                .filter((m) => m.slot !== mySide.active)
                .map((m) => {
                  const tmOut = typeMultiplier(m.type, them.type);
                  const tmIn = typeMultiplier(them.type, m.type);
                  return (
                    <button type="button" key={m.slot} className="bst-mate" disabled={!canAct || !targets.includes(m.slot)} onClick={() => send({ kind: 'switch', to: m.slot })}>
                      <FighterCard f={m} size="mini" />
                      <span className="bst-mate-info">
                        <b>{m.name}</b>
                        <span>
                          <i className="bst-dot" style={{ background: typeColor(m) }} /> {m.type} · {rarityOf(m.rarity).label}
                        </span>
                        <HpBar f={m} />
                        <span>
                          {m.fainted ? 'K.O.' : `${m.hp} / ${m.maxHp} PV`}
                          {m.statuses.map((st) => ` ${STATUSES[st.id].emoji}`).join('')}
                          {!m.fainted && tmOut > 1 ? ' · ▲ fort contre' : ''}
                          {!m.fainted && tmIn > 1 ? ' · ▼ faible contre' : ''}
                          {!m.fainted && (tmOut > 1 || tmIn > 1) ? ` ${them.name}` : ''}
                        </span>
                      </span>
                    </button>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {sheet === 'forfeit' && (
        <div className="bst-sheet-wrap" onClick={() => setSheet(null)}>
          <div className="bst-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="bst-sheet-head">
              <h3>Abandonner la baston ?</h3>
            </div>
            <p className="bst-sheet-note">Tu perds le combat, et ça comptera comme une défaite.</p>
            <div className="bst-sheet-btns">
              <button type="button" className="bst-wide bst-ghost" onClick={() => setSheet(null)}>
                Je reste
              </button>
              <button type="button" className="bst-wide bst-danger" onClick={() => send({ kind: 'forfeit' })}>
                Abandonner
              </button>
            </div>
          </div>
        </div>
      )}

      {intro && (
        <div className="bst-intro" onClick={() => skip.current?.()}>
          <div className="bst-intro-venue">
            <span>{venue.emoji}</span>
            <b>{venue.name}</b>
            <small>{venue.rule}</small>
          </div>
          <div className="bst-intro-team bst-intro-foe">
            <b>{foeSide.name}</b>
            <div>
              {foeSide.team.map((f) => (
                <FighterCard key={f.slot} f={f} />
              ))}
            </div>
          </div>
          <div className="bst-vs">VS</div>
          <div className="bst-intro-team bst-intro-you">
            <div>
              {mySide.team.map((f) => (
                <FighterCard key={f.slot} f={f} />
              ))}
            </div>
            <b>{mySide.name}</b>
          </div>
        </div>
      )}

      {cine && (
        <div className={`bst-cine${cine.side === you ? '' : ' bst-cine-foe'}`} style={{ ['--type' as any]: typeColor(cine.fighter) }} onClick={() => skip.current?.()}>
          <div className="bst-cine-lines" aria-hidden />
          <div className="bst-cine-photo" style={cine.fighter.imageUrl ? { backgroundImage: `url("${cine.fighter.imageUrl}")` } : undefined}>
            {!cine.fighter.imageUrl && <span>{cine.fighter.name.charAt(0).toUpperCase()}</span>}
          </div>
          <div className="bst-cine-text">
            <small>Moment de gloire · {cine.fighter.name}</small>
            <b>{cine.name}</b>
          </div>
        </div>
      )}

      {showEnd && over && (
        <div className={`bst-end ${draw ? 'bst-end-draw' : won ? 'bst-end-win' : 'bst-end-lose'}`}>
          {won && <Confetti />}
          <div className="bst-end-box">
            <small>
              {view.endReason === 'forfeit' ? 'Par abandon' : view.endReason === 'timeout' ? 'Aux points' : 'Par K.O.'} · {view.turn} tour{view.turn > 1 ? 's' : ''}
            </small>
            <h2>{draw ? 'ÉGALITÉ' : won ? 'VICTOIRE !' : 'DÉFAITE…'}</h2>
            <p>{draw ? 'Personne ne se souvient de qui a commencé.' : won ? `${foeSide.name} s'en souviendra demain matin.` : `${foeSide.name} repart avec la gloire. Revanche ?`}</p>
            <div className="bst-end-team">
              {mySide.team.map((f) => (
                <div key={f.slot} className={f.fainted ? 'bst-ko' : ''}>
                  <FighterCard f={f} size="mini" />
                  <span>{f.fainted ? 'K.O.' : `${Math.round((f.hp / f.maxHp) * 100)} %`}</span>
                </div>
              ))}
            </div>
            {result && (result.coins[you] > 0 || result.xp[you] > 0 || eloMine !== 0) && (
              <div className="bst-rewards">
                {result.coins[you] > 0 && (
                  <div>
                    <b>+{result.coins[you]}</b>
                    <span>jetons</span>
                  </div>
                )}
                {result.xp[you] > 0 && (
                  <div>
                    <b>+{result.xp[you]}</b>
                    <span>XP par carte</span>
                  </div>
                )}
                {eloMine !== 0 && (
                  <div>
                    <b>
                      {eloMine > 0 ? '+' : ''}
                      {eloMine}
                    </b>
                    <span>classement</span>
                  </div>
                )}
              </div>
            )}
            <button type="button" className="bst-wide" onClick={() => onExit(result)}>
              Continuer
            </button>
            <button
              type="button"
              className="bst-wide bst-ghost"
              onClick={() => {
                setShowEnd(false);
                setLogOpen(true);
              }}
            >
              Revoir le journal
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
