import PocketBase from 'pocketbase';
import { FORBIDDEN_EVIDENCE, type EvidenceType, type Track, type UserRole } from '@contracts/tutor-api';

const PB_URL = import.meta.env.VITE_PB_URL || 'http://127.0.0.1:8090';

export const pb = new PocketBase(PB_URL);
pb.autoCancellation(false);

export interface PbStatus {
  online: boolean;
  url: string;
}

export async function checkPocketBaseHealth(): Promise<PbStatus> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1200);
    const res = await fetch(`${PB_URL}/api/health`, { signal: controller.signal });
    clearTimeout(timer);
    return { online: res.ok, url: PB_URL };
  } catch {
    return { online: false, url: PB_URL };
  }
}

/**
 * 证据提交前端与 API 层双重拦截：严禁提交 practice_transcript
 */
export function assertEvidenceTypeAllowed(type: EvidenceType | string): void {
  const forbidden = new Set<string>(FORBIDDEN_EVIDENCE);
  if (forbidden.has(type)) {
    throw new Error('PRACTICE_NOT_EVIDENCE: 练习场对话不可作为真人访谈证据提交');
  }
}

export async function loginPocketBase(email: string, password: string) {
  return pb.collection('users').authWithPassword(email, password);
}

export async function registerPocketBase(params: {
  email: string;
  password: string;
  name: string;
  role: UserRole;
  track: Track;
  birth_year: number;
}) {
  await pb.collection('users').create({
    email: params.email,
    password: params.password,
    passwordConfirm: params.password,
    name: params.name,
    role: params.role,
    track: params.track,
    birth_year: params.birth_year,
  });
  return pb.collection('users').authWithPassword(params.email, params.password);
}

export async function createSubmissionOnPb(payload: Record<string, unknown>) {
  if (!pb.authStore.isValid) return null;
  try {
    return await pb.collection('submissions').create(payload);
  } catch {
    return null;
  }
}

export async function createEvidenceOnPb(payload: {
  owner: string;
  submission: string;
  type: EvidenceType;
  section: string;
  item?: number;
  text?: string;
  speaker?: string;
  url?: string;
}) {
  assertEvidenceTypeAllowed(payload.type);
  if (!pb.authStore.isValid) return null;
  try {
    return await pb.collection('evidence').create(payload);
  } catch {
    return null;
  }
}

export async function claimSubmissionOnPb(submissionId: string, mentorId: string) {
  if (!pb.authStore.isValid) return null;
  try {
    return await pb.collection('submissions').update(submissionId, {
      claimed_by: mentorId,
      claimed_at: new Date().toISOString(),
    });
  } catch {
    return null;
  }
}
