import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  WorkshopAnimStyle,
  WorkshopCategory,
  WorkshopCooldowns,
  WorkshopGameItem,
  WorkshopGameTemplate,
  WorkshopIconStyle,
  WorkshopItem,
  WorkshopStickerEntry,
  WorkshopStickerPackItem,
  WorkshopThemeConfig,
  WorkshopThemeItem,
  WorkshopTriviaQuestion,
  WorkshopWordEntry,
  WorkshopFontId,
} from '../types';
import {
  BUILTIN_WORKSHOP_GAMES,
  BUILTIN_WORKSHOP_THEMES,
  formatCooldownRemaining,
  GAME_COOLDOWN_MS,
  isWallpaperImageUrl,
  resolveWallpaperCssValue,
  STICKER_PACK_COOLDOWN_MS,
  THEME_COOLDOWN_MS,
  WORKSHOP_FONT_LABELS,
  WORKSHOP_FONT_STACKS,
  WORKSHOP_WALLPAPER_PRESETS,
} from '../utils/workshopDefaults';
import { CLIENT_ID, compressImageFile, dataUrlToBlobUrl, getSupportedAudioMime, readFileAsDataUrl } from '../utils/media';

interface WorkshopModalProps {
  open: boolean;
  isOnline: boolean;
  myName: string;
  communityItems: WorkshopItem[];
  downloadedIds: Set<string>;
  activeThemeId: string | null;
  cooldowns: WorkshopCooldowns;
  onClose: () => void;
  onDownloadItem: (item: WorkshopItem) => void;
  onApplyTheme: (theme: WorkshopThemeItem | null) => void;
  onPublishItem: (item: WorkshopItem) => void;
  onPlayGame: (game: WorkshopGameItem) => void;
  onToast: (msg: string) => void;
}

const DEFAULT_CUSTOM_THEME: WorkshopThemeConfig = {
  bgPure: '#0b0e17',
  glassBg: 'rgba(18, 24, 42, 0.62)',
  glassBorder: 'rgba(148, 163, 184, 0.28)',
  accentSolid: '#a78bfa',
  accentContrast: '#0b0618',
  textPrimary: '#f8fafc',
  textSecondary: 'rgba(226, 232, 240, 0.72)',
  blurPx: 18,
  font: 'inter',
  iconStyle: 'outline',
  animStyle: 'spring',
  radiusScale: 1,
  isLight: false,
  wallpaper: WORKSHOP_WALLPAPER_PRESETS[7].value,
  wallpaperBlur: 0,
  wallpaperDim: 0.08,
};

export const WorkshopModal: React.FC<WorkshopModalProps> = ({
  open,
  isOnline,
  myName,
  communityItems,
  downloadedIds,
  activeThemeId,
  cooldowns,
  onClose,
  onDownloadItem,
  onApplyTheme,
  onPublishItem,
  onPlayGame,
  onToast,
}) => {
  const [tab, setTab] = useState<WorkshopCategory>('themes');
  const [showCreate, setShowCreate] = useState(false);
  const [onlyInstalled, setOnlyInstalled] = useState(false);
  const [nowTick, setNowTick] = useState(Date.now());

  // Theme creator state
  const [tTitle, setTTitle] = useState('');
  const [tDesc, setTDesc] = useState('');
  const [tCfg, setTCfg] = useState<WorkshopThemeConfig>(DEFAULT_CUSTOM_THEME);
  const themeWpInputRef = useRef<HTMLInputElement | null>(null);

  // Sticker pack creator state
  const [pTitle, setPTitle] = useState('');
  const [pDesc, setPDesc] = useState('');
  const [pStickers, setPStickers] = useState<WorkshopStickerEntry[]>([]);
  const [recStickerIdx, setRecStickerIdx] = useState<number | null>(null);
  const packImgInputRef = useRef<HTMLInputElement | null>(null);
  const packAudioInputRef = useRef<HTMLInputElement | null>(null);
  const audioTargetIdxRef = useRef<number | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const recStreamRef = useRef<MediaStream | null>(null);
  const recChunksRef = useRef<Blob[]>([]);
  const recStartRef = useRef(0);

  // Game creator state
  const [gTitle, setGTitle] = useState('');
  const [gDesc, setGDesc] = useState('');
  const [gTemplate, setGTemplate] = useState<WorkshopGameTemplate>('trivia');
  const [gTriviaQ, setGTriviaQ] = useState('');
  const [gOpts, setGOpts] = useState<[string, string, string, string]>(['', '', '', '']);
  const [gCorrect, setGCorrect] = useState(0);
  const [gTriviaList, setGTriviaList] = useState<WorkshopTriviaQuestion[]>([]);
  const [gPromptText, setGPromptText] = useState('');
  const [gPromptList, setGPromptList] = useState<string[]>([]);
  const [gWord, setGWord] = useState('');
  const [gHint, setGHint] = useState('');
  const [gWordList, setGWordList] = useState<WorkshopWordEntry[]>([]);

  useEffect(() => {
    if (!open) return;
    const id = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [open]);

  useEffect(() => {
    if (!isOnline) {
      setShowCreate(false);
    }
  }, [isOnline]);

  const themeCooldownLeft = Math.max(0, cooldowns.lastThemeAt + THEME_COOLDOWN_MS - nowTick);
  const packCooldownLeft = Math.max(0, cooldowns.lastStickerPackAt + STICKER_PACK_COOLDOWN_MS - nowTick);
  const gameCooldownLeft = Math.max(0, cooldowns.lastGameAt + GAME_COOLDOWN_MS - nowTick);

  const allThemes = useMemo(() => {
    const map = new Map<string, WorkshopThemeItem>();
    BUILTIN_WORKSHOP_THEMES.forEach((t) => map.set(t.id, t));
    communityItems.forEach((it) => {
      if (it.kind === 'theme') map.set(it.id, it);
    });
    const list = Array.from(map.values()).sort((a, b) => b.createdAt - a.createdAt);
    if (!isOnline || onlyInstalled) {
      return list.filter((t) => t.builtin || downloadedIds.has(t.id) || t.authorId === CLIENT_ID);
    }
    return list;
  }, [communityItems, downloadedIds, isOnline, onlyInstalled]);

  const allPacks = useMemo(() => {
    const list = communityItems
      .filter((it): it is WorkshopStickerPackItem => it.kind === 'sticker_pack')
      .sort((a, b) => b.createdAt - a.createdAt);
    if (!isOnline || onlyInstalled) {
      return list.filter((p) => downloadedIds.has(p.id) || p.authorId === CLIENT_ID);
    }
    return list;
  }, [communityItems, downloadedIds, isOnline, onlyInstalled]);

  const allGames = useMemo(() => {
    const map = new Map<string, WorkshopGameItem>();
    BUILTIN_WORKSHOP_GAMES.forEach((g) => map.set(g.id, g));
    communityItems.forEach((it) => {
      if (it.kind === 'game') map.set(it.id, it);
    });
    const list = Array.from(map.values()).sort((a, b) => b.createdAt - a.createdAt);
    if (!isOnline || onlyInstalled) {
      return list.filter((g) => g.builtin || downloadedIds.has(g.id) || g.authorId === CLIENT_ID);
    }
    return list;
  }, [communityItems, downloadedIds, isOnline, onlyInstalled]);

  if (!open) return null;

  const activeCooldown =
    tab === 'themes' ? themeCooldownLeft : tab === 'stickers' ? packCooldownLeft : gameCooldownLeft;

  const handlePublishTheme = () => {
    if (!isOnline) {
      onToast('Necesitas Wi-Fi / internet para publicar en la Workshop');
      return;
    }
    if (themeCooldownLeft > 0) {
      onToast(`Espera ${formatCooldownRemaining(themeCooldownLeft)} para crear otro tema`);
      return;
    }
    if (!tTitle.trim()) {
      onToast('Escribe un nombre para el tema');
      return;
    }
    const item: WorkshopThemeItem = {
      id: `ws_theme_${CLIENT_ID.slice(-5)}_${Date.now().toString(36)}`,
      kind: 'theme',
      title: tTitle.trim().slice(0, 32),
      description: tDesc.trim().slice(0, 90) || 'Tema creado por la comunidad',
      authorId: CLIENT_ID,
      authorName: myName || 'Creador',
      createdAt: Date.now(),
      config: tCfg,
    };
    onPublishItem(item);
    onApplyTheme(item);
    setTTitle('');
    setTDesc('');
    setShowCreate(false);
  };

  const handleThemeWallpaperFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 720, 0.68, 130000);
      setTCfg((p) => ({
        ...p,
        wallpaper: dataUrl,
        wallpaperBlur: p.wallpaperBlur ?? 2,
        wallpaperDim: p.wallpaperDim ?? 0.3,
      }));
      onToast('Fondo de pantalla cargado');
    } catch {
      onToast('No se pudo procesar la imagen de fondo');
    }
  };

  const handleAddPackStickerImg = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 6 - pStickers.length);
    if (!files.length) return;
    for (const f of files) {
      try {
        const data = await compressImageFile(f, 220, 0.7, 90000);
        setPStickers((prev) => [
          ...prev,
          { id: `ps_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`, data },
        ]);
      } catch {
        onToast('No se pudo procesar una imagen');
      }
    }
  };

  const handlePackAudioFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const idx = audioTargetIdxRef.current;
    if (!file || idx === null) return;
    if (file.size > 260000) {
      onToast('Usa un audio corto (≤ 250 KB) para paquetes de la Workshop');
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setPStickers((prev) =>
        prev.map((st, i) => (i === idx ? { ...st, audio: dataUrl, audioDuration: 3 } : st))
      );
      onToast('Audio agregado al sticker');
    } catch {
      onToast('No se pudo cargar el audio');
    }
  };

  const toggleRecordPackAudio = async (idx: number) => {
    if (recStickerIdx !== null) {
      if (recRef.current && recRef.current.state !== 'inactive') {
        try {
          recRef.current.stop();
        } catch {
          // ignore
        }
      }
      setRecStickerIdx(null);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      onToast('Micrófono no disponible; sube un audio corto');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recStreamRef.current = stream;
      recChunksRef.current = [];
      recStartRef.current = Date.now();
      const mime = getSupportedAudioMime();
      const rec = mime
        ? new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 20000 })
        : new MediaRecorder(stream, { audioBitsPerSecond: 20000 });
      recRef.current = rec;
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) recChunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        recStreamRef.current?.getTracks().forEach((t) => t.stop());
        recStreamRef.current = null;
        if (!recChunksRef.current.length) return;
        const dur = Math.max(1, Math.min(5, Math.round((Date.now() - recStartRef.current) / 1000)));
        const blob = new Blob(recChunksRef.current, { type: rec.mimeType || mime || 'audio/webm' });
        if (blob.size > 260000) {
          onToast('Audio demasiado pesado (máx 4–5s)');
          return;
        }
        readFileAsDataUrl(blob)
          .then((audio) => {
            setPStickers((prev) =>
              prev.map((st, i) => (i === idx ? { ...st, audio, audioDuration: dur } : st))
            );
            onToast(`Sonido grabado (${dur}s)`);
          })
          .catch(() => onToast('Error al guardar audio'));
      };
      setRecStickerIdx(idx);
      rec.start(200);
      window.setTimeout(() => {
        if (rec.state !== 'inactive') {
          try {
            rec.stop();
          } catch {
            // ignore
          }
          setRecStickerIdx(null);
        }
      }, 4500);
    } catch {
      onToast('Permiso de micrófono requerido');
    }
  };

  const handlePublishPack = () => {
    if (!isOnline) {
      onToast('Necesitas Wi-Fi / internet para publicar paquetes');
      return;
    }
    if (packCooldownLeft > 0) {
      onToast(`Espera ${formatCooldownRemaining(packCooldownLeft)} para crear otro paquete`);
      return;
    }
    if (!pTitle.trim() || pStickers.length === 0) {
      onToast('Ponle nombre al paquete y agrega al menos 1 sticker');
      return;
    }
    const item: WorkshopStickerPackItem = {
      id: `ws_pack_${CLIENT_ID.slice(-5)}_${Date.now().toString(36)}`,
      kind: 'sticker_pack',
      title: pTitle.trim().slice(0, 32),
      description: pDesc.trim().slice(0, 90) || `${pStickers.length} sticker(s) de la comunidad`,
      authorId: CLIENT_ID,
      authorName: myName || 'Creador',
      createdAt: Date.now(),
      hasAudio: pStickers.some((s) => Boolean(s.audio)),
      stickers: pStickers,
    };
    onPublishItem(item);
    setPTitle('');
    setPDesc('');
    setPStickers([]);
    setShowCreate(false);
  };

  const handlePublishGame = () => {
    if (!isOnline) {
      onToast('Necesitas Wi-Fi / internet para publicar juegos');
      return;
    }
    if (gameCooldownLeft > 0) {
      onToast(`Espera ${formatCooldownRemaining(gameCooldownLeft)} para crear otro juego`);
      return;
    }
    if (!gTitle.trim()) {
      onToast('Escribe un nombre para tu juego');
      return;
    }
    if (gTemplate === 'trivia' && gTriviaList.length === 0) {
      onToast('Agrega al menos 1 pregunta de Trivia');
      return;
    }
    if (gTemplate === 'truth_dare' && gPromptList.length === 0) {
      onToast('Agrega al menos 1 tarjeta de Verdad o Reto');
      return;
    }
    if (gTemplate === 'word_guess' && gWordList.length === 0) {
      onToast('Agrega al menos 1 palabra con pista');
      return;
    }
    const item: WorkshopGameItem = {
      id: `ws_game_${CLIENT_ID.slice(-5)}_${Date.now().toString(36)}`,
      kind: 'game',
      title: gTitle.trim().slice(0, 32),
      description: gDesc.trim().slice(0, 95) || 'Juego creado por la comunidad',
      authorId: CLIENT_ID,
      authorName: myName || 'Creador',
      createdAt: Date.now(),
      template: gTemplate,
      triviaQuestions: gTemplate === 'trivia' ? gTriviaList : undefined,
      prompts: gTemplate === 'truth_dare' ? gPromptList : undefined,
      words: gTemplate === 'word_guess' ? gWordList : undefined,
    };
    onPublishItem(item);
    setGTitle('');
    setGDesc('');
    setGTriviaList([]);
    setGPromptList([]);
    setGWordList([]);
    setShowCreate(false);
  };

  return (
    <div
      className="overlay-backdrop open"
      role="dialog"
      aria-modal="true"
      aria-label="Workshop de Mods"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="glass-sheet-card workshop-sheet">
        <div className="sheet-header">
          <div>
            <h2 className="sheet-title">Workshop de Mods</h2>
            <p className="sheet-subtitle">
              {isOnline
                ? 'Temas, packs de stickers y juegos creados por la comunidad'
                : 'Modo sin Wi-Fi · Solo contenido ya descargado'}
            </p>
          </div>
          <button
            className="icon-circle-btn glass-interactive"
            type="button"
            aria-label="Cerrar"
            onClick={onClose}
          >
            <svg viewBox="0 0 24 24">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {!isOnline && (
          <div className="ws-offline-banner">
            <strong>Sin conexión Wi-Fi / Internet</strong>
            <span>
              No puedes acceder al catálogo online ni publicar mods ahora. Solo puedes aplicar temas y jugar/usar packs que ya descargaste.
            </span>
          </div>
        )}

        <div className="ws-tabs-row">
          {([
            ['themes', 'Temas'],
            ['stickers', 'Stickers'],
            ['games', 'Juegos'],
          ] as [WorkshopCategory, string][]).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`ws-tab-btn${tab === id ? ' active' : ''}`}
              onClick={() => {
                setTab(id);
                setShowCreate(false);
              }}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="ws-toolbar">
          {isOnline && (
            <button
              type="button"
              className={`mini-chip${onlyInstalled ? ' active' : ''}`}
              onClick={() => setOnlyInstalled((v) => !v)}
            >
              {onlyInstalled ? '✓ Descargados' : 'Ver descargados'}
            </button>
          )}
          {tab === 'themes' && activeThemeId && (
            <button
              type="button"
              className="mini-chip"
              onClick={() => onApplyTheme(null)}
            >
              Restaurar original
            </button>
          )}
          {isOnline && (
            <button
              type="button"
              className={`mini-chip${showCreate ? ' danger' : ' active'}`}
              style={{ marginLeft: 'auto' }}
              onClick={() => {
                if (!showCreate && activeCooldown > 0) {
                  onToast(`Tiempo de espera activo: ${formatCooldownRemaining(activeCooldown)}`);
                }
                setShowCreate((v) => !v);
              }}
            >
              {showCreate
                ? 'Cancelar'
                : activeCooldown > 0
                ? `⏳ ${formatCooldownRemaining(activeCooldown)}`
                : `+ Crear ${tab === 'themes' ? 'Tema' : tab === 'stickers' ? 'Pack' : 'Juego'}`}
            </button>
          )}
        </div>

        <div className="ws-scroll-body">
          {/* ============ CREATE FORMS ============ */}
          {showCreate && isOnline && tab === 'themes' && (
            <div className="ws-create-card">
              <div className="ws-cooldown-note">
                Límite antispam: 1 tema cada <strong>10 minutos</strong>.
                {themeCooldownLeft > 0 && ` Disponible en ${formatCooldownRemaining(themeCooldownLeft)}.`}
              </div>
              <div
                className="ws-theme-live-preview"
                style={{
                  backgroundColor: tCfg.bgPure,
                  backgroundImage: tCfg.wallpaper ? resolveWallpaperCssValue(tCfg.wallpaper) : 'none',
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                  borderColor: tCfg.glassBorder,
                  color: tCfg.textPrimary,
                  fontFamily: WORKSHOP_FONT_STACKS[tCfg.font],
                  position: 'relative',
                  overflow: 'hidden',
                }}
              >
                {tCfg.wallpaper && (
                  <div
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      inset: 0,
                      background: tCfg.isLight
                        ? `rgba(255,252,245,${tCfg.wallpaperDim ?? 0.06})`
                        : `rgba(4,6,10,${tCfg.wallpaperDim ?? 0.1})`,
                      backdropFilter: tCfg.wallpaperBlur ? `blur(${tCfg.wallpaperBlur}px)` : undefined,
                      pointerEvents: 'none',
                    }}
                  />
                )}
                <div
                  className="ws-theme-live-bubble"
                  style={{
                    position: 'relative',
                    zIndex: 1,
                    background: tCfg.glassBg,
                    borderColor: tCfg.glassBorder,
                    backdropFilter: `blur(${tCfg.blurPx}px)`,
                    fontFamily: WORKSHOP_FONT_STACKS[tCfg.font],
                  }}
                >
                  <span style={{ color: tCfg.textPrimary, fontWeight: 700, display: 'block' }}>
                    {tTitle || 'Vista previa del tema'}
                  </span>
                  <span style={{ color: tCfg.textSecondary, fontSize: '0.72rem' }}>
                    {WORKSHOP_FONT_LABELS[tCfg.font]} · blur {tCfg.blurPx}px
                  </span>
                </div>
                <span
                  className="ws-theme-live-pill"
                  style={{
                    position: 'relative',
                    zIndex: 1,
                    background: tCfg.accentSolid,
                    color: tCfg.accentContrast,
                    fontFamily: WORKSHOP_FONT_STACKS[tCfg.font],
                  }}
                >
                  Acento
                </span>
              </div>

              <input
                className="glass-input"
                placeholder="Nombre del tema (ej. Cristal Violeta)"
                maxLength={32}
                value={tTitle}
                onChange={(e) => setTTitle(e.target.value)}
              />
              <input
                className="glass-input"
                placeholder="Descripción corta"
                maxLength={90}
                value={tDesc}
                onChange={(e) => setTDesc(e.target.value)}
              />

              <div className="ws-color-grid">
                <label>
                  Fondo
                  <input
                    type="color"
                    value={tCfg.bgPure}
                    onChange={(e) => setTCfg((p) => ({ ...p, bgPure: e.target.value }))}
                  />
                </label>
                <label>
                  Acento
                  <input
                    type="color"
                    value={tCfg.accentSolid}
                    onChange={(e) => setTCfg((p) => ({ ...p, accentSolid: e.target.value }))}
                  />
                </label>
                <label>
                  Texto
                  <input
                    type="color"
                    value={tCfg.textPrimary}
                    onChange={(e) => setTCfg((p) => ({ ...p, textPrimary: e.target.value }))}
                  />
                </label>
                <label>
                  Botón txt
                  <input
                    type="color"
                    value={tCfg.accentContrast}
                    onChange={(e) => setTCfg((p) => ({ ...p, accentContrast: e.target.value }))}
                  />
                </label>
              </div>

              <div className="ws-select-row">
                <label>
                  Fuente
                  <select
                    className="glass-input"
                    value={tCfg.font}
                    onChange={(e) => setTCfg((p) => ({ ...p, font: e.target.value as WorkshopFontId }))}
                  >
                    {Object.entries(WORKSHOP_FONT_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>{lbl}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Íconos
                  <select
                    className="glass-input"
                    value={tCfg.iconStyle}
                    onChange={(e) => setTCfg((p) => ({ ...p, iconStyle: e.target.value as WorkshopIconStyle }))}
                  >
                    <option value="outline">Trazo fino</option>
                    <option value="rounded">Redondeado</option>
                    <option value="bold">Grueso</option>
                    <option value="minimal">Minimal</option>
                  </select>
                </label>
              </div>

              <div className="ws-select-row">
                <label>
                  Animación
                  <select
                    className="glass-input"
                    value={tCfg.animStyle}
                    onChange={(e) => setTCfg((p) => ({ ...p, animStyle: e.target.value as WorkshopAnimStyle }))}
                  >
                    <option value="spring">Elástica suave</option>
                    <option value="snappy">Rápida</option>
                    <option value="float">Flotante</option>
                    <option value="minimal">Mínima</option>
                  </select>
                </label>
                <label>
                  Desenfoque glass ({tCfg.blurPx}px)
                  <input
                    type="range"
                    min={4}
                    max={28}
                    value={tCfg.blurPx}
                    onChange={(e) => setTCfg((p) => ({ ...p, blurPx: Number(e.target.value) }))}
                  />
                </label>
                <label>
                  Modo
                  <select
                    className="glass-input"
                    value={tCfg.isLight ? 'light' : 'dark'}
                    onChange={(e) => setTCfg((p) => ({ ...p, isLight: e.target.value === 'light' }))}
                  >
                    <option value="dark">Oscuro</option>
                    <option value="light">Claro</option>
                  </select>
                </label>
              </div>

              <div className="ws-wp-section">
                <div className="ws-wp-head">
                  <span>Fondo de pantalla</span>
                  <div className="chip-row">
                    <input
                      ref={themeWpInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleThemeWallpaperFile}
                    />
                    <button
                      type="button"
                      className="mini-chip active"
                      onClick={() => {
                        if (themeWpInputRef.current) {
                          themeWpInputRef.current.value = '';
                          themeWpInputRef.current.click();
                        }
                      }}
                    >
                      🖼 Subir imagen
                    </button>
                    {tCfg.wallpaper && (
                      <button
                        type="button"
                        className="mini-chip danger"
                        onClick={() => setTCfg((p) => ({ ...p, wallpaper: '' }))}
                      >
                        Quitar
                      </button>
                    )}
                  </div>
                </div>

                <div className="ws-wp-preset-grid">
                  {WORKSHOP_WALLPAPER_PRESETS.map((wp) => {
                    const selected = (tCfg.wallpaper || '') === wp.value;
                    return (
                      <button
                        key={wp.id}
                        type="button"
                        className={`ws-wp-swatch${selected ? ' active' : ''}`}
                        style={{
                          background: wp.value || tCfg.bgPure,
                          backgroundSize: wp.id === 'cyber_matrix' ? '12px 12px, 12px 12px, cover, cover' : 'cover',
                        }}
                        title={wp.label}
                        onClick={() =>
                          setTCfg((p) => ({
                            ...p,
                            wallpaper: wp.value,
                            wallpaperBlur: 0,
                            wallpaperDim: wp.isLight ? 0.04 : 0.08,
                          }))
                        }
                      >
                        <span>{wp.label}</span>
                      </button>
                    );
                  })}
                </div>

                {tCfg.wallpaper && (
                  <div className="ws-select-row">
                    <label>
                      Desenfoque fondo ({tCfg.wallpaperBlur ?? 0}px)
                      <input
                        type="range"
                        min={0}
                        max={16}
                        value={tCfg.wallpaperBlur ?? 0}
                        onChange={(e) => setTCfg((p) => ({ ...p, wallpaperBlur: Number(e.target.value) }))}
                      />
                    </label>
                    <label>
                      {tCfg.isLight ? 'Aclarar' : 'Oscurecer'} ({Math.round((tCfg.wallpaperDim ?? 0.08) * 100)}%)
                      <input
                        type="range"
                        min={0}
                        max={75}
                        value={Math.round((tCfg.wallpaperDim ?? 0.08) * 100)}
                        onChange={(e) => setTCfg((p) => ({ ...p, wallpaperDim: Number(e.target.value) / 100 }))}
                      />
                    </label>
                  </div>
                )}
              </div>

              <button
                type="button"
                className="btn-glass-action primary glass-interactive"
                disabled={themeCooldownLeft > 0}
                onClick={handlePublishTheme}
              >
                {themeCooldownLeft > 0
                  ? `Espera ${formatCooldownRemaining(themeCooldownLeft)}`
                  : 'Publicar y Aplicar Tema'}
              </button>
            </div>
          )}

          {showCreate && isOnline && tab === 'stickers' && (
            <div className="ws-create-card">
              <div className="ws-cooldown-note">
                Límite antispam: 1 paquete de stickers cada <strong>2 horas</strong>.
                {packCooldownLeft > 0 && ` Disponible en ${formatCooldownRemaining(packCooldownLeft)}.`}
              </div>
              <input
                className="glass-input"
                placeholder="Nombre del paquete (ej. Memes con Audio)"
                maxLength={32}
                value={pTitle}
                onChange={(e) => setPTitle(e.target.value)}
              />
              <input
                className="glass-input"
                placeholder="Descripción corta"
                maxLength={90}
                value={pDesc}
                onChange={(e) => setPDesc(e.target.value)}
              />
              <input
                ref={packImgInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={handleAddPackStickerImg}
              />
              <input
                ref={packAudioInputRef}
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={handlePackAudioFile}
              />
              <button
                type="button"
                className="btn-glass-action glass-interactive"
                disabled={pStickers.length >= 6}
                onClick={() => {
                  if (packImgInputRef.current) {
                    packImgInputRef.current.value = '';
                    packImgInputRef.current.click();
                  }
                }}
              >
                + Agregar imagen ({pStickers.length}/6)
              </button>

              {pStickers.length > 0 && (
                <div className="ws-pack-editor-list">
                  {pStickers.map((st, idx) => (
                    <div key={st.id} className="ws-pack-editor-item">
                      <img src={st.data} alt={`Sticker ${idx + 1}`} />
                      <div className="ws-pack-editor-actions">
                        <button
                          type="button"
                          className={`mini-chip${recStickerIdx === idx ? ' danger' : ''}`}
                          onClick={() => toggleRecordPackAudio(idx)}
                        >
                          {recStickerIdx === idx ? '⏹ Parar' : '🎙 Grabar'}
                        </button>
                        <button
                          type="button"
                          className="mini-chip"
                          onClick={() => {
                            audioTargetIdxRef.current = idx;
                            if (packAudioInputRef.current) {
                              packAudioInputRef.current.value = '';
                              packAudioInputRef.current.click();
                            }
                          }}
                        >
                          🎵 Audio
                        </button>
                        {st.audio && (
                          <button
                            type="button"
                            className="mini-chip active"
                            onClick={() => {
                              new Audio(dataUrlToBlobUrl(st.audio!)).play().catch(() => {});
                            }}
                          >
                            ▶
                          </button>
                        )}
                        <button
                          type="button"
                          className="mini-chip danger"
                          onClick={() => setPStickers((prev) => prev.filter((_, i) => i !== idx))}
                        >
                          ×
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                className="btn-glass-action primary glass-interactive"
                disabled={packCooldownLeft > 0}
                onClick={handlePublishPack}
              >
                {packCooldownLeft > 0
                  ? `Espera ${formatCooldownRemaining(packCooldownLeft)}`
                  : 'Publicar Paquete en la Workshop'}
              </button>
            </div>
          )}

          {showCreate && isOnline && tab === 'games' && (
            <div className="ws-create-card">
              <div className="ws-cooldown-note">
                Límite antispam: 1 juego cada <strong>2 horas</strong>.
                {gameCooldownLeft > 0 && ` Disponible en ${formatCooldownRemaining(gameCooldownLeft)}.`}
              </div>
              <input
                className="glass-input"
                placeholder="Nombre del juego"
                maxLength={32}
                value={gTitle}
                onChange={(e) => setGTitle(e.target.value)}
              />
              <input
                className="glass-input"
                placeholder="Descripción corta"
                maxLength={95}
                value={gDesc}
                onChange={(e) => setGDesc(e.target.value)}
              />
              <div className="chip-row">
                {([
                  ['trivia', 'Trivia'],
                  ['truth_dare', 'Verdad o Reto'],
                  ['word_guess', 'Adivina Palabra'],
                ] as [WorkshopGameTemplate, string][]).map(([tpl, lbl]) => (
                  <button
                    key={tpl}
                    type="button"
                    className={`mini-chip${gTemplate === tpl ? ' active' : ''}`}
                    onClick={() => setGTemplate(tpl)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              {gTemplate === 'trivia' && (
                <div className="ws-builder-sub">
                  <input
                    className="glass-input"
                    placeholder="Pregunta..."
                    value={gTriviaQ}
                    onChange={(e) => setGTriviaQ(e.target.value)}
                  />
                  <div className="ws-opts-grid">
                    {gOpts.map((opt, idx) => (
                      <input
                        key={idx}
                        className="glass-input"
                        placeholder={`Opción ${idx + 1}${gCorrect === idx ? ' (correcta)' : ''}`}
                        value={opt}
                        onChange={(e) => {
                          const next = [...gOpts] as [string, string, string, string];
                          next[idx] = e.target.value;
                          setGOpts(next);
                        }}
                      />
                    ))}
                  </div>
                  <div className="chip-row">
                    {[0, 1, 2, 3].map((i) => (
                      <button
                        key={i}
                        type="button"
                        className={`mini-chip${gCorrect === i ? ' active' : ''}`}
                        onClick={() => setGCorrect(i)}
                      >
                        Correcta: #{i + 1}
                      </button>
                    ))}
                    <button
                      type="button"
                      className="mini-chip active"
                      onClick={() => {
                        if (!gTriviaQ.trim() || gOpts.some((o) => !o.trim())) {
                          onToast('Completa la pregunta y las 4 opciones');
                          return;
                        }
                        setGTriviaList((p) => [
                          ...p,
                          {
                            q: gTriviaQ.trim(),
                            options: gOpts.map((o) => o.trim()) as [string, string, string, string],
                            correctIdx: gCorrect,
                          },
                        ]);
                        setGTriviaQ('');
                        setGOpts(['', '', '', '']);
                      }}
                    >
                      + Añadir ({gTriviaList.length})
                    </button>
                  </div>
                </div>
              )}

              {gTemplate === 'truth_dare' && (
                <div className="ws-builder-sub">
                  <input
                    className="glass-input"
                    placeholder="Ej. RETO: Manda un audio cantando 3 segundos"
                    value={gPromptText}
                    onChange={(e) => setGPromptText(e.target.value)}
                  />
                  <button
                    type="button"
                    className="mini-chip active"
                    onClick={() => {
                      if (!gPromptText.trim()) return;
                      setGPromptList((p) => [...p, gPromptText.trim()]);
                      setGPromptText('');
                    }}
                  >
                    + Añadir tarjeta ({gPromptList.length})
                  </button>
                </div>
              )}

              {gTemplate === 'word_guess' && (
                <div className="ws-builder-sub">
                  <input
                    className="glass-input"
                    placeholder="Palabra secreta (sin espacios)"
                    value={gWord}
                    onChange={(e) => setGWord(e.target.value.toUpperCase().replace(/\s+/g, ''))}
                  />
                  <input
                    className="glass-input"
                    placeholder="Pista"
                    value={gHint}
                    onChange={(e) => setGHint(e.target.value)}
                  />
                  <button
                    type="button"
                    className="mini-chip active"
                    onClick={() => {
                      if (!gWord.trim() || !gHint.trim()) return;
                      setGWordList((p) => [...p, { word: gWord.trim(), hint: gHint.trim() }]);
                      setGWord('');
                      setGHint('');
                    }}
                  >
                    + Añadir palabra ({gWordList.length})
                  </button>
                </div>
              )}

              <button
                type="button"
                className="btn-glass-action primary glass-interactive"
                disabled={gameCooldownLeft > 0}
                onClick={handlePublishGame}
              >
                {gameCooldownLeft > 0
                  ? `Espera ${formatCooldownRemaining(gameCooldownLeft)}`
                  : 'Publicar Juego en la Workshop'}
              </button>
            </div>
          )}

          {/* ============ ITEM LISTS ============ */}
          {tab === 'themes' && (
            <div className="ws-grid">
              {allThemes.map((t) => {
                const installed = Boolean(t.builtin || downloadedIds.has(t.id) || t.authorId === CLIENT_ID);
                const isActive = activeThemeId === t.id;
                return (
                  <div key={t.id} className={`ws-item-card${isActive ? ' active' : ''}`}>
                    <div
                      className="ws-theme-swatch-bar"
                      style={{
                        backgroundColor: t.config.bgPure,
                        backgroundImage: t.config.wallpaper
                          ? resolveWallpaperCssValue(t.config.wallpaper)
                          : 'none',
                        backgroundSize:
                          t.config.wallpaper &&
                          t.config.wallpaper.includes('linear-gradient(') &&
                          t.config.wallpaper.includes('1px')
                            ? '16px 16px, 16px 16px, cover, cover'
                            : 'cover',
                        backgroundPosition: 'center',
                        borderColor: t.config.glassBorder,
                      }}
                    >
                      <span
                        className="ws-swatch-dot"
                        style={{ background: t.config.accentSolid }}
                      />
                      <span
                        className="ws-swatch-glass"
                        style={{
                          background: t.config.glassBg,
                          borderColor: t.config.glassBorder,
                          color: t.config.textPrimary,
                          fontFamily: WORKSHOP_FONT_STACKS[t.config.font],
                        }}
                      >
                        Aa
                      </span>
                    </div>
                    <div className="ws-item-body">
                      <strong style={{ fontFamily: WORKSHOP_FONT_STACKS[t.config.font] }}>
                        {t.title}
                      </strong>
                      <p style={{ fontFamily: WORKSHOP_FONT_STACKS[t.config.font] }}>
                        {t.description}
                      </p>
                      <div className="ws-item-meta">
                        <span>{t.authorName}</span>
                        <span>
                          {WORKSHOP_FONT_LABELS[t.config.font].split(' ')[0]}
                          {t.config.wallpaper
                            ? isWallpaperImageUrl(t.config.wallpaper)
                              ? ' · Img'
                              : ' · Fondo'
                            : ''}
                          {' · '}
                          {t.config.blurPx}px
                        </span>
                      </div>
                    </div>
                    <div className="ws-item-actions">
                      {installed ? (
                        <button
                          type="button"
                          className={`btn-glass-action${isActive ? '' : ' primary'} glass-interactive`}
                          onClick={() => onApplyTheme(isActive ? null : t)}
                        >
                          {isActive ? 'Quitar' : 'Aplicar'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn-glass-action primary glass-interactive"
                          disabled={!isOnline}
                          onClick={() => onDownloadItem(t)}
                        >
                          Descargar
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
              {allThemes.length === 0 && (
                <div className="ws-empty-state">No hay temas descargados para mostrar.</div>
              )}
            </div>
          )}

          {tab === 'stickers' && (
            <div className="ws-grid">
              {allPacks.map((p) => {
                const installed = Boolean(downloadedIds.has(p.id) || p.authorId === CLIENT_ID);
                return (
                  <div key={p.id} className="ws-item-card">
                    <div className="ws-pack-preview-row">
                      {p.stickers.slice(0, 4).map((st) => (
                        <img key={st.id} src={st.data} alt="" />
                      ))}
                    </div>
                    <div className="ws-item-body">
                      <strong>
                        {p.title} {p.hasAudio ? '🔊' : ''}
                      </strong>
                      <p>{p.description}</p>
                      <div className="ws-item-meta">
                        <span>{p.authorName}</span>
                        <span>{p.stickers.length} sticker(s)</span>
                      </div>
                    </div>
                    <div className="ws-item-actions">
                      <button
                        type="button"
                        className={`btn-glass-action${installed ? '' : ' primary'} glass-interactive`}
                        disabled={installed || !isOnline}
                        onClick={() => onDownloadItem(p)}
                      >
                        {installed ? '✓ Instalado' : 'Descargar'}
                      </button>
                    </div>
                  </div>
                );
              })}
              {allPacks.length === 0 && (
                <div className="ws-empty-state">
                  {isOnline
                    ? 'Aún no hay paquetes de la comunidad en línea. ¡Crea el primero (con o sin audio)!'
                    : 'No tienes paquetes de stickers descargados.'}
                </div>
              )}
            </div>
          )}

          {tab === 'games' && (
            <div className="ws-grid">
              {allGames.map((g) => {
                const installed = Boolean(g.builtin || downloadedIds.has(g.id) || g.authorId === CLIENT_ID);
                return (
                  <div key={g.id} className="ws-item-card">
                    <div className="ws-item-body">
                      <strong>{g.title}</strong>
                      <p>{g.description}</p>
                      <div className="ws-item-meta">
                        <span>{g.authorName}</span>
                        <span>
                          {g.template === 'trivia'
                            ? 'Trivia'
                            : g.template === 'truth_dare'
                            ? 'Verdad / Reto'
                            : 'Palabras'}
                        </span>
                      </div>
                    </div>
                    <div className="ws-item-actions">
                      {installed ? (
                        <button
                          type="button"
                          className="btn-glass-action primary glass-interactive"
                          onClick={() => {
                            onClose();
                            onPlayGame(g);
                          }}
                        >
                          Jugar
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn-glass-action primary glass-interactive"
                          disabled={!isOnline}
                          onClick={() => onDownloadItem(g)}
                        >
                          Descargar
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
