import React, { useEffect, useRef, useState } from 'react';
import type { UserStatusItem } from '../types';
import { CLIENT_ID, dataUrlToBlobUrl, formatChatTimeShort } from '../utils/media';
import { MiniAvatar } from './Avatar';

interface StatusViewerModalProps {
  open: boolean;
  items: UserStatusItem[];
  startIndex: number;
  onClose: () => void;
  onEditStatus: (status: UserStatusItem) => void;
  onDeleteStatus: (statusId: string) => void;
  onReplyAuthor: (authorId: string, authorName: string) => void;
}

function formatExpiry(expiresAt: number): string {
  const diff = expiresAt - Date.now();
  if (diff <= 0) return 'Expira pronto';
  const hrs = Math.floor(diff / 3600000);
  const mins = Math.floor((diff % 3600000) / 60000);
  if (hrs >= 24) return `Expira en ${Math.ceil(hrs / 24)}d`;
  if (hrs > 0) return `Expira en ${hrs}h`;
  return `Expira en ${Math.max(1, mins)}m`;
}

export const StatusViewerModal: React.FC<StatusViewerModalProps> = ({
  open,
  items,
  startIndex,
  onClose,
  onEditStatus,
  onDeleteStatus,
  onReplyAuthor,
}) => {
  const [idx, setIdx] = useState(startIndex);
  const [muted, setMuted] = useState(false);
  const [progress, setProgress] = useState(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (open) {
      setIdx(Math.min(Math.max(0, startIndex), Math.max(0, items.length - 1)));
      setProgress(0);
    }
  }, [open, startIndex, items.length]);

  const current = items[idx] || null;

  useEffect(() => {
    if (!open || !current) {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      return;
    }

    // Play music preview if attached
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (current.music?.previewUrl) {
      const src = current.music.previewUrl.startsWith('data:')
        ? dataUrlToBlobUrl(current.music.previewUrl)
        : current.music.previewUrl;
      const a = new Audio(src);
      a.loop = true;
      a.muted = muted;
      a.volume = 0.72;
      audioRef.current = a;
      a.play().catch(() => {});
    }

    const durationMs = current.music
      ? 15000
      : current.kind === 'video'
      ? Math.max(5000, Math.min(30000, (current.mediaDuration || 10) * 1000))
      : 7500;
    const startedAt = Date.now();
    setProgress(0);
    const timer = window.setInterval(() => {
      const pct = Math.min(100, ((Date.now() - startedAt) / durationMs) * 100);
      setProgress(pct);
      if (pct >= 100) {
        if (idx < items.length - 1) {
          setIdx((p) => p + 1);
        } else {
          onClose();
        }
      }
    }, 80);

    return () => {
      window.clearInterval(timer);
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, [open, current?.id, idx, items.length, onClose]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.muted = muted;
    if (videoRef.current) {
      videoRef.current.muted = current?.music ? true : muted;
    }
  }, [muted, current?.music]);

  if (!open || !current) return null;

  const isMine = current.authorId === CLIENT_ID;

  return (
    <div
      className="status-viewer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Estado de ${current.authorName}`}
    >
      <div
        className="status-viewer-card"
        style={{
          background: current.kind === 'image' || current.kind === 'video' ? '#040406' : current.bgStyle,
          color: current.textColor || '#ffffff',
        }}
      >
        {current.kind === 'image' && current.mediaData && (
          <img src={current.mediaData} alt="" className="status-viewer-img" />
        )}
        {current.kind === 'video' && current.mediaData && (
          <video
            ref={videoRef}
            src={dataUrlToBlobUrl(current.mediaData)}
            className="status-viewer-img"
            autoPlay
            loop
            playsInline
            muted={current.music ? true : muted}
          />
        )}
        <div className="status-viewer-scrim" />

        {/* Progress Bars */}
        <div className="status-progress-row">
          {items.map((it, i) => (
            <div key={it.id} className="status-progress-track">
              <div
                className="status-progress-fill"
                style={{
                  width: i < idx ? '100%' : i === idx ? `${progress}%` : '0%',
                }}
              />
            </div>
          ))}
        </div>

        {/* Header */}
        <div className="status-viewer-head">
          <div className="status-viewer-author">
            <MiniAvatar
              profile={{
                clientId: current.authorId,
                name: current.authorName,
                avatarData: current.authorAvatar || '',
                framePreset: current.authorFrame || 'none',
              }}
              size={38}
            />
            <div>
              <strong>{isMine ? 'Tu Estado' : current.authorName}</strong>
              <span>
                {formatChatTimeShort(current.createdAt)} · {formatExpiry(current.expiresAt)}
                {isMine &&
                  ` · ${
                    current.privacy === 'all'
                      ? 'Todos'
                      : current.privacy === 'selected'
                      ? `${current.targetIds.length} elegidos`
                      : `Excepto ${current.targetIds.length}`
                  }`}
              </span>
            </div>
          </div>
          <div className="chip-row">
            {(current.music || current.kind === 'video') && (
              <button
                type="button"
                className="status-ctrl-btn"
                aria-label={muted ? 'Activar sonido' : 'Silenciar'}
                onClick={() => setMuted((m) => !m)}
              >
                {muted ? '🔇' : '🔊'}
              </button>
            )}
            <button
              type="button"
              className="status-ctrl-btn"
              aria-label="Cerrar"
              onClick={onClose}
            >
              ×
            </button>
          </div>
        </div>

        {/* Tap zones */}
        <div className="status-tap-zones">
          <button
            type="button"
            className="status-tap-prev"
            aria-label="Anterior"
            onClick={() => setIdx((p) => Math.max(0, p - 1))}
          />
          <button
            type="button"
            className="status-tap-next"
            aria-label="Siguiente"
            onClick={() => {
              if (idx < items.length - 1) setIdx((p) => p + 1);
              else onClose();
            }}
          />
        </div>

        {/* Text & Music Content */}
        <div className="status-viewer-content">
          {current.text && (
            <p
              className={
                current.kind === 'image' || current.kind === 'video'
                  ? 'status-caption'
                  : 'status-big-text'
              }
            >
              {current.text}
            </p>
          )}
          {current.music && (
            <div className="status-music-chip viewer">
              {current.music.artworkUrl && (
                <img src={current.music.artworkUrl} alt="" />
              )}
              <span>
                🎵 {current.music.title} · {current.music.artist}
              </span>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="status-viewer-footer">
          {isMine ? (
            <>
              <button
                type="button"
                className="status-footer-btn"
                onClick={() => {
                  onClose();
                  onEditStatus(current);
                }}
              >
                ⚙ Configurar
              </button>
              <button
                type="button"
                className="status-footer-btn danger"
                onClick={() => {
                  onDeleteStatus(current.id);
                  if (items.length <= 1) onClose();
                }}
              >
                Eliminar
              </button>
            </>
          ) : (
            <button
              type="button"
              className="status-footer-btn"
              onClick={() => {
                onClose();
                onReplyAuthor(current.authorId, current.authorName);
              }}
            >
              💬 Responder al Estado
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
