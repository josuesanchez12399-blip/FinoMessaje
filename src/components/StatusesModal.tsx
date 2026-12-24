import React, { useEffect, useRef, useState } from 'react';
import type {
  FriendEntry,
  ProfileData,
  StatusMusicTrack,
  StatusPrivacyMode,
  UserStatusItem,
} from '../types';
import { CLIENT_ID, compressImageFile, dataUrlToBlobUrl, readFileAsDataUrl } from '../utils/media';

interface StatusesModalProps {
  open: boolean;
  isOnline: boolean;
  myProfile: ProfileData;
  friendsList: FriendEntry[];
  myStatuses: UserStatusItem[];
  editingStatus?: UserStatusItem | null;
  onClose: () => void;
  onPublishStatus: (status: UserStatusItem) => void;
  onUpdateStatus: (status: UserStatusItem) => void;
  onDeleteStatus: (statusId: string) => void;
  onToast: (msg: string) => void;
}

const STATUS_BG_PRESETS = [
  { id: 'obsidian', label: 'Obsidiana', bg: 'linear-gradient(155deg, #1d1e26 0%, #050508 100%)', text: '#ffffff' },
  { id: 'aurora', label: 'Aurora', bg: 'linear-gradient(145deg, #0ea5e9 0%, #0f172a 100%)', text: '#f0f9ff' },
  { id: 'sunset', label: 'Atardecer', bg: 'linear-gradient(145deg, #f97316 0%, #be123c 100%)', text: '#fff7ed' },
  { id: 'emerald', label: 'Esmeralda', bg: 'linear-gradient(145deg, #10b981 0%, #064e3b 100%)', text: '#ecfdf5' },
  { id: 'violet', label: 'Violeta', bg: 'linear-gradient(145deg, #8b5cf6 0%, #1e1b4b 100%)', text: '#f5f3ff' },
  { id: 'rose', label: 'Rosa', bg: 'linear-gradient(145deg, #ec4899 0%, #4c0519 100%)', text: '#fdf2f8' },
  { id: 'ivory', label: 'Marfil', bg: 'linear-gradient(145deg, #f8fafc 0%, #e2e8f0 100%)', text: '#0f172a' },
];

const DURATION_OPTIONS = [
  { hours: 1, label: '1h' },
  { hours: 6, label: '6h' },
  { hours: 12, label: '12h' },
  { hours: 24, label: '24h (default)' },
  { hours: 48, label: '48h' },
  { hours: 168, label: '7 días' },
];

function formatRemaining(expiresAt: number): string {
  const diff = expiresAt - Date.now();
  if (diff <= 0) return 'Expirado';
  const hrs = Math.floor(diff / 3600000);
  const mins = Math.floor((diff % 3600000) / 60000);
  if (hrs >= 24) return `${Math.ceil(hrs / 24)}d rest.`;
  if (hrs > 0) return `${hrs}h ${mins}m rest.`;
  return `${Math.max(1, mins)}m rest.`;
}

export const StatusesModal: React.FC<StatusesModalProps> = ({
  open,
  isOnline,
  myProfile,
  friendsList,
  myStatuses,
  editingStatus,
  onClose,
  onPublishStatus,
  onUpdateStatus,
  onDeleteStatus,
  onToast,
}) => {
  const [viewMode, setViewMode] = useState<'create' | 'manage'>('create');
  const [kind, setKind] = useState<'text' | 'image' | 'video'>('text');
  const [text, setText] = useState('');
  const [bgIdx, setBgIdx] = useState(0);
  const [mediaData, setMediaData] = useState('');
  const [mediaDuration, setMediaDuration] = useState<number | undefined>(undefined);
  const [privacy, setPrivacy] = useState<StatusPrivacyMode>('all');
  const [targetIds, setTargetIds] = useState<string[]>([]);
  const [durationHours, setDurationHours] = useState(24);
  const [music, setMusic] = useState<StatusMusicTrack | null>(null);

  // Music search state
  const [musicQuery, setMusicQuery] = useState('');
  const [musicResults, setMusicResults] = useState<StatusMusicTrack[]>([]);
  const [musicLoading, setMusicLoading] = useState(false);
  const [previewPlayingId, setPreviewPlayingId] = useState<string | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const imgInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const localAudioRef = useRef<HTMLInputElement | null>(null);

  // Editing an existing status's privacy/duration
  const [editItem, setEditItem] = useState<UserStatusItem | null>(null);

  useEffect(() => {
    if (!open) {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current = null;
      }
      setPreviewPlayingId(null);
      return;
    }
    if (editingStatus) {
      setEditItem({ ...editingStatus });
      setPrivacy(editingStatus.privacy);
      setTargetIds(editingStatus.targetIds || []);
      setDurationHours(editingStatus.durationHours || 24);
      setViewMode('manage');
    } else {
      setEditItem(null);
      setViewMode('create');
      setPrivacy('all');
      setTargetIds([]);
      setDurationHours(24);
    }
  }, [open, editingStatus]);

  useEffect(() => {
    if (!open || !isOnline || !musicQuery.trim() || musicQuery.trim().length < 2) {
      setMusicResults([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      setMusicLoading(true);
      try {
        const res = await fetch(
          `https://itunes.apple.com/search?term=${encodeURIComponent(
            musicQuery.trim()
          )}&media=music&entity=song&limit=8`
        );
        const json = await res.json();
        const items: StatusMusicTrack[] = (json.results || [])
          .filter((r: Record<string, unknown>) => Boolean(r.previewUrl))
          .map((r: Record<string, unknown>) => ({
            id: String(r.trackId || Math.random()),
            title: String(r.trackName || 'Canción'),
            artist: String(r.artistName || 'Artista'),
            artworkUrl: String(r.artworkUrl100 || ''),
            previewUrl: String(r.previewUrl || ''),
            durationSec: 30,
          }));
        setMusicResults(items);
      } catch {
        setMusicResults([]);
      } finally {
        setMusicLoading(false);
      }
    }, 420);
    return () => window.clearTimeout(timer);
  }, [musicQuery, isOnline, open]);

  if (!open) return null;

  const stopPreview = () => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current = null;
    }
    setPreviewPlayingId(null);
  };

  const togglePreviewTrack = (track: StatusMusicTrack) => {
    if (previewPlayingId === track.id) {
      stopPreview();
      return;
    }
    stopPreview();
    const src = track.previewUrl.startsWith('data:')
      ? dataUrlToBlobUrl(track.previewUrl)
      : track.previewUrl;
    const audio = new Audio(src);
    audio.volume = 0.7;
    audio.onended = () => setPreviewPlayingId(null);
    previewAudioRef.current = audio;
    setPreviewPlayingId(track.id);
    audio.play().catch(() => {
      setPreviewPlayingId(null);
      onToast('No se pudo reproducir la vista previa');
    });
  };

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.type.startsWith('video/')) {
      await handleVideoFile(file);
      return;
    }
    try {
      const dataUrl = await compressImageFile(file, 720, 0.7, 115000);
      setMediaData(dataUrl);
      setMediaDuration(undefined);
      setKind('image');
    } catch {
      onToast('No se pudo procesar la imagen');
    }
  };

  const handleVideoFile = async (file: File) => {
    if (file.size > 3200000) {
      onToast('El video debe pesar máximo 3.2 MB para sincronizarlo bien');
      return;
    }
    try {
      const objUrl = URL.createObjectURL(file);
      const dur = await new Promise<number>((resolve) => {
        const v = document.createElement('video');
        v.preload = 'metadata';
        v.onloadedmetadata = () => {
          const d = Number.isFinite(v.duration) ? Math.round(v.duration) : 10;
          URL.revokeObjectURL(objUrl);
          resolve(d);
        };
        v.onerror = () => {
          URL.revokeObjectURL(objUrl);
          resolve(10);
        };
        v.src = objUrl;
      });
      if (dur > 35) {
        onToast('Usa un video corto de hasta 30 segundos');
        return;
      }
      const dataUrl = await readFileAsDataUrl(file);
      setMediaData(dataUrl);
      setMediaDuration(Math.max(3, Math.min(30, dur)));
      setKind('video');
      onToast(`Video cargado (${Math.max(3, Math.min(30, dur))}s)`);
    } catch {
      onToast('No se pudo cargar el video');
    }
  };

  const handleVideoPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await handleVideoFile(file);
  };

  const handleLocalAudioPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 180000) {
      onToast('Usa un audio corto (≤ 180 KB) o busca música arriba');
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setMusic({
        id: `local_${Date.now()}`,
        title: file.name.replace(/\.[^.]+$/, '').slice(0, 32),
        artist: 'Audio local',
        previewUrl: dataUrl,
        durationSec: 15,
      });
      onToast('Audio agregado al Estado');
    } catch {
      onToast('No se pudo leer el audio');
    }
  };

  const toggleTargetFriend = (fid: string) => {
    setTargetIds((prev) =>
      prev.includes(fid) ? prev.filter((x) => x !== fid) : [...prev, fid]
    );
  };

  const handlePublish = () => {
    if (kind === 'text' && !text.trim()) {
      onToast('Escribe un texto para tu Estado');
      return;
    }
    if (kind === 'image' && !mediaData) {
      onToast('Selecciona una imagen primero');
      return;
    }
    if (kind === 'video' && !mediaData) {
      onToast('Selecciona un video primero');
      return;
    }
    if (privacy === 'selected' && targetIds.length === 0) {
      onToast('Elige al menos un contacto que pueda ver tu Estado');
      return;
    }
    const preset = STATUS_BG_PRESETS[bgIdx] || STATUS_BG_PRESETS[0];
    const now = Date.now();
    const status: UserStatusItem = {
      id: `st_${CLIENT_ID.slice(-5)}_${now.toString(36)}`,
      authorId: CLIENT_ID,
      authorName: myProfile.name || 'Usuario',
      authorAvatar: myProfile.avatarData || '',
      authorFrame: myProfile.framePreset || 'none',
      kind,
      text: text.trim().slice(0, 220),
      bgStyle: preset.bg,
      textColor: preset.text,
      mediaData: kind === 'image' || kind === 'video' ? mediaData : undefined,
      mediaDuration: kind === 'video' ? mediaDuration : undefined,
      music,
      privacy,
      targetIds: privacy === 'all' ? [] : targetIds,
      durationHours,
      createdAt: now,
      expiresAt: now + durationHours * 3600 * 1000,
    };
    stopPreview();
    onPublishStatus(status);
    setText('');
    setMediaData('');
    setMediaDuration(undefined);
    setMusic(null);
    setMusicQuery('');
    setMusicResults([]);
    onClose();
  };

  const handleSaveEdit = () => {
    if (!editItem) return;
    if (privacy === 'selected' && targetIds.length === 0) {
      onToast('Elige al menos un contacto');
      return;
    }
    const updated: UserStatusItem = {
      ...editItem,
      privacy,
      targetIds: privacy === 'all' ? [] : targetIds,
      durationHours,
      expiresAt: editItem.createdAt + durationHours * 3600 * 1000,
    };
    onUpdateStatus(updated);
    setEditItem(null);
    onToast('Estado actualizado');
  };

  const preset = STATUS_BG_PRESETS[bgIdx] || STATUS_BG_PRESETS[0];

  return (
    <div
      className="overlay-backdrop open"
      role="dialog"
      aria-modal="true"
      aria-label="Estados"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          stopPreview();
          onClose();
        }
      }}
    >
      <div className="glass-sheet-card workshop-sheet">
        <div className="sheet-header">
          <div>
            <h2 className="sheet-title">Estados</h2>
            <p className="sheet-subtitle">
              Visibles para tus contactos · 24h por defecto
            </p>
          </div>
          <button
            className="icon-circle-btn glass-interactive"
            type="button"
            aria-label="Cerrar"
            onClick={() => {
              stopPreview();
              onClose();
            }}
          >
            <svg viewBox="0 0 24 24">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <div className="social-tabs-row">
          <button
            type="button"
            className={`social-tab-btn${viewMode === 'create' ? ' active' : ''}`}
            onClick={() => {
              setEditItem(null);
              setViewMode('create');
            }}
          >
            Publicar
          </button>
          <button
            type="button"
            className={`social-tab-btn${viewMode === 'manage' ? ' active' : ''}`}
            onClick={() => setViewMode('manage')}
          >
            Mis Estados ({myStatuses.length})
          </button>
        </div>

        {viewMode === 'create' ? (
          <div className="ws-scroll-body">
            {/* Live Preview */}
            <div
              className="status-compose-preview"
              style={{
                background: (kind === 'image' || kind === 'video') && mediaData ? '#050507' : preset.bg,
                color: preset.text,
              }}
            >
              {kind === 'image' && mediaData && (
                <img src={mediaData} alt="Vista previa" className="status-compose-img" />
              )}
              {kind === 'video' && mediaData && (
                <video
                  src={dataUrlToBlobUrl(mediaData)}
                  className="status-compose-img"
                  autoPlay
                  muted
                  loop
                  playsInline
                />
              )}
              <div className="status-compose-overlay">
                <p>
                  {text.trim() ||
                    (kind === 'video'
                      ? `Video (${mediaDuration || 10}s) con texto opcional`
                      : kind === 'image'
                      ? 'Tu foto con texto opcional'
                      : 'Escribe lo que quieras compartir…')}
                </p>
                {music && (
                  <div className="status-music-chip">
                    <span>🎵 {music.title} · {music.artist}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="chip-row">
              <button
                type="button"
                className={`mini-chip${kind === 'text' ? ' active' : ''}`}
                onClick={() => setKind('text')}
              >
                Texto
              </button>
              <button
                type="button"
                className={`mini-chip${kind === 'image' ? ' active' : ''}`}
                onClick={() => {
                  if (imgInputRef.current) {
                    imgInputRef.current.value = '';
                    imgInputRef.current.click();
                  }
                }}
              >
                📷 Foto
              </button>
              <button
                type="button"
                className={`mini-chip${kind === 'video' ? ' active' : ''}`}
                onClick={() => {
                  if (videoInputRef.current) {
                    videoInputRef.current.value = '';
                    videoInputRef.current.click();
                  }
                }}
              >
                🎥 Video
              </button>
              <input
                ref={imgInputRef}
                type="file"
                accept="image/*,video/*"
                className="hidden"
                onChange={handleImagePick}
              />
              <input
                ref={videoInputRef}
                type="file"
                accept="video/*"
                className="hidden"
                onChange={handleVideoPick}
              />
            </div>

            <textarea
              className="glass-input"
              rows={2}
              maxLength={220}
              style={{ resize: 'none' }}
              placeholder="Escribe tu Estado o pie de foto…"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />

            {kind === 'text' && (
              <div className="status-bg-picker">
                {STATUS_BG_PRESETS.map((p, i) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`status-bg-dot${bgIdx === i ? ' active' : ''}`}
                    style={{ background: p.bg }}
                    title={p.label}
                    onClick={() => setBgIdx(i)}
                  />
                ))}
              </div>
            )}

            {/* Music Search inside Estados */}
            <div className="ws-wp-section">
              <div className="ws-wp-head">
                <span>🎵 Música para tu Estado</span>
                <input
                  ref={localAudioRef}
                  type="file"
                  accept="audio/*"
                  className="hidden"
                  onChange={handleLocalAudioPick}
                />
                <button
                  type="button"
                  className="mini-chip"
                  onClick={() => {
                    if (localAudioRef.current) {
                      localAudioRef.current.value = '';
                      localAudioRef.current.click();
                    }
                  }}
                >
                  Audio local
                </button>
              </div>

              {music ? (
                <div className="status-selected-music">
                  {music.artworkUrl && <img src={music.artworkUrl} alt="" />}
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <strong>{music.title}</strong>
                    <span>{music.artist}</span>
                  </div>
                  <button
                    type="button"
                    className="mini-chip active"
                    onClick={() => togglePreviewTrack(music)}
                  >
                    {previewPlayingId === music.id ? '⏸' : '▶'}
                  </button>
                  <button
                    type="button"
                    className="mini-chip danger"
                    onClick={() => {
                      stopPreview();
                      setMusic(null);
                    }}
                  >
                    ×
                  </button>
                </div>
              ) : (
                <>
                  <input
                    className="glass-input-sm"
                    type="search"
                    placeholder={
                      isOnline
                        ? 'Buscar canción o artista…'
                        : 'Sin Wi-Fi · Usa "Audio local" arriba'
                    }
                    value={musicQuery}
                    disabled={!isOnline}
                    onChange={(e) => setMusicQuery(e.target.value)}
                  />
                  {musicLoading && (
                    <span className="sheet-subtitle">Buscando canciones…</span>
                  )}
                  {musicResults.length > 0 && (
                    <div className="status-music-results">
                      {musicResults.map((track) => (
                        <div key={track.id} className="status-music-row">
                          {track.artworkUrl && <img src={track.artworkUrl} alt="" />}
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <strong>{track.title}</strong>
                            <span>{track.artist}</span>
                          </div>
                          <button
                            type="button"
                            className="mini-chip"
                            onClick={() => togglePreviewTrack(track)}
                          >
                            {previewPlayingId === track.id ? '⏸' : '▶'}
                          </button>
                          <button
                            type="button"
                            className="mini-chip active"
                            onClick={() => {
                              stopPreview();
                              setMusic(track);
                              setMusicResults([]);
                            }}
                          >
                            Elegir
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Privacy & Duration Controls */}
            <div className="ws-wp-section">
              <div className="ws-wp-head">
                <span>¿Quién puede ver este Estado?</span>
              </div>
              <div className="chip-row">
                {([
                  ['all', 'Todos mis contactos'],
                  ['selected', 'Solo elegidos'],
                  ['except', 'Excepto…'],
                ] as [StatusPrivacyMode, string][]).map(([m, lbl]) => (
                  <button
                    key={m}
                    type="button"
                    className={`mini-chip${privacy === m ? ' active' : ''}`}
                    onClick={() => setPrivacy(m)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              {privacy !== 'all' && (
                <div className="chip-row">
                  {friendsList.length === 0 ? (
                    <span className="sheet-subtitle">Agrega contactos para personalizar la audiencia.</span>
                  ) : (
                    friendsList.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        className={`mini-chip${targetIds.includes(f.id) ? ' active' : ''}`}
                        onClick={() => toggleTargetFriend(f.id)}
                      >
                        {targetIds.includes(f.id) ? '✓ ' : ''}
                        {f.name || f.id}
                      </button>
                    ))
                  )}
                </div>
              )}

              <div className="ws-wp-head" style={{ marginTop: '6px' }}>
                <span>Duración visible</span>
              </div>
              <div className="chip-row">
                {DURATION_OPTIONS.map((opt) => (
                  <button
                    key={opt.hours}
                    type="button"
                    className={`mini-chip${durationHours === opt.hours ? ' active' : ''}`}
                    onClick={() => setDurationHours(opt.hours)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              className="btn-glass-action primary glass-interactive"
              onClick={handlePublish}
            >
              Publicar Estado
            </button>
          </div>
        ) : (
          <div className="ws-scroll-body">
            {editItem ? (
              <div className="ws-create-card">
                <strong style={{ fontSize: '0.88rem' }}>Configurar Estado</strong>
                <div className="chip-row">
                  {([
                    ['all', 'Todos mis contactos'],
                    ['selected', 'Solo elegidos'],
                    ['except', 'Excepto…'],
                  ] as [StatusPrivacyMode, string][]).map(([m, lbl]) => (
                    <button
                      key={m}
                      type="button"
                      className={`mini-chip${privacy === m ? ' active' : ''}`}
                      onClick={() => setPrivacy(m)}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
                {privacy !== 'all' && (
                  <div className="chip-row">
                    {friendsList.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        className={`mini-chip${targetIds.includes(f.id) ? ' active' : ''}`}
                        onClick={() => toggleTargetFriend(f.id)}
                      >
                        {targetIds.includes(f.id) ? '✓ ' : ''}
                        {f.name || f.id}
                      </button>
                    ))}
                  </div>
                )}
                <div className="chip-row">
                  {DURATION_OPTIONS.map((opt) => (
                    <button
                      key={opt.hours}
                      type="button"
                      className={`mini-chip${durationHours === opt.hours ? ' active' : ''}`}
                      onClick={() => setDurationHours(opt.hours)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <div className="offline-btn-row">
                  <button
                    type="button"
                    className="btn-glass-action glass-interactive"
                    onClick={() => setEditItem(null)}
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    className="btn-glass-action primary glass-interactive"
                    onClick={handleSaveEdit}
                  >
                    Guardar cambios
                  </button>
                </div>
              </div>
            ) : myStatuses.length === 0 ? (
              <div className="ws-empty-state">
                Aún no tienes Estados activos publicados.
              </div>
            ) : (
              myStatuses.map((st) => (
                <div key={st.id} className="mail-card">
                  <div className="mail-card-top">
                    <strong>
                      {st.text ||
                        (st.kind === 'video'
                          ? 'Estado con video'
                          : st.kind === 'image'
                          ? 'Estado con imagen'
                          : 'Estado')}
                    </strong>
                    <span>{formatRemaining(st.expiresAt)}</span>
                  </div>
                  <div className="ws-item-meta">
                    <span>
                      {st.privacy === 'all'
                        ? 'Todos mis contactos'
                        : st.privacy === 'selected'
                        ? `Solo ${st.targetIds.length} contacto(s)`
                        : `Excepto ${st.targetIds.length}`}
                    </span>
                    <span>Duración: {st.durationHours}h</span>
                    {st.music && <span>🎵 {st.music.title}</span>}
                  </div>
                  <div className="mail-card-actions">
                    <button
                      type="button"
                      className="btn-glass-action glass-interactive"
                      onClick={() => {
                        setEditItem(st);
                        setPrivacy(st.privacy);
                        setTargetIds(st.targetIds || []);
                        setDurationHours(st.durationHours || 24);
                      }}
                    >
                      Configurar
                    </button>
                    <button
                      type="button"
                      className="btn-glass-action danger-ghost glass-interactive"
                      onClick={() => onDeleteStatus(st.id)}
                    >
                      Eliminar
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
};
