"use client";

import { Canvas } from "@react-three/fiber";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Outfit, WalkScript } from "@/lib/walk/script";
import { TOUR_STOPS } from "@/lib/walk/tour";
import { chennaiHour, Collider, Paths, type World, type XZ } from "@/lib/walk/world";
import { Dialogue, EmoteWheel, Finish, fmt, FriendsPanel, hudBtn, HuntPanel, Joystick, MapPanel, Minimap, OutfitPanel, PauseMenu, PlaceCard, QuestLog, type Talk } from "./Panels";
import { bestFor, fmtTime, huntNumber, huntPlaces, KIND_EMOJI, saveHunt, streak } from "./hunt";
import { cleanRoomCode, newRoomCode, Party, type Pose } from "./party";
import { PhotoMode } from "./Photo";
import { type Npc, type Overlay, Scene, type Sky } from "./Scene";
import type { LapEvent } from "./Stadium";
import { carrying, type Game, jump, loadOutfit, loadProgress, newGame, type Progress, saveOutfit, saveProgress, stepTarget } from "./state";

const noSub = () => () => {};

const zero = () => 0;

/** Light and sky: a painted teal day by default (anime style), or Chennai's real time of day. */
function skyFor(h: number): Sky {
  if (h >= 6 && h < 10)
    return { fog: "#e6e4d6", sun: "#ffe2bf", sunI: 2.2, hemiTop: "#f3ece0", hemiBottom: "#8f9f98", hemiI: 1.2, night: 0, top: "#7fc4cc", horizon: "#f2dcc6", cloud: "#fff6ec", cloudShade: "#e3c6b8" };
  if (h >= 10 && h < 16)
    return { fog: "#cfe6df", sun: "#fff3df", sunI: 2.4, hemiTop: "#eaf6f2", hemiBottom: "#87a29f", hemiI: 1.25, night: 0, top: "#62bdbb", horizon: "#d3ebe3", cloud: "#f6fbf8", cloudShade: "#b9dcd5" };
  if (h >= 16 && h < 19)
    return { fog: "#e9cfc4", sun: "#ffc9a0", sunI: 2.0, hemiTop: "#f6dcd8", hemiBottom: "#7f8c99", hemiI: 1.1, night: 0.2, top: "#7f8fc0", horizon: "#f1c9b6", cloud: "#ffe6d8", cloudShade: "#c99db0" };
  return { fog: "#34436a", sun: "#cdd8ff", sunI: 0.9, hemiTop: "#9fb3e0", hemiBottom: "#3a4a5a", hemiI: 0.9, night: 1, top: "#17213d", horizon: "#3a4c78", cloud: "#5a6a92", cloudShade: "#36436a" };
}

/**
 * Props for a game button that works while another finger is on the thumb stick. iOS sends no click for a second
 * finger while the first is still down, so on touch it fires on pointerdown (and swallows the click that may follow);
 * mouse and keyboard use the ordinary click.
 */
const tap = (fn: () => void) => ({
  onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
    // A mouse click must not leave focus on the button: Space would then press it again instead of jumping.
    if (e.pointerType === "mouse") return void e.preventDefault();
    e.preventDefault();
    e.currentTarget.dataset.tapped = "1";
    fn();
  },
  onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
    if (e.currentTarget.dataset.tapped) {
      delete e.currentTarget.dataset.tapped;
      return;
    }
    fn();
  },
});

const QUALITY_DPR = { auto: [1, 1.6], low: [0.7, 0.85], high: [1.5, 2] } as const;

export default function WalkGame({ script, onExit, startWithOutfit, startTour = false }: { script: WalkScript; onExit: () => void; startWithOutfit: boolean; startTour?: boolean }) {
  const ui = script.ui;
  const [world, setWorld] = useState<World | null>(null);
  const [error, setError] = useState(false);
  const game = useRef<Game>(null as unknown as Game);
  const [outfit, setOutfit] = useState<Outfit>(() => loadOutfit());
  const [progress, setProgress] = useState<Progress>(() => loadProgress(script.quests));
  const [near, setNear] = useState<{ person: string | null; place: string | null }>({ person: null, place: null });
  const [talk, setTalk] = useState<Talk | null>(null);
  const [walker, setWalker] = useState<{ i: number; name: string; to: string } | null>(null);
  /** True once you move around with Tab, until the next mouse or finger press. */
  const tabNav = useRef(false);
  // The "Next stop" banner can be folded away on a small screen (remembered for this visit).
  const [bannerHidden, setBannerHidden] = useState(() => {
    try {
      return sessionStorage.getItem("srm-walk-banner") === "hidden";
    } catch {
      return false;
    }
  });
  const toggleBanner = (hidden: boolean) => {
    setBannerHidden(hidden);
    try {
      sessionStorage.setItem("srm-walk-banner", hidden ? "hidden" : "shown");
    } catch {}
  };
  const [panel, setPanel] = useState<null | "quests" | "map" | "outfit" | "emote" | "pause" | "finish" | "friends" | "hunt" | "photo">(startWithOutfit ? "outfit" : null);
  // Whether the guided tour is on (its state is further down; quest guidance steps aside meanwhile).
  const [tourOn, setTourOn] = useState(false);
  // The 3D view's canvas, for photo mode.
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const getCanvas = useCallback(() => canvasRef.current, []);
  // The Daily Hunt in progress (hunt.ts): which hunt, its five places, how many are found, and when it started.
  const [hunt, setHunt] = useState<null | { n: number; places: string[]; i: number; start: number }>(null);
  const [huntResult, setHuntResult] = useState<null | { n: number; ms: number; best: number; places: string[] }>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [quality, setQuality] = useState<"auto" | "low" | "high">("auto");
  const [touch, setTouch] = useState(false);
  const overlay = useMemo<Overlay>(() => ({ els: new Map(), anchors: new Map(), range: new Map() }), []);
  const [light, setLight] = useState<"live" | "day" | "sunset" | "night">("day");
  // Run toggle (the 🏃 button or R) and walking speed (pause menu), remembered between visits.
  const [running, setRunning] = useState(false);
  const [pace, setPace] = useState<number>(() => {
    try {
      const v = Number(localStorage.getItem("srm-walk-pace"));
      return [1, 1.3, 1.6].includes(v) ? v : 1;
    } catch {
      return 1;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem("srm-walk-pace", String(pace));
    } catch {}
  }, [pace]);
  const sky = useMemo(() => skyFor(light === "day" ? 12 : light === "sunset" ? 17.5 : light === "night" ? 21 : chennaiHour()), [light]);
  const base = script.locale === "en" ? "" : `/${script.locale}`;
  const placeNames = useMemo(() => Object.fromEntries(script.places.map((p) => [p.id, p.name])), [script.places]);

  // ── Load the campus ──
  useEffect(() => {
    let alive = true;
    fetch("/walk/ktr-world.json")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((w: World) => alive && setWorld(w))
      .catch(() => alive && setError(true));
    setTouch(window.matchMedia("(pointer: coarse)").matches);
    return () => {
      alive = false;
    };
  }, []);

  const tools = useMemo(() => {
    if (!world) return null;
    const collider = new Collider([...world.buildings.map((b) => b.p), ...world.water.map((w) => w.p)], world.bounds);
    return { collider, paths: new Paths(world.roads, collider) };
  }, [world]);

  // People stand just outside their building's door, facing out.
  const npcs = useMemo<Npc[]>(() => {
    if (!world) return [];
    return script.people.flatMap((p) => {
      const pl = world.places[p.at];
      if (!pl) return [];
      const b = pl.b !== undefined ? world.buildings[pl.b] : undefined;
      const c = b ? b.p.reduce((s, q) => [s[0] + q[0] / b.p.length, s[1] + q[1] / b.p.length], [0, 0]) : [pl.x, pl.z];
      const face = Math.atan2(pl.door[0] - c[0]!, pl.door[1] - c[1]!);
      // Two people at one building stand a few steps apart (offset in content/walk.json).
      const [ox, oz] = p.offset ?? [0, 0];
      return [{ id: p.id, x: pl.door[0] + ox, z: pl.door[1] + oz, face, outfit: p.outfit }];
    });
  }, [world, script.people]);
  const peopleXZ = useMemo<XZ[]>(() => npcs.map((n) => [n.x, n.z]), [npcs]);

  if (world && !game.current) {
    const spawn = world.places[world.spawn];
    game.current = newGame(spawn ? [spawn.door[0], spawn.door[1] + 6] : [0, 0], script.people.map((p) => p.id));
    game.current.reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Arriving at the main gate: face up the avenue, through the arches.
    if (world.gate && world.spawn === "gate") {
      game.current.pos = { x: spawn!.door[0], z: spawn!.door[1] };
      game.current.heading = world.gate.ry;
      game.current.cam.yaw = world.gate.ry + Math.PI;
    }
  }
  if (game.current) {
    game.current.pace = pace;
    game.current.run = running;
  }

  // ── Progress, wayfinding target and saving ──
  useEffect(() => saveProgress(progress), [progress]);
  useEffect(() => saveOutfit(outfit), [outfit]);
  const tracked = progress.tracked && progress.active[progress.tracked] !== undefined ? progress.tracked : (Object.keys(progress.active)[0] ?? null);
  const targetInfo = useMemo(() => {
    if (!world) return null;
    // During the Daily Hunt, the next place to find comes first.
    if (hunt) {
      const id = hunt.places[hunt.i];
      const p = id ? world.places[id] : undefined;
      if (id && p) return { xz: p.door, hint: fmt(ui.huntFind!, { name: placeNames[id] ?? id, n: hunt.i + 1, of: hunt.places.length }), pick: null };
    }
    const q = tracked ? script.quests.find((x) => x.id === tracked) : null;
    if (q) {
      const s = stepTarget(q, progress.active[q.id]!);
      if (s && "person" in s) {
        const n = npcs.find((x) => x.id === s.person);
        if (n) return { xz: [n.x, n.z] as XZ, hint: q.steps[progress.active[q.id]!]!.hint, pick: null };
      }
      if (s && "place" in s) {
        const p = world.places[s.place];
        if (p) return { xz: p.door, hint: q.steps[progress.active[q.id]!]!.hint, pick: p.door };
      }
    }
    // Nothing started yet: point to the first quest's first person.
    const first = script.quests.find((x) => !progress.done.includes(x.id) && progress.active[x.id] === undefined);
    if (first && progress.done.length === 0 && !Object.keys(progress.active).length) {
      const n = npcs.find((x) => x.id === first.steps[0]!.talk);
      if (n) return { xz: [n.x, n.z] as XZ, hint: first.steps[0]!.hint, pick: null };
    }
    return null;
  }, [world, tracked, progress, script.quests, npcs, hunt, placeNames, ui]);
  useEffect(() => {
    // No guide arrow or beacon in photos.
    if (game.current) game.current.target = panel === "photo" || tourOn ? null : (targetInfo?.xz ?? null);
  }, [targetInfo, panel, tourOn]);

  const flash = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((t) => (t === msg ? null : t)), 3200);
  }, []);

  // ── The clock tower strikes the hour: a toast and a bell, once per hour ──
  const audio = useRef<AudioContext | null>(null);
  const onChime = useCallback(
    (hour: number) => {
      flash(fmt(ui.chime!, { n: hour }));
      try {
        audio.current ??= new AudioContext();
        const ac = audio.current;
        for (let i = 0; i < hour; i++) {
          const at = ac.currentTime + 0.1 + i * 1.7;
          const out = ac.createGain();
          out.gain.setValueAtTime(0.0001, at);
          out.gain.exponentialRampToValueAtTime(0.16, at + 0.01);
          out.gain.exponentialRampToValueAtTime(0.0001, at + 3.2);
          out.connect(ac.destination);
          // A bell: a low hum, the strike tone and a few inharmonic overtones that die away faster.
          for (const [ratio, level] of [[0.5, 0.5], [1, 1], [1.19, 0.35], [2, 0.45], [2.74, 0.25], [4.1, 0.12]] as const) {
            const o = ac.createOscillator();
            const g = ac.createGain();
            o.frequency.value = 220 * ratio;
            g.gain.value = level / (1 + ratio * 0.6);
            o.connect(g).connect(out);
            o.start(at);
            o.stop(at + 3.3 / Math.sqrt(ratio));
          }
        }
      } catch {
        // No sound available: the toast is enough.
      }
    },
    [flash, ui],
  );

  // ── A goal at the sports ground: a cheer and the score ──
  const onGoal = useCallback(
    (blue: number, gold: number) => {
      game.current.anim.cheer = 1.6;
      flash(fmt(ui.goal!, { a: blue, b: gold }));
    },
    [flash, ui],
  );

  // ── The lap race on the running track: the clock on screen, your best lap, friends told ──
  const [lapStart, setLapStart] = useState<number | null>(null);
  const lapSecs = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
  const onLap = useCallback(
    (e: LapEvent) => {
      if (e.kind === "cancel") return setLapStart(null);
      setLapStart(Date.now());
      if (e.kind === "start") return flash(ui.lapGo!);
      let best = e.ms;
      try {
        const old = Number(localStorage.getItem("srm-walk-lap-best"));
        if (old > 0 && old < e.ms) best = old;
        else localStorage.setItem("srm-walk-lap-best", String(Math.round(e.ms)));
      } catch {
        // Not remembered; the time still shows.
      }
      game.current.anim.cheer = 1.4;
      flash(best === e.ms ? fmt(ui.lapBest!, { t: lapSecs(e.ms) }) : fmt(ui.lapDone!, { t: lapSecs(e.ms), b: lapSecs(best) }));
      partyRef.current?.say(fmt(ui.lapChat!, { t: lapSecs(e.ms) }));
    },
    [flash, ui],
  );
  const [, setLapTick] = useState(0);
  useEffect(() => {
    if (lapStart === null) return;
    const id = window.setInterval(() => setLapTick((n) => n + 1), 100);
    return () => window.clearInterval(id);
  }, [lapStart]);

  // ── A train pulling into Potheri: a toast and two notes on the horn ──
  const onTrain = useCallback(() => {
    flash(ui.train!);
    try {
      audio.current ??= new AudioContext();
      const ac = audio.current;
      for (const [at, len] of [[0.1, 0.7], [1.0, 1.3]] as const) {
        const t = ac.currentTime + at;
        const out = ac.createGain();
        out.gain.setValueAtTime(0.0001, t);
        out.gain.exponentialRampToValueAtTime(0.07, t + 0.05);
        out.gain.setValueAtTime(0.07, t + len - 0.15);
        out.gain.exponentialRampToValueAtTime(0.0001, t + len);
        const lp = ac.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 1400;
        lp.connect(out).connect(ac.destination);
        for (const f of [311, 370]) {
          const o = ac.createOscillator();
          o.type = "sawtooth";
          o.frequency.value = f;
          o.connect(lp);
          o.start(t);
          o.stop(t + len);
        }
      }
    } catch {
      // No sound available: the toast is enough.
    }
  }, [flash, ui]);

  // ── Timed steps: a countdown starts when a step with `within` becomes current; run out and the quest goes back one
  // step (to whoever set the challenge), so you can try again. ──
  const [timer, setTimer] = useState<{ quest: string; step: number; ends: number } | null>(null);
  const [clock, setClock] = useState(0);
  useEffect(() => {
    for (const q of script.quests) {
      const s = progress.active[q.id];
      const st = s !== undefined ? q.steps[s] : undefined;
      if (st?.within) {
        setTimer((t) => (t && t.quest === q.id && t.step === s ? t : { quest: q.id, step: s!, ends: Date.now() + st.within! * 1000 }));
        return;
      }
    }
    setTimer(null);
  }, [progress, script.quests]);
  useEffect(() => {
    if (!timer) return;
    const id = window.setInterval(() => {
      const t = Date.now();
      setClock(t);
      if (t < timer.ends) return;
      window.clearInterval(id);
      setProgress((p) => {
        if (p.active[timer.quest] !== timer.step) return p;
        return { ...p, active: { ...p.active, [timer.quest]: Math.max(0, timer.step - 1) }, tracked: timer.quest };
      });
      setTimer(null);
      flash(ui.tooSlow!);
    }, 200);
    return () => window.clearInterval(id);
  }, [timer, flash, ui]);
  const timerQuest = timer ? script.quests.find((q) => q.id === timer.quest) : undefined;
  const secondsLeft = timer ? Math.max(0, Math.ceil((timer.ends - (clock || Date.now())) / 1000)) : 0;

  // The multiplayer room you're in, if any (set further down); quest steps you do are shared with it.
  const partyRef = useRef<Party | null>(null);
  /** Finish a step of a quest. `from`: a friend's name, when the step was done by them in your room. */
  const advance = useCallback(
    (questId: string, step: number, from?: string) => {
      const q = script.quests.find((x) => x.id === questId)!;
      if (!from) partyRef.current?.quest(questId, step);
      setProgress((p) => {
        const next = step + 1;
        const active = { ...p.active };
        let done = p.done;
        if (next >= q.steps.length) {
          delete active[questId];
          done = [...p.done, questId];
          flash(fmt(ui.questDone!, { title: q.title }));
          game.current.anim.cheer = 1.6;
          // Then what it changed on campus, and for the dance practice, a dance of your own.
          if (q.reward) window.setTimeout(() => flash(`🎁 ${q.reward}`), 3300);
          if (questId === "dance-practice") {
            game.current.anim.cheer = 0;
            game.current.anim.dance = 8;
          }
          if (done.length === script.quests.length) window.setTimeout(() => setPanel("finish"), 1400);
          return { active, done, tracked: Object.keys(active)[0] ?? null };
        }
        active[questId] = next;
        if (step === 0) flash(fmt(ui.newQuest!, { title: q.title }));
        return { active, done, tracked: questId };
      });
    },
    [script.quests, ui, flash],
  );

  // ── Talking ──
  const startTalk = useCallback(
    (personId: string) => {
      const g = game.current;
      g.route = [];
      g.frozen = true;
      g.talkingTo = personId;
      g.npc[personId]!.wave = 1.2;
      g.npc[personId]!.talk = 2;
      // Face the person.
      const n = npcs.find((x) => x.id === personId);
      if (n) g.heading = Math.atan2(n.x - g.pos.x, n.z - g.pos.z);
      for (const q of script.quests) {
        const s = progress.active[q.id];
        if (s !== undefined && q.steps[s]?.talk === personId) {
          setTalk({ person: personId, lines: q.steps[s]!.lines, idx: 0, kind: "quest", quest: q.id, step: s });
          return;
        }
      }
      for (const q of script.quests) {
        if (progress.active[q.id] === undefined && !progress.done.includes(q.id) && q.steps[0]!.talk === personId) {
          setTalk({ person: personId, lines: q.steps[0]!.lines, idx: 0, kind: "offer", quest: q.id, step: 0 });
          return;
        }
      }
      const person = script.people.find((p) => p.id === personId)!;
      setTalk({ person: personId, lines: [person.greet], idx: 0, kind: "chat" });
    },
    [npcs, progress, script],
  );
  const endTalk = useCallback(() => {
    const g = game.current;
    g.frozen = false;
    g.talkingTo = null;
    setTalk(null);
  }, []);
  const walkToPerson = useCallback(
    (personId: string) => {
      const g = game.current;
      const n = npcs.find((x) => x.id === personId);
      if (!n || !tools || g.frozen) return;
      if (Math.hypot(n.x - g.pos.x, n.z - g.pos.z) < 3.2) return startTalk(personId);
      // Stop just in front of them.
      const stand: XZ = [n.x + Math.sin(n.face) * 1.4, n.z + Math.cos(n.face) * 1.4];
      g.route = tools.paths.route([g.pos.x, g.pos.z], stand);
      g.onArrive = () => startTalk(personId);
    },
    [npcs, tools, startTalk],
  );
  const pickHere = useMemo(() => {
    for (const q of script.quests) {
      const s = progress.active[q.id];
      const st = s !== undefined ? q.steps[s] : undefined;
      if (st?.pick && st.pick === near.place) return { q: q.id, s: s!, item: st.item ?? "" };
    }
    return null;
  }, [progress, script.quests, near.place]);
  // Someone stands at a pick-up spot (Riya at the clock tower): picking up comes first, unless a quest is waiting on that person.
  const pickFirst = useMemo(() => {
    if (!pickHere) return false;
    if (!near.person) return true;
    return !script.quests.some((q) => {
      const s = progress.active[q.id];
      return s !== undefined && q.steps[s]?.talk === near.person;
    });
  }, [pickHere, near.person, progress, script.quests]);

  const action = useCallback(() => {
    if (talk || panel) return;
    if (pickHere && pickFirst) {
      const q = script.quests.find((x) => x.id === pickHere.q)!;
      flash(q.steps[pickHere.s]!.lines[0]!);
      game.current.anim.cheer = 0.8;
      advance(pickHere.q, pickHere.s);
    } else if (near.person) startTalk(near.person);
    else if (walker) {
      // A student walking by: they stop, wave, and tell you where they're off to.
      const lines = [ui.crowdHi1, ui.crowdHi2, ui.crowdHi3].filter(Boolean) as string[];
      const line = lines[(walker.i + Math.floor(Date.now() / 7000)) % lines.length] ?? "";
      flash(`${walker.name}: ${fmt(line, { place: placeNames[walker.to] ?? ui.crowdSomewhere ?? "" })}`);
      game.current.crowd.greet = walker.i;
    }
  }, [talk, panel, near.person, walker, pickHere, pickFirst, startTalk, advance, flash, script.quests, ui, placeNames]);

  const emote = useCallback((glyph: string, id: string) => {
    const g = game.current;
    g.emote = { glyph, t: 2 };
    g.crowd.emoteAt = performance.now() / 1000;
    if (id === "wave" || id === "vanakkam") g.anim.wave = 1.4;
    if (id === "cheer" || id === "party") g.anim.cheer = 1.2;
    partyRef.current?.emote(glyph, id);
    // People nearby answer a wave with a wave.
    for (const n of npcs) if (Math.hypot(n.x - g.pos.x, n.z - g.pos.z) < 14) g.npc[n.id]!.wave = 1.4;
    const el = overlay.els.get("emote");
    if (el) el.textContent = glyph;
    setPanel(null);
  }, [npcs, overlay]);

  // ── Keyboard ──
  useEffect(() => {
    const isField = (e: KeyboardEvent) => e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement;
    const down = (e: KeyboardEvent) => {
      const g = game.current;
      if (!g || isField(e)) return;
      const k = e.key.toLowerCase();
      // A button or link you reached with Tab keeps Space and Enter for itself. One that only holds focus because you
      // clicked it (the start screen's "Begin", a HUD button) doesn't: the key belongs to the game. (Not :focus-visible:
      // Chrome turns that on for the focused element during this very key press.)
      if (k === "tab") tabNav.current = true;
      const tabbedTo = tabNav.current && (e.target instanceof HTMLButtonElement || e.target instanceof HTMLAnchorElement);
      if (k === " " && !talk && (!panel || panel === "emote")) {
        if (tabbedTo) return;
        e.preventDefault();
        (e.target as HTMLElement).blur?.();
        jump(g);
        return;
      }
      if (k === "r" && !talk && !panel) {
        setRunning((v) => !v);
        return;
      }
      if (["w", "a", "s", "d", "arrowup", "arrowdown", "arrowleft", "arrowright", "shift"].includes(k)) {
        g.keys.add(k);
        if (k.startsWith("arrow")) e.preventDefault();
        return;
      }
      if (k === "escape") {
        if (talk) endTalk();
        else setPanel((p) => (p ? null : "pause"));
        return;
      }
      if (talk || (panel && panel !== "emote")) return;
      if (k === "e" || k === "enter") {
        if (k === "enter" && tabbedTo) return;
        e.preventDefault();
        action();
      } else if (k === "q") setPanel((p) => (p === "emote" ? null : "emote"));
      else if (k === "m") setPanel("map");
      else if (k === "j") setPanel("quests");
      else if (k === "c") setPanel("outfit");
      else if (k === "f") setPanel("friends");
      else if (k === "p") setPanel("photo");
      else if (k === "t") {
        // T: talk to your friends (opens the chat).
        e.preventDefault();
        setChatFocus((n) => n + 1);
        setPanel("friends");
      }
    };
    const up = (e: KeyboardEvent) => game.current?.keys.delete(e.key.toLowerCase());
    const blur = () => game.current?.keys.clear();
    const pointer = () => {
      tabNav.current = false;
    };
    window.addEventListener("pointerdown", pointer, true);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("pointerdown", pointer, true);
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, [talk, panel, action, endTalk]);

  // Panels pause movement; the outfit screen brings the camera in close.
  useEffect(() => {
    const g = game.current;
    if (!g) return;
    g.paused = panel === "pause" || panel === "map" || panel === "quests" || panel === "finish";
    if (panel === "outfit") {
      g.cam.dist = 3.2;
      g.cam.pitch = 0.12;
      g.cam.yaw = g.heading;
      g.frozen = true;
    } else if (!talk) {
      g.cam.dist = g.cam.minDist;
      g.cam.pitch = Math.max(g.cam.pitch, 0.22);
      g.frozen = false;
    }
  }, [panel, talk, world]);

  const onNear = useCallback((person: string | null, place: string | null) => setNear({ person, place }), []);

  // Anchors for the floating labels: building names, people, the pickup.
  useEffect(() => {
    if (!world) return;
    for (const p of script.places) {
      const w = world.places[p.id];
      if (!w || w.b === undefined) continue;
      const b = world.buildings[w.b]!;
      overlay.anchors.set(`place:${p.id}`, [w.x, b.h + 3, w.z]);
      overlay.range.set(`place:${p.id}`, 90);
    }
    for (const n of npcs) {
      overlay.anchors.set(`person:${n.id}`, [n.x, 2.25, n.z]);
      overlay.range.set(`person:${n.id}`, 45);
    }
  }, [world, npcs, script.places, overlay]);
  useEffect(() => {
    if (targetInfo?.pick) {
      overlay.anchors.set("pick", [targetInfo.pick[0], 2.6, targetInfo.pick[1]]);
      overlay.range.set("pick", 60);
    } else overlay.anchors.delete("pick");
  }, [targetInfo, overlay]);
  const reg = (k: string) => (el: HTMLElement | null) => {
    if (el) overlay.els.set(k, el);
    else overlay.els.delete(k);
  };

  // Lock the page behind the game.
  useEffect(() => {
    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = "hidden";
    return () => {
      html.style.overflow = prev;
    };
  }, []);

  // ── Multiplayer: play with friends in a room (see party.ts) ──
  const [party, setParty] = useState<Party | null>(null);
  const [partyStatus, setPartyStatus] = useState<"idle" | "connecting" | "live">("idle");
  const [micError, setMicError] = useState(false);
  const [chatFocus, setChatFocus] = useState(0);
  const [myName, setMyName] = useState(() => {
    try {
      const n = localStorage.getItem("srm-walk-name");
      if (n) return n.slice(0, 20);
    } catch {
      // No storage: a fresh name each time.
    }
    return fmt(ui.defaultName!, { n: 10 + Math.floor(Math.random() * 90) });
  });
  const partyVersion = useSyncExternalStore(party?.subscribe ?? noSub, party?.snapshot ?? zero, zero);
  const progressRef = useRef(progress);
  const flashRef = useRef(flash);
  const advanceRef = useRef(advance);
  useEffect(() => {
    progressRef.current = progress;
    flashRef.current = flash;
    advanceRef.current = advance;
  });
  // A friend did a step of a quest: it counts for you too, if you're at the same step (or haven't started it yet).
  const sharedStep = useCallback(
    (questId: string, step: number, name: string) => {
      const p = progressRef.current;
      const q = script.quests.find((x) => x.id === questId);
      if (!q || p.done.includes(questId)) return;
      const at = p.active[questId];
      if (at === step || (at === undefined && step === 0)) {
        advanceRef.current(questId, step, name);
        window.setTimeout(() => flashRef.current(fmt(ui.sharedStep!, { name, quest: q.title })), step + 1 >= q.steps.length ? 3300 : 900);
      }
    },
    [script.quests, ui],
  );
  const joinParty = useCallback(
    async (raw: string) => {
      const code = cleanRoomCode(raw);
      if (!code) return;
      await partyRef.current?.leave();
      const p = new Party(
        code,
        { name: myName, outfit },
        {
          onJoin: (name) => flashRef.current(fmt(ui.joined!, { name })),
          onLeave: (name) => flashRef.current(fmt(ui.left!, { name })),
          onQuest: (q, s, name) => sharedStep(q, s, name),
        },
        new Set(script.quests.map((q) => q.id)),
      );
      partyRef.current = p;
      setParty(p);
      setPartyStatus("connecting");
      setMicError(false);
      // The room goes in the address bar, so the page's own link is the invite.
      const url = new URL(window.location.href);
      url.searchParams.set("room", code);
      window.history.replaceState(window.history.state, "", url);
      try {
        await p.connect();
        setPartyStatus("live");
      } catch {
        partyRef.current = null;
        setParty(null);
        setPartyStatus("idle");
        flashRef.current(ui.p2pFail!);
      }
    },
    [myName, outfit, script.quests, sharedStep, ui],
  );
  const leaveParty = useCallback(() => {
    void partyRef.current?.leave();
    partyRef.current = null;
    setParty(null);
    setPartyStatus("idle");
    const url = new URL(window.location.href);
    url.searchParams.delete("room");
    window.history.replaceState(window.history.state, "", url);
  }, []);
  // Opened from an invite link (?room=…): join straight away.
  const invited = useRef(false);
  useEffect(() => {
    if (invited.current) return;
    invited.current = true;
    const code = new URLSearchParams(window.location.search).get("room");
    if (code) void joinParty(code);
  }, [joinParty]);
  // Leaving the game leaves the room.
  useEffect(() => () => void partyRef.current?.leave(), []);
  // Your name and outfit, to friends (and remembered).
  useEffect(() => {
    try {
      localStorage.setItem("srm-walk-name", myName);
    } catch {
      // Not remembered; fine.
    }
    party?.profile({ name: myName, outfit });
  }, [party, myName, outfit]);
  // Where you are, ten times a second (and voices louder the closer friends stand).
  useEffect(() => {
    if (!party) return;
    let last = "";
    let lastAt = 0;
    const id = window.setInterval(() => {
      const g = game.current;
      if (!g) return;
      const r = (v: number) => Math.round(v * 100) / 100;
      const pose: Pose = { x: r(g.pos.x), z: r(g.pos.z), h: r(g.heading), y: r(g.jumpY), sp: r(g.speed), d: g.anim.dance > 0 || g.anim.cheer > 0 ? 1 : 0, w: g.swimming ? 1 : 0 };
      const key = JSON.stringify(pose);
      const now = performance.now();
      if (key !== last || now - lastAt > 1000) {
        party.pose(pose);
        last = key;
        lastAt = now;
      }
      party.setVolumes(g.pos.x, g.pos.z);
    }, 100);
    return () => window.clearInterval(id);
  }, [party]);
  const relaysUp = useCallback(() => partyRef.current?.relaysUp() ?? 0, []);
  const friendsXZ = useCallback((): XZ[] => (party ? [...party.friends.values()].filter((f) => f.seen).map((f) => [f.draw.x, f.draw.z]) : []), [party]);
  const jumpToFriend = useCallback(
    (id: string) => {
      const f = partyRef.current?.friends.get(id);
      if (!f || !tools) return;
      if (hunt) return flash(ui.huntNoJump!);
      const [x, z] = tools.collider.resolve(f.draw.x + 1.6, f.draw.z + 1.6, 0.8);
      game.current.pos = { x, z };
      game.current.route = [];
      setPanel(null);
    },
    [tools, hunt, flash, ui],
  );
  const toggleMic = useCallback(async () => {
    const p = partyRef.current;
    if (!p) return;
    if (p.mic) return p.micOff();
    try {
      setMicError(false);
      await p.micOn();
    } catch {
      setMicError(true);
    }
  }, []);
  // Chat lines float in the corner for 8 s.
  const [chatTick, setChatTick] = useState(0);
  const lastChat = party?.chat.at(-1);
  useEffect(() => {
    if (!lastChat) return;
    const t = window.setTimeout(() => setChatTick((n) => n + 1), 8200);
    return () => window.clearTimeout(t);
  }, [lastChat]);
  const recentChat = party && chatTick >= 0 ? party.chat.filter((c) => Date.now() - c.at < 8000).slice(-3) : [];
  const friendCount = party ? party.friends.size : 0;
  void partyVersion;

  // ── The Daily Campus Hunt (hunt.ts): today's five places, from the main gate, against the clock ──
  const huntN = huntNumber();
  const today = useMemo(() => {
    if (!world) return [];
    const list = script.places.filter((p) => world.places[p.id]).map((p) => ({ id: p.id, kind: p.kind, door: world.places[p.id]!.door }));
    return huntPlaces(huntN, list, world.places[world.spawn]?.door ?? [0, 0]);
  }, [world, huntN, script.places]);
  const kindOf = useCallback((id: string) => script.places.find((p) => p.id === id)?.kind ?? "", [script.places]);
  const ding = useCallback((final: boolean) => {
    try {
      audio.current ??= new AudioContext();
      const ac = audio.current;
      (final ? [523, 659, 784, 1047] : [659, 988]).forEach((f, k) => {
        const t = ac.currentTime + k * 0.11;
        const o = ac.createOscillator();
        const g = ac.createGain();
        o.type = "triangle";
        o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.12, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
        o.connect(g).connect(ac.destination);
        o.start(t);
        o.stop(t + 0.4);
      });
    } catch {
      // No sound: the toast says it.
    }
  }, []);
  const startHunt = useCallback(() => {
    if (!world || !today.length) return;
    // Everyone starts at the main gate, facing up the avenue.
    const g = game.current;
    const sp = world.places[world.spawn];
    if (sp) {
      g.pos = { x: sp.door[0], z: sp.door[1] + (world.gate ? 0 : 6) };
      if (world.gate) {
        g.heading = world.gate.ry;
        g.cam.yaw = world.gate.ry + Math.PI;
      }
    }
    g.route = [];
    g.onArrive = null;
    setTour(null);
    setHuntResult(null);
    setHunt({ n: huntN, places: today, i: 0, start: Date.now() });
    setPanel(null);
    flash(fmt(ui.huntGo!, { name: placeNames[today[0]!] ?? "" }));
  }, [world, today, huntN, flash, ui, placeNames]);
  // Reaching the next place.
  useEffect(() => {
    if (!hunt || !near.place || near.place !== hunt.places[hunt.i]) return;
    const i = hunt.i + 1;
    ding(i === hunt.places.length);
    if (i < hunt.places.length) {
      setHunt({ ...hunt, i });
      flash(fmt(ui.huntFound!, { name: placeNames[near.place] ?? "", n: i, of: hunt.places.length, next: placeNames[hunt.places[i]!] ?? "" }));
      return;
    }
    const ms = Date.now() - hunt.start;
    const best = saveHunt(hunt.n, ms);
    setHunt(null);
    setHuntResult({ n: hunt.n, ms, best, places: hunt.places });
    setPanel("hunt");
    game.current.anim.cheer = 1.6;
    // Friends in your room see your time in the chat: a race.
    partyRef.current?.say(fmt(ui.huntChat!, { n: hunt.n, t: fmtTime(ms) }));
  }, [near.place, hunt, ding, flash, ui, placeNames]);
  // The hunt clock on screen.
  const [, setHuntTick] = useState(0);
  useEffect(() => {
    if (!hunt) return;
    const id = window.setInterval(() => setHuntTick((n) => n + 1), 500);
    return () => window.clearInterval(id);
  }, [hunt]);
  // Opened from a link to a place (?at=sports-ground): start right there.
  const atLink = useRef(false);
  useEffect(() => {
    if (atLink.current || !world || !tools) return;
    atLink.current = true;
    const id = new URLSearchParams(window.location.search).get("at");
    const p = id ? world.places[id] : undefined;
    if (!p) return;
    const [x, z] = tools.collider.resolve(p.door[0] + 2, p.door[1] + 2, 0.8);
    game.current.pos = { x, z };
    game.current.route = [];
  }, [world, tools]);
  // Opened from a shared result (?hunt=…): show today's hunt.
  const huntLink = useRef(false);
  useEffect(() => {
    if (huntLink.current || !world) return;
    huntLink.current = true;
    if (new URLSearchParams(window.location.search).has("hunt") && !startWithOutfit) setPanel("hunt");
  }, [world, startWithOutfit]);
  const huntShareText = (r: { n: number; ms: number; places: string[] }) =>
    `${fmt(ui.huntShareText!, { n: r.n, t: fmtTime(r.ms), row: r.places.map((id) => KIND_EMOJI[kindOf(id)] ?? "📍").join("") })}\n${window.location.origin}${window.location.pathname}?hunt=${r.n}`;

  // ── The guided tour: the student walks (runs) the campus on autopilot, stopping at the main places ──
  const [tour, setTour] = useState<null | { i: number; arrived: boolean }>(null);
  const tourStops = useMemo(() => (world ? TOUR_STOPS.filter((id) => world.places[id] && ui[`tour_${id}`]) as string[] : []), [world, ui]);
  const goTour = useCallback(
    (i: number, teleport: boolean) => {
      const id = tourStops[i];
      if (!world || !tools || !id) {
        setTour(null);
        return;
      }
      const pl = world.places[id]!;
      // Stand 8 m out from the door, facing the building.
      const b = pl.b !== undefined ? world.buildings[pl.b] : undefined;
      const c = b ? b.p.reduce((s, q) => [s[0] + q[0] / b.p.length, s[1] + q[1] / b.p.length], [0, 0]) : [pl.x, pl.z - 1];
      const ox = pl.door[0] - c[0]!;
      const oz = pl.door[1] - c[1]!;
      const ol = Math.hypot(ox, oz) || 1;
      const [x, z] = tools.collider.resolve(pl.door[0] + (ox / ol) * 8, pl.door[1] + (oz / ol) * 8, 0.8);
      const g = game.current;
      const arrive = () => {
        setTour({ i, arrived: true });
        const yaw = Math.atan2(ox, oz);
        g.heading = yaw + Math.PI;
        g.cam.yaw = yaw;
      };
      setTour({ i, arrived: false });
      if (teleport) {
        g.pos = { x, z };
        g.route = [];
        g.onArrive = null;
        arrive();
      } else {
        g.route = tools.paths.route([g.pos.x, g.pos.z], [x, z]);
        g.onArrive = arrive;
        if (!g.route.length) arrive();
      }
    },
    [world, tools, tourStops],
  );
  const beginTour = useCallback(() => {
    if (!tourStops.length) return;
    setPanel(null);
    setHunt(null);
    setRunning(true);
    goTour(0, true);
  }, [tourStops, goTour]);
  const tourNext = useCallback(() => {
    if (!tour) return;
    if (!tour.arrived) return goTour(tour.i, true); // skip the walk
    if (tour.i + 1 >= tourStops.length) {
      setTour(null);
      flash(ui.tourDone!);
      return;
    }
    goTour(tour.i + 1, false);
  }, [tour, tourStops, goTour, flash, ui]);
  const endTour = useCallback(() => {
    game.current.route = [];
    game.current.onArrive = null;
    setTour(null);
  }, []);
  // Started from the page's "Take the guided tour".
  const tourStarted = useRef(false);
  useEffect(() => {
    if (!startTour || tourStarted.current || !tourStops.length) return;
    tourStarted.current = true;
    beginTour();
  }, [startTour, tourStops, beginTour]);
  const tourPlace = tour ? script.places.find((p) => p.id === tourStops[tour.i]) : undefined;
  useEffect(() => setTourOn(!!tour), [tour]);

  const held = carrying(script, progress);
  const talkingPerson = talk ? script.people.find((p) => p.id === talk.person) : undefined;
  const nearPlace = near.place ? script.places.find((p) => p.id === near.place) : undefined;
  const placeOfPerson = (id: string) => script.places.find((p) => p.id === script.people.find((x) => x.id === id)?.at);
  const questCount = Object.keys(progress.active).length;

  if (error)
    return (
      <div className="fixed inset-0 z-[70] grid place-items-center bg-[#14101a] p-6 text-center text-white">
        <p>
          {ui.askFailed?.replace("{phone}", script.phone.display)}{" "}
          <button type="button" onClick={onExit} className={hudBtn}>
            {ui.exit}
          </button>
        </p>
      </div>
    );

  return (
    <div className="walk-root fixed inset-0 z-[70] overflow-hidden bg-[#d9ecf3] select-none" data-lenis-prevent>
      {!world || !tools ? (
        <div className="grid h-full place-items-center bg-[#14101a] text-white">
          <p aria-live="polite" className="flex items-center gap-3 text-lg">
            <span aria-hidden="true" className="walk-spinner size-6 rounded-full border-4 border-white/25 border-t-[#ffd166]" />
            {script.ui.loading ?? "…"}
          </p>
        </div>
      ) : (
        <>
          <Canvas
            ref={canvasRef}
            aria-hidden="true"
            dpr={QUALITY_DPR[quality] as unknown as [number, number]}
            camera={{ fov: 56, near: 0.3, far: 1400, position: [0, 30, 30] }}
            flat
            shadows={quality !== "low" ? "percentage" : false}
            gl={{ antialias: quality !== "low", powerPreference: "high-performance", preserveDrawingBuffer: true }}
            frameloop={panel === "pause" || panel === "finish" ? "demand" : "always"}
            className="!absolute inset-0"
            style={{ touchAction: "none" }}
          >
            <Scene
              world={world}
              collider={tools.collider}
              paths={tools.paths}
              game={game}
              outfit={outfit}
              npcs={npcs}
              overlay={overlay}
              onNear={onNear}
              onWalker={setWalker}
              highlight={near.place}
              pickAt={targetInfo?.pick ?? null}
              sky={sky}
              quality={quality}
              names={placeNames}
              done={progress.done}
              onChime={onChime}
              onTrain={onTrain}
              onGoal={onGoal}
              onLap={onLap}
              party={party}
              partyVersion={partyVersion}
            />
          </Canvas>

          {/* Floating labels over the 3D world (positioned each frame by the scene). */}
          <div className={`pointer-events-none absolute inset-0 overflow-hidden ${panel === "photo" ? "hidden" : ""}`}>
            {script.places.map((p) =>
              world.places[p.id]?.b !== undefined ? (
                <span key={p.id} ref={reg(`place:${p.id}`)} className="walk-label absolute top-0 left-0 rounded-full bg-white/90 px-2.5 py-1 text-xs font-bold whitespace-nowrap text-black shadow" style={{ visibility: "hidden" }}>
                  {p.name}
                </span>
              ) : null,
            )}
            {npcs.map((n) => {
              const person = script.people.find((p) => p.id === n.id)!;
              const hasQuest = script.quests.some(
                (q) =>
                  (progress.active[q.id] !== undefined && q.steps[progress.active[q.id]!]?.talk === n.id) ||
                  (progress.active[q.id] === undefined && !progress.done.includes(q.id) && q.steps[0]!.talk === n.id),
              );
              return (
                <button
                  key={n.id}
                  ref={reg(`person:${n.id}`)}
                  type="button"
                  tabIndex={-1}
                  onClick={() => walkToPerson(n.id)}
                  className={`walk-bubble pointer-events-auto absolute top-0 left-0 flex items-center gap-1.5 rounded-full border-2 border-[#14101a] px-2.5 py-1 text-xs font-bold whitespace-nowrap shadow-lg ${hasQuest ? "bg-[#ffd166] text-black" : "bg-white text-black"}`}
                  style={{ visibility: "hidden" }}
                >
                  <span aria-hidden="true">{hasQuest ? "❗" : "💬"}</span>
                  {person.name}
                </button>
              );
            })}
            <span ref={reg("pick")} className="walk-bubble absolute top-0 left-0 rounded-full border-2 border-[#14101a] bg-[#ffd166] px-2.5 py-1 text-xs font-bold whitespace-nowrap text-black shadow-lg" style={{ visibility: "hidden" }}>
              📦 {pickHere ? script.items[pickHere.item] : ""}
            </span>
            <span ref={reg("emote")} className="walk-emote absolute top-0 left-0 text-4xl" style={{ visibility: "hidden" }} />
            <span ref={reg("ripple")} className="walk-ripple absolute top-0 left-0 size-10 rounded-full border-4 border-white" style={{ visibility: "hidden" }} />
          </div>

          {/* ── HUD ── */}
          <div className={`pointer-events-none absolute inset-0 z-20 p-3 sm:p-4 ${panel === "photo" ? "hidden" : ""}`} style={{ paddingTop: "max(0.75rem, env(safe-area-inset-top))" }}>
            <div className="flex items-start justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => setPanel("pause")} className={`${hudBtn} pointer-events-auto`}>
                  <span aria-hidden="true">❚❚</span>
                  <span className="sr-only">{ui.pause}</span>
                </button>
                <button type="button" onClick={onExit} className={`${hudBtn} pointer-events-auto`}>
                  {ui.exit}
                </button>
              </div>
              <div className="flex flex-col items-end gap-2">
                <div className="flex gap-2">
                  <button type="button" onClick={() => setPanel("quests")} className={`${hudBtn} pointer-events-auto relative`}>
                    📜 <span className="hidden sm:inline">{ui.quests}</span>
                    <span className="sr-only sm:hidden">{ui.quests}</span>
                    {questCount ? <span className="absolute -top-1 -right-1 grid size-5 place-items-center rounded-full bg-[#ffd166] text-xs text-black">{questCount}</span> : null}
                  </button>
                  <button type="button" onClick={() => setPanel("map")} className={`${hudBtn} pointer-events-auto`}>
                    🗺️ <span className="hidden sm:inline">{ui.map}</span>
                    <span className="sr-only sm:hidden">{ui.map}</span>
                  </button>
                  <button type="button" onClick={tour ? endTour : beginTour} className={`${hudBtn} pointer-events-auto ${tour ? "ring-2 ring-[#ffd166]" : ""}`}>
                    🧭 <span className="hidden sm:inline">{ui.tour}</span>
                    <span className="sr-only sm:hidden">{ui.tour}</span>
                  </button>
                  <button type="button" onClick={() => setPanel("hunt")} className={`${hudBtn} pointer-events-auto ${hunt ? "ring-2 ring-[#ffd166]" : ""}`}>
                    🏁 <span className="hidden sm:inline">{ui.hunt}</span>
                    <span className="sr-only sm:hidden">{ui.hunt}</span>
                  </button>
                  <button type="button" onClick={() => setPanel("friends")} className={`${hudBtn} pointer-events-auto relative ${party ? "ring-2 ring-[#2e8b57]" : ""}`}>
                    👥 <span className="hidden sm:inline">{ui.friends}</span>
                    <span className="sr-only sm:hidden">{ui.friends}</span>
                    {friendCount ? <span className="absolute -top-1 -right-1 grid size-5 place-items-center rounded-full bg-[#2e8b57] text-xs text-white">{friendCount}</span> : null}
                  </button>
                </div>
                <Minimap world={world} game={game} people={peopleXZ} label={ui.minimap!} friends={party ? friendsXZ : undefined} />
                {recentChat.length && panel !== "friends" ? (
                  <ol aria-hidden="true" className="flex max-w-64 flex-col items-end gap-1">
                    {recentChat.map((c) => (
                      <li key={c.n} className="rounded-2xl bg-[#14101a]/80 px-3 py-1 text-sm text-white backdrop-blur">
                        <b className={c.self ? "text-[#ffd166]" : "text-[#7ee2a8]"}>{c.name}:</b> {c.text}
                      </li>
                    ))}
                  </ol>
                ) : null}
              </div>
            </div>

            {/* Next stop and what you're carrying. It can be folded into a small pill, so it never hides the game. */}
            {targetInfo && !talk && !tourOn ? (
              bannerHidden ? (
                <button
                  type="button"
                  onClick={() => toggleBanner(false)}
                  className="pointer-events-auto absolute top-16 left-3 inline-flex min-h-11 items-center gap-2 rounded-full bg-[#14101a]/80 px-4 text-sm font-semibold text-white backdrop-blur"
                >
                  <span aria-hidden="true">🎯</span>
                  {ui.showTarget}
                </button>
              ) : (
                <div className="pointer-events-none absolute top-16 left-3 flex max-w-[calc(100vw-9rem)] items-start gap-1 rounded-2xl bg-[#14101a]/80 py-2 pr-1 pl-4 text-left text-sm font-semibold text-white backdrop-blur sm:w-max sm:max-w-[min(34rem,56vw)]">
                  <p aria-live="polite" className="py-0.5">
                    <span className="text-[#ffd166]">{ui.target}:</span> {targetInfo.hint}
                    {held.length ? <span className="block text-xs font-normal text-white/80">{ui.carrying}: {held.map((i) => script.items[i]).join(", ")}</span> : null}
                  </p>
                  <button
                    type="button"
                    onClick={() => toggleBanner(true)}
                    className="pointer-events-auto -my-1 inline-flex size-9 shrink-0 items-center justify-center rounded-full text-lg leading-none text-white/80 hover:bg-white/10 hover:text-white"
                  >
                    <span aria-hidden="true">×</span>
                    <span className="sr-only">{ui.hideTarget}</span>
                  </button>
                </div>
              )
            ) : null}
            {lapStart !== null && !hunt && !talk ? (
              <p role="timer" aria-live="off" className="pointer-events-none absolute top-32 left-3 rounded-full bg-[#b5553c] px-4 py-2 text-sm font-bold text-white shadow-lg tabular-nums">
                🏃 {fmt(ui.lapTime!, { t: lapSecs(Date.now() - lapStart) })}
              </p>
            ) : null}
            {hunt && !talk ? (
              <p role="timer" aria-live="off" className="pointer-events-none absolute top-32 left-3 inline-flex items-center gap-2 rounded-full bg-[#14101a]/85 py-1 pr-1 pl-4 text-sm font-bold text-white shadow-lg backdrop-blur">
                <span>
                  🏁 {hunt.i}/{hunt.places.length} · {fmtTime(Date.now() - hunt.start)}
                </span>
                <button type="button" onClick={() => setHunt(null)} className="pointer-events-auto inline-flex min-h-9 items-center rounded-full bg-white/15 px-3 text-xs hover:bg-white/25">
                  {ui.huntQuit}
                </button>
              </p>
            ) : timer && timerQuest && !talk ? (
              <p
                role="timer"
                aria-live="off"
                className={`pointer-events-none absolute top-32 left-3 rounded-full px-4 py-2 text-sm font-bold shadow-lg ${secondsLeft <= 10 ? "bg-[#c1121f] text-white" : "bg-[#ffd166] text-black"}`}
              >
                <span aria-hidden="true">⏱ </span>
                {fmt(ui.timeLeft!, { s: secondsLeft })} · {timerQuest.title}
              </p>
            ) : null}
            {toast ? (
              <p role="status" className="walk-toast absolute top-40 left-3 max-w-[calc(100vw-10rem)] rounded-2xl sm:top-44 sm:left-1/2 sm:w-max sm:max-w-[60vw] sm:-translate-x-1/2 bg-[#ffd166] px-5 py-2 text-center font-bold text-black shadow-xl">
                {toast}
              </p>
            ) : null}

            {/* The guided tour's card, in place of the controls. */}
            {tour && tourPlace && !talk && !panel ? (
              <section
                aria-label={ui.tourTitle}
                className="pointer-events-auto absolute inset-x-3 bottom-3 mx-auto max-w-xl rounded-2xl bg-[#14101a]/90 p-4 text-white shadow-2xl backdrop-blur-md sm:bottom-4"
                style={{ marginBottom: "env(safe-area-inset-bottom)" }}
              >
                <p className="text-xs font-semibold text-[#ffd166] uppercase">
                  🧭 {ui.tourTitle} · {fmt(ui.tourStep!, { n: tour.i + 1, of: tourStops.length })}
                </p>
                <h2 className="mt-1 text-xl font-bold">{tourPlace.name}</h2>
                <p aria-live="polite" className="mt-1 text-sm text-white/85">
                  {tour.arrived ? ui[`tour_${tourPlace.id}`] : fmt(ui.tourWalking!, { name: tourPlace.name })}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" {...tap(tourNext)} className="walk-tap inline-flex min-h-11 items-center rounded-full bg-[#ffd166] px-5 font-bold text-black">
                    {tour.arrived ? (tour.i + 1 >= tourStops.length ? ui.tourFinish : ui.tourNext) : ui.tourSkip} ▸
                  </button>
                  {tour.arrived && tourPlace.href ? (
                    <a href={tourPlace.href} className="inline-flex min-h-11 items-center rounded-full border border-white/25 px-4 text-sm font-semibold text-white no-underline">
                      {ui.openPage}
                    </a>
                  ) : null}
                  <button type="button" {...tap(endTour)} className="walk-tap ml-auto inline-flex min-h-11 items-center rounded-full border border-white/25 px-4 text-sm font-semibold">
                    {ui.tourEnd}
                  </button>
                </div>
              </section>
            ) : null}

            {/* Bottom: place card, action buttons */}
            {!talk && !panel && !tour ? (
              <div className="absolute inset-x-3 bottom-3 flex items-end justify-end gap-2 sm:bottom-4" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
                {nearPlace ? (
                  <div className="mr-auto hidden sm:block">
                    <PlaceCard place={nearPlace} ui={ui} />
                  </div>
                ) : null}
                <div className="flex flex-col items-end gap-2">
                  {near.person || pickHere || walker ? (
                    <button type="button" {...tap(action)} className="walk-act walk-tap pointer-events-auto inline-flex min-h-14 items-center gap-2 rounded-full bg-[#ffd166] px-6 text-lg font-bold text-black shadow-xl">
                      {pickHere && pickFirst ? `📦 ${fmt(ui.pick!, { item: script.items[pickHere.item] ?? "" })}` : near.person ? `💬 ${ui.talk}` : `👋 ${fmt(ui.crowdSay!, { name: walker!.name })}`}
                      <kbd className="hidden rounded bg-black/15 px-1.5 text-xs sm:inline">E</kbd>
                    </button>
                  ) : null}
                  {/* Phones: round thumb buttons that fire the moment a finger lands, so they work while the other thumb
                      is on the stick; they sit clear of it. Wider screens: labelled pills with their keys. */}
                  <div className="flex items-end gap-2">
                    <button
                      type="button"
                      aria-pressed={running}
                      {...tap(() => setRunning((v) => !v))}
                      className={`${hudBtn} walk-tap pointer-events-auto size-14 gap-1.5 aria-pressed:bg-[#ffd166] aria-pressed:text-black sm:size-auto sm:min-h-12 sm:px-4`}
                    >
                      <span aria-hidden="true" className="text-xl sm:text-base">
                        {running ? "🏃" : "🚶"}
                      </span>
                      <span className="sr-only text-sm font-bold sm:not-sr-only">{running ? ui.run : ui.walkMode}</span>
                      <kbd className="hidden rounded bg-white/15 px-1.5 text-xs sm:inline">R</kbd>
                    </button>
                    <button type="button" {...tap(() => jump(game.current))} className="walk-tap pointer-events-auto inline-flex size-16 items-center justify-center gap-1.5 rounded-full bg-[#ffd166] text-sm font-semibold text-black shadow-lg focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-white sm:size-auto sm:min-h-12 sm:min-w-11 sm:px-4">
                      <span aria-hidden="true" className="text-2xl sm:text-base">
                        ⤒
                      </span>
                      <span className="sr-only text-sm font-bold sm:not-sr-only">{ui.jump}</span>
                      <kbd className="hidden rounded bg-white/15 px-1.5 text-xs sm:inline">Space</kbd>
                    </button>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" {...tap(() => setPanel("emote"))} className={`${hudBtn} walk-tap pointer-events-auto size-12`}>
                      😊<span className="sr-only">{ui.emote}</span>
                    </button>
                    <button type="button" {...tap(() => setPanel("outfit"))} className={`${hudBtn} walk-tap pointer-events-auto size-12`}>
                      👕<span className="sr-only">{ui.outfit}</span>
                    </button>
                    <button type="button" {...tap(() => setPanel("photo"))} className={`${hudBtn} walk-tap pointer-events-auto size-12`}>
                      📷<span className="sr-only">{ui.photo}</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
            {nearPlace && !talk && !panel && !tour ? (
              // Phones: above the Talk button, the stick and the thumb buttons (they reach 196 px up), never on top of them.
              <div className="absolute inset-x-3 flex sm:hidden" style={{ bottom: "calc(13rem + env(safe-area-inset-bottom))" }}>
                <PlaceCard place={nearPlace} ui={ui} compact />
              </div>
            ) : null}
            {!talk && !panel && !nearPlace ? <p className="absolute bottom-3 left-1/2 hidden -translate-x-1/2 text-xs font-semibold text-white/90 drop-shadow lg:block">{ui.keys}</p> : null}
          </div>

          {touch && !talk && !panel && !tour ? <Joystick game={game} label={ui.touch!} /> : null}

          {talk && talkingPerson ? (
            <Dialogue
              talk={talk}
              person={talkingPerson}
              place={placeOfPerson(talk.person)}
              script={script}
              onNext={() => {
                if (talk.idx < talk.lines.length - 1) setTalk({ ...talk, idx: talk.idx + 1 });
                else {
                  if (talk.kind === "quest" && talk.quest) advance(talk.quest, talk.step!);
                  if (talk.kind === "quest") endTalk();
                }
              }}
              onAccept={() => {
                advance(talk.quest!, 0);
                // If the next step is with the same person (a quiz), carry straight on instead of making you ask again.
                const q = script.quests.find((x) => x.id === talk.quest);
                const next = q?.steps[1];
                if (q && next?.talk === talk.person) setTalk({ person: talk.person, lines: next.lines, idx: 0, kind: "quest", quest: q.id, step: 1 });
                else endTalk();
              }}
              onDecline={endTalk}
              onTopic={(tp) => setTalk({ ...talk, topic: tp, asking: false, answer: null })}
              onAskMode={() => setTalk({ ...talk, topic: null, asking: true, answer: null })}
              onAsk={async (q) => {
                setTalk({ ...talk, busy: true, asking: true, answer: null, topic: null });
                try {
                  const r = await fetch(`/api/assistant?q=${encodeURIComponent(q)}&locale=${script.locale}`);
                  const data = (await r.json()) as { blocks: { type: string; text?: string; rows?: { label: string; value: string }[]; links?: { label: string; href: string }[] }[] };
                  const text = data.blocks
                    .flatMap((b) => (b.type === "text" ? [b.text!] : b.type === "facts" ? b.rows!.slice(0, 4).map((r) => `${r.label}: ${r.value}`) : []))
                    .join(" ")
                    .slice(0, 600);
                  const links = data.blocks.flatMap((b) => (b.type === "links" ? b.links! : [])).slice(0, 2);
                  setTalk((cur) => (cur ? { ...cur, busy: false, asking: true, answer: { text: text || fmt(ui.askFailed!, { phone: script.phone.display }), links, error: !text } } : cur));
                } catch {
                  setTalk((cur) => (cur ? { ...cur, busy: false, asking: true, answer: { text: fmt(ui.askFailed!, { phone: script.phone.display }), links: [], error: true } } : cur));
                }
              }}
              onBye={endTalk}
            />
          ) : null}

          {panel === "quests" ? (
            <QuestLog script={script} progress={progress} onClose={() => setPanel(null)} onTrack={(id) => setProgress((p) => ({ ...p, tracked: id }))} />
          ) : null}
          {panel === "map" ? (
            <MapPanel
              script={script}
              world={world}
              game={game}
              people={peopleXZ}
              onClose={() => setPanel(null)}
              onWalk={(id) => {
                const p = world.places[id];
                if (!p) return;
                game.current.route = tools.paths.route([game.current.pos.x, game.current.pos.z], p.door);
                setPanel(null);
              }}
              onJump={(id) => {
                const p = world.places[id];
                if (!p) return;
                if (hunt) return flash(ui.huntNoJump!);
                const [x, z] = tools.collider.resolve(p.door[0] + 2, p.door[1] + 2, 0.8);
                game.current.pos = { x, z };
                game.current.route = [];
                setPanel(null);
              }}
              friends={party ? friendsXZ : undefined}
              friendList={party ? [...party.friends.values()].map((f) => ({ id: f.id, name: f.name })) : []}
              onJumpFriend={jumpToFriend}
            />
          ) : null}
          {panel === "photo" ? (
            <PhotoMode
              canvas={getCanvas}
              ui={ui}
              place={nearPlace?.name ?? ui.postcardCampus!}
              onPose={(p) => {
                const a = game.current.anim;
                if (p === "wave") a.wave = 1.8;
                else if (p === "cheer") a.cheer = 1.8;
                else a.dance = 6;
              }}
              onClose={() => setPanel(null)}
            />
          ) : null}
          {panel === "hunt" ? (
            <HuntPanel
              script={script}
              n={huntN}
              places={today.map((id) => ({ name: placeNames[id] ?? id, emoji: KIND_EMOJI[kindOf(id)] ?? "📍" }))}
              best={bestFor(huntN)}
              streak={streak()}
              running={!!hunt}
              result={huntResult ? { time: fmtTime(huntResult.ms), best: fmtTime(huntResult.best), row: huntResult.places.map((id) => KIND_EMOJI[kindOf(id)] ?? "📍").join(""), text: huntShareText(huntResult) } : null}
              onStart={startHunt}
              onClose={() => setPanel(null)}
            />
          ) : null}
          {panel === "friends" ? (
            <FriendsPanel
              script={script}
              code={party?.code ?? null}
              status={partyStatus}
              link={party ? `${window.location.origin}${window.location.pathname}?room=${party.code}` : ""}
              name={myName}
              onName={setMyName}
              friends={
                party
                  ? [...party.friends.values()].map((f) => ({ id: f.id, name: f.name, metres: Math.hypot(f.draw.x - game.current.pos.x, f.draw.z - game.current.pos.z), voice: !!f.voice }))
                  : []
              }
              chat={party?.chat ?? []}
              mic={!!party?.mic}
              micError={micError}
              onStart={() => void joinParty(newRoomCode())}
              onJoin={(c) => void joinParty(c)}
              onLeave={leaveParty}
              onJump={jumpToFriend}
              onSay={(t) => party?.say(t)}
              onMic={() => void toggleMic()}
              onClose={() => setPanel(null)}
              focusChat={chatFocus > 0}
              relays={party ? relaysUp : undefined}
              relaysTotal={party?.relaysTotal ?? 0}
              onReconnect={party ? () => void joinParty(party.code) : undefined}
            />
          ) : null}
          {panel === "outfit" ? <OutfitPanel script={script} outfit={outfit} onChange={setOutfit} onDone={() => setPanel(null)} /> : null}
          {panel === "emote" ? <EmoteWheel script={script} onPick={emote} onClose={() => setPanel(null)} /> : null}
          {panel === "pause" ? <PauseMenu script={script} quality={quality} onQuality={setQuality} light={light} onLight={setLight} pace={pace} onPace={setPace} onResume={() => setPanel(null)} onExit={onExit} /> : null}
          {panel === "finish" ? <Finish script={script} onClose={() => setPanel(null)} apply={`${base}/admissions#apply`} findProgramme={`${base}/programmes`} /> : null}
        </>
      )}
    </div>
  );
}
