// 늑대와 양떼 — 게임 화면(캔버스). 서버가 보낸 위치를 이어 그리고, 키보드·터치 입력을 서버로 보냄.
// 그리는 순서: 맵 → 임무 지점 빛 → 캐릭터(아래쪽이 앞) → 어둠(내 주변만 밝음) → 이름표·경고 표시 → 스킬 체크.
import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { F, live, send, wolfState, type GameEvent, type Row, type Snap } from "../../lib/wolf";
import { characterSheet, frameRect, FRAME_H, FRAME_W, TILE, type Assets } from "./sprites";
import styles from "./Wolf.module.css";

type Props = { assets: Assets; onEvent: (e: GameEvent) => void };

// 시야 반지름(칸)
const VIEW = { sheep: 5.5, ghost: 9, wolf: 4.6 };
const DANGER_RANGE = 7; // 늑대가 이 거리 안이면 화면 가장자리가 붉어짐

type Pos = { idx: number; x: number; y: number; dir: number; flags: number; prog: number };

// 서버 틱 사이를 이어서 그림(조금 늦게 = 받은 두 상태 사이)
function interpolate(now: number, tickMs: number): { snap: Snap; pos: Map<number, Pos> } | null {
  const s = live.snaps;
  if (s.length === 0) return null;
  const rt = now - tickMs * 1.6;
  let a = s[0];
  let b = s[0];
  for (let i = 0; i < s.length - 1; i++) {
    if (s[i].at <= rt && s[i + 1].at >= rt) {
      a = s[i];
      b = s[i + 1];
      break;
    }
    if (s[i + 1].at < rt) a = b = s[i + 1];
  }
  const k = b.at === a.at ? 1 : Math.min(1, Math.max(0, (rt - a.at) / (b.at - a.at)));
  const prev = new Map<number, Row>(a.p.map((r) => [r[0], r]));
  const pos = new Map<number, Pos>();
  for (const r of b.p) {
    const p0 = prev.get(r[0]) ?? r;
    // 순간이동(사물함 드나들기 등)은 이어 그리지 않음
    const jump = Math.abs(p0[1] - r[1]) + Math.abs(p0[2] - r[2]) > 150;
    const x = (jump ? r[1] : p0[1] + (r[1] - p0[1]) * k) / 100;
    const y = (jump ? r[2] : p0[2] + (r[2] - p0[2]) * k) / 100;
    pos.set(r[0], { idx: r[0], x, y, dir: r[3], flags: r[4], prog: r[5] });
  }
  return { snap: b, pos };
}

export function GameCanvas({ assets, onEvent }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;
  const keys = useRef(new Set<string>());
  const touchVec = useRef<{ x: number; y: number } | null>(null);
  const lastSent = useRef({ x: 0, y: 0 });
  const acting = useRef(false);
  // 스킬 체크: 시작 시각, 성공 구간(도), 다음 체크 예정 시각
  const skill = useRef<{ start: number; zone: number } | null>(null);
  const nextSkillAt = useRef(0);
  const [skillOpen, setSkillOpen] = useState(false);

  // ── 입력 ─────────────────────────────────────────────
  useEffect(() => {
    const MOVE = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);
    const down = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input, textarea, select")) return;
      if (MOVE.has(e.code)) {
        keys.current.add(e.code);
        e.preventDefault();
      } else if (e.code === "KeyE" && !e.repeat) setAct(true);
      else if ((e.code === "KeyQ" || e.code === "KeyF") && !e.repeat) send({ t: "locker" });
      else if (e.code === "Space") {
        e.preventDefault();
        if (!e.repeat) pressSkill();
      }
    };
    const up = (e: KeyboardEvent) => {
      keys.current.delete(e.code);
      if (e.code === "KeyE") setAct(false);
    };
    const blur = () => {
      keys.current.clear();
      setAct(false);
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function setAct(on: boolean) {
    if (acting.current === on) return;
    acting.current = on;
    send({ t: "act", on });
  }

  function pressSkill() {
    const s = skill.current;
    if (!s) return;
    const ang = ((performance.now() - s.start) / SKILL_MS) * 360;
    const ok = ang >= s.zone && ang <= s.zone + SKILL_ZONE;
    finishSkill(ok);
  }
  function finishSkill(ok: boolean) {
    skill.current = null;
    setSkillOpen(false);
    send({ t: "skill", ok });
    nextSkillAt.current = performance.now() + 1200 + Math.random() * 1600;
    if (!ok) onEventRef.current({ e: "fail", i: wolfState().you ?? -1 });
  }

  // 방향 입력을 모아서 바뀌었을 때만 서버에 보냄
  function pushInput() {
    let x = 0;
    let y = 0;
    const k = keys.current;
    if (k.has("KeyA") || k.has("ArrowLeft")) x -= 1;
    if (k.has("KeyD") || k.has("ArrowRight")) x += 1;
    if (k.has("KeyW") || k.has("ArrowUp")) y -= 1;
    if (k.has("KeyS") || k.has("ArrowDown")) y += 1;
    if (touchVec.current) ({ x, y } = touchVec.current);
    // 조이스틱 미세 떨림으로 너무 자주 안 보내게 0.25 단위로 맞춤
    x = Math.round(x * 4) / 4;
    y = Math.round(y * 4) / 4;
    if (x !== lastSent.current.x || y !== lastSent.current.y) {
      lastSent.current = { x, y };
      send({ t: "in", x, y });
    }
  }

  // ── 그리기 ───────────────────────────────────────────
  useEffect(() => {
    const canvas = canvasRef.current!;
    const wrap = wrapRef.current!;
    const g = canvas.getContext("2d")!;
    const dark = document.createElement("canvas");
    const dg = dark.getContext("2d")!;
    let raf = 0;
    let cssW = 0;
    let cssH = 0;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const resize = () => {
      cssW = wrap.clientWidth;
      cssH = wrap.clientHeight;
      canvas.width = dark.width = Math.round(cssW * dpr);
      canvas.height = dark.height = Math.round(cssH * dpr);
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${cssH}px`;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    const info = assets.info;
    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      pushInput();
      const st = wolfState();
      for (const e of live.events.splice(0)) onEventRef.current(e);
      const tickMs = 1000 / (st.rules?.tickHz ?? 15);
      const frame = interpolate(now, tickMs);
      const t = now / 1000;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = "#05060c";
      g.fillRect(0, 0, canvas.width, canvas.height);
      if (!frame) return;
      const { snap, pos } = frame;
      const me = st.you != null ? pos.get(st.you) : undefined;
      const watch = st.watch || !me;
      const iAmWolf = !!me && (me.flags & F.wolf) !== 0;
      const iAmGhost = !!me && (me.flags & F.ghost) !== 0;
      const rage = snap.ph === "play" && snap.tl <= (st.rules?.rageSec ?? 60);
      const byIdx = new Map(st.players.map((p) => [p.i, p]));

      // 카메라 — 내 캐릭터 중심. 관전이면 맵 전체가 보이게
      let zoom: number;
      let cx: number;
      let cy: number;
      if (watch) {
        zoom = Math.min(cssW / (info.w * TILE), cssH / (info.h * TILE));
        cx = info.w / 2;
        cy = info.h / 2;
      } else {
        zoom = Math.max(cssW / (20 * TILE), cssH / (13 * TILE));
        cx = me!.x;
        cy = me!.y;
      }
      const s = zoom * dpr;
      const ox = canvas.width / 2 - cx * TILE * s;
      const oy = canvas.height / 2 - cy * TILE * s;
      const toScreen = (x: number, y: number) => [ox + x * TILE * s, oy + y * TILE * s] as const;
      g.imageSmoothingEnabled = false;
      g.setTransform(s, 0, 0, s, ox, oy);
      g.drawImage(assets.map, 0, 0);

      // 임무 지점 — 아직 안 끝낸 곳이 은은하게 빛남(네루·유령·관전)
      if (!iAmWolf) {
        const done = new Set(st.done);
        info.tasks.forEach((tk, i) => {
          if (!watch && done.has(i)) return;
          const px = (tk.x + 0.5) * TILE;
          const py = (tk.y + 0.5) * TILE;
          const pulse = 0.55 + 0.25 * Math.sin(t * 3 + i);
          const grd = g.createRadialGradient(px, py, 2, px, py, TILE * 0.9);
          grd.addColorStop(0, `rgba(255,214,120,${0.55 * pulse})`);
          grd.addColorStop(1, "rgba(255,214,120,0)");
          g.fillStyle = grd;
          g.fillRect(px - TILE, py - TILE, TILE * 2, TILE * 2);
          // 네 귀퉁이 표시
          g.strokeStyle = `rgba(255,226,160,${0.5 + 0.4 * pulse})`;
          g.lineWidth = 1.5;
          const r = TILE * 0.42;
          const l = TILE * 0.16;
          for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
            g.beginPath();
            g.moveTo(px + sx * r, py + sy * (r - l));
            g.lineTo(px + sx * r, py + sy * r);
            g.lineTo(px + sx * (r - l), py + sy * r);
            g.stroke();
          }
        });
      }

      // 캐릭터 — 아래에 있는 사람이 앞에 오게
      const list = [...pos.values()].sort((a, b) => a.y - b.y);
      for (const p of list) {
        const ghost = (p.flags & F.ghost) !== 0;
        if (p.flags & F.locker) continue;
        if (ghost && !(watch || iAmGhost)) continue;
        const rp = byIdx.get(p.idx);
        if (!rp) continue;
        const sheet = characterSheet(assets, rp.look);
        const fr = frameRect(p.dir, (p.flags & F.moving) !== 0, t + p.idx * 0.13);
        g.globalAlpha = ghost ? 0.4 : 1;
        // 발밑 그림자
        g.fillStyle = "rgba(0,0,0,0.28)";
        g.beginPath();
        g.ellipse(p.x * TILE, p.y * TILE + 4, 9, 4, 0, 0, Math.PI * 2);
        g.fill();
        g.drawImage(sheet, fr.sx, fr.sy, FRAME_W, FRAME_H, p.x * TILE - FRAME_W / 2, p.y * TILE - FRAME_H + 8, FRAME_W, FRAME_H);
        g.globalAlpha = 1;
      }

      // 어둠 — 내 주변만 밝음. 늑대는 풀려나기 전엔 앞이 안 보임
      g.setTransform(1, 0, 0, 1, 0, 0);
      dg.setTransform(1, 0, 0, 1, 0, 0);
      dg.globalCompositeOperation = "source-over";
      dg.clearRect(0, 0, dark.width, dark.height);
      dg.fillStyle = watch ? "rgba(6,8,22,0.38)" : "rgba(4,5,14,0.95)";
      dg.fillRect(0, 0, dark.width, dark.height);
      let radius = 0;
      if (me && !(iAmWolf && snap.ph === "release")) {
        radius = iAmWolf ? VIEW.wolf : iAmGhost ? VIEW.ghost : VIEW.sheep;
        const [mx, my] = toScreen(me.x, me.y - 0.4);
        const R = radius * TILE * s;
        dg.globalCompositeOperation = "destination-out";
        const grd = dg.createRadialGradient(mx, my, R * 0.35, mx, my, R);
        grd.addColorStop(0, "rgba(0,0,0,1)");
        grd.addColorStop(1, "rgba(0,0,0,0)");
        dg.fillStyle = grd;
        dg.beginPath();
        dg.arc(mx, my, R, 0, Math.PI * 2);
        dg.fill();
      }
      g.drawImage(dark, 0, 0);

      // 이름표 — 보이는 범위 안의 사람만(관전은 전부)
      g.font = `600 ${Math.round(11 * dpr)}px Pretendard Variable, sans-serif`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      for (const p of list) {
        if (p.flags & F.locker) continue;
        const ghost = (p.flags & F.ghost) !== 0;
        if (ghost && !(watch || iAmGhost)) continue;
        if (!watch && me && Math.hypot(p.x - me.x, p.y - me.y) > radius * 0.85) continue;
        const rp = byIdx.get(p.idx);
        if (!rp) continue;
        const [sx, sy] = toScreen(p.x, p.y - 1.95);
        const wolf = (p.flags & F.wolf) !== 0;
        nameTag(g, rp.n, sx, sy, dpr, wolf ? "wolf" : ghost ? "ghost" : p.idx === st.you ? "me" : "sheep");
        // 임무 진행 막대
        if (p.flags & F.task) {
          const w = 34 * dpr;
          const [bx, by] = toScreen(p.x, p.y - 2.35);
          g.fillStyle = "rgba(10,12,20,0.8)";
          g.fillRect(bx - w / 2, by - 3 * dpr, w, 6 * dpr);
          g.fillStyle = "#ffd27a";
          g.fillRect(bx - w / 2 + dpr, by - 2 * dpr, (w - 2 * dpr) * (p.prog / 100), 4 * dpr);
        }
      }

      // 늑대 화면: 스킬 체크에 실패한 네루 위치가 어둠 너머로 보임
      // 네루 화면: 마지막 1분엔 늑대 위치가 보임
      for (const p of list) {
        const show = (iAmWolf && p.flags & F.ping) || (!iAmWolf && !watch && rage && p.flags & F.wolf && p.idx !== st.you);
        if (!show) continue;
        const [sx, sy] = toScreen(p.x, p.y - 0.5);
        const k = (t * 1.6) % 1;
        g.strokeStyle = `rgba(255,70,80,${1 - k})`;
        g.lineWidth = 2.5 * dpr;
        g.beginPath();
        g.arc(sx, sy, (10 + 26 * k) * dpr, 0, Math.PI * 2);
        g.stroke();
        g.fillStyle = "#ff4d5a";
        g.beginPath();
        g.arc(sx, sy, 4 * dpr, 0, Math.PI * 2);
        g.fill();
      }

      // 위험 신호 — 살아있는 네루에게 늑대가 가까우면 화면 가장자리가 붉게 뛰는 느낌
      if (me && !iAmWolf && !iAmGhost && snap.ph === "play") {
        const wolf = list.find((p) => p.flags & F.wolf);
        if (wolf) {
          const d = Math.hypot(wolf.x - me.x, wolf.y - me.y);
          if (d < DANGER_RANGE) {
            const k = 1 - d / DANGER_RANGE;
            const beat = 0.6 + 0.4 * Math.abs(Math.sin(t * (2 + 4 * k)));
            const R = Math.hypot(canvas.width, canvas.height) / 2;
            const grd = g.createRadialGradient(canvas.width / 2, canvas.height / 2, R * 0.45, canvas.width / 2, canvas.height / 2, R);
            grd.addColorStop(0, "rgba(200,20,40,0)");
            grd.addColorStop(1, `rgba(200,20,40,${0.55 * k * beat})`);
            g.fillStyle = grd;
            g.fillRect(0, 0, canvas.width, canvas.height);
          }
        }
      }

      // 스킬 체크 — 임무 중이면 가끔 뜸
      const myTask = !!me && (me.flags & F.task) !== 0;
      if (myTask && !skill.current && now >= nextSkillAt.current) {
        if (nextSkillAt.current === 0) nextSkillAt.current = now + 900 + Math.random() * 900;
        else {
          skill.current = { start: now, zone: 110 + Math.random() * 170 };
          setSkillOpen(true);
        }
      }
      if (!myTask) {
        if (skill.current) {
          skill.current = null;
          setSkillOpen(false);
        }
        nextSkillAt.current = 0;
      }
      const sk = skill.current;
      if (sk) {
        const el = (now - sk.start) / SKILL_MS;
        if (el >= 1) finishSkill(false);
        else drawSkill(g, canvas.width / 2, canvas.height * 0.62, 46 * dpr, sk.zone, el * 360, dpr);
      }
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [assets]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── 터치 조이스틱 ────────────────────────────────────
  const stickRef = useRef<HTMLDivElement>(null);
  const [knob, setKnob] = useState<{ x: number; y: number } | null>(null);
  const stickId = useRef<number | null>(null);
  const onStick = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.type === "pointerdown") {
      stickId.current = e.pointerId;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    if (stickId.current !== e.pointerId) return;
    if (e.type === "pointerup" || e.type === "pointercancel") {
      stickId.current = null;
      touchVec.current = null;
      setKnob(null);
      return;
    }
    const r = stickRef.current!.getBoundingClientRect();
    let x = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
    let y = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    touchVec.current = len < 0.2 ? { x: 0, y: 0 } : { x, y };
    setKnob({ x, y });
  };

  return (
    <div ref={wrapRef} className={styles.stage}>
      <canvas ref={canvasRef} className={styles.canvas} />
      <div className={styles.touch} aria-hidden="true">
        <div
          ref={stickRef}
          className={styles.stick}
          onPointerDown={onStick}
          onPointerMove={onStick}
          onPointerUp={onStick}
          onPointerCancel={onStick}
        >
          <span className={styles.knob} style={knob ? { transform: `translate(${knob.x * 34}px, ${knob.y * 34}px)` } : undefined} />
        </div>
        <div className={styles.touchBtns}>
          <button
            type="button"
            className={styles.touchBtn}
            onPointerDown={() => setAct(true)}
            onPointerUp={() => setAct(false)}
            onPointerCancel={() => setAct(false)}
            onPointerLeave={() => setAct(false)}
          >
            임무
          </button>
          <button type="button" className={styles.touchBtn} onPointerDown={() => send({ t: "locker" })}>
            숨기
          </button>
        </div>
      </div>
      {skillOpen && (
        <button type="button" className={styles.skillTap} onPointerDown={pressSkill} aria-label="스킬 체크 누르기" />
      )}
    </div>
  );
}

const TOUCH = typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;
const SKILL_MS = 1100;
const SKILL_ZONE = 42; // 성공 구간 크기(도)

function drawSkill(g: CanvasRenderingContext2D, x: number, y: number, r: number, zone: number, ang: number, dpr: number) {
  const rad = (d: number) => ((d - 90) * Math.PI) / 180;
  g.save();
  g.fillStyle = "rgba(8,10,20,0.72)";
  g.beginPath();
  g.arc(x, y, r + 14 * dpr, 0, Math.PI * 2);
  g.fill();
  g.lineWidth = 6 * dpr;
  g.strokeStyle = "rgba(255,255,255,0.16)";
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.stroke();
  g.strokeStyle = "#ffd27a";
  g.beginPath();
  g.arc(x, y, r, rad(zone), rad(zone + SKILL_ZONE));
  g.stroke();
  g.strokeStyle = "#ff4d5a";
  g.lineWidth = 3 * dpr;
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x + Math.cos(rad(ang)) * (r + 8 * dpr), y + Math.sin(rad(ang)) * (r + 8 * dpr));
  g.stroke();
  g.fillStyle = "#f1f4f6";
  g.font = `600 ${Math.round(12 * dpr)}px Pretendard Variable, sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(TOUCH ? "누르기" : "스페이스", x, y);
  g.restore();
}

function nameTag(g: CanvasRenderingContext2D, text: string, x: number, y: number, dpr: number, kind: "wolf" | "sheep" | "ghost" | "me") {
  const label = text.length > 10 ? text.slice(0, 10) + "…" : text;
  const w = g.measureText(label).width + 12 * dpr;
  const h = 17 * dpr;
  g.fillStyle = kind === "wolf" ? "rgba(214,38,58,0.92)" : kind === "ghost" ? "rgba(40,44,60,0.6)" : "rgba(10,12,20,0.78)";
  g.beginPath();
  g.roundRect(x - w / 2, y - h / 2, w, h, h / 2);
  g.fill();
  if (kind === "sheep" || kind === "me") {
    g.strokeStyle = kind === "me" ? "#00e5a0" : "rgba(255,255,255,0.85)";
    g.lineWidth = 1.2 * dpr;
    g.stroke();
  }
  g.fillStyle = kind === "ghost" ? "rgba(241,244,246,0.6)" : "#f1f4f6";
  g.fillText(label, x, y + 0.5 * dpr);
}
