import { io } from 'socket.io-client';

// One shared live connection. useChatSync opens and closes it.
export const socket = io({ autoConnect: false });