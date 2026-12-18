import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CaptureUpdateAction,
  Excalidraw,
  convertToExcalidrawElements,
  exportToBlob,
} from '@excalidraw/excalidraw';
import '@excalidraw/excalidraw/index.css';

// Chrome 130+ enforces Permissions-Policy disallowing deprecated `unload` listeners.
// Excalidraw 0.18 still registers `window.addEventListener('unload', ...)` internally;
// remap `'unload'` -> `'pagehide'` so cleanup still runs with zero console violations.
if (typeof window !== 'undefined' && !(window as unknown as { __arkheUnloadPatched?: boolean }).__arkheUnloadPatched) {
  (window as unknown as { __arkheUnloadPatched?: boolean }).__arkheUnloadPatched = true;
  const origAdd = window.addEventListener.bind(window);
  const origRemove = window.removeEventListener.bind(window);
  window.addEventListener = ((
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | AddEventListenerOptions,
  ) => {
    if (!listener) return;
    origAdd(type === 'unload' ? 'pagehide' : type, listener, options);
  }) as typeof window.addEventListener;
  window.removeEventListener = ((
    type: string,
    listener: EventListenerOrEventListenerObject | null,
    options?: boolean | EventListenerOptions,
  ) => {
    if (!listener) return;
    origRemove(type === 'unload' ? 'pagehide' : type, listener, options);
  }) as typeof window.removeEventListener;
}
import { useI18n } from '@/i18n';
import {
  CollabRoomClient,
  type CollabPeer,
  type CollabRole,
  type CollabSyncStatus,
  type MentorViewportState,
} from '@/services/collabClient';
import { IconClose, IconSpark, IconTool } from '@/components/Icons';

export interface WhiteboardSketchPayload {
  base64: string;
  dataUrl: string;
  fileName: string;
  roomId: string;
}

export interface CollabWhiteboardPanelProps {
  roomId: string;
  projectTitle: string;
  userId: string;
  userName: string;
  userRole: CollabRole;
  onClose: () => void;
  onOnlineCountChange?: (count: number) => void;
  onSendSketchToBuildBench?: (payload: WhiteboardSketchPayload) => void;
}

type TemplateKind = 'six-stations' | 'business-canvas' | 'wireframe';

function buildTemplateSkeletons(kind: TemplateKind, isEn: boolean): Array<Record<string, unknown>> {
  if (kind === 'six-stations') {
    const stations = isEn
      ? [
          { title: '01 Find Problem', note: 'Who hurts today?\nWhat is the scene?', bg: '#fff4ed', stroke: '#c84b15' },
          { title: '02 Interview Users', note: 'Real quote U1:\n"..."', bg: '#eaf5f6', stroke: '#0f5c66' },
          { title: '03 Prototype', note: 'Smallest testable\nfirst version', bg: '#edf7f2', stroke: '#1b7f56' },
          { title: '04 Real Validation', note: 'Who actually used it?\nWhat broke?', bg: '#fef6e7', stroke: '#d98c16' },
          { title: '05 Cost & Price', note: 'Unit cost vs price\nStop-loss line', bg: '#f3e8ff', stroke: '#7e22ce' },
          { title: '06 Launch Story', note: 'Evidence + next step\nPortfolio pitch', bg: '#e0f2fe', stroke: '#0369a1' },
        ]
      : [
          { title: '① 发现真问题', note: '谁在哪一幕最难受？\n写出具体场景', bg: '#fff4ed', stroke: '#c84b15' },
          { title: '② 理解真用户', note: 'U1 真人原话：\n“……”', bg: '#eaf5f6', stroke: '#0f5c66' },
          { title: '③ 动手造原型', note: '最小可试用方案\n先跑通核心动作', bg: '#edf7f2', stroke: '#1b7f56' },
          { title: '④ 真人去验证', note: '谁真的用了？\n哪里被拒绝了？', bg: '#fef6e7', stroke: '#d98c16' },
          { title: '⑤ 算清成本账', note: '成本 / 定价 / 止损线\n不靠猜', bg: '#f3e8ff', stroke: '#7e22ce' },
          { title: '⑥ 作品集发布', note: '实证亮点 + 迭代收获\n一页讲清', bg: '#e0f2fe', stroke: '#0369a1' },
        ];

    const out: Array<Record<string, unknown>> = [];
    stations.forEach((st, idx) => {
      const col = idx % 3;
      const row = Math.floor(idx / 3);
      const x = 40 + col * 280;
      const y = 40 + row * 220;
      out.push({
        type: 'rectangle',
        x,
        y,
        width: 252,
        height: 44,
        backgroundColor: st.bg,
        strokeColor: st.stroke,
        fillStyle: 'solid',
        roundness: { type: 3 },
        label: { text: st.title, fontSize: 16 },
      });
      out.push({
        type: 'rectangle',
        x,
        y: y + 52,
        width: 252,
        height: 136,
        backgroundColor: '#fffdf7',
        strokeColor: st.stroke,
        fillStyle: 'solid',
        roundness: { type: 3 },
        label: { text: st.note, fontSize: 14 },
      });
    });
    return out;
  }

  if (kind === 'business-canvas') {
    const blocks = isEn
      ? [
          { title: 'Key Partners', x: 40, y: 40, w: 180, h: 260, bg: '#faf8f5' },
          { title: 'Key Activities', x: 228, y: 40, w: 180, h: 126, bg: '#eaf5f6' },
          { title: 'Key Resources', x: 228, y: 174, w: 180, h: 126, bg: '#eaf5f6' },
          { title: 'Value Proposition', x: 416, y: 40, w: 200, h: 260, bg: '#fff4ed' },
          { title: 'User Relations', x: 624, y: 40, w: 180, h: 126, bg: '#edf7f2' },
          { title: 'Channels', x: 624, y: 174, w: 180, h: 126, bg: '#edf7f2' },
          { title: 'Target Users', x: 812, y: 40, w: 180, h: 260, bg: '#fef6e7' },
          { title: 'Cost Structure', x: 40, y: 312, w: 468, h: 120, bg: '#f3efe8' },
          { title: 'Revenue Streams', x: 516, y: 312, w: 476, h: 120, bg: '#edf7f2' },
        ]
      : [
          { title: '关键合作方', x: 40, y: 40, w: 180, h: 260, bg: '#faf8f5' },
          { title: '关键行动', x: 228, y: 40, w: 180, h: 126, bg: '#eaf5f6' },
          { title: '核心资源', x: 228, y: 174, w: 180, h: 126, bg: '#eaf5f6' },
          { title: '核心价值主张', x: 416, y: 40, w: 200, h: 260, bg: '#fff4ed' },
          { title: '用户关系', x: 624, y: 40, w: 180, h: 126, bg: '#edf7f2' },
          { title: '触达渠道', x: 624, y: 174, w: 180, h: 126, bg: '#edf7f2' },
          { title: '目标用户群', x: 812, y: 40, w: 180, h: 260, bg: '#fef6e7' },
          { title: '成本结构（固定 + 变动）', x: 40, y: 312, w: 468, h: 120, bg: '#f3efe8' },
          { title: '收入来源（定价 × 复购）', x: 516, y: 312, w: 476, h: 120, bg: '#edf7f2' },
        ];
    return blocks.map((b) => ({
      type: 'rectangle',
      x: b.x,
      y: b.y,
      width: b.w,
      height: b.h,
      backgroundColor: b.bg,
      strokeColor: '#52525b',
      fillStyle: 'solid',
      roundness: { type: 3 },
      label: { text: b.title, fontSize: 15 },
    }));
  }

  // Prototype Wireframe
  return [
    {
      type: 'rectangle',
      x: 80,
      y: 40,
      width: 420,
      height: 540,
      backgroundColor: '#ffffff',
      strokeColor: '#18181b',
      fillStyle: 'solid',
      roundness: { type: 3 },
    },
    {
      type: 'rectangle',
      x: 96,
      y: 56,
      width: 388,
      height: 56,
      backgroundColor: '#f3efe8',
      strokeColor: '#52525b',
      fillStyle: 'solid',
      label: { text: isEn ? 'Top Header / App Name' : '顶部标题栏 / 应用名称', fontSize: 15 },
    },
    {
      type: 'rectangle',
      x: 96,
      y: 128,
      width: 276,
      height: 48,
      backgroundColor: '#faf8f5',
      strokeColor: '#71717a',
      fillStyle: 'solid',
      label: { text: isEn ? 'Input Field...' : '输入框（填写信息…）', fontSize: 14 },
    },
    {
      type: 'rectangle',
      x: 382,
      y: 128,
      width: 102,
      height: 48,
      backgroundColor: '#fff4ed',
      strokeColor: '#c84b15',
      fillStyle: 'solid',
      label: { text: isEn ? 'Submit' : '主按钮', fontSize: 14 },
    },
    {
      type: 'rectangle',
      x: 96,
      y: 196,
      width: 388,
      height: 150,
      backgroundColor: '#eaf5f6',
      strokeColor: '#0f5c66',
      fillStyle: 'solid',
      label: { text: isEn ? 'Card List / Interactive Output Area' : '核心结果列表 / 卡片展示区', fontSize: 15 },
    },
    {
      type: 'rectangle',
      x: 96,
      y: 364,
      width: 388,
      height: 192,
      backgroundColor: '#edf7f2',
      strokeColor: '#1b7f56',
      fillStyle: 'solid',
      label: { text: isEn ? 'User Feedback / Status Strip' : '状态反馈与操作说明区', fontSize: 14 },
    },
  ];
}

export const CollabWhiteboardPanel: React.FC<CollabWhiteboardPanelProps> = ({
  roomId,
  projectTitle,
  userId,
  userName,
  userRole,
  onClose,
  onOnlineCountChange,
  onSendSketchToBuildBench,
}) => {
  const { tr, isEn } = useI18n();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const excalidrawApiRef = useRef<any>(null);
  const clientRef = useRef<CollabRoomClient | null>(null);
  const applyingRemoteRef = useRef(false);
  const lastViewportBroadcastAtRef = useRef(0);

  const [syncStatus, setSyncStatus] = useState<CollabSyncStatus>('connecting');
  const [peers, setPeers] = useState<CollabPeer[]>([]);
  const [myClientId, setMyClientId] = useState('');
  const [mentorGuiding, setMentorGuiding] = useState(false);
  const [followMentor, setFollowMentor] = useState(true);
  const [activeMentorBanner, setActiveMentorBanner] = useState<MentorViewportState | null>(null);
  const [exportingSketch, setExportingSketch] = useState(false);
  const [boardNotice, setBoardNotice] = useState<string | null>(null);

  const isMentor = userRole === 'mentor';
  const followMentorRef = useRef(followMentor);
  followMentorRef.current = followMentor;
  const mentorGuidingRef = useRef(mentorGuiding);
  mentorGuidingRef.current = mentorGuiding;

  const pushCollaboratorsToScene = useCallback(
    (peerList: CollabPeer[], selfClientId: string) => {
      const api = excalidrawApiRef.current;
      if (!api) return;
      const collaborators = new Map();
      for (const peer of peerList) {
        if (peer.clientId === selfClientId) continue;
        collaborators.set(peer.clientId, {
          id: peer.userId,
          socketId: peer.clientId,
          username: peer.role === 'mentor' ? `${peer.name} (${isEn ? 'Mentor' : '导师'})` : peer.name,
          color: { background: peer.color, stroke: peer.color },
          pointer: peer.cursor
            ? {
                x: peer.cursor.x,
                y: peer.cursor.y,
                tool: peer.role === 'mentor' ? 'laser' : 'pointer',
                renderCursor: true,
              }
            : undefined,
          button: peer.cursor?.button ?? 'up',
        });
      }
      api.updateScene({ collaborators });
    },
    [isEn],
  );

  useEffect(() => {
    const client = new CollabRoomClient(
      roomId,
      { userId, name: userName, role: userRole },
      {
        onStatusChange: (st) => setSyncStatus(st),
        onWelcome: ({ clientId }) => {
          setMyClientId(clientId);
        },
        onPeersChange: (nextPeers) => {
          setPeers(nextPeers);
          onOnlineCountChange?.(nextPeers.length);
          pushCollaboratorsToScene(nextPeers, client.clientId);
        },
        onElementsRemoteUpdate: (remoteElements) => {
          const api = excalidrawApiRef.current;
          if (!api) return;
          applyingRemoteRef.current = true;
          try {
            api.updateScene({
              elements: remoteElements,
              captureUpdate: CaptureUpdateAction.NEVER,
            });
          } finally {
            setTimeout(() => {
              applyingRemoteRef.current = false;
            }, 30);
          }
        },
        onMentorViewport: (vp) => {
          setActiveMentorBanner(vp.active ? vp : null);
          if (!vp.active) return;
          if (vp.mentorClientId === client.clientId) return;
          if (!followMentorRef.current) return;
          const api = excalidrawApiRef.current;
          if (!api) return;
          api.updateScene({
            appState: {
              scrollX: vp.scrollX,
              scrollY: vp.scrollY,
              zoom: { value: vp.zoom },
            },
          });
        },
      },
    );

    clientRef.current = client;
    client.connect();

    return () => {
      client.disconnect();
      clientRef.current = null;
    };
  }, [roomId, userId, userName, userRole, onOnlineCountChange, pushCollaboratorsToScene]);

  const handleSceneChange = useCallback(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (elements: readonly any[], appState: any) => {
      if (!applyingRemoteRef.current && clientRef.current) {
        clientRef.current.syncLocalElements(elements as ReadonlyArray<Record<string, unknown>>);
      }

      if (isMentor && mentorGuidingRef.current && clientRef.current && appState) {
        const now = Date.now();
        if (now - lastViewportBroadcastAtRef.current >= 160) {
          lastViewportBroadcastAtRef.current = now;
          clientRef.current.sendMentorViewport({
            active: true,
            scrollX: Number(appState.scrollX) || 0,
            scrollY: Number(appState.scrollY) || 0,
            zoom: Number(appState.zoom?.value ?? 1) || 1,
            note: tr('导师正在带看白板关键区域', 'Mentor is guiding the board view'),
          });
        }
      }
    },
    [isMentor, tr],
  );

  const handlePointerUpdate = useCallback(
    (payload: { pointer: { x: number; y: number }; button: 'up' | 'down' }) => {
      clientRef.current?.sendCursor({
        x: payload.pointer.x,
        y: payload.pointer.y,
        button: payload.button,
      });
    },
    [],
  );

  const handleToggleMentorGuide = () => {
    const next = !mentorGuiding;
    setMentorGuiding(next);
    const api = excalidrawApiRef.current;
    const appState = api?.getAppState?.();
    if (next && api) {
      // Mentor red-pen annotation accent
      api.updateScene({
        appState: {
          currentItemStrokeColor: '#dc2626',
        },
      });
    }
    clientRef.current?.sendMentorViewport({
      active: next,
      scrollX: Number(appState?.scrollX) || 0,
      scrollY: Number(appState?.scrollY) || 0,
      zoom: Number(appState?.zoom?.value ?? 1) || 1,
      note: next ? tr('导师开启了带看视角与红笔批注', 'Mentor enabled Guide View & red-pen annotation') : '',
    });
  };

  const handleInsertTemplate = (kind: TemplateKind) => {
    const api = excalidrawApiRef.current;
    if (!api) return;
    const existing = (api.getSceneElements?.() || []) as Array<Record<string, unknown>>;
    const skeletons = buildTemplateSkeletons(kind, isEn);
    // Offset slightly if canvas already has content so we never overwrite teammate drawings
    const offsetX = existing.length > 0 ? 60 : 0;
    const offsetY = existing.length > 0 ? 60 : 0;
    const shifted = skeletons.map((s) => ({
      ...s,
      x: Number(s.x || 0) + offsetX,
      y: Number(s.y || 0) + offsetY,
    }));
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const created = convertToExcalidrawElements(shifted as any);
    const merged = [...existing, ...created];
    api.updateScene({ elements: merged });
    api.scrollToContent?.(created, { fitToContent: true });
    clientRef.current?.syncLocalElements(merged as ReadonlyArray<Record<string, unknown>>);
    const labelMap: Record<TemplateKind, string> = {
      'six-stations': tr('已插入「六站便签墙」模板', 'Inserted 6-Station Sticky Wall template'),
      'business-canvas': tr('已插入「商业模式九宫格」模板', 'Inserted Business Canvas Grid template'),
      wireframe: tr('已插入「原型线框草图框」模板', 'Inserted Prototype Wireframe template'),
    };
    setBoardNotice(labelMap[kind]);
  };

  const handleExportSketchToBuildBench = async () => {
    if (!onSendSketchToBuildBench) return;
    const api = excalidrawApiRef.current;
    setExportingSketch(true);
    setBoardNotice(null);
    try {
      const elements = (api?.getSceneElements?.() || []) as Array<Record<string, unknown>>;
      const appState = api?.getAppState?.() || {};
      const files = api?.getFiles?.() || {};
      let dataUrl = '';

      if (elements.length > 0) {
        const blob = await exportToBlob({
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          elements: elements as any,
          appState: { ...appState, exportBackground: true, viewBackgroundColor: '#faf8f5' },
          files,
          mimeType: 'image/png',
        });
        dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = reject;
          reader.readAsDataURL(blob);
        });
      } else {
        // Fallback minimal PNG canvas when board is empty
        const c = document.createElement('canvas');
        c.width = 640;
        c.height = 360;
        const ctx = c.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#faf8f5';
          ctx.fillRect(0, 0, c.width, c.height);
          ctx.strokeStyle = '#18181b';
          ctx.strokeRect(24, 24, 592, 312);
          ctx.fillStyle = '#18181b';
          ctx.font = '18px sans-serif';
          ctx.fillText(projectTitle, 44, 68);
        }
        dataUrl = c.toDataURL('image/png');
      }

      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      onSendSketchToBuildBench({
        base64,
        dataUrl,
        fileName: `whiteboard-${roomId}.png`,
        roomId,
      });
    } catch {
      setBoardNotice(
        tr('导出白板 PNG 失败，请先在画布上绘制图形后重试。', 'Failed to export whiteboard PNG. Draw something and try again.'),
      );
    } finally {
      setExportingSketch(false);
    }
  };

  const syncLabel = useMemo(() => {
    if (syncStatus === 'synced') return tr('已同步', 'Synced');
    if (syncStatus === 'reconnecting') return tr('重连中…', 'Reconnecting…');
    if (syncStatus === 'connecting') return tr('连接中…', 'Connecting…');
    return tr('离线', 'Offline');
  }, [syncStatus, tr]);

  return (
    <div
      className="collab-whiteboard-overlay"
      role="dialog"
      aria-label={tr('多人实时协同白板', 'Live Collaborative Whiteboard')}
      data-testid="collab-whiteboard-panel"
    >
      <div className="collab-wb-toolbar" data-testid="collab-wb-toolbar">
        <div className="collab-wb-toolbar-left">
          <strong className="collab-wb-title">
            {tr('多人协同白板', 'Live Whiteboard')} · {projectTitle}
          </strong>
          <span
            className={`collab-sync-pill is-${syncStatus}`}
            data-testid="collab-wb-sync-status"
          >
            <span className="collab-status-dot" />
            {syncLabel}
          </span>
          <div className="collab-avatar-strip" data-testid="collab-wb-avatars">
            {peers.map((p) => (
              <span
                key={p.clientId}
                className="collab-avatar-pill"
                style={{ borderColor: p.color, color: p.color }}
                title={`${p.name} (${p.role})`}
              >
                <span className="collab-avatar-dot" style={{ background: p.color }} />
                {p.name}
                {p.clientId === myClientId ? tr('（我）', ' (You)') : ''}
              </span>
            ))}
          </div>
        </div>

        <div className="collab-wb-toolbar-actions">
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => handleInsertTemplate('six-stations')}
            data-testid="wb-tpl-six-stations"
          >
            {tr('六站便签墙', '6-Station Sticky Wall')}
          </button>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => handleInsertTemplate('business-canvas')}
            data-testid="wb-tpl-business-canvas"
          >
            {tr('商业模式九宫格', 'Business Canvas Grid')}
          </button>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => handleInsertTemplate('wireframe')}
            data-testid="wb-tpl-wireframe"
          >
            {tr('原型线框草图框', 'Prototype Wireframe')}
          </button>

          {isMentor ? (
            <button
              type="button"
              className={`btn btn-sm ${mentorGuiding ? 'btn-primary' : 'btn-outline'}`}
              onClick={handleToggleMentorGuide}
              data-testid="wb-mentor-guide-btn"
            >
              <IconSpark size={14} />
              {mentorGuiding
                ? tr('停止带看视角', 'Stop Guide View')
                : tr('带大家看我这里', 'Follow My View')}
            </button>
          ) : (
            <button
              type="button"
              className={`btn btn-sm ${followMentor ? 'btn-ink' : 'btn-outline'}`}
              onClick={() => setFollowMentor((v) => !v)}
              data-testid="wb-follow-mentor-toggle"
            >
              {followMentor
                ? tr('跟随老师视角：开', 'Follow Mentor: On')
                : tr('跟随老师视角：关', 'Follow Mentor: Off')}
            </button>
          )}

          {onSendSketchToBuildBench && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => void handleExportSketchToBuildBench()}
              disabled={exportingSketch}
              data-testid="wb-send-to-buildbench-btn"
            >
              <IconTool size={14} />
              {exportingSketch
                ? tr('导出草图中…', 'Exporting…')
                : tr('把白板草图送进造物台', 'Send Sketch to Build Bench')}
            </button>
          )}

          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onClose}
            aria-label={tr('关闭白板', 'Close Whiteboard')}
            data-testid="wb-close-btn"
          >
            <IconClose size={18} />
          </button>
        </div>
      </div>

      {(boardNotice || activeMentorBanner) && (
        <div className="collab-wb-subbanner" data-testid="collab-wb-notice">
          {activeMentorBanner && (
            <span className="collab-mentor-guide-pill">
              {tr(
                `导师 ${activeMentorBanner.mentorName} 正在带看白板视角`,
                `Mentor ${activeMentorBanner.mentorName} is guiding the board view`,
              )}
            </span>
          )}
          {boardNotice && <span>{boardNotice}</span>}
        </div>
      )}

      <div className="collab-wb-canvas-host" data-testid="excalidraw-canvas-host">
        <Excalidraw
          excalidrawAPI={(api) => {
            excalidrawApiRef.current = api;
            const initial = clientRef.current?.readElementsFromDoc() || [];
            if (initial.length > 0) {
              applyingRemoteRef.current = true;
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              api.updateScene({ elements: initial as any, captureUpdate: CaptureUpdateAction.NEVER });
              setTimeout(() => {
                applyingRemoteRef.current = false;
              }, 30);
            }
          }}
          langCode={isEn ? 'en' : 'zh-CN'}
          theme="light"
          isCollaborating
          onChange={handleSceneChange}
          onPointerUpdate={handlePointerUpdate}
          initialData={{
            appState: {
              viewBackgroundColor: '#faf8f5',
              currentItemStrokeColor: isMentor ? '#dc2626' : '#18181b',
            },
          }}
          UIOptions={{
            canvasActions: {
              loadScene: false,
              saveToActiveFile: false,
              export: { saveFileToDisk: true },
              toggleTheme: false,
            },
          }}
        />
      </div>
    </div>
  );
};
