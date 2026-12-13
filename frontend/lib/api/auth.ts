import type { User } from "../types";
import { session } from "./session";
import type {
  ApiResponse,
  LoginApiResponse,
  LoginRequest,
  RegisterApiResponse,
  RegisterRequest,
  UserResponseData,
} from "./types";

/**
 * Lấy API Base URL từ biến môi trường NEXT_PUBLIC_API_BASE_URL.
 * Mặc định: http://localhost:8080/be_aifile/api/v1
 */
function getApiBaseUrl(): string {
  const envUrl = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
  if (envUrl) {
    const clean = envUrl.replace(/\/$/, "");
    return clean.endsWith("/api/v1") ? clean : `${clean}/api/v1`;
  }
  return "http://localhost:8080/be_aifile/api/v1";
}

export const API_BASE_URL = getApiBaseUrl();

export const AUTH_ENDPOINTS = {
  LOGIN: `${API_BASE_URL}/auth/login`,
  REGISTER: `${API_BASE_URL}/auth/register`,
  USERS_ME: `${API_BASE_URL}/users/me`,
} as const;

/**
 * Chuẩn hóa dữ liệu user từ backend Spring Boot sang interface User của frontend.
 */
export function mapBackendUser(raw: any, fallbackEmail = ""): User {
  const email = String(raw?.email ?? fallbackEmail ?? "");
  const username = String(raw?.username ?? (email ? email.split("@")[0] : "user"));
  const roleRaw = String(raw?.roleName ?? raw?.role ?? "USER").toUpperCase();
  const role = roleRaw === "ADMIN" ? "ADMIN" : "USER";
  const statusRaw = String(raw?.status ?? "ACTIVE").toUpperCase();
  const status = statusRaw === "LOCKED" ? "LOCKED" : "ACTIVE";

  return {
    id: String(raw?.id ?? raw?.userId ?? "1"),
    username,
    email,
    fullName: String(raw?.fullName ?? raw?.name ?? username),
    role,
    status,
    createdAt: String(raw?.createdAt ?? new Date().toISOString()),
  };
}

/**
 * Helper gửi request JSON tới API Auth và tự động bóc tách ApiResponse.
 */
async function postAuth<TReq, TRes>(url: string, body: TReq): Promise<ApiResponse<TRes>> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error(`Không thể kết nối đến máy chủ (${url}). Vui lòng kiểm tra backend và kết nối mạng.`);
  }

  let json: ApiResponse<TRes> | null = null;
  try {
    json = (await res.json()) as ApiResponse<TRes>;
  } catch {
    // Không parse được JSON
  }

  // Nếu backend trả về ApiResponse { code, message, data }
  if (json) {
    // Code 1000, 200, 0 là mã thành công; các mã khác (như 1004) là lỗi
    if (json.code !== undefined && json.code !== 1000 && json.code !== 200 && json.code !== 0) {
      throw new Error(json.message || "Yêu cầu không thành công");
    }

    if (!res.ok) {
      throw new Error(json.message || `Lỗi ${res.status}: Yêu cầu thất bại`);
    }

    return json;
  }

  if (!res.ok) {
    throw new Error(`Lỗi máy chủ (${res.status})`);
  }

  throw new Error("Không nhận được dữ liệu hợp lệ từ máy chủ");
}

export const authApi = {
  /**
   * Gọi API Đăng nhập: POST /auth/login
   * Body: { email, password }
   */
  login(data: LoginRequest): Promise<LoginApiResponse> {
    return postAuth<LoginRequest, LoginApiResponse["data"]>(AUTH_ENDPOINTS.LOGIN, data);
  },

  /**
   * Gọi API Đăng ký: POST /auth/register
   * Body: { fullName, email, password }
   */
  register(data: RegisterRequest): Promise<RegisterApiResponse> {
    return postAuth<RegisterRequest, RegisterApiResponse["data"]>(AUTH_ENDPOINTS.REGISTER, data);
  },

  /**
   * Gọi API Lấy thông tin cá nhân: GET /users/me
   * Headers: Authorization: Bearer <accessToken>
   */
  async getMe(tokenParam?: string): Promise<User> {
    const token = tokenParam || session.accessToken;
    if (!token) {
      throw new Error("Không tìm thấy access token");
    }

    let res: Response;
    try {
      res = await fetch(AUTH_ENDPOINTS.USERS_ME, {
        method: "GET",
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${token}`,
        },
      });
    } catch {
      throw new Error(`Không thể kết nối đến máy chủ (${AUTH_ENDPOINTS.USERS_ME})`);
    }

    if (res.status === 401) {
      throw new Error("Phiên đăng nhập đã hết hạn hoặc token không hợp lệ (401)");
    }

    let json: ApiResponse<UserResponseData> | null = null;
    try {
      json = await res.json();
    } catch {}

    if (json) {
      if (json.code !== undefined && json.code !== 1000 && json.code !== 200 && json.code !== 0) {
        throw new Error(json.message || "Không thể lấy thông tin người dùng");
      }
      if (json.data) {
        return mapBackendUser(json.data);
      }
    }

    if (!res.ok) {
      throw new Error(`Lỗi ${res.status}: Không thể lấy thông tin người dùng`);
    }

    throw new Error("Không nhận được dữ liệu người dùng từ máy chủ");
  },
};
