// Marathon — the primary game. The tree canvas is the whole UI; a floating HUD holds
// the timer, the single name input, score, and the live count. A typed name resolves
// (exact alias lookup), routes onto the induced tree, and — when it places a NEW node —
// adds time + score. Full design: docs/gameplay/marathon-design.md.

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate } from "react-router-dom";

import { Wordmark } from "../components/Brand";
import { ComboFx } from "../components/combo/ComboFx";
import { EndGameButton } from "../components/EndGameButton";
import { GameOverCard } from "../components/GameOverCard";
import { LeafBackground } from "../components/LeafBackground";
import { LoadingTree } from "../components/LoadingTree";
import { OnboardingTour } from "../components/onboarding/OnboardingTour";
import { GAME_STEPS } from "../components/onboarding/tourSteps";
import { SettingsPanel } from "../components/SettingsPanel";
import { TreeRenderer } from "../components/TreeRenderer";
import { loadAsset, loadMixed, loadHybridAsset, loadRemoteAsset } from "../lib/asset/load";
import { fetchScopes, type ScopeInfo } from "../lib/asset/scopes";
import type { InternedAsset, Target } from "../lib/asset/types";
import { fetchDaily, type DailyInfo } from "../lib/daily";
import { decodeConfig } from "../lib/game/config";
import { RemainingTracker } from "../lib/game/remaining";
import { clearRun, loadRun, saveRun, secondsAfterAway } from "../lib/game/persist";
import { startRun, type Difficulty } from "../lib/scores";
import { resolveTarget } from "../lib/game/resolveTarget";
import {
  applyVisualPrefs,
  fetchGameDefaults,
  gameDefaults,
  loadSettings,
  saveVisualPrefs,
  type GameSettings,
} from "../lib/game/settings";
import {
  fetchModifiers,
  modifierEffects,
  previewMultiplier,
  type ModifierInfo,
} from "../lib/game/multipliers";
import { PlacedList } from "../components/PlacedList";
import { buildPlacedList } from "../lib/game/placedList";
import { useTitle } from "../lib/useTitle";
import { useIsNarrow, useVisualViewportHeight } from "../lib/useViewport";
import { createInducedTree, place, type InducedTree, type Placement } from "../lib/tree/induced";

type FlashTone = "good" | "small" | "none";
interface FlashItem {
  id: number;
  text: string;
  tone: FlashTone;
}
const MAX_FLASHES = 6; // cap the stack so rapid-fire doesn't pile up without bound

// --- Combo / clade-completion tuning (#60, #77). Forgiving by design: a generous keep-alive
// window, and a wrong/duplicate guess never breaks the streak — only a pause does. Combos +
// clade completions add both bonus SECONDS and bonus POINTS; the points are re-derived
// server-side from the run's timings (anchored to a signed session), so the HUD score the
// player sees is exactly what ranks them — never a forgeable client number. All knobs live
// here (and in GameSettings, admin-tunable) so the feel is one place to dial.
const CLADE_BANNER_MS = 1800; // how long the "clade complete" toast lingers before fading
const COMBO_BONUS_CAP = 12; // ceiling on a single placement's combo time bonus (seconds)
const COMBO_SCORE_CAP = 10; // ceiling on a single placement's combo POINT bonus (mirrors server)
const BLIND_PENALTY_SECONDS = 3; // "Blind guess" modifier (#124): clock cost per bad input

/** Bonus seconds for a placement at this combo length, scaled by the tunable multiplier
 *  (0 below ×2; capped). The combo window itself is a setting too. */
function comboBonusSeconds(combo: number, multiplier: number): number {
  return combo >= 2 ? Math.min(Math.round((combo - 1) * multiplier), COMBO_BONUS_CAP) : 0;
}
/** Bonus POINTS for a placement at this combo length (mirrors the server's combo_bonus_points). */
function comboBonusPoints(combo: number, multiplier: number): number {
  return combo >= 2 ? Math.min(Math.round((combo - 1) * multiplier), COMBO_SCORE_CAP) : 0;
}
/** Bonus seconds for finishing a clade of this size (scales with size, capped). */
function cladeBonusSeconds(size: number): number {
  return Math.min(4 + Math.floor(size / 4), 15);
}
/** Bonus POINTS for completing a clade of this size — sqrt-scaled (mirrors the server's
 *  clade_bonus_points) so big clades are prestigious but never dominate. */
function cladeBonusPoints(size: number, multiplier: number): number {
  return Math.round(multiplier * Math.sqrt(size));
}

function flashToneClass(tone: FlashTone): string {
  return tone === "good"
    ? "text-clade-accent"
    : tone === "small"
      ? "text-clade-ink/70"
      : "text-clade-ink/40";
}

export function Marathon() {
  // The daily reuses this exact game — only the "metadata" differs: a server-decided scope
  // (locked), default/ranked settings, mode marathon_daily, and a one-shot lock.
  const isDaily = new URLSearchParams(window.location.search).get("daily") === "1";
  useTitle(isDaily ? "Daily" : "Time attack");

  // The lobby threads the whole run setup here as an encoded GameConfig (?c=…) — packs,
  // difficulty, and settings in one place. Parsed once. Null only for the daily (server-fixed,
  // bypasses the lobby); a bare /marathon redirects to the lobby (see below).
  const [cfg] = useState(() => {
    const code = new URLSearchParams(window.location.search).get("c");
    return code ? decodeConfig(code) : null;
  });

  const [scopes, setScopes] = useState<ScopeInfo[]>([]);
  const [scopeKey, setScopeKey] = useState<string | null>(null);
  const [asset, setAsset] = useState<InternedAsset | null>(null);
  // Pull the admin-configured game defaults before the game inits its settings, so a fresh
  // run starts from them. Falls through (ready=true) even if the fetch fails — fallbacks apply.
  const [defaultsReady, setDefaultsReady] = useState(false);
  useEffect(() => {
    fetchGameDefaults().finally(() => setDefaultsReady(true));
  }, []);
  // undefined = still fetching, null = backend down, object = loaded (daily only).
  const [daily, setDaily] = useState<DailyInfo | null | undefined>(isDaily ? undefined : null);

  // Daily: today's puzzle dictates the (locked) scope.
  useEffect(() => {
    if (!isDaily) return;
    fetchDaily().then((d) => {
      setDaily(d);
      if (d?.available && d.scope) setScopeKey(d.scope);
    });
  }, [isDaily]);

  // Discover available scopes. FREE play takes its pack(s) from the lobby's config (a bare
  // /marathon redirects to the lobby, so cfg is always present here); the daily sets its own
  // scope above. A selection can be several '+'/','-joined keys (a mix).
  useEffect(() => {
    fetchScopes().then((list) => {
      setScopes(list);
      if (isDaily) return;
      const valid = new Set(list.map((s) => s.key));
      const fromConfig = (cfg?.scopes ?? []).filter((k) => valid.has(k));
      setScopeKey(fromConfig.length ? fromConfig.join(",") : (list[0]?.key ?? null));
    });
  }, [isDaily, cfg]);

  // (Re)load the asset whenever the chosen scope changes. Remote scopes start empty and
  // grow via /resolve; hybrid download a notable blob; blob scopes download whole.
  useEffect(() => {
    // Guard against out-of-order async loads: if the scope changes again before a
    // loadAsset() resolves, the stale result must not clobber the newer one.
    let cancelled = false;
    const apply = (a: InternedAsset) => {
      if (!cancelled) setAsset(a);
    };

    if (scopeKey === null) {
      // No catalog (backend down) — fall back to the default blob asset.
      if (scopes.length === 0 && !isDaily) loadAsset().then(apply).catch(console.error);
      return () => {
        cancelled = true;
      };
    }
    const list = scopeKey.split(",").filter(Boolean);
    setAsset(null);
    if (list.length > 1) {
      // Scope mixing (any modes): merge each pack's local pool + thread its tail. loadMixed
      // reads each pack's mode/version from the catalog (and its per-scope local cache, #43).
      loadMixed(list, scopes).then(apply).catch(console.error);
    } else {
      const info = scopes.find((s) => s.key === list[0]);
      if (info?.mode === "remote") {
        // Start empty + attach the membership filter, then grow via /resolve.
        loadRemoteAsset(list[0], 15, info.version).then(apply).catch(console.error);
      } else if (info?.mode === "hybrid") {
        // Download the notable blob + seed a growable asset; the tail grows via /resolve.
        loadHybridAsset(list[0], info.version).then(apply).catch(console.error);
      } else {
        loadAsset(list[0], info?.version).then(apply).catch(console.error);
      }
    }
    return () => {
      cancelled = true;
    };
  }, [scopeKey, scopes, isDaily]);

  // Difficulty comes from the lobby's config; the daily is Common. Fixed for the run.
  const difficulty: Difficulty = cfg?.difficulty ?? "common";

  // The play surface is reached through the lobby (which threads ?c=) or as the daily. A bare
  // /marathon (no config, not the daily) — an old link or a manual URL — goes to the lobby.
  if (!isDaily && !cfg) return <Navigate to="/play/marathon_free" replace />;

  // Daily gates: loading, unavailable, or already played (one shot a day).
  if (isDaily) {
    if (daily === undefined) return <Loading />;
    if (!daily || !daily.available)
      return <DailyNotice title="No daily right now" body="Check back soon for today's puzzle." />;
    if (daily.played_today)
      return (
        <DailyNotice
          title="Today's daily is done"
          body={
            daily.today_score != null
              ? `You scored ${daily.today_score}. Come back tomorrow for a new one.`
              : "Come back tomorrow for a new one."
          }
          showBoard
        />
      );
  }

  if (!asset || !defaultsReady) return <Loading />;
  const mode = isDaily ? daily!.mode : "marathon_free";
  // Key by mode+scope+difficulty so switching any fully resets the game.
  return (
    <Game
      key={`${mode}:${asset.scope ?? scopeKey ?? "default"}:${difficulty}`}
      asset={asset}
      scopes={scopes}
      scopeKey={scopeKey}
      difficulty={difficulty}
      mode={mode}
      isDaily={isDaily}
      dailyToken={isDaily ? (daily?.run_token ?? null) : null}
      configSettings={cfg?.settings ?? null}
      configModifiers={cfg?.modifiers ?? []}
    />
  );
}

function Loading() {
  return <LoadingTree />;
}

/** Full-screen notice for the daily when it can't be played (none today, or already done). */
function DailyNotice({ title, body, showBoard }: { title: string; body: string; showBoard?: boolean }) {
  return (
    <div className="flex h-screen w-screen flex-col items-center justify-center gap-4 bg-clade-bg px-6 text-center">
      <Wordmark size="text-3xl" />
      <h1 className="font-hand text-4xl font-bold text-clade-ink">{title}</h1>
      <p className="max-w-sm font-mono text-sm text-clade-ink/60">{body}</p>
      <div className="mt-2 flex items-center gap-3">
        <Link to="/" className="btn-play">
          ▶ Menu
        </Link>
        {showBoard && (
          <Link
            to="/leaderboard"
            className="rounded-full border-2 border-clade-ink/30 px-4 py-1.5 font-hand text-xl text-clade-ink/70 transition hover:border-clade-ink/60 hover:text-clade-ink"
          >
            Leaderboard
          </Link>
        )}
      </div>
    </div>
  );
}

function Game({
  asset,
  scopes,
  difficulty,
  scopeKey,
  mode,
  isDaily,
  dailyToken,
  configSettings,
  configModifiers,
}: {
  asset: InternedAsset;
  scopes: ScopeInfo[];
  scopeKey: string | null;
  difficulty: Difficulty;
  mode: string;
  isDaily: boolean;
  /** The daily's signed run session, issued server-side with the puzzle (#108). The daily uses
   *  THIS instead of a client /runs/start/ call, so its run is always rankable. Null off-daily. */
  dailyToken: string | null;
  /** Settings from the lobby's GameConfig, frozen for this run; null for the daily. */
  configSettings: GameSettings | null;
  /** Active modifier keys from the lobby's GameConfig, frozen for this run (empty for the daily). */
  configModifiers: string[];
}) {
  // The induced tree + tracker are mutated in place (O(L)); `rev` triggers re-render.
  const treeRef = useRef<InducedTree>(createInducedTree());
  const tracker = useMemo(() => new RemainingTracker(asset), [asset]);
  const [rev, setRev] = useState(0);
  // Ordered ids of placements this run — submitted at game-over for server re-scoring.
  const transcriptRef = useRef<string[]>([]);
  // Per-placement timestamps (ms since the run's client start), parallel to transcriptRef —
  // the server re-derives the combo bonus from these. Based on Date.now() (not
  // performance.now, which resets on reload) and anchored to runStartedAtRef so the timeline
  // stays monotonic across a refresh/restore. runTokenRef holds the signed run session (#77).
  const timingsRef = useRef<number[]>([]);
  const runStartedAtRef = useRef<number>(Date.now());
  // The daily seeds its session from the server (issued with the puzzle, #108); free play opens
  // one client-side via beginSession. Either way this holds the signed token submitted at game over.
  const runTokenRef = useRef<string | null>(isDaily ? dailyToken : null);

  // Settings come from the lobby's config when present; the daily is fixed to defaults; a
  // direct/legacy entry falls back to the player's last-saved settings.
  // Gameplay comes from the lobby's config (or daily defaults / legacy saved settings) and is
  // FROZEN for the run; the player's global visual prefs (layout, leaves, …) overlay on top.
  const [settings, setSettings] = useState<GameSettings>(() =>
    applyVisualPrefs(configSettings ?? (isDaily ? { ...gameDefaults() } : loadSettings())),
  );
  // The gear only edits VISUAL prefs now — apply them live and persist them globally (they
  // never touch gameplay or the multiplier).
  function updateSettings(next: GameSettings) {
    setSettings(next);
    saveVisualPrefs(next);
  }

  // The run's active modifiers + the score multiplier they (and any eased settings) resolve to,
  // for the in-game badge (#101). The server re-resolves authoritatively at submit. The daily is
  // always a default 1.0× run. Modifiers come from the frozen lobby config.
  const modifiers = useMemo(() => (isDaily ? [] : configModifiers), [isDaily, configModifiers]);
  // Modifiers with an IRREDUCIBLY-coded gameplay effect (the multiplier + settings couplings are
  // data; these change the play loop itself):
  //   no_tree  (#101) — swap the cladogram for a plain list.
  //   no_wiki  (#123) — suppress the hover NodeCards (no Wikipedia peeking).
  //   blind    (#124) — every typo/miss/duplicate/bad name costs countdown time.
  //   top_down (#125) — a species is only accepted after a containing clade is named.
  const noTree = modifiers.includes("no_tree");
  const noWiki = modifiers.includes("no_wiki");
  const blind = modifiers.includes("blind");
  const topDown = modifiers.includes("top_down");
  const [modInfo, setModInfo] = useState<ModifierInfo | null>(null);
  useEffect(() => {
    fetchModifiers(mode).then((info) => {
      setModInfo(info);
      // Apply any modifier-forced settings to the live run (the server forces them too, so the
      // multiplier matches). Forced keys are gameplay, not visual, so this won't fight the gear.
      const { forced } = modifierEffects(modifiers, info);
      if (Object.keys(forced).length) setSettings((s) => ({ ...s, ...forced }));
    });
  }, [mode, modifiers]);
  // What the active modifiers do to the settings (admin data): `hidden` dials the gear drops.
  const effects = useMemo(
    () => (modInfo ? modifierEffects(modifiers, modInfo) : { hidden: new Set<keyof GameSettings>(), forced: {} }),
    [modifiers, modInfo],
  );
  const runMultiplier = isDaily || !modInfo ? 1 : previewMultiplier(modifiers, settings, modInfo);

  const [input, setInput] = useState("");
  // The in-game "how to play" tour (Time Attack's own help). Opening it pauses the clock so
  // reading the help never costs time.
  const [helpOpen, setHelpOpen] = useState(false);
  const [score, setScore] = useState(0);
  const [count, setCount] = useState(0);
  const [seconds, setSeconds] = useState(settings.startSeconds);
  const [running, setRunning] = useState(true);
  // The clock doesn't tick until the first organism lands (#50) — no pressure while you
  // read the empty board / pick a scope. Flips true on the first placement and on restore.
  const [started, setStarted] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  // Flash cards STACK: each "+seconds" / "no match" card is pushed onto the stack and fades
  // out over `flashFadeSeconds`, so rapid fire reads as a little cascade instead of one card
  // flickering. Newest sits closest to the search bar.
  const [flashes, setFlashes] = useState<FlashItem[]>([]);
  const flashIdRef = useRef(0);
  function pushFlash(text: string, tone: FlashTone) {
    const id = ++flashIdRef.current;
    setFlashes((f) => [{ id, text, tone }, ...f].slice(0, MAX_FLASHES));
    window.setTimeout(
      () => setFlashes((f) => f.filter((x) => x.id !== id)),
      settings.flashFadeSeconds * 1000,
    );
  }
  // A brief "ping" on the node a typed organism resolves to — confirms it landed (or
  // shows where the duplicate already lives). The nonce re-triggers the animation even
  // when the same node is named twice.
  const [pulse, setPulse] = useState<{ key: string; nonce: number } | null>(null);
  const pulseRef = useRef(0);

  // Combo state (#60). The count + window are the source of truth (refs, read inside submit);
  // the mirrored state values drive the FX. A trailing timer ends the combo visually after a
  // pause. `completedClades` remembers which clades we've already celebrated this run.
  const [combo, setCombo] = useState(0);
  const comboRef = useRef(0);
  const comboEndsAtRef = useRef(0);
  const comboTimer = useRef<number | undefined>(undefined);
  const [comboNonce, setComboNonce] = useState(0);
  // Bumped on each combo explosion (×3+) to blow the ambient leaves around.
  const [gustNonce, setGustNonce] = useState(0);
  const [cladeEvent, setCladeEvent] = useState<{ name: string; bonus: number; nonce: number } | null>(null);
  const cladeTimer = useRef<number | undefined>(undefined);
  const completedClades = useRef<Set<number>>(new Set());
  const comboIntensity = Math.min(combo / 10, 1);

  function resetCombo() {
    window.clearTimeout(comboTimer.current);
    window.clearTimeout(cladeTimer.current);
    comboRef.current = 0;
    comboEndsAtRef.current = 0;
    setCombo(0);
    setCladeEvent(null);
    completedClades.current.clear();
  }

  // The "living only" toggle just re-points the "N remaining" denominator; reflect it on
  // the tracker and re-render the labels when it flips.
  useEffect(() => {
    tracker.extantOnly = settings.extantOnly;
    setRev((n) => n + 1);
  }, [settings.extantOnly, tracker]);

  useEffect(() => {
    if (!running || !started || settings.infiniteTime || helpOpen) return;
    const id = setInterval(() => {
      setSeconds((s) => {
        if (s <= 1) {
          setRunning(false);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [running, started, settings.infiniteTime, helpOpen]);

  // The persist key: this exact game (a restore only applies to a matching mode/scope/
  // difficulty/asset). asset.scope is set for blob/merged assets; fall back to scopeKey.
  const persistScope = asset.scope ?? scopeKey ?? "";

  // --- crash/refresh recovery (#33) ---
  // On mount, replay any saved transcript for THIS game so an accidental refresh (or the
  // browser's Backspace-navigates-back) doesn't wipe a run. Layout effect → rebuilt before
  // paint, so there's no flash of an empty tree. Runs once.
  const restoredRef = useRef(false);
  useLayoutEffect(() => {
    if (restoredRef.current) return;
    restoredRef.current = true;
    const saved = loadRun(mode, persistScope, difficulty, asset.raw.version);
    if (!saved) return;
    for (const id of saved.transcript) {
      const target = targetFromId(asset, id);
      if (!target) continue;
      const p = place(asset, treeRef.current, target);
      if (target.kind === "tip" && p.kind !== "duplicate") tracker.name(target.id);
    }
    transcriptRef.current = [...saved.transcript];
    // Restore the session timeline + token so a refreshed run keeps its combo timings
    // monotonic and stays rankable (#77). A restored run keeps its original token; we never
    // re-issue (a fresh token's start time wouldn't match the past timings).
    timingsRef.current = saved.timings ?? [];
    runStartedAtRef.current = saved.runStartedAt ?? Date.now();
    // Keep the daily's server-issued token if the saved run didn't carry one (e.g. it was
    // persisted before a token landed) — never downgrade a live daily session to null (#108).
    runTokenRef.current = saved.runToken ?? runTokenRef.current;
    const secs = secondsAfterAway(saved);
    setScore(saved.score);
    setCount(saved.count);
    setSeconds(settings.infiniteTime ? saved.seconds : secs);
    setRunning(settings.infiniteTime ? true : secs > 0);
    setStarted(true); // a restored run was already underway — keep the clock live
    setRev((n) => n + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Open a signed run session for a FRESH run (not a restore — that keeps its saved token).
  // Anonymous players get null (startRun needs auth); their run still saves to stats via the
  // post-game sign-in flow (#78), just not ranked. Re-run on play-again via beginSession().
  function beginSession() {
    runStartedAtRef.current = Date.now();
    timingsRef.current = [];
    runTokenRef.current = null;
    void startRun().then((tok) => {
      runTokenRef.current = tok;
    });
  }
  useEffect(() => {
    if (!restoredRef.current) return; // restore effect runs first (layout) — token kept there
    // The daily PREFERS its server-issued token (seeded into runTokenRef at mount, #108) — so if
    // we already have one, do nothing. But if it's missing (e.g. a backend that doesn't serve it
    // yet), fall back to opening a client session so the run can still rank. Free play always
    // self-issues. The `=== null` guard means a present served token is never clobbered.
    if (runTokenRef.current === null && timingsRef.current.length === 0) beginSession();
  }, []);

  // Persist after every change while playing; clear the slot the instant the run ends so a
  // finished run can never be restored (and re-submitted). Saving each tick also refreshes
  // savedAt, keeping the away-time deduction accurate.
  useEffect(() => {
    if (!restoredRef.current) return; // don't overwrite a saved run before we've read it
    if (running) {
      saveRun({
        mode,
        scope: persistScope,
        difficulty,
        assetVersion: asset.raw.version,
        transcript: transcriptRef.current,
        timings: timingsRef.current,
        runStartedAt: runStartedAtRef.current,
        runToken: runTokenRef.current,
        score,
        count,
        seconds,
        infiniteTime: settings.infiniteTime,
        savedAt: Date.now(),
      });
    } else {
      clearRun();
    }
  }, [rev, score, count, seconds, running, settings.infiniteTime, mode, persistScope, difficulty, asset.raw.version]);

  // Keep typing flowing into the search no matter where focus is, and — crucially — stop
  // Backspace from triggering the browser's "back" navigation when the input isn't focused,
  // which would drop the player out of the game entirely (#33). Only while a run is live;
  // modifier combos (browser shortcuts) are left alone.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!running || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = inputRef.current;
      if (!el || document.activeElement === el) return;
      const active = document.activeElement as HTMLElement | null;
      if (active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA" || active.isContentEditable)) {
        return; // a real field (e.g. the scope search) has focus — don't steal it
      }
      if (e.key.length === 1 || e.key === "Backspace") {
        if (e.key === "Backspace") e.preventDefault(); // never let it navigate away
        el.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [running]);

  function rewardFor(p: Placement): { time: number; points: number } {
    if (p.kind === "duplicate") return { time: 0, points: 0 };
    // Every counted placement (new or refinement) is one base POINT — matching the server's
    // canonical base (combo/clade bonuses add on top). Novelty still pays in TIME only.
    if (p.kind === "refinement") return { time: settings.timePerRefinement, points: 1 };
    // Novelty: a shallow MRCA (little overlap with the existing tree) opens more
    // backbone → bigger bonus. depth 0 (root-ish) earns the full novelty bonus,
    // tapering to 0 by depth 6.
    const depth = p.mrcaIdx < 0 ? 0 : lineageDepth(asset, p.mrcaIdx);
    const novelty = Math.round(settings.noveltyBonus * Math.max(0, 1 - depth / 6));
    return { time: settings.timePerNew + novelty, points: 1 };
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const query = input.trim();
    setInput("");
    if (!running || !query) return;

    // Async to cover remote mode (/search + /resolve); blob mode resolves synchronously
    // inside and just awaits an already-settled value. Scientific difficulty only accepts
    // the actual scientific name (no common-name aliases).
    // "Blind guess" modifier (#124): a typo/miss/duplicate/invalid taxon costs countdown time.
    // Reject = flash the reason (with the −Ns penalty when blind) and, if blind, dock the clock.
    const reject = (msg: string) => {
      pushFlash(blind ? `${msg} · −${BLIND_PENALTY_SECONDS}s` : msg, "none");
      if (blind && !settings.infiniteTime) {
        setSeconds((s) => Math.max(0, s - BLIND_PENALTY_SECONDS));
      }
    };

    const target = await resolveTarget(asset, query, difficulty === "scientific");
    if (!target) {
      reject(`"${query}" — no match`);
      return;
    }
    // Living-only mode: an extinct species isn't in play (and isn't in the denominator).
    if (settings.extantOnly && target.kind === "tip" && target.tip.traits.extinct) {
      reject(`${target.tip.common} — extinct (living-only mode)`);
      return;
    }
    // "Top-down" modifier (#125): a species is only accepted once a containing clade has been
    // named — i.e. it must land as a refinement. Mirrors induced.ts's `refining` rule and the
    // server's top_down re-score. Already-placed tips fall through to the duplicate branch.
    if (topDown && target.kind === "tip" && !treeRef.current.namedTips.has(target.id)) {
      const lineageIdx = asset.tipLineage.get(target.id);
      const anchored = !!lineageIdx && lineageIdx.some((idx) => idx >= 0 && treeRef.current.namedNodes.has(idx));
      if (!anchored) {
        reject(`${target.tip.common} — name a parent clade first`);
        return;
      }
    }
    const p = place(asset, treeRef.current, target);
    if (target.kind === "tip" && p.kind !== "duplicate") tracker.name(target.id);
    // It resolved to a real organism — flash where it sits on the tree.
    setPulse({ key: target.id, nonce: ++pulseRef.current });

    const label = target.kind === "tip" ? target.tip.common : target.node.sci;
    if (p.kind === "duplicate") {
      reject(`${label} — already on the tree`);
    } else {
      setStarted(true); // first organism landed → the clock starts now (#50)
      transcriptRef.current.push(target.id); // record for server re-scoring
      timingsRef.current.push(Date.now() - runStartedAtRef.current); // parallel — drives combo
      const { time, points } = rewardFor(p);

      // --- combo (#60): extend the streak if this placement landed within the window. A
      // wrong/duplicate guess returns earlier and never reaches here, so it can't break it.
      const comboWindowMs = settings.comboWindowSeconds * 1000;
      const now = performance.now();
      const nextCombo = now <= comboEndsAtRef.current ? comboRef.current + 1 : 1;
      comboRef.current = nextCombo;
      comboEndsAtRef.current = now + comboWindowMs;
      setCombo(nextCombo);
      setComboNonce((n) => n + 1);
      window.clearTimeout(comboTimer.current);
      comboTimer.current = window.setTimeout(() => {
        comboRef.current = 0;
        setCombo(0);
      }, comboWindowMs);
      if (nextCombo >= 3) setGustNonce((n) => n + 1); // the explosion blows the leaves about
      const comboBonus = comboBonusSeconds(nextCombo, settings.comboTimeMultiplier);
      const comboScore = comboBonusPoints(nextCombo, settings.comboScoreMultiplier);

      // --- clade completion (#60): naming this tip may have driven an ancestor clade to
      // zero-remaining. Celebrate the biggest one newly finished (once per clade per run).
      let cladeBonus = 0;
      let cladeScore = 0;
      if (target.kind === "tip") {
        const lineage = asset.tipLineage.get(target.id);
        const denom = tracker.extantOnly ? asset.poolCountExtant : asset.poolCount;
        let best: { size: number; name: string } | null = null;
        if (lineage) {
          for (let k = 0; k < lineage.length; k++) {
            const idx = lineage[k];
            if (idx < 0 || completedClades.current.has(idx)) continue;
            if (tracker.remaining(idx) !== 0) continue;
            completedClades.current.add(idx);
            const size = denom[idx];
            if (size >= settings.cladeMinSize && (!best || size > best.size)) {
              const node = asset.nodeById.get(asset.nodeIds[idx]);
              best = { size, name: node?.common || node?.sci || "clade" };
            }
          }
        }
        if (best) {
          cladeBonus = cladeBonusSeconds(best.size);
          cladeScore = cladeBonusPoints(best.size, settings.cladeScoreMultiplier);
          setCladeEvent({ name: best.name, bonus: cladeBonus, nonce: ++pulseRef.current });
          window.clearTimeout(cladeTimer.current);
          cladeTimer.current = window.setTimeout(() => setCladeEvent(null), CLADE_BANNER_MS);
        }
      }

      const totalTime = time + comboBonus + cladeBonus;
      // Base placement point + the combo/clade bonuses; the server re-derives the same total
      // from the run's timings, so the HUD score is exactly what ranks the player (#77).
      setScore((v) => v + points + comboScore + cladeScore);
      setCount((v) => v + 1);
      setSeconds((s) => Math.min(9999, s + totalTime));
      pushFlash(
        `${label} +${totalTime}s${p.kind === "refinement" ? " (refined)" : ""}`,
        p.kind === "refinement" ? "small" : "good",
      );
    }
    setRev((n) => n + 1);
  }

  // DEV-ONLY CHEAT: drop N random, not-yet-placed species onto the tree at once so we don't
  // have to hand-type one to test layout/rendering at scale. Reachable ONLY through the gear
  // panel's dev block, which is behind `import.meta.env.DEV` — Vite substitutes that with
  // `false` in `vite build`, so the control never exists in a production bundle. It pushes to
  // transcriptRef/timingsRef (the arrays that get submitted), so keep that gate intact.
  function autofill(n: number) {
    const placed = treeRef.current.namedTips;
    const pool = asset.raw.tips.filter(
      (t) => !placed.has(t.id) && (!settings.extantOnly || !t.traits.extinct),
    );
    // partial Fisher–Yates: shuffle just the first `take` slots, then take them.
    const take = Math.min(n, pool.length);
    for (let i = 0; i < take; i++) {
      const j = i + Math.floor(Math.random() * (pool.length - i));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    let added = 0;
    for (let i = 0; i < take; i++) {
      const tip = pool[i];
      const target: Target = { kind: "tip", id: tip.id, tip };
      const p = place(asset, treeRef.current, target);
      if (p.kind !== "duplicate") {
        tracker.name(tip.id);
        transcriptRef.current.push(tip.id);
        timingsRef.current.push(Date.now() - runStartedAtRef.current); // keep arrays parallel
        added += 1;
      }
    }
    if (added > 0) {
      setCount((v) => v + added);
      pushFlash(`cheat: +${added} placed`, "small");
      setRev((v) => v + 1);
    }
  }

  const lowTime = !settings.infiniteTime && seconds <= 10;

  // On mobile the on-screen keyboard is up almost the whole game. 100vh doesn't shrink for it,
  // so a full-height surface draws the tree + HUD behind the keyboard. Size the surface to the
  // *visual* viewport instead, and dock the input at its bottom edge — right above the keyboard —
  // so the tree owns everything between the slim header and the input (#133).
  const viewportH = useVisualViewportHeight();
  const isNarrow = useIsNarrow();

  // The scope this run submits to. A mix is a '+'-joined key ("aves+mammalia"); the server
  // re-scores it against each component scope's current build and ranks it on its own
  // combined board, so mixed runs are first-class (submitted + ranked) like single ones.
  const scopeId = asset.scope ?? scopeKey ?? "";

  return (
    <div
      className="relative h-screen w-screen overflow-hidden bg-clade-bg"
      style={viewportH ? { height: viewportH } : undefined}
    >
      {/* decorative field-notebook frame around the canvas */}
      <div className="pointer-events-none absolute inset-2 z-0 rounded-[26px] border-2 border-clade-ink/15" />

      {/* Ambient leaves behind the board (optional, #60 juice) — passive, so they never grab
          pointer events from the tree's pan/zoom; combo explosions blow them about via gust. */}
      {settings.fallingLeaves && (
        <LeafBackground
          density={18}
          interactive={false}
          gust={gustNonce}
          className="pointer-events-none absolute inset-0 z-0 h-full w-full"
        />
      )}

      <div className="absolute left-4 top-4 z-30 flex items-center gap-3">
        <Wordmark size="text-2xl" />
        {/* Packs are chosen up front in the lobby and fixed for the run — a badge, not a
            picker (the daily's is server-decided). A set bundles several packs into one run;
            the inline "A + B + C + …" join grew into a giant header bar (#118), so a set
            collapses into a "Set · N ▾" dropdown that lists its members on demand. */}
        <ScopeBadge
          isDaily={isDaily}
          labels={
            (scopeKey ? scopeKey.split(",").filter(Boolean) : []).map(
              (k) => scopes.find((s) => s.key === k)?.label ?? k,
            )
          }
          fallback={scopes.find((s) => s.key === scopeKey)?.label ?? scopeKey ?? ""}
        />
      </div>
      {/* No tuning panel on the daily — it's fixed and ranked. */}
      {/* onAutofill gates the PROP, not just the control: passing `autofill` unconditionally
          kept the function (and its "cheat: +N placed" string) alive in the production bundle,
          because a live reference defeats tree-shaking. It was unreachable, but shipped. */}
      {!isDaily && (
        <SettingsPanel
          mode={mode}
          settings={settings}
          onChange={updateSettings}
          onAutofill={import.meta.env.DEV ? autofill : undefined}
          multiplier={runMultiplier}
          hidden={effects.hidden}
        />
      )}
      {/* End-the-run control sits just left of the settings gear; only while playing. */}
      {running && <EndGameButton onEnd={() => setRunning(false)} />}

      {/* In-game help: a labelled "? How to play" pill in the corner that opens Time Attack's
          own tour. Accent-tinted + labelled so it's easy to find (#70 — the old bare "?" was
          too quiet). Opening it pauses the clock (see the timer effect), so reading is free. */}
      <button
        type="button"
        aria-label="How to play"
        onClick={() => setHelpOpen(true)}
        // Rides above the docked input on mobile (which owns the bottom edge there); back in
        // the corner on desktop where the input is up top.
        className="absolute bottom-20 left-4 z-30 flex items-center gap-2 rounded-full border-2 border-clade-accent/50 bg-white/85 py-1.5 pl-1.5 pr-3.5 font-hand text-lg text-clade-accent shadow-sm backdrop-blur transition hover:border-clade-accent hover:bg-clade-accent hover:text-clade-paper sm:bottom-4"
      >
        <span className="grid h-6 w-6 place-items-center rounded-full border-2 border-current font-bold leading-none">
          ?
        </span>
        How to play
      </button>
      <OnboardingTour
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        // The daily has no tuning panel, so drop the settings step there (the end button stays).
        steps={isDaily ? GAME_STEPS.filter((s) => s.anchor !== "settings") : GAME_STEPS}
      />

      {/* HUD — timer (left) and tally (right) hug the corners, BELOW the wordmark/scope
          row so the picker never overlaps the timer. On mobile the search bar now docks at
          the bottom (above the keyboard), so the HUD rides up close under the header instead
          of being pushed down to clear a top search bar. */}
      <div className="pointer-events-none absolute inset-x-0 top-16 z-10 flex items-start justify-between px-6 sm:top-20">
        <div className="leading-none">
          <span className="font-mono text-[10px] uppercase tracking-widest text-clade-ink/45">
            Time
          </span>
          <div className={`font-hand text-4xl font-bold ${lowTime ? "text-red-600" : "text-clade-ink"}`}>
            {settings.infiniteTime ? "∞" : fmtTime(seconds)}
          </div>
        </div>
        <div className="text-right leading-none">
          <div className="font-hand text-4xl font-bold text-clade-ink">{count}</div>
          <span className="font-mono text-[10px] uppercase tracking-widest text-clade-ink/45">
            on the tree · {score} pts
          </span>
        </div>
      </div>

      {/* Search bar: dead-center on desktop (top-10). On mobile it DOCKS to the bottom edge of
          the (visual-viewport-sized) surface — i.e. right above the keyboard — so the tree owns
          all the space between the slim header and the input. The flash cards stack upward from
          the input on mobile (flex-col-reverse) and downward on desktop. */}
      <div className="pointer-events-none absolute bottom-3 left-1/2 top-auto z-20 flex w-full max-w-md -translate-x-1/2 flex-col-reverse items-center gap-2 px-4 sm:bottom-auto sm:top-10 sm:flex-col">
        <form onSubmit={submit} className="pointer-events-auto w-full">
          <input
            ref={inputRef}
            autoFocus
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={!running}
            placeholder={
              running ? (isNarrow ? "name an organism…" : "name an organism — it lands on the tree…") : "time!"
            }
            className="w-full rounded-2xl border-2 border-clade-ink/80 bg-clade-paper/90 px-4 py-2 text-center font-hand text-xl text-clade-ink shadow-sm outline-none backdrop-blur placeholder:text-clade-ink/35 focus:border-clade-accent sm:py-2.5 sm:text-2xl"
          />
        </form>
        {/* Stacked notification cards — each fades out over flashFadeSeconds (newest on top). */}
        <div className="flex w-full flex-col items-center gap-1">
          <AnimatePresence>
            {flashes.map((fl) => (
              <motion.span
                key={fl.id}
                layout
                initial={{ opacity: 0, y: -6, scale: 0.96 }}
                animate={{ opacity: [1, 1, 0], y: 0, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{
                  opacity: { duration: settings.flashFadeSeconds, times: [0, 0.5, 1], ease: "easeIn" },
                  default: { duration: 0.18 },
                }}
                className={`rounded-full border border-clade-ink/10 bg-clade-paper/95 px-4 py-1 font-hand text-xl shadow-sm ${flashToneClass(fl.tone)}`}
              >
                {fl.text}
              </motion.span>
            ))}
          </AnimatePresence>
        </div>
      </div>

      {running && (
        <ComboFx
          combo={combo}
          intensity={comboIntensity}
          comboNonce={comboNonce}
          windowMs={settings.comboWindowSeconds * 1000}
          cladeEvent={cladeEvent}
        />
      )}

      {noTree ? (
        <PlacedList
          entries={buildPlacedList(asset, transcriptRef.current, {
            showScientific: settings.showScientific,
            scientificPrimary: difficulty === "scientific",
          })}
        />
      ) : (
        <TreeRenderer
          asset={asset}
          tree={treeRef.current}
          tracker={tracker}
          rev={rev}
          layout={settings.treeLayout}
          showScientific={settings.showScientific}
          scientificPrimary={difficulty === "scientific"}
          pulse={pulse}
          pulseCombo={combo}
          reveal={!running}
          noWiki={noWiki && running}
        />
      )}

      {!running && (
        // Game over: DON'T blanket the canvas — dock the card (right on desktop, top on
        // mobile) and leave the tree behind it pan/zoomable, so the player can wander what
        // they built. pointer-events-none on the frame lets drags fall through to the SVG;
        // the card itself re-enables them. (#24: explore-on-loss.)
        <div className="pointer-events-none absolute inset-0 z-20 flex items-start justify-center p-3 sm:items-center sm:justify-end sm:p-6">
          <div className="pointer-events-auto">
          <GameOverCard
            mode={mode}
            count={count}
            score={score}
            scope={scopeId}
            scopeLabel={
              scopes.find((s) => s.key === scopeId)?.label ?? asset.raw.label ?? "this scope"
            }
            difficulty={difficulty}
            assetVersion={asset.raw.version}
            settings={settings}
            modifiers={modifiers}
            allowReplay={!isDaily}
            transcript={transcriptRef.current}
            timings={timingsRef.current}
            runToken={runTokenRef.current}
            onPlayAgain={() => {
              treeRef.current = createInducedTree();
              tracker.reset();
              transcriptRef.current = [];
              beginSession(); // a fresh run gets a fresh signed session + timing baseline (#77)
              setScore(0);
              setCount(0);
              setSeconds(settings.startSeconds);
              setStarted(false); // clock waits for the first word again (#50)
              setFlashes([]);
              setPulse(null);
              resetCombo();
              setRev((n) => n + 1);
              setRunning(true);
            }}
          />
          </div>
        </div>
      )}
    </div>
  );
}

/** Seconds → m:ss (matches the mock's "1:48"). */
function fmtTime(s: number): string {
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

/** The current-scope badge in the top-left HUD. A single pack reads as a plain label; a set
 *  (several packs played together) would otherwise render a runaway "A + B + C + …" bar
 *  (#118), so it collapses to "Set · N ▾" and lists the members in a click-to-open dropdown.
 *  The daily keeps its accent tint and "Daily · " prefix. */
function ScopeBadge({
  isDaily,
  labels,
  fallback,
}: {
  isDaily: boolean;
  labels: string[];
  fallback: string;
}) {
  const [open, setOpen] = useState(false);
  const tint = isDaily
    ? "border-clade-accent/40 bg-clade-accent/[0.08] text-clade-accent"
    : "border-clade-ink/15 bg-clade-paper/80 text-clade-ink/60";
  const prefix = isDaily ? "Daily · " : "";
  // 0–1 packs: nothing to collapse — show the label (or the fallback for a single keyed scope).
  if (labels.length <= 1) {
    return (
      <span className={`rounded-full border-2 px-3 py-1 font-mono text-xs uppercase tracking-wider ${tint}`}>
        {prefix}
        {labels[0] ?? fallback}
      </span>
    );
  }
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={`flex items-center gap-1.5 rounded-full border-2 px-3 py-1 font-mono text-xs uppercase tracking-wider transition hover:border-clade-ink/40 ${tint}`}
      >
        {prefix}
        Set · {labels.length}
        <span className={`transition-transform ${open ? "rotate-180" : ""}`}>▾</span>
      </button>
      {open && (
        <ul className="absolute left-0 top-full z-40 mt-1 max-h-72 w-max min-w-full overflow-auto rounded-2xl border-2 border-clade-ink/15 bg-clade-paper/95 py-1 shadow-lg backdrop-blur">
          {labels.map((l) => (
            <li
              key={l}
              className="whitespace-nowrap px-3 py-1 font-mono text-xs uppercase tracking-wider text-clade-ink/70"
            >
              {l}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Reconstruct a placement Target from a stored transcript id (a tip or node id). Returns
 *  null if the id isn't in this asset (e.g. the asset was rebuilt) so replay can skip it. */
function targetFromId(asset: InternedAsset, id: string): Target | null {
  const tip = asset.tipById.get(id);
  if (tip) return { kind: "tip", id, tip };
  const node = asset.nodeById.get(id);
  if (node) return { kind: "node", id, node };
  return null;
}

/** Rank-depth of a node = how far below the root it sits (via parent chain). */
function lineageDepth(asset: InternedAsset, nodeIdx: number): number {
  let depth = 0;
  for (let cur = asset.parent[nodeIdx]; cur >= 0; cur = asset.parent[cur]) depth++;
  return depth;
}
