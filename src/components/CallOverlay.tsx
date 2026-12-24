import React, { useEffect, useRef, useState } from 'react';
import type { AppSettings } from '../types';

interface IncomingCallBannerProps {
  open: boolean;
  callerName: string;
  modeText: string;
  onDecline: () => void;
  onAccept: () => void;
}

export const IncomingCallBanner: React.FC<IncomingCallBannerProps> = ({
  open,
  callerName,
  modeText,
  onDecline,
  onAccept,
}) => (
  <div
    className={`incoming-banner${open ? ' open' : ''}`}
    role="alertdialog"
    aria-label="Llamada entrante"
  >
    <div className="incoming-info">
      <h4>{callerName || 'Llamada entrante'}</h4>
      <p>{modeText || 'Voz en tiempo real'}</p>
    </div>
    <div className="incoming-btns">
      <button
        className="btn-decline-glass glass-interactive"
        type="button"
        onClick={onDecline}
      >
        Rechazar
      </button>
      <button
        className="btn-accept-glass glass-interactive"
        type="button"
        onClick={onAccept}
      >
        Responder
      </button>
    </div>
  </div>
);

interface CallOverlayProps {
  open: boolean;
  mode: 'audio' | 'video';
  peerName: string;
  peerAvatarData: string;
  timerText: string;
  connectionStatus?: string;
  hasRemoteVideo: boolean;
  hasLocalVideo: boolean;
  isMicMuted: boolean;
  isCamOff: boolean;
  settings: AppSettings;
  callWallpaperVideoUrl: string;
  remoteStream: MediaStream | null;
  localStream: MediaStream | null;
  onOpenCallWallpaperSettings: () => void;
  onToggleMic: () => void;
  onToggleCam: () => void;
  onFlipCamera?: () => void;
  onHangup: () => void;
}

export const CallOverlay: React.FC<CallOverlayProps> = ({
  open,
  mode,
  peerName,
  peerAvatarData,
  timerText,
  connectionStatus,
  hasRemoteVideo,
  hasLocalVideo,
  isMicMuted,
  isCamOff,
  settings,
  callWallpaperVideoUrl,
  remoteStream,
  localStream,
  onOpenCallWallpaperSettings,
  onToggleMic,
  onToggleCam,
  onFlipCamera,
  onHangup,
}) => {
  const callWpVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const localVideoPipRef = useRef<HTMLVideoElement | null>(null);
  const [audioBlocked, setAudioBlocked] = useState(false);

  const isCallWpVideo =
    settings.callWallpaper === 'custom' &&
    settings.customCallWallpaperIsVideo &&
    Boolean(callWallpaperVideoUrl);

  useEffect(() => {
    const v = callWpVideoRef.current;
    if (!v || !isCallWpVideo) return;
    if (open && !settings.pauseVideos) {
      v.play().catch(() => {});
    } else {
      try {
        v.pause();
      } catch {
        // ignore
      }
    }
  }, [open, settings.pauseVideos, isCallWpVideo, callWallpaperVideoUrl]);

  useEffect(() => {
    setAudioBlocked(false);
    const rv = remoteVideoRef.current;
    const ra = remoteAudioRef.current;

    if (rv) {
      rv.srcObject = remoteStream;
      if (remoteStream) {
        rv.muted = true; // audio plays through dedicated <audio> to avoid echo & iOS/Android routing issues
        rv.play().catch(() => {});
      }
    }
    if (ra) {
      ra.srcObject = remoteStream;
      ra.volume = 1;
      ra.muted = false;
      if (remoteStream) {
        ra.play()
          .then(() => setAudioBlocked(false))
          .catch(() => setAudioBlocked(true));
      }
    }
  }, [remoteStream, open]);

  useEffect(() => {
    const lv = localVideoPipRef.current;
    if (!lv) return;
    lv.srcObject = hasLocalVideo ? localStream : null;
    if (hasLocalVideo && localStream) {
      lv.play().catch(() => {});
    }
  }, [localStream, hasLocalVideo]);

  const handleUnlockAudio = () => {
    const ra = remoteAudioRef.current;
    const rv = remoteVideoRef.current;
    if (ra) {
      ra.muted = false;
      ra.play()
        .then(() => setAudioBlocked(false))
        .catch(() => {});
    }
    if (rv && hasRemoteVideo) {
      rv.play().catch(() => {});
    }
  };

  let cwClass = 'call-wallpaper-layer ';
  let cwStyle: React.CSSProperties = {};
  if (isCallWpVideo) {
    cwClass += 'cw-video';
  } else if (settings.callWallpaper === 'custom' && settings.customCallWallpaperData) {
    cwClass += 'cw-custom';
    cwStyle = { backgroundImage: `url("${settings.customCallWallpaperData}")` };
  } else {
    cwClass += `cw-${settings.callWallpaper || 'anim-aurora'}`;
  }

  const peerInitial = (peerName.trim()[0] || 'F').toUpperCase();

  return (
    <div
      className={`call-overlay${open ? ' open' : ''}`}
      aria-label="Llamada activa"
      onClick={audioBlocked ? handleUnlockAudio : undefined}
    >
      <div className={cwClass} style={cwStyle} aria-hidden="true">
        {isCallWpVideo && (
          <video
            ref={callWpVideoRef}
            className="wallpaper-video"
            src={callWallpaperVideoUrl}
            autoPlay
            loop
            muted
            playsInline
          />
        )}
      </div>

      {/* Dedicated remote audio element for reliable voice playback across Chrome/Safari/WebView */}
      <audio ref={remoteAudioRef} autoPlay playsInline style={{ display: 'none' }} />

      <video
        ref={remoteVideoRef}
        className={`remote-video${hasRemoteVideo ? ' visible' : ''}`}
        autoPlay
        playsInline
        muted
      />
      <video
        ref={localVideoPipRef}
        className={`local-video-pip${hasLocalVideo ? ' visible' : ''}`}
        autoPlay
        playsInline
        muted
      />

      <div className="call-top-bar">
        <span className="call-pill-info">
          {mode === 'video' ? 'Videollamada' : 'Llamada de voz'}
          {connectionStatus ? ` · ${connectionStatus}` : ''}
        </span>
        <button
          type="button"
          className="call-pill-info call-pill-btn"
          onClick={onOpenCallWallpaperSettings}
        >
          Fondo
        </button>
      </div>

      {audioBlocked && open && (
        <button
          type="button"
          className="call-audio-unlock-btn"
          onClick={handleUnlockAudio}
        >
          Tocar para activar audio
        </button>
      )}

      <div className="call-stage-bg" style={{ opacity: hasRemoteVideo ? 0 : 1 }}>
        <div className={`call-avatar-ring${remoteStream ? ' connected' : ''}`}>
          {peerAvatarData ? <img src={peerAvatarData} alt={peerName} /> : peerInitial}
        </div>
        <h2 className="call-peer-name">{peerName || 'Conectando…'}</h2>
        <p className="call-timer-text">{timerText || connectionStatus || 'Estableciendo enlace'}</p>
      </div>

      <div className="call-controls-dock">
        <button
          className={`call-ctrl-btn glass-interactive${isMicMuted ? ' active-toggle' : ''}`}
          type="button"
          aria-label={isMicMuted ? 'Activar micrófono' : 'Silenciar micrófono'}
          onClick={onToggleMic}
        >
          <svg viewBox="0 0 24 24">
            <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
            <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
            <line x1="12" y1="19" x2="12" y2="23" />
            <line x1="8" y1="23" x2="16" y2="23" />
            {isMicMuted && <line x1="3" y1="3" x2="21" y2="21" />}
          </svg>
        </button>

        {mode === 'video' && (
          <button
            className={`call-ctrl-btn glass-interactive${isCamOff ? ' active-toggle' : ''}`}
            type="button"
            aria-label={isCamOff ? 'Encender cámara' : 'Apagar cámara'}
            onClick={onToggleCam}
          >
            <svg viewBox="0 0 24 24">
              <polygon points="23 7 16 12 23 17 23 7" />
              <rect x="1" y="5" width="15" height="14" rx="3" ry="3" />
              {isCamOff && <line x1="2" y1="2" x2="22" y2="22" />}
            </svg>
          </button>
        )}

        {mode === 'video' && onFlipCamera && !isCamOff && (
          <button
            className="call-ctrl-btn glass-interactive"
            type="button"
            aria-label="Cambiar cámara"
            onClick={onFlipCamera}
          >
            <svg viewBox="0 0 24 24">
              <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
              <path d="M9.5 13.5a2.5 2.5 0 0 1 4.2-1.8L15 13" />
              <path d="M14.5 13.5a2.5 2.5 0 0 1-4.2 1.8L9 14" />
            </svg>
          </button>
        )}

        <button
          className="call-ctrl-btn hangup glass-interactive"
          type="button"
          aria-label="Colgar"
          onClick={onHangup}
        >
          <svg viewBox="0 0 24 24">
            <path d="M10.68 13.31a16 16 0 0 0 3.41 2.6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.42 19.42 0 0 1-3.33-2.67m-2.67-3.34a19.79 19.79 0 0 1-3.07-8.63A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91" />
            <line x1="23" y1="1" x2="1" y2="23" />
          </svg>
        </button>
      </div>
    </div>
  );
};
