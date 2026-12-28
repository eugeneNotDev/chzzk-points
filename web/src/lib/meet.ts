// 스케줄 회의 — 서버(meet 함수) 호출과 공통 값.
// 회의 중인 주·초안·지금 안건은 공개 테이블 한 줄(meet_public)을 실시간으로 읽고, 안건 목록은 함수로 받음.
import { useEffect, useMemo, useRef, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch, ApiError, useAuth } from "./auth";
import { API } from "./config";
import { kstToday } from "./format";
import { supabase } from "./supabase";

// 베타 전용. 본 사이트에 열려면 true로(nav.ts의 beta: true도 같이 빼기)
export const MEET_ENABLED: boolean = import.meta.env.MODE !== "live";

export const MAX_TITLE = 14;
export const DAYS = ["월", "화", "수", "목", "금", "토", "일"];

export type Day = { off: boolean; time: string | null; title: string; memo: string };
export type Item = { id: number; day: number; title: string; nick: string | null; n: number };
export type Done = Item & { ok: boolean; at?: number | null }; // at: 도장 찍을 시각(유진 PC 시계)
export type Pub = {
  week: string;
  draft: Record<string, Day>;
  seals: number[];
  open: boolean;
  run: number;
  cur: Item | null;
  log: Done[];
  confirmed_at: string | null;
  rev: number;
};
export type ListItem = Item & { me: boolean; mine: boolean; status: "open" | "ok" | "no" };

export const meetCall = <T = { ok: boolean }>(payload: Record<string, unknown>) => apiFetch<T>(API.meet, { body: payload });

const PUB_KEY = ["meet", "pub"];
let channelSeq = 0;
// 실시간으로 온 값을 다시 불러오지 않고 바로 씀(방송 화면이 팬보드보다 늦지 않게).
// 연결이 끊겨도 따라잡게 따로 자주 확인함(방송 화면은 1.5초)
export function useMeetPub(live = false) {
  const qc = useQueryClient();
  useEffect(() => {
    const ch = supabase
      .channel(`rt_meet_${++channelSeq}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "meet_public" }, (m) => {
        const next = m.new as Pub;
        if (!next?.week || !next.log) return void qc.invalidateQueries({ queryKey: PUB_KEY });
        qc.setQueryData<Pub>(PUB_KEY, (old) => (old && old.rev >= next.rev ? old : next));
      })
      .subscribe();
    return () => void supabase.removeChannel(ch);
  }, [qc]);
  return useQuery({
    queryKey: PUB_KEY,
    queryFn: async () => {
      const { data, error } = await supabase.from("meet_public").select("week, draft, seals, open, run, cur, log, confirmed_at, rev").eq("id", 1).single();
      if (error) throw error;
      // 받아 오는 사이 실시간으로 더 새 값이 왔으면 그걸 유지
      const old = qc.getQueryData<Pub>(PUB_KEY);
      return old && old.rev > data.rev ? old : (data as Pub);
    },
    refetchInterval: live ? 1500 : 10_000,
    refetchIntervalInBackground: live,
  });
}

export function useMeetItems(pub: Pub | undefined) {
  const { channelId, isLoggedIn } = useAuth();
  return useQuery({
    queryKey: ["meet", "items", channelId, pub?.rev],
    queryFn: () => meetCall<{ week: string; items: ListItem[] }>({ action: "state" }),
    enabled: isLoggedIn && !!pub,
    placeholderData: keepPreviousData,
  });
}

export const addDays = (ymd: string, n: number) => new Date(Date.parse(ymd) + n * 86400_000).toISOString().slice(0, 10);
export const shortDay = (ymd: string) => `${Number(ymd.slice(5, 7))}.${Number(ymd.slice(8, 10))}`;
export const longDay = (week: string, i: number) => {
  const d = addDays(week, i);
  return `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일 ${DAYS[i]}요일`;
};
export const thisMonday = () => {
  const t = kstToday();
  return addDays(t, -((new Date(t).getUTCDay() + 6) % 7));
};

const EMPTY: Day = { off: false, time: null, title: "", memo: "" };
// 방송 스케줄에 이미 있는 일정 위에 이번 회의에서 바꾼 요일을 덮은 7일
export function useMeetDays(pub: Pub | undefined) {
  const q = useQuery({
    queryKey: ["schedule", "meet", pub?.week, pub?.confirmed_at],
    queryFn: async () => {
      const { data, error } = await supabase.from("broadcast_schedule").select("day, kind, start_time, title, memo").gte("day", pub!.week).lte("day", addDays(pub!.week, 6));
      if (error) throw error;
      return data as { day: string; kind: "live" | "off"; start_time: string | null; title: string; memo: string }[];
    },
    enabled: !!pub,
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });
  const days = useMemo(() => {
    if (!pub || !q.data) return null;
    return DAYS.map((_, i): Day => {
      if (pub.draft[i]) return pub.draft[i];
      const r = q.data.find((x) => x.day === addDays(pub.week, i));
      return r ? { off: r.kind === "off", time: r.start_time, title: r.title, memo: r.memo } : EMPTY;
    });
  }, [pub, q.data]);
  return { days, isError: q.isError, refetch: q.refetch };
}

// 종이 칸에 안 잘리게 들어가는 가장 큰 글자 크기. 되도록 단어 중간에서 줄이 안 바뀌게 하고,
// 띄어쓰기 없이 긴 제목이라 글씨가 너무 작아질 때만(최대의 70% 밑) 단어 중간에서 줄을 바꿈(CSS overflow-wrap: anywhere)
const units = (w: string) => [...w].reduce((n, c) => n + (/[ -~]/.test(c) ? 0.62 : 0.95), 0);
export function fitText(text: string, width: number, height: number, max: number, min = 18, line = 1.17) {
  const words = text.trim().split(/\s+/).map(units);
  const fits = (z: number, split: boolean) => {
    let lines = 1;
    let x = 0;
    for (const u of words) {
      let w = u * z;
      if (w > width && !split) return false;
      const gap = x ? 0.28 * z : 0;
      if (x + gap + w <= width) {
        x += gap + w;
        continue;
      }
      if (x) lines++;
      const perLine = Math.max(1, Math.floor(width / (0.95 * z))) * 0.95 * z;
      while (w > width) {
        lines++;
        w -= perLine;
      }
      x = w;
    }
    return lines * z * line <= height;
  };
  for (let z = max; z >= max * 0.7; z--) if (fits(z, false)) return Math.floor(z);
  for (let z = max * 0.85; z > min; z--) if (fits(z, true)) return Math.floor(z);
  return min;
}

/* ── 결재판 진행 ── 서버 상태가 아무리 빨리 바뀌어도 도장은 한 장씩 순서대로 찍히게, 화면 쪽에서 차례로 따라감 */
export type Desk = {
  scene: "week" | "in" | "desk" | "out";
  item: Item | null;
  next: Item | null; // 내용이 바뀌는 동안만
  stamp: "ok" | "no" | null;
  hit: boolean; // 도장이 내려오는 중
  sealed: number[]; // 이번에 승인돼서 스케줄표에 새로 써지는 요일(순서대로)
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const IDLE: Desk = { scene: "week", item: null, next: null, stamp: null, hit: false, sealed: [] };

// 누른 뒤 도장을 찍기까지 두는 틈 — 그사이 방송 화면에도 소식이 가서 둘이 같은 순간에 찍음
export const STAMP_LEAD = 700;
const HOLD = 1250; // 도장 찍고 결과를 보여주는 시간
export function useDesk(pub: Pub | undefined, onHit?: () => void) {
  const [desk, setDesk] = useState<Desk>(IDLE);
  const latest = useRef(pub);
  latest.current = pub;
  const hitRef = useRef(onHit);
  hitRef.current = onHit;
  const st = useRef<{ busy: boolean; alive: boolean; run: number; n: number; view: Desk } | null>(null);

  useEffect(() => {
    if (!pub) return;
    if (!st.current) {
      // 처음 열었을 때 이미 지나간 안건은 다시 안 찍음
      const view: Desk = pub.open && pub.cur ? { ...IDLE, scene: "desk", item: pub.cur } : IDLE;
      st.current = { busy: false, alive: true, run: pub.run, n: pub.log.length, view };
      setDesk(view);
    }
    const s = st.current;
    if (s.busy) return;
    const show = (v: Partial<Desk>) => {
      s.view = { ...s.view, ...v };
      if (s.alive) setDesk(s.view);
    };
    const swap = async (to: Item) => {
      show({ next: to });
      await sleep(920);
      show({ item: to, next: null, stamp: null });
      await sleep(80);
    };
    const step = async (): Promise<boolean> => {
      const p = latest.current!;
      const v = s.view;
      if (v.scene === "week") {
        if (p.run === s.run) return false;
        s.run = p.run;
        s.n = 0;
        const first = p.log[0] ?? p.cur;
        if (!first) return false;
        show({ scene: "in", item: first, stamp: null, next: null, sealed: [] });
        await sleep(1000);
        show({ scene: "desk" });
        return true;
      }
      if (p.run !== s.run) {
        s.run = p.run;
        s.n = 0;
      }
      const done = p.log[s.n];
      if (done) {
        if (v.item?.id !== done.id) await swap(done);
        const wait = (done.at ?? 0) - Date.now();
        if (wait > 0) await sleep(Math.min(wait, 1200));
        s.n++;
        show({ hit: true, stamp: done.ok ? "ok" : "no", sealed: done.ok ? [...s.view.sealed.filter((d) => d !== done.day), done.day] : s.view.sealed });
        hitRef.current?.();
        await sleep(HOLD);
        show({ hit: false });
        const q = latest.current!;
        const next = q.run === s.run ? (q.log[s.n] ?? q.cur) : null;
        if (next) await swap(next);
        return true;
      }
      if (!p.open) {
        show({ scene: "out" });
        await sleep(430);
        show({ scene: "week", item: null, stamp: null, next: null });
        return true;
      }
      if (p.cur && p.cur.id !== v.item?.id) {
        await swap(p.cur);
        return true;
      }
      return false;
    };
    s.busy = true;
    void (async () => {
      while (s.alive && (await step())) await sleep(0);
      s.busy = false;
    })();
  }, [pub]);
  useEffect(() => {
    if (st.current) st.current.alive = true;
    return () => {
      if (st.current) st.current.alive = false;
    };
  }, []);
  return desk;
}

const ERR: Record<string, string> = {
  invalid_title: `방송 제목은 ${MAX_TITLE}글자까지 쓸 수 있어요.`,
  invalid_day: "요일을 골라주세요.",
  invalid_time: "시간은 19:00처럼 써주세요.",
  invalid_memo: "메모는 200자까지 쓸 수 있어요.",
  past_day: "이미 지난 요일이에요.",
  blocked: "쓸 수 없는 말이 들어 있어요.",
  too_many: "안건은 한 주에 3개까지 올릴 수 있어요.",
  duplicate: "그 요일에 이미 올라온 안건이에요.",
  week_changed: "회의하는 주가 바뀌었어요. 다시 확인해 주세요.",
  closed: "이미 처리된 안건이에요.",
  on_desk: "지금 결재 중인 안건이에요.",
  no_item: "아직 올라온 안건이 없어요.",
  opened: "결재판을 닫고 다시 눌러주세요.",
  too_fast: "너무 빨라요. 잠시 후에 다시 눌러주세요.",
  banned: "이용이 제한된 계정이에요.",
  unauthorized: "로그인이 필요해요.",
};
export const meetErr = (e: unknown) => ERR[e instanceof ApiError ? String(e.body.error ?? "") : ""] ?? "처리하지 못했어요. 잠시 후 다시 시도해 주세요.";
