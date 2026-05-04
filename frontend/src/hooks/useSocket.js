import { useEffect, useRef } from 'react';
import { getSocket } from '../lib/socket';

/**
 * Subscribe to a socket event and auto-unsubscribe on unmount.
 */
export function useSocketEvent(event, handler) {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    const socket = getSocket();
    const cb = (...args) => handlerRef.current(...args);
    socket.on(event, cb);
    return () => socket.off(event, cb);
  }, [event]);
}
