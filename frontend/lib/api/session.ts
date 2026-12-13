// Lưu token phía trình duyệt. Có thể đổi sang cookie httpOnly khi backend hỗ trợ.
const ACCESS = "docai.accessToken";
const REFRESH = "docai.refreshToken";

function safe<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

export const session = {
  get accessToken(): string | null {
    return safe(() => localStorage.getItem(ACCESS), null);
  },
  get refreshToken(): string | null {
    return safe(() => localStorage.getItem(REFRESH), null);
  },
  save(accessToken: string, refreshToken?: string) {
    safe(() => {
      localStorage.setItem(ACCESS, accessToken);
      if (refreshToken) localStorage.setItem(REFRESH, refreshToken);
    }, undefined);
  },
  clear() {
    safe(() => {
      localStorage.removeItem(ACCESS);
      localStorage.removeItem(REFRESH);
    }, undefined);
  },
};

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
