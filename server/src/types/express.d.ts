import type { UserDTO } from './contracts';

declare global {
  namespace Express {
    interface Request {
      user?: UserDTO;
    }
  }
}

export {};
