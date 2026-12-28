import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { io, type Socket } from 'socket.io-client';
import {
  getMyCompleteness,
  isProfileIncompleteError,
  type ProfileCompleteness,
} from '../../api/photographer.api';
import {
  ProfileProgressBanner,
  ProfileSetupModal,
  stepHref,
} from '../../components/profile/ProfileSetupGuide';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/AppToastContext';
import {
  getConversations,
  getOrCreateConversation,
  getMessages,
  sendMessage as sendMessageRest,
  markConversationRead as markReadRest,
  uploadChatImage,
  type ConversationData,
  type MessageData,
  type ChatUserRef,
} from '../../api/chat.api';

// ── Types & helpers ────────────────────────────────────────────────────────

type Status = 'sending' | 'sent' | 'delivered' | 'read' | 'failed';

interface ChatMsg {
  id: string;
  clientMessageId: string;
  conversationId: string;
  senderId: string;
  sender?: ChatUserRef;
  content: string;
  type: 'text' | 'image';
  imageUrl?: string;
  createdAt: string;
  seq?: number;
  readBy: string[];
  deliveredTo: string[];
  pending: boolean;
  status: Status;
  /** Optimistic photo: local preview + the file, kept for retry */
  localUrl?: string;
  file?: File;
}

const PAGE = 50;
const READ_BLUE = '#53BDEB';

const idOf = (v: unknown): string =>
  v && typeof v === 'object' ? String((v as { _id?: string; id?: string })._id ?? (v as { id?: string }).id ?? '') : String(v ?? '');

const idList = (raw: unknown): string[] => (Array.isArray(raw) ? raw.map(idOf).filter(Boolean) : []);

const receiptStatus = (senderId: string, readBy: string[], deliveredTo: string[]): Status => {
  if (readBy.some((r) => r !== senderId)) return 'read';
  if (deliveredTo.some((r) => r !== senderId)) return 'delivered';
  return 'sent';
};

const fromServer = (m: MessageData | Record<string, any>): ChatMsg => {
  const senderId = idOf((m as any).sender);
  const readBy = idList((m as any).readBy);
  const deliveredTo = idList((m as any).deliveredTo);
  return {
    id: String((m as any)._id),
    clientMessageId: String((m as any).clientMessageId || (m as any)._id),
    conversationId: idOf((m as any).conversation),
    senderId,
    sender: typeof (m as any).sender === 'object' ? (m as any).sender : undefined,
    content: (m as any).content || '',
    type: (m as any).messageType === 'image' ? 'image' : 'text',
    imageUrl: (m as any).attachment?.url,
    createdAt: (m as any).createdAt || new Date().toISOString(),
    seq: typeof (m as any).seq === 'number' ? (m as any).seq : undefined,
    readBy,
    deliveredTo,
    pending: false,
    status: receiptStatus(senderId, readBy, deliveredTo),
  };
};

const STATUS_RANK: Record<Status, number> = { failed: -1, sending: 0, sent: 1, delivered: 2, read: 3 };

/** Stored messages by server time (ties: seq, id); pending ones after them, in send order. */
const compareMsgs = (a: ChatMsg, b: ChatMsg) => {
  if (a.pending !== b.pending) return a.pending ? 1 : -1;
  const t = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  if (t !== 0) return t;
  if (a.seq != null && b.seq != null && a.seq !== b.seq) return a.seq - b.seq;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
};

/** Insert or replace by id/clientMessageId; never downgrade a receipt already seen. */
const mergeMsgs = (list: ChatMsg[], incoming: ChatMsg[]): ChatMsg[] => {
  const next = [...list];
  for (const msg of incoming) {
    const i = next.findIndex((m) => m.id === msg.id || m.clientMessageId === msg.clientMessageId);
    if (i === -1) {
      next.push(msg);
      continue;
    }
    const old = next[i];
    const keep = !old.pending && STATUS_RANK[old.status] > STATUS_RANK[msg.status];
    next[i] = {
      ...msg,
      seq: msg.seq ?? old.seq,
      status: keep ? old.status : msg.status,
      readBy: keep ? old.readBy : msg.readBy,
      deliveredTo: keep ? old.deliveredTo : msg.deliveredTo,
      // keep showing the local preview until the CDN copy is cached by the browser
      localUrl: old.localUrl,
    };
  }
  return next.sort(compareMsgs);
};

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

const dayLabel = (d: Date) => {
  const now = new Date();
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (sameDay(d, now)) return 'Today';
  if (sameDay(d, y)) return 'Yesterday';
  if (now.getTime() - d.getTime() < 6 * 86400000) return d.toLocaleDateString([], { weekday: 'long' });
  return d.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
};

const timeLabel = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

const listTime = (iso?: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (sameDay(d, new Date())) return timeLabel(iso);
  return dayLabel(d);
};

const newClientId = (prefix: string) =>
  `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

// ── Small presentational pieces ────────────────────────────────────────────

const Avatar: React.FC<{ user?: ChatUserRef | null; size?: number; online?: boolean }> = ({ user, size = 44, online }) => {
  const initial = (user?.fullName || '?').trim().charAt(0).toUpperCase();
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      {user?.avatar ? (
        <img src={user.avatar} alt={user.fullName} className="w-full h-full rounded-full object-cover border border-border-subtle" />
      ) : (
        <div className="w-full h-full rounded-full bg-accent-violet/20 text-accent-violet-mid flex items-center justify-center font-semibold border border-border-subtle"
             style={{ fontSize: size * 0.4 }}>
          {initial}
        </div>
      )}
      {online && (
        <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-success border-2 border-bg-surface" />
      )}
    </div>
  );
};

const Ticks: React.FC<{ status: Status; light?: boolean }> = ({ status, light }) => {
  const dim = light ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.7)';
  if (status === 'sending')
    return (
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke={dim} strokeWidth="2.2" aria-label="Sending">
        <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" strokeLinecap="round" />
      </svg>
    );
  if (status === 'failed')
    return (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#FCA5A5" strokeWidth="2.2" aria-label="Failed">
        <circle cx="12" cy="12" r="9" /><path d="M12 8v5M12 16.5v.5" strokeLinecap="round" />
      </svg>
    );
  if (status === 'sent')
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke={dim} strokeWidth="2.4" aria-label="Sent">
        <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  const color = status === 'read' ? READ_BLUE : dim;
  return (
    <svg width="18" height="15" viewBox="0 0 28 24" fill="none" stroke={color} strokeWidth="2.4"
         aria-label={status === 'read' ? 'Read' : 'Delivered'}>
      <path d="M2 12.5l4.5 4.5L16 7.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M11 16l1 1L21.5 7.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
};

const TypingDots: React.FC = () => (
  <div className="flex items-center gap-1 px-4 py-3 rounded-2xl rounded-bl-md bg-bg-surface-2 w-fit">
    {[0, 1, 2].map((i) => (
      <span key={i} className="w-1.5 h-1.5 rounded-full bg-text-secondary animate-bounce"
            style={{ animationDelay: `${i * 0.15}s`, animationDuration: '0.9s' }} />
    ))}
  </div>
);

// ── Page ───────────────────────────────────────────────────────────────────

export const ChatPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const targetRecipientId = searchParams.get('recipientId');
  const targetBookingId = searchParams.get('bookingId');

  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const myId = String((user as any)?.id || (user as any)?._id || '');

  const [conversations, setConversations] = useState<ConversationData[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [loadingConvs, setLoadingConvs] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [textInput, setTextInput] = useState('');
  const [connected, setConnected] = useState(false);
  const [presence, setPresence] = useState<Record<string, { online: boolean; lastSeen?: string }>>({});
  const [typingIn, setTypingIn] = useState<Record<string, boolean>>({});
  const [lightbox, setLightbox] = useState<string | null>(null);

  const socketRef = useRef<Socket | null>(null);
  const activeIdRef = useRef<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const stickToBottom = useRef(true);
  const loadedConvRef = useRef<string | null>(null);
  const typingTimers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const myTyping = useRef<{ on: boolean; timer?: ReturnType<typeof setTimeout> }>({ on: false });
  activeIdRef.current = activeId;

  // ── Photographer profile gate ───────────────────────────────────────────
  const [completeness, setCompleteness] = useState<ProfileCompleteness | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const actingAsPhotographer = ((user as any)?.activeMode || (user as any)?.role) === 'photographer';
  const isGated = !!completeness && !completeness.isComplete;

  useEffect(() => {
    if (!actingAsPhotographer) return;
    getMyCompleteness().then(setCompleteness).catch(() => setCompleteness(null));
  }, [actingAsPhotographer]);

  const activeConv = useMemo(() => conversations.find((c) => c._id === activeId) || null, [conversations, activeId]);

  const otherOf = useCallback(
    (conv: ConversationData | null): ChatUserRef | null =>
      conv ? conv.participants.find((p) => p._id !== myId) || conv.participants[0] || null : null,
    [myId]
  );

  const partner = otherOf(activeConv);

  const sortConvs = (list: ConversationData[]) =>
    [...list].sort(
      (a, b) =>
        new Date(b.lastMessageAt || b.updatedAt || 0).getTime() - new Date(a.lastMessageAt || a.updatedAt || 0).getTime()
    );

  const patchConv = useCallback((convId: string, fn: (c: ConversationData) => ConversationData) => {
    setConversations((prev) => sortConvs(prev.map((c) => (c._id === convId ? fn(c) : c))));
  }, []);

  const emitAck = useCallback(<T = any,>(event: string, payload: object, timeout = 15000): Promise<T | null> => {
    const s = socketRef.current;
    if (!s || !s.connected) return Promise.resolve(null);
    return new Promise((resolve) => {
      s.timeout(timeout).emit(event, payload, (err: unknown, res: T) => resolve(err ? null : res));
    });
  }, []);

  const markRead = useCallback(
    (convId: string) => {
      const s = socketRef.current;
      if (s?.connected) s.emit('conversation:read', { conversationId: convId });
      else markReadRest(convId).catch(() => {});
      patchConv(convId, (c) => ({ ...c, unreadCounts: { ...(c.unreadCounts || {}), [myId]: 0 } }));
    },
    [myId, patchConv]
  );

  // ── Load conversations ──────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoadingConvs(true);
      try {
        let list = await getConversations();
        let first: string | null = list[0]?._id ?? null;
        if (targetRecipientId) {
          const direct = await getOrCreateConversation(targetRecipientId, targetBookingId || undefined);
          if (!list.some((c) => c._id === direct._id)) list = [direct, ...list];
          first = direct._id;
        }
        if (cancelled) return;
        setConversations(sortConvs(list));
        setActiveId(first);
      } catch (err: any) {
        showToast(err.response?.data?.message || 'Failed to load conversations', 'error');
      } finally {
        if (!cancelled) setLoadingConvs(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [targetRecipientId, targetBookingId]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Socket connection (one per page) ────────────────────────────────────
  useEffect(() => {
    const token = localStorage.getItem('pm_access_token');
    const url = (import.meta.env.VITE_SOCKET_URL as string) || 'http://localhost:5000';
    const s = io(url, { auth: { token }, transports: ['websocket'], reconnection: true });
    socketRef.current = s;

    s.on('connect', () => setConnected(true));
    s.on('disconnect', () => setConnected(false));

    s.on('message_received', (raw: any) => {
      const msg = fromServer(raw);
      if (msg.conversationId === activeIdRef.current) {
        setMessages((prev) => mergeMsgs(prev, [msg]));
        if (msg.senderId !== myId) {
          setTypingIn((t) => ({ ...t, [msg.conversationId]: false }));
          if (document.visibilityState === 'visible') s.emit('conversation:read', { conversationId: msg.conversationId });
        }
      }
    });

    s.on('inbox:update', (e: any) => {
      const convId = String(e.conversationId || e.channelId || '');
      if (!e.isConversation && !e.conversationId) return;
      setConversations((prev) => {
        const exists = prev.some((c) => c._id === convId);
        if (!exists) {
          getConversations().then((list) => setConversations(sortConvs(list))).catch(() => {});
          return prev;
        }
        return sortConvs(
          prev.map((c) => {
            if (c._id !== convId) return c;
            const isOpen = convId === activeIdRef.current && document.visibilityState === 'visible';
            const mine = (c.unreadCounts || {})[myId] || 0;
            return {
              ...c,
              lastMessage: e.lastMessage ?? c.lastMessage,
              lastMessageAt: e.lastMessage?.createdAt ?? c.lastMessageAt,
              unreadCounts: { ...(c.unreadCounts || {}), [myId]: isOpen ? 0 : mine + (Number(e.unreadDelta) || 0) },
            };
          })
        );
      });
    });

    s.on('conversation:read', (e: { conversationId: string; readerId: string }) => {
      const convId = String(e.conversationId);
      const reader = String(e.readerId);
      if (reader === myId) {
        patchConv(convId, (c) => ({ ...c, unreadCounts: { ...(c.unreadCounts || {}), [myId]: 0 } }));
        return;
      }
      if (convId === activeIdRef.current) {
        setMessages((prev) =>
          prev.map((m) =>
            m.senderId === myId && !m.pending && m.status !== 'read'
              ? { ...m, status: 'read', readBy: [...new Set([...m.readBy, reader])], deliveredTo: [...new Set([...m.deliveredTo, reader])] }
              : m
          )
        );
      }
      patchConv(convId, (c) =>
        c.lastMessage && typeof c.lastMessage === 'object'
          ? { ...c, lastMessage: { ...c.lastMessage, readBy: [...idList(c.lastMessage.readBy), reader] } }
          : c
      );
    });

    s.on('conversation:delivered', (e: { conversationId: string; recipientId: string }) => {
      const convId = String(e.conversationId);
      const rcpt = String(e.recipientId);
      if (rcpt === myId) return;
      if (convId === activeIdRef.current) {
        setMessages((prev) =>
          prev.map((m) =>
            m.senderId === myId && !m.pending && m.status === 'sent'
              ? { ...m, status: 'delivered', deliveredTo: [...new Set([...m.deliveredTo, rcpt])] }
              : m
          )
        );
      }
      patchConv(convId, (c) =>
        c.lastMessage && typeof c.lastMessage === 'object'
          ? { ...c, lastMessage: { ...c.lastMessage, deliveredTo: [...idList(c.lastMessage.deliveredTo), rcpt] } }
          : c
      );
    });

    s.on('conversation:typing', (e: { conversationId: string; userId: string; isTyping: boolean }) => {
      if (String(e.userId) === myId) return;
      const convId = String(e.conversationId);
      clearTimeout(typingTimers.current[convId]);
      setTypingIn((t) => ({ ...t, [convId]: !!e.isTyping }));
      if (e.isTyping) {
        typingTimers.current[convId] = setTimeout(() => setTypingIn((t) => ({ ...t, [convId]: false })), 5000);
      }
    });

    s.on('presence:update', (e: { userId: string; online: boolean; lastSeen?: string }) => {
      setPresence((p) => ({ ...p, [String(e.userId)]: { online: !!e.online, lastSeen: e.lastSeen } }));
      if (!e.online) setTypingIn({});
    });

    const onVisible = () => {
      const id = activeIdRef.current;
      if (document.visibilityState === 'visible' && id) markRead(id);
    };
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      Object.values(typingTimers.current).forEach(clearTimeout);
      s.removeAllListeners();
      s.disconnect();
      socketRef.current = null;
    };
  }, [myId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Watch presence of everyone in the list (re-run after reconnect)
  const participantKey = conversations.map((c) => otherOf(c)?._id).filter(Boolean).sort().join(',');
  useEffect(() => {
    if (!connected || !participantKey) return;
    participantKey.split(',').forEach(async (uid) => {
      const res = await emitAck<{ success: boolean; online: boolean }>('presence:watch', { userId: uid });
      if (res?.success) setPresence((p) => ({ ...p, [uid]: { ...(p[uid] || {}), online: res.online } }));
    });
  }, [connected, participantKey, emitAck]);

  // ── Open a conversation: join room, load history, mark read ─────────────
  useEffect(() => {
    if (!activeId) return;
    let cancelled = false;
    const fresh = loadedConvRef.current !== activeId;
    if (fresh) {
      // Switching chats: start clean. A reconnect on the same chat keeps what's on screen.
      loadedConvRef.current = activeId;
      setMessages([]);
      setLoadingMsgs(true);
      stickToBottom.current = true;
    }

    (async () => {
      await emitAck('join_conversation', { conversationId: activeId });
      try {
        const data = await getMessages(activeId, { limit: PAGE });
        if (cancelled) return;
        setMessages((prev) => mergeMsgs(prev.filter((m) => m.pending || m.conversationId === activeId), data.map(fromServer)));
        if (fresh) setHasMore(data.length >= PAGE);
        markRead(activeId);
      } catch {
        if (!cancelled) showToast('Failed to load message history', 'error');
      } finally {
        if (!cancelled) setLoadingMsgs(false);
      }
    })();

    return () => {
      cancelled = true;
      socketRef.current?.emit('leave_conversation', { conversationId: activeId });
    };
  }, [activeId, connected]); // eslint-disable-line react-hooks/exhaustive-deps
  // ↑ `connected` re-runs this after a reconnect: rejoin the room and pull anything missed.

  const loadOlder = async () => {
    if (!activeId || loadingOlder) return;
    const oldest = messages.find((m) => !m.pending);
    if (!oldest) return;
    const el = scrollRef.current;
    const prevHeight = el?.scrollHeight ?? 0;
    setLoadingOlder(true);
    try {
      const data = await getMessages(activeId, { limit: PAGE, before: oldest.createdAt });
      setHasMore(data.length >= PAGE);
      stickToBottom.current = false;
      setMessages((prev) => mergeMsgs(prev, data.map(fromServer)));
      requestAnimationFrame(() => {
        if (el) el.scrollTop = el.scrollHeight - prevHeight; // keep the view anchored
      });
    } finally {
      setLoadingOlder(false);
    }
  };

  // ── Scrolling ───────────────────────────────────────────────────────────
  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
  };

  const lastKey = messages.length ? messages[messages.length - 1].clientMessageId : '';
  const partnerTyping = !!(activeId && typingIn[activeId]);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [lastKey, partnerTyping, loadingMsgs]);

  // ── Sending ─────────────────────────────────────────────────────────────
  const openGate = (data: any, restoreText?: string) => {
    if (restoreText) setTextInput((t) => t || restoreText);
    if (data?.completeness) setCompleteness(data.completeness);
    setGuideOpen(true);
  };

  /** Deliver one queued message (socket first, REST when offline). Idempotent on clientMessageId. */
  const deliver = async (
    convId: string,
    clientMessageId: string,
    content: string,
    type: 'text' | 'image',
    attachment?: { url: string; publicId?: string; fileName?: string }
  ) => {
    const payload = { conversationId: convId, content, clientMessageId, messageType: type, ...(attachment ? { attachment } : {}) };
    let res: any = await emitAck('send_conversation_message', payload);
    if (res == null) {
      try {
        res = { success: true, data: await sendMessageRest(payload) };
      } catch (err: any) {
        res = err.response?.data || { success: false };
      }
    }

    if (res?.success && res.data) {
      const stored = fromServer(res.data);
      setMessages((prev) =>
        mergeMsgs(prev.filter((m) => m.clientMessageId !== clientMessageId), [
          { ...stored, localUrl: prev.find((m) => m.clientMessageId === clientMessageId)?.localUrl },
        ])
      );
      patchConv(convId, (c) => ({ ...c, lastMessage: res.data, lastMessageAt: stored.createdAt }));
      return;
    }
    if (isProfileIncompleteError(res) || res?.code === 'PROFILE_INCOMPLETE') {
      setMessages((prev) => prev.filter((m) => m.clientMessageId !== clientMessageId));
      openGate(res, type === 'text' ? content : undefined);
      return;
    }
    setMessages((prev) => prev.map((m) => (m.clientMessageId === clientMessageId ? { ...m, status: 'failed' } : m)));
  };

  const stopTyping = () => {
    clearTimeout(myTyping.current.timer);
    if (myTyping.current.on && activeId) socketRef.current?.emit('conversation:typing', { conversationId: activeId, isTyping: false });
    myTyping.current.on = false;
  };

  const onType = (v: string) => {
    setTextInput(v);
    if (!activeId) return;
    if (!v.trim()) return stopTyping();
    if (!myTyping.current.on) {
      myTyping.current.on = true;
      socketRef.current?.emit('conversation:typing', { conversationId: activeId, isTyping: true });
    }
    clearTimeout(myTyping.current.timer);
    myTyping.current.timer = setTimeout(stopTyping, 2500);
  };

  const handleSend = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!activeId || !textInput.trim()) return;
    if (isGated) return setGuideOpen(true);

    const content = textInput.trim();
    const cid = newClientId('w');
    setTextInput('');
    stopTyping();
    stickToBottom.current = true;
    setMessages((prev) =>
      mergeMsgs(prev, [
        {
          id: cid, clientMessageId: cid, conversationId: activeId, senderId: myId, content, type: 'text',
          createdAt: new Date().toISOString(), readBy: [], deliveredTo: [], pending: true, status: 'sending',
        },
      ])
    );
    deliver(activeId, cid, content, 'text');
  };

  const uploadAndSend = async (convId: string, cid: string, file: File) => {
    try {
      const up = await uploadChatImage(file, convId);
      await deliver(convId, cid, '', 'image', { url: up.url, publicId: up.publicId, fileName: file.name });
    } catch (err: any) {
      const data = err.response?.data;
      if (isProfileIncompleteError(data)) {
        setMessages((prev) => prev.filter((m) => m.clientMessageId !== cid));
        openGate(data);
        return;
      }
      setMessages((prev) => prev.map((m) => (m.clientMessageId === cid ? { ...m, status: 'failed' } : m)));
    }
  };

  const onPickImages = async (files: FileList | null) => {
    if (!files || !files.length || !activeId) return;
    if (isGated) return setGuideOpen(true);
    const convId = activeId;
    const picked = Array.from(files).filter((f) => f.type.startsWith('image/')).slice(0, 10);
    const tooBig = picked.find((f) => f.size > 10 * 1024 * 1024);
    if (tooBig) showToast(`${tooBig.name} is larger than 10 MB`, 'error');
    const ok = picked.filter((f) => f.size <= 10 * 1024 * 1024);
    const queued = ok.map((file) => ({ file, cid: newClientId('img') }));
    stickToBottom.current = true;
    setMessages((prev) =>
      mergeMsgs(
        prev,
        queued.map(({ file, cid }) => ({
          id: cid, clientMessageId: cid, conversationId: convId, senderId: myId, content: '', type: 'image' as const,
          createdAt: new Date().toISOString(), readBy: [], deliveredTo: [], pending: true, status: 'sending' as const,
          localUrl: URL.createObjectURL(file), file,
        }))
      )
    );
    if (fileRef.current) fileRef.current.value = '';
    // One after another: send order == pick order == display order
    for (const q of queued) await uploadAndSend(convId, q.cid, q.file);
  };

  const retry = (m: ChatMsg) => {
    if (!activeId) return;
    setMessages((prev) => prev.map((x) => (x.clientMessageId === m.clientMessageId ? { ...x, status: 'sending' } : x)));
    if (m.type === 'image' && !m.imageUrl && m.file) uploadAndSend(activeId, m.clientMessageId, m.file);
    else deliver(activeId, m.clientMessageId, m.content, m.type, m.imageUrl ? { url: m.imageUrl } : undefined);
  };

  // ── Render helpers ──────────────────────────────────────────────────────
  const presenceLine = () => {
    if (!partner) return '';
    if (partnerTyping) return 'typing…';
    const p = presence[partner._id];
    if (p?.online) return 'Online';
    if (p?.lastSeen) {
      const d = new Date(p.lastSeen);
      return sameDay(d, new Date()) ? `Last seen today at ${timeLabel(p.lastSeen)}` : `Last seen ${dayLabel(d)}`;
    }
    return '';
  };

  const lastPreview = (c: ConversationData) => {
    const lm = c.lastMessage;
    if (!lm || typeof lm !== 'object') return { text: 'No messages yet', mine: false, status: null as Status | null };
    const sid = idOf(lm.sender);
    const mine = sid === myId;
    const text = lm.messageType === 'image' ? '📷 Photo' : lm.content || '';
    return { text, mine, status: mine ? receiptStatus(sid, idList(lm.readBy), idList(lm.deliveredTo)) : null };
  };

  return (
    <div className="min-h-screen bg-bg-base text-text-primary p-3 md:p-8 flex flex-col">
      <ProfileSetupModal
        open={guideOpen}
        completeness={completeness}
        onClose={() => setGuideOpen(false)}
        onStep={(step) => navigate(stepHref(step))}
      />

      {lightbox && (
        <div className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4 cursor-zoom-out"
             onClick={() => setLightbox(null)} role="dialog" aria-label="Photo">
          <img src={lightbox} alt="" className="max-w-full max-h-full object-contain rounded-lg" />
        </div>
      )}

      <div className="max-w-6xl mx-auto w-full flex-1 flex flex-col gap-5">
        <div className="flex items-end justify-between">
          <div>
            <h1 className="text-2xl md:text-3xl font-bold text-text-primary">Messages</h1>
            <p className="text-text-secondary text-sm mt-1">Chat with clients and photographers in real time.</p>
          </div>
          <span className={`text-xs flex items-center gap-1.5 ${connected ? 'text-success' : 'text-text-muted'}`}>
            <span className={`w-2 h-2 rounded-full ${connected ? 'bg-success' : 'bg-text-muted animate-pulse'}`} />
            {connected ? 'Connected' : 'Connecting…'}
          </span>
        </div>

        <div className="bg-bg-surface border border-border-subtle rounded-2xl flex-1 grid grid-cols-1 md:grid-cols-[320px_1fr] overflow-hidden min-h-[620px] max-h-[calc(100vh-180px)]">
          {/* Conversation list */}
          <aside className={`border-r border-border-subtle flex flex-col min-h-0 ${activeId ? 'hidden md:flex' : 'flex'}`}>
            <div className="px-4 py-3.5 border-b border-border-subtle text-xs font-semibold text-text-muted uppercase tracking-wider">
              Conversations ({conversations.length})
            </div>
            {loadingConvs ? (
              <div className="p-8 text-center text-text-muted text-sm">Loading chats…</div>
            ) : conversations.length === 0 ? (
              <div className="p-8 text-center text-text-muted text-sm">No conversations yet.</div>
            ) : (
              <div className="overflow-y-auto flex-1">
                {conversations.map((conv) => {
                  const other = otherOf(conv);
                  const selected = activeId === conv._id;
                  const unread = selected ? 0 : (conv.unreadCounts || {})[myId] || 0;
                  const prev = lastPreview(conv);
                  const typing = typingIn[conv._id];
                  return (
                    <button
                      key={conv._id}
                      onClick={() => setActiveId(conv._id)}
                      className={`w-full px-4 py-3 flex items-center gap-3 text-left transition-colors border-l-2 ${
                        selected ? 'bg-accent-violet/10 border-accent-violet' : 'border-transparent hover:bg-bg-surface-2'
                      }`}
                    >
                      <Avatar user={other} online={!!(other && presence[other._id]?.online)} />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`text-sm truncate ${unread ? 'font-bold' : 'font-semibold'}`}>{other?.fullName || 'User'}</span>
                          <span className={`text-[11px] shrink-0 ${unread ? 'text-accent-violet-mid font-semibold' : 'text-text-muted'}`}>
                            {listTime(conv.lastMessageAt)}
                          </span>
                        </div>
                        <div className="flex items-center gap-1 mt-0.5">
                          {typing ? (
                            <span className="text-xs text-accent-violet-mid italic truncate">typing…</span>
                          ) : (
                            <>
                              {prev.status && <span className="shrink-0"><Ticks status={prev.status} /></span>}
                              <span className={`text-xs truncate ${unread ? 'text-text-primary' : 'text-text-secondary'}`}>{prev.text}</span>
                            </>
                          )}
                          {unread > 0 && (
                            <span className="ml-auto shrink-0 min-w-[20px] h-5 px-1.5 rounded-full bg-accent-violet text-white text-[11px] font-bold flex items-center justify-center">
                              {unread > 99 ? '99+' : unread}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </aside>

          {/* Thread */}
          <section className={`flex flex-col min-h-0 bg-bg-base/40 ${activeId ? 'flex' : 'hidden md:flex'}`}>
            {activeConv ? (
              <>
                <header className="px-4 py-3 border-b border-border-subtle flex items-center gap-3 bg-bg-surface">
                  <button className="md:hidden text-text-secondary mr-1" onClick={() => setActiveId(null)} aria-label="Back">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M15 18l-6-6 6-6" /></svg>
                  </button>
                  <Avatar user={partner} size={40} online={!!(partner && presence[partner._id]?.online)} />
                  <div className="min-w-0">
                    <h3 className="font-semibold text-sm truncate">{partner?.fullName || 'User'}</h3>
                    <span className={`text-xs ${partnerTyping ? 'text-accent-violet-mid italic' : presence[partner?._id || '']?.online ? 'text-success' : 'text-text-muted'}`}>
                      {presenceLine()}
                    </span>
                  </div>
                </header>

                <div ref={scrollRef} onScroll={onScroll} className="flex-1 overflow-y-auto px-3 md:px-6 py-4">
                  {hasMore && !loadingMsgs && (
                    <div className="flex justify-center mb-3">
                      <button onClick={loadOlder} disabled={loadingOlder}
                              className="text-xs px-3 py-1.5 rounded-full border border-border-medium text-text-secondary hover:text-text-primary hover:bg-bg-surface-2 disabled:opacity-50">
                        {loadingOlder ? 'Loading…' : 'Load earlier messages'}
                      </button>
                    </div>
                  )}

                  {loadingMsgs && messages.length === 0 ? (
                    <div className="text-center text-text-muted text-sm py-10">Loading messages…</div>
                  ) : messages.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center py-10">
                      <div className="w-14 h-14 rounded-full bg-accent-violet/15 flex items-center justify-center mb-3">
                        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#8B5CF6" strokeWidth="1.8"><path d="M21 12a8 8 0 01-11.6 7.1L4 20l1-4.4A8 8 0 1121 12z" /></svg>
                      </div>
                      <p className="font-semibold">No messages yet</p>
                      <p className="text-text-secondary text-sm mt-1">Say hi and share what you have in mind.</p>
                    </div>
                  ) : (
                    messages.map((m, i) => {
                      const prev = messages[i - 1];
                      const d = new Date(m.createdAt);
                      const newDay = !prev || !sameDay(new Date(prev.createdAt), d);
                      const grouped = !newDay && prev.senderId === m.senderId && d.getTime() - new Date(prev.createdAt).getTime() < 3 * 60000;
                      const isMe = m.senderId === myId;
                      const bubble = isMe ? 'bg-accent-violet text-white rounded-br-md' : 'bg-bg-surface-2 text-text-primary rounded-bl-md';
                      return (
                        <React.Fragment key={m.clientMessageId}>
                          {newDay && (
                            <div className="flex justify-center my-3">
                              <span className="text-[11px] font-semibold text-text-secondary bg-bg-surface border border-border-subtle rounded-full px-3 py-1">
                                {dayLabel(d)}
                              </span>
                            </div>
                          )}
                          <div className={`flex flex-col ${isMe ? 'items-end' : 'items-start'} ${grouped ? 'mt-0.5' : 'mt-2.5'}`}>
                            {m.type === 'image' ? (
                              <div className={`p-1 rounded-2xl ${bubble} ${m.status === 'failed' ? 'opacity-75' : ''}`}>
                                <button type="button" className="relative block w-[240px] h-[260px] rounded-xl overflow-hidden bg-bg-input"
                                        onClick={() => setLightbox(m.imageUrl || m.localUrl || null)}>
                                  {(m.localUrl || m.imageUrl) && (
                                    <img src={m.localUrl || m.imageUrl} alt="Photo" className="w-full h-full object-cover" loading="lazy" />
                                  )}
                                  {m.status === 'sending' && (
                                    <span className="absolute inset-0 bg-black/40 flex items-center justify-center">
                                      <span className="w-8 h-8 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                                    </span>
                                  )}
                                  <span className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/60 to-transparent" />
                                  <span className="absolute right-2 bottom-1.5 flex items-center gap-1 text-[10.5px] text-white">
                                    {timeLabel(m.createdAt)} {isMe && <Ticks status={m.status} light />}
                                  </span>
                                </button>
                              </div>
                            ) : (
                              <div className={`max-w-[78%] md:max-w-[65%] px-3.5 pt-2 pb-1.5 rounded-2xl ${bubble} ${m.status === 'failed' ? 'opacity-75' : ''}`}>
                                <span className="text-[14.5px] leading-snug whitespace-pre-wrap break-words">{m.content}</span>
                                <span className={`float-right ml-3 mt-1.5 flex items-center gap-1 text-[10.5px] leading-none ${isMe ? 'text-white/70' : 'text-text-muted'}`}>
                                  {timeLabel(m.createdAt)} {isMe && <Ticks status={m.status} />}
                                </span>
                              </div>
                            )}
                            {isMe && m.status === 'failed' && (
                              <button onClick={() => retry(m)} className="mt-1 text-[11.5px] text-danger hover:underline flex items-center gap-1">
                                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4"><path d="M4 4v6h6M20 20v-6h-6M5.5 15a7 7 0 0012.4 2.5M18.5 9A7 7 0 006.1 6.5" /></svg>
                                Not sent · Retry
                              </button>
                            )}
                          </div>
                        </React.Fragment>
                      );
                    })
                  )}
                  {partnerTyping && <div className="mt-2.5"><TypingDots /></div>}
                </div>

                {isGated && completeness && (
                  <div className="px-4 pt-3">
                    <ProfileProgressBanner
                      completeness={completeness}
                      message="Finish your profile to start messaging"
                      onContinue={() => setGuideOpen(true)}
                    />
                  </div>
                )}

                <form onSubmit={handleSend} className="p-3 border-t border-border-subtle bg-bg-surface flex items-end gap-2">
                  <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => onPickImages(e.target.files)} />
                  <button type="button" onClick={() => (isGated ? setGuideOpen(true) : fileRef.current?.click())}
                          className="w-11 h-11 shrink-0 rounded-full flex items-center justify-center text-text-secondary hover:text-text-primary hover:bg-bg-surface-2 transition-colors"
                          aria-label="Send photos" title="Send photos">
                    <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                      <rect x="3" y="4" width="18" height="16" rx="3" /><circle cx="9" cy="10" r="1.8" /><path d="M21 16l-5-5-8 9" />
                    </svg>
                  </button>
                  <textarea
                    rows={1}
                    placeholder="Message…"
                    value={textInput}
                    onChange={(e) => onType(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSend();
                      }
                    }}
                    className="flex-1 resize-none max-h-32 bg-bg-input border border-border-subtle rounded-2xl px-4 py-3 text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-accent-violet"
                  />
                  <button type="submit" disabled={!textInput.trim()} aria-label="Send"
                          className="w-11 h-11 shrink-0 rounded-full bg-accent-violet hover:bg-accent-violet-mid text-white flex items-center justify-center transition-colors disabled:bg-bg-surface-2 disabled:text-text-muted">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M3.4 20.4l17.45-7.48a1 1 0 000-1.84L3.4 3.6a.99.99 0 00-1.39.91L2 9.12c0 .5.37.93.87.99L17 12 2.87 13.88c-.5.07-.87.5-.87 1l.01 4.61c0 .71.73 1.2 1.39.91z" /></svg>
                  </button>
                </form>
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center text-text-muted text-sm p-8">
                Select a conversation to start chatting.
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};

export default ChatPage;
