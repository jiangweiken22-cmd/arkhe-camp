import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '@/i18n';
import {
  CollabRoomClient,
  WebRtcMeshController,
  createCollabInviteApi,
  joinCollabRoomApi,
  type CollabChatMessage,
  type CollabInviteResponse,
  type CollabPeer,
  type CollabRole,
  type CollabSyncStatus,
  type RemoteStreamEntry,
  type TeamMemberRecord,
} from '@/services/collabClient';
import { buildQrMatrix } from '@/utils/qrSvg';
import { IconCheck, IconClose, IconMic, IconSend } from '@/components/Icons';

export interface CollabRoomDrawerProps {
  roomId: string;
  projectTitle: string;
  userId: string;
  userName: string;
  userRole: CollabRole;
  initialInviteCode?: string | null;
  onSwitchRoom?: (newRoomId: string, projectTitle?: string) => void;
  onOnlineCountChange?: (count: number) => void;
  onOpenWhiteboard?: () => void;
  onClose: () => void;
}

const RemoteMediaView: React.FC<{ entry: RemoteStreamEntry; peerName: string }> = ({
  entry,
  peerName,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (entry.hasVideo && videoRef.current) {
      videoRef.current.srcObject = entry.stream;
    } else if (!entry.hasVideo && audioRef.current) {
      audioRef.current.srcObject = entry.stream;
    }
  }, [entry]);

  if (entry.hasVideo) {
    return (
      <div className="collab-screen-card" data-testid={`remote-screen-${entry.clientId}`}>
        <div className="xs muted">{peerName}</div>
        <video ref={videoRef} autoPlay playsInline className="collab-screen-video" />
      </div>
    );
  }
  return <audio ref={audioRef} autoPlay />;
};

export const CollabRoomDrawer: React.FC<CollabRoomDrawerProps> = ({
  roomId,
  projectTitle,
  userId,
  userName,
  userRole,
  initialInviteCode,
  onSwitchRoom,
  onOnlineCountChange,
  onOpenWhiteboard,
  onClose,
}) => {
  const { tr } = useI18n();
  const clientRef = useRef<CollabRoomClient | null>(null);
  const rtcRef = useRef<WebRtcMeshController | null>(null);
  const localScreenVideoRef = useRef<HTMLVideoElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const [syncStatus, setSyncStatus] = useState<CollabSyncStatus>('connecting');
  const [peers, setPeers] = useState<CollabPeer[]>([]);
  const [members, setMembers] = useState<TeamMemberRecord[]>([]);
  const [messages, setMessages] = useState<CollabChatMessage[]>([]);
  const [myClientId, setMyClientId] = useState('');

  // Invite & Join state
  const [inviteInfo, setInviteInfo] = useState<CollabInviteResponse | null>(null);
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [joinCodeInput, setJoinCodeInput] = useState(initialInviteCode || '');
  const [joiningRoom, setJoiningRoom] = useState(false);
  const [roomFeedback, setRoomFeedback] = useState<string | null>(null);
  const [roomError, setRoomError] = useState<string | null>(null);

  // Chat state
  const [chatInput, setChatInput] = useState('');

  // Voice & Screen Share state
  const [voiceJoined, setVoiceJoined] = useState(false);
  const [muted, setMuted] = useState(false);
  const [selfSpeaking, setSelfSpeaking] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [localScreenStream, setLocalScreenStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<RemoteStreamEntry[]>([]);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);

  useEffect(() => {
    const client = new CollabRoomClient(
      roomId,
      { userId, name: userName, role: userRole },
      {
        onStatusChange: setSyncStatus,
        onWelcome: ({ clientId }) => setMyClientId(clientId),
        onPeersChange: (nextPeers, nextMembers) => {
          setPeers(nextPeers);
          setMembers(nextMembers);
          onOnlineCountChange?.(nextPeers.length);
        },
        onChatHistory: (hist) => setMessages(hist),
        onChatMessage: (msg) => {
          setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        },
        onRtcSignal: (sig) => {
          rtcRef.current?.handleSignal(sig);
        },
      },
    );
    const rtc = new WebRtcMeshController(client, {
      onRemoteStreamsChange: setRemoteStreams,
      onSpeakingChange: setSelfSpeaking,
    });
    clientRef.current = client;
    rtcRef.current = rtc;
    client.connect();

    return () => {
      rtc.leaveVoice();
      client.disconnect();
      rtcRef.current = null;
      clientRef.current = null;
      setVoiceJoined(false);
      setScreenSharing(false);
      setLocalScreenStream(null);
      setRemoteStreams([]);
    };
  }, [roomId, userId, userName, userRole, onOnlineCountChange]);

  useEffect(() => {
    if (localScreenVideoRef.current && localScreenStream) {
      localScreenVideoRef.current.srcObject = localScreenStream;
    }
  }, [localScreenStream]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  const handleGenerateInvite = async () => {
    setCreatingInvite(true);
    setRoomError(null);
    setRoomFeedback(null);
    try {
      const res = await createCollabInviteApi({
        roomId,
        userId,
        nickname: userName,
        role: userRole,
        projectTitle,
      });
      setInviteInfo(res);
      setRoomFeedback(
        tr(
          `已生成 6 位小队房间码 ${res.code}（最多 4 名队友 + 导师）`,
          `Generated 6-char room code ${res.code} (up to 4 teammates + mentors)`,
        ),
      );
    } catch (err) {
      setRoomError(err instanceof Error ? err.message : tr('生成邀请码失败', 'Failed to create invite code'));
    } finally {
      setCreatingInvite(false);
    }
  };

  const handleCopyInviteLink = async () => {
    if (!inviteInfo) return;
    try {
      await navigator.clipboard.writeText(inviteInfo.invite_url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      setRoomFeedback(inviteInfo.invite_url);
    }
  };

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = joinCodeInput.trim().toUpperCase();
    if (!code) return;
    setJoiningRoom(true);
    setRoomError(null);
    setRoomFeedback(null);
    try {
      const res = await joinCollabRoomApi({
        code,
        userId,
        nickname: userName,
        role: userRole,
      });
      setMembers(res.members);
      setRoomFeedback(
        tr(
          `已加入小队房间 ${res.room_id}（当前小队 ${res.team_count}/${res.max_team_members} 人）`,
          `Joined team room ${res.room_id} (${res.team_count}/${res.max_team_members} teammates)`,
        ),
      );
      if (res.room_id !== roomId) {
        onSwitchRoom?.(res.room_id, res.project_title);
      }
    } catch (err) {
      setRoomError(err instanceof Error ? err.message : tr('加入小队房间失败', 'Failed to join team room'));
    } finally {
      setJoiningRoom(false);
    }
  };

  const handleSendChat = (e: React.FormEvent) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text) return;
    const mentionMatches = Array.from(text.matchAll(/@([^\s@]+)/g)).map((m) => m[1]);
    clientRef.current?.sendChatMessage(text, mentionMatches);
    setChatInput('');
  };

  const handleInsertMention = (label: string) => {
    setChatInput((prev) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}@${label} `);
  };

  const handleJoinOrLeaveVoice = async () => {
    const rtc = rtcRef.current;
    if (!rtc) return;
    setVoiceNotice(null);
    if (voiceJoined) {
      rtc.leaveVoice();
      setVoiceJoined(false);
      setMuted(false);
      setScreenSharing(false);
      setLocalScreenStream(null);
      return;
    }
    const res = await rtc.joinVoice();
    if (res.ok) {
      setVoiceJoined(true);
      setMuted(Boolean(res.listenOnly));
      if (res.warning) setVoiceNotice(res.warning);
    } else if (res.warning) {
      setVoiceNotice(res.warning);
    }
  };

  const handleToggleMute = () => {
    const rtc = rtcRef.current;
    if (!rtc || !voiceJoined) return;
    const nextMuted = rtc.toggleMute();
    setMuted(nextMuted);
  };

  const handleToggleScreenShare = async () => {
    const rtc = rtcRef.current;
    if (!rtc) return;
    setVoiceNotice(null);
    if (screenSharing) {
      rtc.stopScreenShare();
      setScreenSharing(false);
      setLocalScreenStream(null);
      return;
    }
    const res = await rtc.startScreenShare();
    if (res.ok && res.stream) {
      setVoiceJoined(true);
      setScreenSharing(true);
      setLocalScreenStream(res.stream);
    } else if (res.warning) {
      setVoiceNotice(res.warning);
    }
  };

  const qrMatrix = useMemo(
    () => (inviteInfo?.invite_url ? buildQrMatrix(inviteInfo.invite_url) : null),
    [inviteInfo?.invite_url],
  );

  const onlineUserIds = useMemo(() => new Set(peers.map((p) => p.userId)), [peers]);
  const mentionTargets = useMemo(() => {
    const base = [tr('导师', 'Mentor')];
    for (const p of peers) {
      if (p.clientId !== myClientId && !base.includes(p.name)) {
        base.push(p.name);
      }
    }
    return base.slice(0, 6);
  }, [peers, myClientId, tr]);

  const roleLabel = (role: CollabRole) =>
    role === 'mentor' ? tr('导师', 'Mentor') : role === 'adult' ? tr('成人创客', 'Adult') : tr('队友', 'Teammate');

  return (
    <div
      className="collab-drawer-backdrop"
      onClick={onClose}
      data-testid="collab-room-drawer-backdrop"
    >
      <aside
        className="collab-drawer"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={tr('小队会议与实时协作抽屉', 'Team Room & Live Collaboration Drawer')}
        data-testid="collab-room-drawer"
      >
        <div className="collab-drawer-head">
          <div>
            <div className="xs weak">{tr('2–4 人小队共编 · 实时讨论室', '2–4 Person Team Co-Editing Room')}</div>
            <h2 className="h3" style={{ marginTop: 2 }}>
              {projectTitle}
            </h2>
            <div className="xs muted" style={{ marginTop: 2 }}>
              {tr('房间', 'Room')}: <code className="num">{roomId}</code> ·{' '}
              <span data-testid="collab-drawer-online-count">
                {tr(`${peers.length} 人在线`, `${peers.length} online`)}
              </span>{' '}
              · {syncStatus === 'synced' ? tr('已连接', 'Connected') : tr('重连中…', 'Reconnecting…')}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            {onOpenWhiteboard && (
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={onOpenWhiteboard}
                data-testid="drawer-open-whiteboard-btn"
              >
                {tr('打开白板', 'Whiteboard')}
              </button>
            )}
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={onClose}
              aria-label={tr('关闭小队会议抽屉', 'Close Team Room Drawer')}
              data-testid="collab-drawer-close-btn"
            >
              <IconClose size={18} />
            </button>
          </div>
        </div>

        {/* 1. 真人语音会议与屏幕共享条 */}
        <section className="collab-section collab-voice-bar" data-testid="collab-voice-bar">
          <div className="collab-section-head">
            <strong className="small">
              <IconMic size={14} /> {tr('真人语音连麦 & 屏幕共享', 'Live Voice Call & Screen Share')}
            </strong>
            <span className="xs muted">
              {voiceJoined
                ? selfSpeaking
                  ? tr('正在发言…', 'Speaking…')
                  : muted
                    ? tr('已静音', 'Muted')
                    : tr('连麦中', 'In Voice')
                : tr('WebRTC 点对点直连', 'Peer-to-Peer WebRTC')}
            </span>
          </div>

          <div className="collab-voice-actions">
            <button
              type="button"
              className={`btn btn-sm ${voiceJoined ? 'btn-ink' : 'btn-primary'}`}
              onClick={() => void handleJoinOrLeaveVoice()}
              data-testid="collab-voice-join-btn"
            >
              <IconMic size={14} />
              {voiceJoined ? tr('离开语音', 'Leave Voice') : tr('加入语音讨论', 'Join Voice')}
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={handleToggleMute}
              disabled={!voiceJoined}
              data-testid="collab-voice-mute-btn"
            >
              {muted ? tr('取消静音', 'Unmute') : tr('静音', 'Mute')}
            </button>
            <button
              type="button"
              className={`btn btn-sm ${screenSharing ? 'btn-ink' : 'btn-outline'}`}
              onClick={() => void handleToggleScreenShare()}
              data-testid="collab-screen-share-btn"
            >
              {screenSharing ? tr('停止共享屏幕', 'Stop Sharing') : tr('共享屏幕', 'Share Screen')}
            </button>
          </div>

          {voiceNotice && (
            <div className="collab-notice-box xs" role="status" data-testid="collab-voice-notice">
              {voiceNotice}
            </div>
          )}

          {/* 说话人脉冲指示胶囊 */}
          {peers.some((p) => p.rtc.joined) && (
            <div className="collab-speakers-row" data-testid="collab-speakers-row">
              {peers
                .filter((p) => p.rtc.joined)
                .map((p) => {
                  const speaking = p.clientId === myClientId ? selfSpeaking : p.rtc.speaking;
                  return (
                    <span
                      key={p.clientId}
                      className={`collab-speaker-pill ${speaking ? 'is-speaking' : ''}`}
                    >
                      <span className="collab-speaker-dot" style={{ background: p.color }} />
                      {p.name}
                      {p.rtc.muted ? tr(' · 静音', ' · Muted') : ''}
                      {p.rtc.screenSharing ? tr(' · 共享中', ' · Sharing') : ''}
                    </span>
                  );
                })}
            </div>
          )}

          {/* 本地与远端屏幕共享画面预览 */}
          {localScreenStream && (
            <div className="collab-screen-card" data-testid="local-screen-preview">
              <div className="xs muted">{tr('我的屏幕共享预览', 'My Shared Screen')}</div>
              <video ref={localScreenVideoRef} autoPlay muted playsInline className="collab-screen-video" />
            </div>
          )}
          {remoteStreams.map((entry) => {
            const peer = peers.find((p) => p.clientId === entry.clientId);
            return (
              <RemoteMediaView
                key={entry.clientId}
                entry={entry}
                peerName={peer?.name || tr('队友画面', 'Teammate')}
              />
            );
          })}
        </section>

        {/* 2. 小队成员与 6 位邀请码 */}
        <section className="collab-section" data-testid="collab-team-section">
          <div className="collab-section-head">
            <strong className="small">{tr('小队成员与邀请入房', 'Team Roster & Room Invite')}</strong>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => void handleGenerateInvite()}
              disabled={creatingInvite}
              data-testid="collab-generate-invite-btn"
            >
              {creatingInvite ? tr('生成中…', 'Creating…') : tr('生成 6 位邀请码', 'Create 6-Char Code')}
            </button>
          </div>

          {inviteInfo && (
            <div className="collab-invite-card" data-testid="collab-invite-card">
              <div className="collab-invite-info">
                <div className="xs weak">{tr('小队 6 位短码', '6-Char Team Code')}</div>
                <div className="collab-invite-code num" data-testid="collab-invite-code">
                  {inviteInfo.code}
                </div>
                <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    onClick={() => void handleCopyInviteLink()}
                    data-testid="collab-copy-invite-btn"
                  >
                    {copiedLink ? (
                      <>
                        <IconCheck size={14} /> {tr('已复制链接', 'Copied Link')}
                      </>
                    ) : (
                      tr('复制直达链接', 'Copy Invite Link')
                    )}
                  </button>
                </div>
              </div>
              {qrMatrix && (
                <svg
                  className="collab-invite-qr"
                  viewBox={`0 0 ${qrMatrix.length + 2} ${qrMatrix.length + 2}`}
                  width={84}
                  height={84}
                  aria-label={tr('小队房间二维码', 'Team Room QR Code')}
                  data-testid="collab-invite-qr"
                >
                  <rect width="100%" height="100%" fill="#ffffff" />
                  {qrMatrix.map((row, rIdx) =>
                    row.map((dark, cIdx) =>
                      dark ? (
                        <rect key={`${rIdx}-${cIdx}`} x={cIdx + 1} y={rIdx + 1} width={1} height={1} fill="#18181b" />
                      ) : null,
                    ),
                  )}
                </svg>
              )}
            </div>
          )}

          <form className="collab-join-form" onSubmit={(e) => void handleJoinByCode(e)}>
            <input
              type="text"
              className="field-input"
              maxLength={8}
              value={joinCodeInput}
              onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
              placeholder={tr('输入 6 位房间码加入队友房间…', 'Enter 6-char room code to join…')}
              data-testid="collab-join-code-input"
            />
            <button
              type="submit"
              className="btn btn-ink btn-sm"
              disabled={joiningRoom || !joinCodeInput.trim()}
              data-testid="collab-join-code-submit"
            >
              {joiningRoom ? tr('加入中…', 'Joining…') : tr('加入小队', 'Join')}
            </button>
          </form>

          {roomFeedback && (
            <div className="collab-success-box xs" data-testid="collab-room-feedback">
              {roomFeedback}
            </div>
          )}
          {roomError && (
            <div className="collab-warn-box xs" data-testid="collab-room-error">
              {roomError}
            </div>
          )}

          <div className="collab-roster-list" data-testid="collab-roster-list">
            {(members.length > 0 ? members : peers.map((p) => ({
              userId: p.userId,
              name: p.name,
              role: p.role,
              color: p.color,
              joinedAt: p.joinedAt,
              lastSeenAt: p.joinedAt,
            }))).map((m) => {
              const isOnline = onlineUserIds.has(m.userId);
              return (
                <div key={m.userId} className="collab-roster-item">
                  <span
                    className={`collab-presence-dot ${isOnline ? 'is-online' : ''}`}
                    style={isOnline ? { background: m.color } : undefined}
                  />
                  <span className="small">{m.name}</span>
                  <span className="chip xs">{roleLabel(m.role)}</span>
                  <span className="xs muted" style={{ marginLeft: 'auto' }}>
                    {isOnline ? tr('在线', 'Online') : tr('离线', 'Offline')}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        {/* 3. 房间实时文字讨论流（支持 @导师 / @队友） */}
        <section className="collab-section collab-chat-section" data-testid="collab-chat-section">
          <div className="collab-section-head">
            <strong className="small">{tr('房间实时讨论（支持 @导师 / @队友）', 'Live Room Chat (@Mentor / @Teammate)')}</strong>
          </div>

          <div className="collab-chat-messages" data-testid="collab-chat-messages">
            {messages.length === 0 ? (
              <div className="xs muted" style={{ padding: '12px 4px' }}>
                {tr(
                  '还没有消息，点击下方 @导师 或直接发送讨论内容吧。',
                  'No messages yet. Mention @Mentor or say hello to your teammates!',
                )}
              </div>
            ) : (
              messages.map((m) => (
                <div key={m.id} className="collab-chat-bubble" data-testid="collab-chat-item">
                  <div className="collab-chat-meta">
                    <span className="collab-avatar-dot" style={{ background: m.color }} />
                    <strong className="xs">{m.name}</strong>
                    <span className="xs weak">{roleLabel(m.role)}</span>
                    <span className="xs weak num" style={{ marginLeft: 'auto' }}>
                      {m.createdAt.slice(11, 16)}
                    </span>
                  </div>
                  <div className="small collab-chat-text">{m.text}</div>
                </div>
              ))
            )}
            <div ref={chatEndRef} />
          </div>

          <div className="collab-mention-chips">
            {mentionTargets.map((target) => (
              <button
                key={target}
                type="button"
                className="btn btn-outline btn-sm collab-mention-chip"
                onClick={() => handleInsertMention(target)}
                data-testid={`collab-mention-${target}`}
              >
                @{target}
              </button>
            ))}
          </div>

          <form className="collab-chat-form" onSubmit={handleSendChat}>
            <input
              type="text"
              className="field-input"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder={tr('输入讨论内容，支持 @导师 或 @队友…', 'Write a message, type @Mentor or @teammate…')}
              data-testid="collab-chat-input"
            />
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              disabled={!chatInput.trim()}
              data-testid="collab-chat-send-btn"
            >
              <IconSend size={14} />
              {tr('发送', 'Send')}
            </button>
          </form>
        </section>
      </aside>
    </div>
  );
};
