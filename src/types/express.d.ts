declare global {
  namespace Express {
    interface Request {
      user?: { userId: string; email: string; role: string };
      anonymousDeviceId?: string;
    }
  }
}

export {};
