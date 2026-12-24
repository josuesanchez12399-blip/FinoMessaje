import React, { useMemo, useState } from 'react';
import type {
  ChatMeta,
  FriendEntry,
  GroupEntry,
  ProfileData,
  TransportMode,
  UserStatusItem,
  WorkshopIconPackItem,
  WorkshopIconSlots,
} from '../types';
import { CLIENT_ID, computeDmRoomCode, formatChatTimeShort, sanitizeRoom } from '../utils/media';
import { MiniAvatar } from './Avatar';

interface EntryHubProps {
  active: boolean;
  myProfile: ProfileData;
  myAvatarVideoUrl: string;
  pauseVideos: boolean;
  bgmPlayingNow: boolean;
  friendsList: FriendEntry[];
  groupsList: GroupEntry[];
  chatMetaMap: Record<string, ChatMeta>;
  directoryPeers: Map<string, ProfileData>;
  peerProfiles: Map<string, ProfileData>;
  roomPeers: Map<string, ProfileData>;
  selectedTransport: TransportMode;
  usernameInput: string;
  roomInput: string;
  onChangeUsername: (val: string) => void;
  onChangeRoom: (val: string) => void;
  onSelectTransport: (mode: TransportMode) => void;
  onOpenMyProfile: () => void;
  onOpenPeerProfile: (profile: Partial<ProfileData>) => void;
  onOpenMusicSettings: () => void;
  onOpenCredits: () => void;
  onOpenSettings: () => void;
  onOpenTutorial: () => void;
  onOpenFavorites: () => void;
  onOpenWorkshop?: () => void;
  activeIconPack?: WorkshopIconPackItem | null;
  pendingMailCount?: number;
  onOpenMail?: () => void;
  visibleStatuses?: UserStatusItem[];
  onOpenStatusesModal?: () => void;
  onViewStatuses?: (authorId: string) => void;
  onOpenSocialHub: (tab: 'search' | 'friends' | 'groups') => void;
  onOpenDirectChat: (peerCid: string, peerName: string, autoCall?: '' | 'audio' | 'video') => void;
  onJoinGroup: (group: GroupEntry) => void;
  onJoinRoom: (name: string, room: string) => void;
  onQuickChatAction?: (info: {
    roomCode: string;
    title: string;
    type: 'dm' | 'group' | 'room';
    peerId?: string;
    groupId?: string;
  }) => void;
  onToast: (msg: string) => void;
}

const MODE_HINTS: Record<TransportMode, string> = {
  internet: 'Habla desde distintos Wi-Fi, datos móviles o países usando el mismo código de sala.',
  bluetooth: 'Mensajes, fotos y stickers sin internet vía Bluetooth (puente local entre pestañas en web).',
  hotspot: 'Conecta otro celular a tu Hotspot y usa el mismo código de sala para chatear, mandar stickers y llamar.',
};

export const EntryHub: React.FC<EntryHubProps> = ({
  active,
  myProfile,
  myAvatarVideoUrl,
  pauseVideos,
  bgmPlayingNow,
  friendsList,
  groupsList,
  chatMetaMap,
  directoryPeers,
  peerProfiles,
  roomPeers,
  selectedTransport,
  usernameInput,
  roomInput,
  onChangeUsername,
  onChangeRoom,
  onSelectTransport,
  onOpenMyProfile,
  onOpenPeerProfile,
  onOpenMusicSettings,
  onOpenCredits,
  onOpenSettings,
  onOpenTutorial,
  onOpenFavorites,
  onOpenWorkshop,
  activeIconPack = null,
  pendingMailCount = 0,
  onOpenMail,
  visibleStatuses = [],
  onOpenStatusesModal,
  onViewStatuses,
  onOpenSocialHub,
  onOpenDirectChat,
  onJoinGroup,
  onJoinRoom,
  onQuickChatAction,
  onToast,
}) => {
  const [activeTab, setActiveTab] = useState<'chats' | 'contacts' | 'rooms'>('chats');
  const [chatsSearch, setChatsSearch] = useState('');
  const [contactsSearch, setContactsSearch] = useState('');

  const renderSlotIcon = (slot: keyof WorkshopIconSlots, fallback: React.ReactNode) => {
    const val = activeIconPack?.customIcons?.[slot]?.trim();
    if (!val) return fallback;
    if (val.startsWith('data:image/')) {
      return <img src={val} alt="" className="ws-custom-icon-img" />;
    }
    return <span style={{ fontSize: '0.96rem', lineHeight: 1 }}>{val}</span>;
  };

  const chatsList = useMemo(() => {
    interface ChatListItem {
      roomCode: string;
      type: 'dm' | 'group' | 'room';
      title: string;
      peerObj?: FriendEntry & Partial<ProfileData>;
      groupObj?: GroupEntry;
      isOnline: boolean;
      lastText: string;
      lastTs: number;
    }

    const itemsMap = new Map<string, ChatListItem>();

    friendsList.forEach((friend) => {
      const dmRoom = computeDmRoomCode(friend.id);
      const live = directoryPeers.get(friend.id) || peerProfiles.get(friend.id);
      const merged = live
        ? { ...friend, ...live, id: friend.id, clientId: friend.id }
        : friend;
      const meta: Partial<ChatMeta> = chatMetaMap[dmRoom] || {};
      const actSub =
        [
          merged.music?.title ? `🎵 ${merged.music.title}` : '',
          merged.game?.name ? `🎮 ${merged.game.name}` : '',
        ]
          .filter(Boolean)
          .join(' · ') ||
        merged.bio ||
        'Toca para chatear';

      itemsMap.set(dmRoom, {
        roomCode: dmRoom,
        type: 'dm',
        title: merged.name || 'Amigo',
        peerObj: merged,
        isOnline: Boolean(directoryPeers.has(friend.id) || roomPeers.has(friend.id)),
        lastText: meta.lastText || actSub,
        lastTs: meta.lastTs || friend.addedAt || 0,
      });
    });

    groupsList.forEach((grp) => {
      const meta: Partial<ChatMeta> = chatMetaMap[grp.roomCode] || {};
      const memberCount = Array.isArray(grp.members) ? grp.members.length : 1;
      itemsMap.set(grp.roomCode, {
        roomCode: grp.roomCode,
        type: 'group',
        groupObj: grp,
        title: grp.name || 'Grupo',
        isOnline: false,
        lastText: meta.lastText || `Grupo · ${memberCount} miembro(s)`,
        lastTs: meta.lastTs || grp.createdAt || 0,
      });
    });

    (myProfile.joinedRooms || []).forEach((r) => {
      if (!r || itemsMap.has(r)) return;
      const meta: Partial<ChatMeta> = chatMetaMap[r] || {};
      itemsMap.set(r, {
        roomCode: r,
        type: 'room',
        title: meta.title || `#${r}`,
        isOnline: false,
        lastText: meta.lastText || `Sala #${r}`,
        lastTs: meta.lastTs || 0,
      });
    });

    return Array.from(itemsMap.values()).sort((a, b) => (b.lastTs || 0) - (a.lastTs || 0));
  }, [friendsList, groupsList, myProfile.joinedRooms, chatMetaMap, directoryPeers, peerProfiles, roomPeers]);

  const filteredChats = useMemo(() => {
    const q = chatsSearch.trim().toLowerCase();
    if (!q) return chatsList;
    return chatsList.filter((it) =>
      `${it.title} ${it.roomCode} ${it.lastText}`.toLowerCase().includes(q)
    );
  }, [chatsList, chatsSearch]);

  const filteredContacts = useMemo(() => {
    const q = contactsSearch.trim().toLowerCase();
    const sorted = [...friendsList]
      .map((friend) => {
        const live = directoryPeers.get(friend.id) || peerProfiles.get(friend.id);
        return live ? { ...friend, ...live, id: friend.id, clientId: friend.id } : friend;
      })
      .sort((a, b) => (a.name || '').localeCompare(b.name || ''));

    if (!q) return sorted;
    return sorted.filter((f) =>
      `${f.name || ''} ${f.bio || ''} ${f.music?.title || ''} ${f.game?.name || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [friendsList, directoryPeers, peerProfiles, contactsSearch]);

  const socialCount = friendsList.length + groupsList.length;

  const myActiveStatuses = useMemo(
    () => visibleStatuses.filter((s) => s.authorId === CLIENT_ID && s.expiresAt > Date.now()),
    [visibleStatuses]
  );

  const contactStatusGroups = useMemo(() => {
    const now = Date.now();
    const map = new Map<string, { authorId: string; authorName: string; authorAvatar?: string; authorFrame?: ProfileData['framePreset']; items: UserStatusItem[] }>();
    visibleStatuses.forEach((st) => {
      if (st.authorId === CLIENT_ID || st.expiresAt <= now) return;
      const existing = map.get(st.authorId);
      if (existing) existing.items.push(st);
      else
        map.set(st.authorId, {
          authorId: st.authorId,
          authorName: st.authorName,
          authorAvatar: st.authorAvatar,
          authorFrame: st.authorFrame,
          items: [st],
        });
    });
    return Array.from(map.values());
  }, [visibleStatuses]);

  const handleRandomRoom = () => {
    const words = ['obsidiana', 'plata', 'cristal', 'lunar'];
    const code = `${words[Math.floor(Math.random() * words.length)]}${Math.floor(100 + Math.random() * 900)}`;
    onChangeRoom(code);
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const name = usernameInput.trim() || myProfile.name || 'Usuario';
    const room = sanitizeRoom(roomInput);
    if (!room) {
      onToast('Escribe un código de sala');
      return;
    }
    onJoinRoom(name, room);
  };

  return (
    <section
      id="entryScreen"
      className={`screen entry-screen${active ? ' active' : ''}`}
      aria-label="Acceso a sala"
    >
      <div className="entry-top">
        <button
          id="entryProfileBtn"
          className="profile-pill-btn liquid-glass glass-interactive"
          type="button"
          aria-label="Mi perfil"
          onClick={onOpenMyProfile}
        >
          <MiniAvatar
            profile={myProfile}
            size={34}
            videoUrl={myAvatarVideoUrl}
            pauseVideos={pauseVideos}
          />
          <span
            id="entryProfileName"
            style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
          >
            {myProfile.name || 'Mi Perfil'}
          </span>
        </button>

        <div className="entry-top-actions">
          <button
            id="openMusicEntryBtn"
            className="icon-circle-btn glass-interactive"
            type="button"
            aria-label="Música de fondo"
            onClick={onOpenMusicSettings}
            style={{
              width: '36px',
              height: '36px',
              minWidth: '36px',
              minHeight: '36px',
              borderColor: bgmPlayingNow ? 'var(--accent-solid)' : undefined,
              background: bgmPlayingNow ? 'var(--accent-solid)' : undefined,
              color: bgmPlayingNow ? 'var(--accent-contrast)' : undefined,
            }}
          >
            {renderSlotIcon(
              'music',
              <svg viewBox="0 0 24 24">
                <path d="M9 18V5l12-2v13" />
                <circle cx="6" cy="18" r="3" />
                <circle cx="18" cy="16" r="3" />
              </svg>
            )}
          </button>

          {onOpenMail && (
            <button
              id="openMailEntryBtn"
              className="icon-circle-btn glass-interactive"
              type="button"
              aria-label="Correo y solicitudes"
              onClick={onOpenMail}
              style={{
                position: 'relative',
                width: '36px',
                height: '36px',
                minWidth: '36px',
                minHeight: '36px',
              }}
            >
              {renderSlotIcon(
                'mail',
                <svg viewBox="0 0 24 24">
                  <rect x="3" y="5" width="18" height="14" rx="2" />
                  <polyline points="3 7 12 13 21 7" />
                </svg>
              )}
              {pendingMailCount > 0 && (
                <span className="mail-badge-dot">{pendingMailCount > 9 ? '9+' : pendingMailCount}</span>
              )}
            </button>
          )}

          {onOpenWorkshop && (
            <button
              id="openWorkshopEntryBtn"
              className="credits-entry-pill glass-interactive"
              type="button"
              aria-label="Workshop de mods"
              onClick={onOpenWorkshop}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}
            >
              {activeIconPack?.customIcons?.mods && renderSlotIcon('mods', null)}
              <span>Mods</span>
            </button>
          )}

          <button
            id="openCreditsEntryBtn"
            className="credits-entry-pill glass-interactive"
            type="button"
            aria-label="Créditos"
            onClick={onOpenCredits}
          >
            Créditos
          </button>

          <button
            id="openSettingsEntryBtn"
            className="icon-circle-btn glass-interactive"
            type="button"
            aria-label="Configuración"
            onClick={onOpenSettings}
          >
            {renderSlotIcon(
              'settings',
              <svg viewBox="0 0 24 24">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
            )}
          </button>

          <button
            id="openTutorialBtn"
            className="icon-circle-btn glass-interactive"
            type="button"
            aria-label="Ver tutorial"
            onClick={onOpenTutorial}
          >
            {renderSlotIcon(
              'tutorial',
              <svg viewBox="0 0 24 24">
                <circle cx="12" cy="12" r="9" />
                <path d="M9.5 9a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.1.9-1.1 1.8" />
                <circle cx="12" cy="16.8" r="0.6" fill="currentColor" stroke="none" />
              </svg>
            )}
          </button>
        </div>
      </div>

      <div className="brand-block" style={{ marginTop: '2px', flexShrink: 0 }}>
        <h1 className="brand-title" style={{ fontSize: 'clamp(1.65rem, 6.2vw, 2.05rem)' }}>
          FinoMessage
        </h1>
      </div>

      {/* WhatsApp-style Main Tabs */}
      <div className="wa-home-tabs" role="tablist" aria-label="Menú principal">
        <button
          type="button"
          className={`wa-tab-btn${activeTab === 'chats' ? ' active' : ''}`}
          onClick={() => setActiveTab('chats')}
        >
          <span>Chats</span>
          <span className="wa-tab-badge">{chatsList.length}</span>
        </button>
        <button
          type="button"
          className={`wa-tab-btn${activeTab === 'contacts' ? ' active' : ''}`}
          onClick={() => setActiveTab('contacts')}
        >
          <span>Contactos</span>
          <span className="wa-tab-badge">{friendsList.length}</span>
        </button>
        <button
          type="button"
          className={`wa-tab-btn${activeTab === 'rooms' ? ' active' : ''}`}
          onClick={() => setActiveTab('rooms')}
        >
          <span>Salas / Red</span>
        </button>
      </div>

      {/* PANE 1: CHATS */}
      {activeTab === 'chats' && (
        <div className="wa-pane">
          <div className="wa-search-bar">
            <svg viewBox="0 0 24 24">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              className="wa-search-input"
              type="search"
              placeholder="Buscar chats, amigos o grupos…"
              value={chatsSearch}
              onChange={(e) => setChatsSearch(e.target.value)}
            />
            <button
              type="button"
              className="mini-pill-btn"
              style={{ height: '28px', fontSize: '0.68rem' }}
              onClick={onOpenFavorites}
            >
              ★ Favoritos
            </button>
          </div>

          {/* ESTADOS RAIL (WhatsApp / IG Style) */}
          {(onOpenStatusesModal || onViewStatuses) && (
            <div className="statuses-rail" aria-label="Estados de tus contactos">
              <button
                type="button"
                className={`status-bubble-item${myActiveStatuses.length > 0 ? ' has-active' : ''}`}
                onClick={() => {
                  if (myActiveStatuses.length > 0 && onViewStatuses) onViewStatuses(CLIENT_ID);
                  else onOpenStatusesModal?.();
                }}
              >
                <div className="status-ring">
                  <MiniAvatar
                    profile={myProfile}
                    size={46}
                    videoUrl={myAvatarVideoUrl}
                    pauseVideos={pauseVideos}
                  />
                  <span
                    className="status-add-plus"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenStatusesModal?.();
                    }}
                  >
                    +
                  </span>
                </div>
                <span className="status-bubble-name">
                  {myActiveStatuses.length > 0 ? 'Tu Estado' : 'Nuevo'}
                </span>
              </button>

              {contactStatusGroups.map((grp) => (
                <button
                  key={grp.authorId}
                  type="button"
                  className="status-bubble-item has-active"
                  onClick={() => onViewStatuses?.(grp.authorId)}
                >
                  <div className="status-ring">
                    <MiniAvatar
                      profile={{
                        clientId: grp.authorId,
                        name: grp.authorName,
                        avatarData: grp.authorAvatar || '',
                        framePreset: grp.authorFrame || 'none',
                      }}
                      size={46}
                    />
                  </div>
                  <span className="status-bubble-name">{grp.authorName}</span>
                </button>
              ))}
            </div>
          )}

          <div className="wa-list-scroll">
            {!filteredChats.length ? (
              <div className="offline-status-box" style={{ textAlign: 'center', padding: '18px 14px' }}>
                <strong>Aún no tienes chats activos</strong>
                <br />
                Agrega amigos en <em>Contactos</em> o entra a una sala en <em>Salas / Red</em> para ver tus conversaciones aquí como en WhatsApp.
              </div>
            ) : (
              filteredChats.map((it) => {
                const init = (it.title.replace('#', '').trim()[0] || (it.type === 'group' ? 'G' : '#')).toUpperCase();
                return (
                  <div
                    key={it.roomCode}
                    className="wa-chat-row glass-interactive"
                    onClick={() => {
                      if (it.type === 'dm' && it.peerObj) {
                        onOpenDirectChat(it.peerObj.id, it.title);
                      } else if (it.type === 'group' && it.groupObj) {
                        onJoinGroup(it.groupObj);
                      } else {
                        const myName = (usernameInput || myProfile.name || 'Usuario').trim();
                        onJoinRoom(myName, it.roomCode);
                      }
                    }}
                  >
                    {it.type === 'dm' && it.peerObj ? (
                      <MiniAvatar profile={it.peerObj} size={46} />
                    ) : (
                      <span className="mini-avatar-wrap frame-none" style={{ width: '46px', height: '46px' }}>
                        <span className="mini-avatar-circle">{init}</span>
                      </span>
                    )}
                    <div className="wa-chat-body">
                      <div className="wa-chat-top">
                        <span className="wa-chat-name">{it.title}</span>
                        <span className="wa-chat-time">{formatChatTimeShort(it.lastTs)}</span>
                      </div>
                      <div className="wa-chat-sub">
                        {it.isOnline && <span className="wa-online-dot" aria-label="En línea" />}
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {it.lastText}
                        </span>
                      </div>
                    </div>
                    {onQuickChatAction && (
                      <button
                        type="button"
                        className="wa-row-menu-btn"
                        aria-label="Opciones del chat"
                        onClick={(e) => {
                          e.stopPropagation();
                          onQuickChatAction({
                            roomCode: it.roomCode,
                            title: it.title,
                            type: it.type,
                            peerId: it.peerObj?.id,
                            groupId: it.groupObj?.id,
                          });
                        }}
                      >
                        ⋮
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>

          <button
            className="wa-bottom-fab glass-interactive"
            type="button"
            onClick={() => onOpenSocialHub(friendsList.length ? 'friends' : 'search')}
          >
            <svg viewBox="0 0 24 24">
              <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
              <line x1="12" y1="7" x2="12" y2="13" />
              <line x1="9" y1="10" x2="15" y2="10" />
            </svg>
            <span>Nuevo Chat</span>
          </button>
        </div>
      )}

      {/* PANE 2: CONTACTS */}
      {activeTab === 'contacts' && (
        <div className="wa-pane">
          <div className="wa-search-bar">
            <svg viewBox="0 0 24 24">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
            <input
              className="wa-search-input"
              type="search"
              placeholder="Buscar contacto agregado…"
              value={contactsSearch}
              onChange={(e) => setContactsSearch(e.target.value)}
            />
            <button
              type="button"
              className="mini-pill-btn primary"
              style={{ height: '28px', fontSize: '0.68rem' }}
              onClick={() => onOpenSocialHub('search')}
            >
              + Buscar / ID
            </button>
          </div>

          <div className="wa-list-scroll">
            {!filteredContacts.length ? (
              <div className="offline-status-box" style={{ textAlign: 'center', padding: '18px 14px' }}>
                {friendsList.length ? (
                  'No hay contactos que coincidan.'
                ) : (
                  <>
                    Tu agenda de contactos está vacía.
                    <br />
                    Pulsa <strong>+ Buscar / ID</strong> arriba para agregar a tus amigos.
                  </>
                )}
              </div>
            ) : (
              filteredContacts.map((c) => {
                const isOnline = Boolean(directoryPeers.has(c.id) || roomPeers.has(c.id));
                const sub =
                  [
                    c.music?.title ? `🎵 ${c.music.title}` : '',
                    c.game?.name ? `🎮 ${c.game.name}` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ') ||
                  c.bio ||
                  'Disponible en FinoMessage';

                return (
                  <div key={c.id} className="person-card">
                    <div
                      className="person-card-left"
                      onClick={() => onOpenPeerProfile(c)}
                    >
                      <MiniAvatar profile={c} size={44} />
                      <div className="person-card-info">
                        <div className="person-card-name">
                          {isOnline && <span className="wa-online-dot" />}
                          <span>{c.name || 'Amigo'}</span>
                        </div>
                        <div className="person-card-sub">{sub}</div>
                      </div>
                    </div>

                    <div className="person-card-actions">
                      <button
                        type="button"
                        className="mini-pill-btn primary"
                        onClick={() => onOpenDirectChat(c.id, c.name || 'Amigo')}
                      >
                        Chat
                      </button>
                      <button
                        type="button"
                        className="mini-pill-btn"
                        aria-label="Llamar"
                        onClick={() => onOpenDirectChat(c.id, c.name || 'Amigo', 'audio')}
                      >
                        📞
                      </button>
                      <button
                        type="button"
                        className="mini-pill-btn"
                        onClick={() => onOpenPeerProfile(c)}
                      >
                        Perfil
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* PANE 3: ROOMS & OFFLINE MODES */}
      {activeTab === 'rooms' && (
        <div className="wa-pane" style={{ overflowY: 'auto', paddingBottom: '76px' }}>
          <form className="entry-card liquid-glass" autoComplete="off" onSubmit={handleJoinSubmit}>
            <div className="field-group">
              <div className="field-label-row">
                <span className="field-label">Tipo de conexión</span>
              </div>
              <div className="transport-segment" role="tablist" aria-label="Modo de conexión">
                <button
                  type="button"
                  className={`segment-btn${selectedTransport === 'internet' ? ' active' : ''}`}
                  onClick={() => onSelectTransport('internet')}
                >
                  <svg viewBox="0 0 24 24">
                    <circle cx="12" cy="12" r="9" />
                    <path d="M3 12h18" />
                    <path d="M12 3a14 14 0 0 1 0 18" />
                  </svg>
                  Online Global
                </button>
                <button
                  type="button"
                  className={`segment-btn${selectedTransport === 'bluetooth' ? ' active' : ''}`}
                  onClick={() => onSelectTransport('bluetooth')}
                >
                  <svg viewBox="0 0 24 24">
                    <polyline points="6.5 6.5 17.5 17.5 12 23 12 1 17.5 6.5 6.5 17.5" />
                  </svg>
                  Bluetooth
                </button>
                <button
                  type="button"
                  className={`segment-btn${selectedTransport === 'hotspot' ? ' active' : ''}`}
                  onClick={() => onSelectTransport('hotspot')}
                >
                  <svg viewBox="0 0 24 24">
                    <path d="M5 12.55a11 11 0 0 1 14.08 0" />
                    <path d="M8.53 16.11a6 6 0 0 1 6.95 0" />
                    <circle cx="12" cy="20" r="1" />
                  </svg>
                  Hotspot
                </button>
              </div>
              <p className="transport-hint">{MODE_HINTS[selectedTransport]}</p>
            </div>

            <div className="field-group">
              <div className="field-label-row">
                <label htmlFor="usernameInput" className="field-label">
                  Tu nombre
                </label>
              </div>
              <input
                id="usernameInput"
                className="glass-input"
                type="text"
                maxLength={28}
                placeholder="Ej. Valentina"
                value={usernameInput}
                onChange={(e) => onChangeUsername(e.target.value)}
              />
            </div>

            <div className="field-group">
              <div className="field-label-row">
                <label htmlFor="roomInput" className="field-label">
                  Código de sala
                </label>
                <button
                  className="ghost-mini-btn"
                  type="button"
                  onClick={handleRandomRoom}
                >
                  Generar código
                </button>
              </div>
              <input
                id="roomInput"
                className="glass-input"
                type="text"
                maxLength={32}
                placeholder="Ej. sala123"
                value={roomInput}
                onChange={(e) => onChangeRoom(e.target.value)}
                required
              />
            </div>

            <button className="btn-primary-glass glass-interactive" type="submit">
              Entrar a la sala
            </button>
          </form>

          <button
            className="entry-social-btn glass-interactive"
            type="button"
            onClick={() => onOpenSocialHub('search')}
          >
            <svg viewBox="0 0 24 24">
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
              <path d="M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
            <span>Buscar Personas · Amigos · Grupos</span>
            {socialCount > 0 && <span className="pill-count-badge">{socialCount}</span>}
          </button>

          <p className="entry-footer">
            Perfil offline, stickers propios y optimización 60Hz disponibles en Configuración
          </p>
        </div>
      )}
    </section>
  );
};
