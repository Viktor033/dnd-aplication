import { getDatabase } from "@netlify/database";

export const db = getDatabase();

export type SubscriptionTier = "AVENTURERO" | "DUNGEON_MASTER" | "LEYENDA";
export type CampaignStatus = "ACTIVE" | "PAUSED" | "COMPLETED";
export type SessionStatus = "IN_PROGRESS" | "COMPLETED";

export interface UserRow {
  id: number;
  email: string;
  password: string;
  role: string;
  subscription_tier: SubscriptionTier;
}

export interface CharacterRow {
  id: number;
  name: string;
  type: string | null;
  race: string | null;
  gender: string | null;
  char_class: string | null;
  background: string | null;
  alignment: string | null;
  status: string | null;
  level: number | null;
  max_hp: number | null;
  current_hp: number | null;
  hp: number | null;
  is_dead: boolean;
  str: number | null;
  dex: number | null;
  con: number | null;
  intel: number | null;
  wis: number | null;
  cha: number | null;
  description: string | null;
  user_id: number;
}

export interface CampaignRow {
  id: number;
  name: string;
  system: string | null;
  setting: string | null;
  status: CampaignStatus;
  current_arc: string | null;
  arc_progress: number;
  player_count: number;
  created_at: string | Date | null;
  last_played_at: string | Date | null;
  dm_notes: string | null;
  owner_id: number;
  total_sessions?: number | string;
}

export interface SessionRow {
  id: number;
  session_number: number;
  title: string;
  summary: string | null;
  status: SessionStatus;
  duration_minutes: number | null;
  combat_count: number;
  enemies_defeated: number;
  npc_count: number;
  tags: string | null;
  played_at: string | Date | null;
  campaign_id: number;
}

export function mapCharacter(row: CharacterRow) {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    race: row.race,
    gender: row.gender,
    charClass: row.char_class,
    background: row.background,
    alignment: row.alignment,
    status: row.status,
    level: row.level,
    maxHp: row.max_hp,
    currentHp: row.current_hp,
    hp: row.hp,
    isDead: Boolean(row.is_dead),
    str: row.str,
    dex: row.dex,
    con: row.con,
    intel: row.intel,
    wis: row.wis,
    cha: row.cha,
    description: row.description,
  };
}

function toIso(value: string | Date | null | undefined): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : String(value);
}

export function mapCampaign(row: CampaignRow) {
  return {
    id: row.id,
    name: row.name,
    system: row.system,
    setting: row.setting,
    status: row.status,
    currentArc: row.current_arc,
    arcProgress: row.arc_progress ?? 0,
    playerCount: row.player_count ?? 0,
    createdAt: toIso(row.created_at),
    lastPlayedAt: toIso(row.last_played_at),
    dmNotes: row.dm_notes,
    totalSessions: Number(row.total_sessions ?? 0),
  };
}

export function mapSession(row: SessionRow) {
  return {
    id: row.id,
    sessionNumber: row.session_number,
    title: row.title,
    summary: row.summary,
    status: row.status,
    durationMinutes: row.duration_minutes,
    combatCount: row.combat_count ?? 0,
    enemiesDefeated: row.enemies_defeated ?? 0,
    npcCount: row.npc_count ?? 0,
    tags: row.tags,
    playedAt: toIso(row.played_at),
    campaignId: row.campaign_id,
  };
}
