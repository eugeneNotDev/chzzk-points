// OBS 방송 화면(luck.html?live=1, 1920×1080 전체화면). 누구나 읽는 공개 상태만 쓰므로 로그인·열쇠가 필요 없음.
// 오른쪽 아래는 버추얼 자리라 비워 둠.
import { useEffect, useLayoutEffect } from "react";
import { createPortal } from "react-dom";
import { useLuckPub } from "../../lib/luck";
import { imgOf, ITEMS } from "./items";
import { Stage } from "./Stage";
import styles from "./Luck.module.css";

export function Live() {
  const pub = useLuckPub(true).data;
  useLayoutEffect(() => {
    document.documentElement.classList.add(styles.liveRoot);
    return () => document.documentElement.classList.remove(styles.liveRoot);
  }, []);
  // 칸이 열리는 순간 그림이 늦게 뜨지 않게 미리 받아 둠
  useEffect(() => {
    ITEMS.forEach((_, i) => void (new Image().src = imgOf(i)));
  }, []);
  if (!pub) return null;
  return createPortal(<div className={styles.live}><Stage pub={pub} full /></div>, document.body);
}
