import * as Y from 'yjs';
import { getCurrentLocale } from '@/i18n';
import { pb, TUTOR_API_URL } from '@/services/pb';

export type CollabRole = 'mentor' | 'student' | 'adult';

export interface PeerCursor {
  x: number;
  y: number;
  button?: 'up' | 'down';
}

export interface PeerRtcState {
  joined: boolean;
  audioEnabled: boolean;
  muted: boolean;
  speaking: boolean;
  screenSharing: boolean;
}

export interface CollabPeer {
  clientId: string;
  userId: string;
  name: string;
  role: CollabRole;
  color: string;
  cursor: PeerCursor | null;
  rtc: PeerRtcState;
  joinedAt: string;
}

export interface TeamMemberRecord {
  userId: string;
  name: string;
  role: CollabRole;
  color: string;
  joinedAt: string;
  lastSeenAt: string;
  viaCode?: string;
}

export interface CollabChatMessage {
  id: string;
  roomId: string;
  userId: string;
  name: string;
  role: CollabRole;
  color: string;
  text: string;
  mentions: string[];
  createdAt: string;
}

export interface MentorViewportState {
  active: boolean;
  mentorClientId: string;
  mentorUserId: string;
  mentorName: string;
  scrollX: number;
  scrollY: number;
  zoom: number;
  note?: string;
  pointer?: { x: number; y: number } | null;
  updatedAt: string;
}

export interface CollabInviteResponse {
  room_id: string;
  code: string;
  invite_url: string;
  expires_at: string;
  one_time: boolean;
  max_team_members: number;
}

export interface CollabJoinResponse {
  room_id: string;
  code: string;
  project_title?: string;
  member: TeamMemberRecord;
  members: TeamMemberRecord[];
  team_count: number;
  max_team_members: number;
  online_count: number;
}

export interface CollabRoomStateResponse {
  room_id: string;
  project_title?: string;
  members: TeamMemberRecord[];
  team_count: number;
  max_team_members: number;
  online_count: number;
  online_peers: CollabPeer[];
  messages: CollabChatMessage[];
  mentor_viewport: MentorViewportState | null;
  snapshot_meta: {
    exists: boolean;
    bytes: number;
    updated_at: string | null;
    element_count: number;
  };
  active_invite_count: number;
  livekit_enabled: boolean;
}

export type CollabSyncStatus = 'connecting' | 'synced' | 'reconnecting' | 'offline';

export interface CollabClientCallbacks {
  onStatusChange?: (status: CollabSyncStatus) => void;
  onWelcome?: (info: { clientId: string; user: CollabPeer }) => void;
  onPeersChange?: (peers: CollabPeer[], members: TeamMemberRecord[]) => void;
  onElementsRemoteUpdate?: (elements: Array<Record<string, unknown>>) => void;
  onChatHistory?: (messages: CollabChatMessage[]) => void;
  onChatMessage?: (message: CollabChatMessage) => void;
  onMentorViewport?: (viewport: MentorViewportState) => void;
  onRtcSignal?: (signal: Record<string, unknown>) => void;
}

function authHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Arkhe-Locale': getCurrentLocale(),
  };
  if (pb.authStore.token) {
    headers.Authorization = `Bearer ${pb.authStore.token}`;
  }
  return headers;
}

export function buildCollabWsUrl(
  roomId: string,
  params: { userId: string; name: string; role: CollabRole; color?: string },
): string {
  const base = TUTOR_API_URL.replace(/\/+$/, '');
  const wsBase = base.startsWith('https://')
    ? base.replace(/^https:\/\//, 'wss://')
    : base.startsWith('http://')
      ? base.replace(/^http:\/\//, 'ws://')
      : `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}${base}`;

  const q = new URLSearchParams({
    userId: params.userId,
    name: params.name,
    role: params.role,
  });
  if (params.color) q.set('color', params.color);
  return `${wsBase}/ws/collab/${encodeURIComponent(roomId)}?${q.toString()}`;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToUint8(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export async function createCollabInviteApi(params: {
  roomId: string;
  userId: string;
  nickname: string;
  role: CollabRole;
  projectTitle?: string;
  oneTime?: boolean;
  ttlMinutes?: number;
}): Promise<CollabInviteResponse> {
  const res = await fetch(
    `${TUTOR_API_URL}/api/tutor/collab/rooms/${encodeURIComponent(params.roomId)}/invite`,
    {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        user_id: params.userId,
        nickname: params.nickname,
        role: params.role,
        project_title: params.projectTitle,
        one_time: Boolean(params.oneTime),
        ttl_minutes: params.ttlMinutes ?? 24 * 60,
      }),
    },
  );
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const errObj = data.error as { message?: string } | undefined;
    throw new Error(errObj?.message || `Failed to create invite (${res.status})`);
  }
  return data as unknown as CollabInviteResponse;
}

export async function joinCollabRoomApi(params: {
  code: string;
  userId?: string;
  nickname: string;
  role: CollabRole;
}): Promise<CollabJoinResponse> {
  const res = await fetch(`${TUTOR_API_URL}/api/tutor/collab/rooms/join`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({
      code: params.code.trim().toUpperCase(),
      user_id: params.userId,
      nickname: params.nickname,
      role: params.role,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const errObj = data.error as { message?: string } | undefined;
    throw new Error(errObj?.message || `Failed to join room (${res.status})`);
  }
  return data as unknown as CollabJoinResponse;
}

export async function fetchCollabRoomStateApi(roomId: string): Promise<CollabRoomStateResponse | null> {
  try {
    const res = await fetch(
      `${TUTOR_API_URL}/api/tutor/collab/rooms/${encodeURIComponent(roomId)}/state`,
      {
        method: 'GET',
        headers: authHeaders(),
      },
    );
    if (!res.ok) return null;
    return (await res.json()) as CollabRoomStateResponse;
  } catch {
    return null;
  }
}

export class CollabRoomClient {
  public readonly roomId: string;
  public readonly doc: Y.Doc;
  private readonly yElements: Y.Map<string>;
  private readonly identity: { userId: string; name: string; role: CollabRole };
  private readonly callbacks: CollabClientCallbacks;

  private ws: WebSocket | null = null;
  private closed = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempt = 0;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private lastSyncedVersions = new Map<string, string>();
  private peersMap = new Map<string, CollabPeer>();
  private membersList: TeamMemberRecord[] = [];
  private myClientId = '';
  private lastCursorSentAt = 0;

  constructor(
    roomId: string,
    identity: { userId: string; name: string; role: CollabRole },
    callbacks: CollabClientCallbacks = {},
  ) {
    this.roomId = roomId;
    this.identity = identity;
    this.callbacks = callbacks;
    this.doc = new Y.Doc();
    this.yElements = this.doc.getMap<string>('elements');

    this.doc.on('update', (update: Uint8Array, origin: unknown) => {
      if (origin === 'remote') return;
      this.sendRaw({
        type: 'yjs.update',
        updateBase64: uint8ToBase64(update),
      });
    });

    this.yElements.observe((_event, tx) => {
      if (tx.origin === 'local') return;
      const elements = this.readElementsFromDoc();
      this.callbacks.onElementsRemoteUpdate?.(elements);
    });
  }

  public get clientId(): string {
    return this.myClientId;
  }

  public get peers(): CollabPeer[] {
    return Array.from(this.peersMap.values());
  }

  public connect(): void {
    this.closed = false;
    this.openSocket();
  }

  private openSocket(): void {
    if (this.closed) return;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    this.callbacks.onStatusChange?.(this.reconnectAttempt > 0 ? 'reconnecting' : 'connecting');
    const url = buildCollabWsUrl(this.roomId, this.identity);
    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.ws = ws;

    ws.onopen = () => {
      this.reconnectAttempt = 0;
      this.callbacks.onStatusChange?.('synced');
      if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = setInterval(() => {
        this.sendRaw({ type: 'ping' });
      }, 25000);
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
        this.handleMessage(msg);
      } catch {
        // ignore malformed frames
      }
    };

    ws.onclose = () => {
      if (this.heartbeatTimer) {
        clearInterval(this.heartbeatTimer);
        this.heartbeatTimer = null;
      }
      if (!this.closed) {
        this.callbacks.onStatusChange?.('reconnecting');
        this.scheduleReconnect();
      } else {
        this.callbacks.onStatusChange?.('offline');
      }
    };

    ws.onerror = () => {
      // handled gracefully via onclose
    };
  }

  private scheduleReconnect(): void {
    if (this.closed) return;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    const delay = Math.min(6000, 600 * Math.pow(1.6, this.reconnectAttempt));
    this.reconnectAttempt += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.openSocket();
    }, delay);
  }

  private handleMessage(msg: Record<string, unknown>): void {
    const type = String(msg.type || '');

    if (type === 'collab.welcome') {
      this.myClientId = String(msg.clientId || '');
      const peers = Array.isArray(msg.peers) ? (msg.peers as CollabPeer[]) : [];
      this.peersMap.clear();
      for (const p of peers) this.peersMap.set(p.clientId, p);
      this.membersList = Array.isArray(msg.members) ? (msg.members as TeamMemberRecord[]) : [];

      if (msg.user && typeof msg.user === 'object') {
        this.callbacks.onWelcome?.({ clientId: this.myClientId, user: msg.user as CollabPeer });
      }
      this.callbacks.onPeersChange?.(this.peers, this.membersList);

      if (Array.isArray(msg.messages)) {
        this.callbacks.onChatHistory?.(msg.messages as CollabChatMessage[]);
      }

      if (typeof msg.yjsStateBase64 === 'string' && msg.yjsStateBase64.length > 0) {
        try {
          const bytes = base64ToUint8(msg.yjsStateBase64);
          if (bytes.byteLength > 0) {
            Y.applyUpdate(this.doc, bytes, 'remote');
          }
          // Always emit initial snapshot elements so late joiners hydrate immediately
          this.callbacks.onElementsRemoteUpdate?.(this.readElementsFromDoc());
        } catch {
          // ignore
        }
      }

      if (msg.mentorViewport && typeof msg.mentorViewport === 'object') {
        this.callbacks.onMentorViewport?.(msg.mentorViewport as MentorViewportState);
      }
      return;
    }

    if (type === 'yjs.update') {
      const b64 = typeof msg.updateBase64 === 'string' ? msg.updateBase64 : '';
      if (!b64) return;
      try {
        Y.applyUpdate(this.doc, base64ToUint8(b64), 'remote');
      } catch {
        // ignore
      }
      return;
    }

    if (type === 'peers.update') {
      const peers = Array.isArray(msg.peers) ? (msg.peers as CollabPeer[]) : [];
      this.peersMap.clear();
      for (const p of peers) this.peersMap.set(p.clientId, p);
      if (Array.isArray(msg.members)) {
        this.membersList = msg.members as TeamMemberRecord[];
      }
      this.callbacks.onPeersChange?.(this.peers, this.membersList);
      return;
    }

    if (type === 'awareness.update') {
      const cid = String(msg.clientId || '');
      if (!cid) return;
      const existing = this.peersMap.get(cid);
      const updated: CollabPeer = {
        clientId: cid,
        userId: String(msg.userId || existing?.userId || cid),
        name: String(msg.name || existing?.name || 'Teammate'),
        role: (msg.role as CollabRole) || existing?.role || 'student',
        color: String(msg.color || existing?.color || '#0f5c66'),
        cursor: (msg.cursor as PeerCursor | null) ?? null,
        rtc: existing?.rtc ?? {
          joined: false,
          audioEnabled: false,
          muted: true,
          speaking: false,
          screenSharing: false,
        },
        joinedAt: existing?.joinedAt ?? new Date().toISOString(),
      };
      this.peersMap.set(cid, updated);
      this.callbacks.onPeersChange?.(this.peers, this.membersList);
      return;
    }

    if (type === 'chat.message') {
      if (msg.message && typeof msg.message === 'object') {
        this.callbacks.onChatMessage?.(msg.message as CollabChatMessage);
      }
      return;
    }

    if (type === 'mentor.viewport') {
      if (msg.viewport && typeof msg.viewport === 'object') {
        this.callbacks.onMentorViewport?.(msg.viewport as MentorViewportState);
      }
      return;
    }

    if (type.startsWith('rtc.')) {
      if (type === 'rtc.media') {
        const cid = String(msg.clientId || '');
        const existing = this.peersMap.get(cid);
        if (existing && msg.rtc && typeof msg.rtc === 'object') {
          this.peersMap.set(cid, { ...existing, rtc: msg.rtc as PeerRtcState });
          this.callbacks.onPeersChange?.(this.peers, this.membersList);
        }
      } else if (type === 'rtc.peer-joined' && msg.peer && typeof msg.peer === 'object') {
        const p = msg.peer as CollabPeer;
        this.peersMap.set(p.clientId, p);
        this.callbacks.onPeersChange?.(this.peers, this.membersList);
      } else if (type === 'rtc.peer-left') {
        const cid = String(msg.clientId || '');
        const existing = this.peersMap.get(cid);
        if (existing) {
          this.peersMap.set(cid, {
            ...existing,
            rtc: { joined: false, audioEnabled: false, muted: true, speaking: false, screenSharing: false },
          });
          this.callbacks.onPeersChange?.(this.peers, this.membersList);
        }
      }
      this.callbacks.onRtcSignal?.(msg);
    }
  }

  public readElementsFromDoc(): Array<Record<string, unknown>> {
    const out: Array<Record<string, unknown>> = [];
    this.yElements.forEach((raw, key) => {
      try {
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        const verKey = `${String(parsed.version ?? 0)}:${String(parsed.versionNonce ?? 0)}:${String(Boolean(parsed.isDeleted))}`;
        this.lastSyncedVersions.set(key, verKey);
        if (!parsed.isDeleted) {
          out.push(parsed);
        }
      } catch {
        // skip invalid entries
      }
    });
    return out;
  }

  public syncLocalElements(elements: ReadonlyArray<Record<string, unknown>>): void {
    const dirty: Array<[string, string, string]> = [];
    for (const el of elements) {
      const id = String(el.id || '');
      if (!id) continue;
      const verKey = `${String(el.version ?? 0)}:${String(el.versionNonce ?? 0)}:${String(Boolean(el.isDeleted))}`;
      if (this.lastSyncedVersions.get(id) !== verKey) {
        dirty.push([id, JSON.stringify(el), verKey]);
      }
    }
    if (dirty.length === 0) return;

    this.doc.transact(() => {
      for (const [id, serialized, verKey] of dirty) {
        this.yElements.set(id, serialized);
        this.lastSyncedVersions.set(id, verKey);
      }
    }, 'local');
  }

  public sendCursor(cursor: PeerCursor | null): void {
    const now = Date.now();
    if (cursor && now - this.lastCursorSentAt < 45) return;
    this.lastCursorSentAt = now;
    this.sendRaw({
      type: 'awareness.update',
      cursor,
      name: this.identity.name,
    });
  }

  public sendMentorViewport(payload: {
    active: boolean;
    scrollX: number;
    scrollY: number;
    zoom: number;
    note?: string;
    pointer?: { x: number; y: number } | null;
  }): void {
    this.sendRaw({
      type: 'mentor.viewport',
      ...payload,
    });
  }

  public sendChatMessage(text: string, mentions: string[] = []): void {
    const clean = text.trim();
    if (!clean) return;
    this.sendRaw({
      type: 'chat.send',
      text: clean,
      mentions,
    });
  }

  public sendRaw(payload: Record<string, unknown>): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  public disconnect(): void {
    this.closed = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close(1000, 'Client disconnected');
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.doc.destroy();
  }
}

export interface RemoteStreamEntry {
  clientId: string;
  stream: MediaStream;
  hasVideo: boolean;
}

export class WebRtcMeshController {
  private readonly client: CollabRoomClient;
  private readonly pcs = new Map<string, RTCPeerConnection>();
  private readonly onRemoteStreamsChange: (entries: RemoteStreamEntry[]) => void;
  private readonly onSpeakingChange: (speaking: boolean) => void;

  private localAudioStream: MediaStream | null = null;
  private localScreenStream: MediaStream | null = null;
  private remoteStreams = new Map<string, RemoteStreamEntry>();
  private audioContext: AudioContext | null = null;
  private speakingInterval: ReturnType<typeof setInterval> | null = null;
  private lastSpeaking = false;
  private joined = false;
  private muted = false;

  constructor(
    client: CollabRoomClient,
    callbacks: {
      onRemoteStreamsChange: (entries: RemoteStreamEntry[]) => void;
      onSpeakingChange: (speaking: boolean) => void;
    },
  ) {
    this.client = client;
    this.onRemoteStreamsChange = callbacks.onRemoteStreamsChange;
    this.onSpeakingChange = callbacks.onSpeakingChange;
  }

  public get isJoined(): boolean {
    return this.joined;
  }

  public get isMuted(): boolean {
    return this.muted;
  }

  public get screenStream(): MediaStream | null {
    return this.localScreenStream;
  }

  public async joinVoice(): Promise<{ ok: boolean; warning?: string; listenOnly?: boolean }> {
    if (this.joined) return { ok: true };
    if (typeof RTCPeerConnection === 'undefined') {
      return {
        ok: false,
        warning:
          getCurrentLocale() === 'en-US'
            ? 'This browser does not support WebRTC voice calls.'
            : '当前浏览器不支持 WebRTC 实时语音连麦。',
      };
    }

    let warning: string | undefined;
    let listenOnly = false;

    if (navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function') {
      try {
        const gumPromise = navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          video: false,
        });
        const timeoutPromise = new Promise<never>((_, reject) => {
          setTimeout(() => reject(new Error('MIC_TIMEOUT')), 2000);
        });
        this.localAudioStream = await Promise.race([gumPromise, timeoutPromise]);
        this.muted = false;
        this.startSpeakingDetector(this.localAudioStream);
      } catch {
        listenOnly = true;
        this.muted = true;
        warning =
          getCurrentLocale() === 'en-US'
            ? 'Microphone unavailable or permission denied — joined in listen-only mode.'
            : '未检测到麦克风或未授予权限，已以「仅收听」模式加入小队语音。';
      }
    } else {
      listenOnly = true;
      this.muted = true;
      warning =
        getCurrentLocale() === 'en-US'
          ? 'Microphone API unavailable in this environment — joined in listen-only mode.'
          : '当前环境无可用麦克风接口，已以「仅收听」模式加入小队语音。';
    }

    this.joined = true;
    this.client.sendRaw({
      type: 'rtc.join',
      audioEnabled: !listenOnly,
      muted: this.muted,
      screenSharing: Boolean(this.localScreenStream),
    });
    return { ok: true, warning, listenOnly };
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.localAudioStream) {
      for (const track of this.localAudioStream.getAudioTracks()) {
        track.enabled = !this.muted;
      }
    }
    this.client.sendRaw({
      type: 'rtc.media',
      muted: this.muted,
      audioEnabled: Boolean(this.localAudioStream) && !this.muted,
      speaking: false,
    });
    if (this.muted && this.lastSpeaking) {
      this.lastSpeaking = false;
      this.onSpeakingChange(false);
    }
    return this.muted;
  }

  public async startScreenShare(): Promise<{ ok: boolean; stream?: MediaStream; warning?: string }> {
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
      return {
        ok: false,
        warning:
          getCurrentLocale() === 'en-US'
            ? 'Screen sharing is not available in this browser environment.'
            : '当前浏览器环境不支持屏幕共享。',
      };
    }

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      this.localScreenStream = stream;
      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          this.stopScreenShare();
        };
        for (const [remoteId, pc] of this.pcs.entries()) {
          pc.addTrack(videoTrack, stream);
          void this.renegotiatePeer(remoteId, pc);
        }
      }
      if (!this.joined) {
        this.joined = true;
        this.muted = true;
        this.client.sendRaw({ type: 'rtc.join', audioEnabled: false, muted: true, screenSharing: true });
      } else {
        this.client.sendRaw({ type: 'rtc.media', screenSharing: true });
      }
      return { ok: true, stream };
    } catch {
      return {
        ok: false,
        warning:
          getCurrentLocale() === 'en-US'
            ? 'Screen sharing was cancelled or blocked by browser permissions.'
            : '已取消屏幕共享或浏览器拒绝了共享权限。',
      };
    }
  }

  public stopScreenShare(): void {
    if (this.localScreenStream) {
      for (const track of this.localScreenStream.getTracks()) {
        track.stop();
      }
      for (const [remoteId, pc] of this.pcs.entries()) {
        for (const sender of pc.getSenders()) {
          if (sender.track && sender.track.kind === 'video') {
            pc.removeTrack(sender);
          }
        }
        void this.renegotiatePeer(remoteId, pc);
      }
      this.localScreenStream = null;
    }
    if (this.joined) {
      this.client.sendRaw({ type: 'rtc.media', screenSharing: false });
    }
  }

  public leaveVoice(): void {
    this.stopScreenShare();
    if (this.speakingInterval) {
      clearInterval(this.speakingInterval);
      this.speakingInterval = null;
    }
    if (this.audioContext) {
      void this.audioContext.close().catch(() => {});
      this.audioContext = null;
    }
    if (this.localAudioStream) {
      for (const t of this.localAudioStream.getTracks()) t.stop();
      this.localAudioStream = null;
    }
    for (const pc of this.pcs.values()) {
      try {
        pc.close();
      } catch {
        // ignore
      }
    }
    this.pcs.clear();
    this.remoteStreams.clear();
    this.onRemoteStreamsChange([]);
    if (this.joined) {
      this.joined = false;
      this.client.sendRaw({ type: 'rtc.leave' });
    }
    if (this.lastSpeaking) {
      this.lastSpeaking = false;
      this.onSpeakingChange(false);
    }
  }

  public handleSignal(msg: Record<string, unknown>): void {
    const type = String(msg.type || '');
    if (!this.joined && type !== 'rtc.peers') return;

    if (type === 'rtc.peers' && Array.isArray(msg.peers)) {
      for (const rawPeer of msg.peers as CollabPeer[]) {
        if (!rawPeer?.clientId || rawPeer.clientId === this.client.clientId) continue;
        void this.initiateConnection(rawPeer.clientId);
      }
      return;
    }

    if (type === 'rtc.peer-left') {
      const cid = String(msg.clientId || '');
      const pc = this.pcs.get(cid);
      if (pc) {
        pc.close();
        this.pcs.delete(cid);
      }
      if (this.remoteStreams.delete(cid)) {
        this.onRemoteStreamsChange(Array.from(this.remoteStreams.values()));
      }
      return;
    }

    if (type === 'rtc.offer') {
      const fromId = String(msg.fromClientId || '');
      const sdp = msg.sdp as RTCSessionDescriptionInit | undefined;
      if (!fromId || !sdp) return;
      void this.acceptOffer(fromId, sdp);
      return;
    }

    if (type === 'rtc.answer') {
      const fromId = String(msg.fromClientId || '');
      const sdp = msg.sdp as RTCSessionDescriptionInit | undefined;
      const pc = this.pcs.get(fromId);
      if (pc && sdp) {
        void pc.setRemoteDescription(new RTCSessionDescription(sdp)).catch(() => {});
      }
      return;
    }

    if (type === 'rtc.ice') {
      const fromId = String(msg.fromClientId || '');
      const candidate = msg.candidate as RTCIceCandidateInit | undefined;
      const pc = this.pcs.get(fromId);
      if (pc && candidate) {
        void pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
      }
    }
  }

  private getOrCreatePc(remoteClientId: string): RTCPeerConnection {
    const existing = this.pcs.get(remoteClientId);
    if (existing) return existing;

    const pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
    });

    if (this.localAudioStream) {
      for (const track of this.localAudioStream.getAudioTracks()) {
        pc.addTrack(track, this.localAudioStream);
      }
    }
    if (this.localScreenStream) {
      for (const track of this.localScreenStream.getVideoTracks()) {
        pc.addTrack(track, this.localScreenStream);
      }
    }

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        this.client.sendRaw({
          type: 'rtc.ice',
          targetClientId: remoteClientId,
          candidate: ev.candidate.toJSON(),
        });
      }
    };

    pc.ontrack = (ev) => {
      const stream = ev.streams[0] || new MediaStream([ev.track]);
      this.remoteStreams.set(remoteClientId, {
        clientId: remoteClientId,
        stream,
        hasVideo: stream.getVideoTracks().length > 0,
      });
      this.onRemoteStreamsChange(Array.from(this.remoteStreams.values()));
    };

    this.pcs.set(remoteClientId, pc);
    return pc;
  }

  private async initiateConnection(remoteClientId: string): Promise<void> {
    try {
      const pc = this.getOrCreatePc(remoteClientId);
      const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: true });
      await pc.setLocalDescription(offer);
      this.client.sendRaw({
        type: 'rtc.offer',
        targetClientId: remoteClientId,
        sdp: offer,
      });
    } catch {
      // ignore peer negotiation failures gracefully
    }
  }

  private async renegotiatePeer(remoteClientId: string, pc: RTCPeerConnection): Promise<void> {
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      this.client.sendRaw({
        type: 'rtc.offer',
        targetClientId: remoteClientId,
        sdp: offer,
      });
    } catch {
      // ignore
    }
  }

  private async acceptOffer(remoteClientId: string, sdp: RTCSessionDescriptionInit): Promise<void> {
    try {
      const pc = this.getOrCreatePc(remoteClientId);
      await pc.setRemoteDescription(new RTCSessionDescription(sdp));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      this.client.sendRaw({
        type: 'rtc.answer',
        targetClientId: remoteClientId,
        sdp: answer,
      });
    } catch {
      // ignore
    }
  }

  private startSpeakingDetector(stream: MediaStream): void {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      this.audioContext = ctx;
      this.speakingInterval = setInterval(() => {
        if (this.muted) return;
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        const avg = sum / data.length;
        const speaking = avg > 16;
        if (speaking !== this.lastSpeaking) {
          this.lastSpeaking = speaking;
          this.onSpeakingChange(speaking);
          this.client.sendRaw({ type: 'rtc.media', speaking });
        }
      }, 220);
    } catch {
      // AudioContext optional
    }
  }
}
