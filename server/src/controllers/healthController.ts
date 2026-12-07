import type { Request, Response } from 'express';
import { isDatabaseConnected } from '../config/db';
import type { HealthDegradedResponse, HealthOkResponse } from '../types/contracts';

export function getHealth(_req: Request, res: Response): void {
  if (isDatabaseConnected()) {
    const payload: HealthOkResponse = {
      status: 'ok',
      db: 'connected',
      uptimeSec: Math.floor(process.uptime()),
    };
    res.status(200).json(payload);
    return;
  }

  const payload: HealthDegradedResponse = {
    status: 'degraded',
    db: 'disconnected',
  };
  res.status(503).json(payload);
}
