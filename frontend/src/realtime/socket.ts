import { io } from 'socket.io-client';
import { resolveApiBaseUrl } from '../api/api';

const socketUrl = resolveApiBaseUrl();

export const socket = io(socketUrl, {
  autoConnect: false,
  transports: ['websocket'],
});
