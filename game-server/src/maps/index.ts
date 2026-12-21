// 늑대와 양떼 맵 목록 — 판마다 이 중 하나를 무작위로 골라 시작함.
// 맵 정보(json)는 tools/build-assets.py가 tools/maps/*.py 배치로 만듦.
import type { MapData } from "../game";
import hospital from "./hospital.json";
import jail from "./jail.json";
import mansion from "./mansion.json";
import school from "./school.json";

export const MAPS = [school, hospital, jail, mansion] as unknown as MapData[];
