import { Router } from 'express';
import { getRoomMessages } from '../controllers/messageController';
import { createRoom, listRooms } from '../controllers/roomController';
import { requireAuth } from '../middleware/auth';
import { validateBody, validateQuery } from '../middleware/validate';
import { getRoomMessagesQuerySchema } from '../services/messageService';
import { createRoomSchema } from '../services/roomService';

export const roomRouter = Router();

roomRouter.use(requireAuth);

roomRouter.get('/', listRooms);
roomRouter.post('/', validateBody(createRoomSchema), createRoom);
roomRouter.get('/:roomId/messages', validateQuery(getRoomMessagesQuerySchema), getRoomMessages);
