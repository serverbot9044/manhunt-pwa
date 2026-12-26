import { useCallback, useEffect, useRef, useState } from 'react';
import type { RoomStateSnapshot, WalkieClip, WSClientMessage, WSServerMessage } from '@shared/types';
import type { SavedSession } from '../lib/api';

interface Options {
  session: SavedSession | null;
  onState: (snap: RoomStateSnapshot) => void;
  onWalkie: (clip: WalkieClip) => void;
  onFloor: (speaker: RoomStateSnapshot['activeSpeaker']) => void;
  onRoleReveal: () => void;
  onError: (msg: string) => void;
}

export function useGameSocket({ session, onState, onWalkie, onFloor, onRoleReveal, onError }: Options) {
  const wsRef = useRef<WebSocket | null>(null);
  const [connected, setConnected] = useState(false);
  const callbacks = useRef({ onState, onWalkie, onFloor, onRoleReveal, onError });
  callbacks.current = { onState, onWalkie, onFloor, onRoleReveal, onError };

  useEffect(() => {
    if (!session) {
      setConnected(false);
      return;
    }

    let closed = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      if (closed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        setConnected(true);
        ws.send(
          JSON.stringify({
            type: 'auth',
            payload: {
              roomCode: session.roomCode,
              playerId: session.playerId,
              sessionToken: session.sessionToken,
            },
          })
        );
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as WSServerMessage;
          if (msg.type === 'state') callbacks.current.onState(msg.payload);
          else if (msg.type === 'walkie') callbacks.current.onWalkie(msg.payload);
          else if (msg.type === 'walkie_floor') callbacks.current.onFloor(msg.payload);
          else if (msg.type === 'role_reveal') callbacks.current.onRoleReveal();
          else if (msg.type === 'error') callbacks.current.onError(String(msg.payload));
        } catch {
          // ignore malformed
        }
      };

      ws.onclose = () => {
        setConnected(false);
        wsRef.current = null;
        if (!closed) {
          reconnectTimer = window.setTimeout(connect, 1800);
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      closed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [session?.roomCode, session?.playerId, session?.sessionToken]);

  const send = useCallback((msg: WSClientMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
      return true;
    }
    return false;
  }, []);

  return { connected, send };
}
