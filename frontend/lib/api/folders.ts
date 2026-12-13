import type { Folder, ID } from "../types";
import { session, ApiError } from "./session";
import type { ApiResponse, CreateFolderRequest, UpdateFolderRequest, BackendFolderData } from "./types";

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

export const FOLDER_ENDPOINTS = {
  BASE: `${API_BASE_URL}/folders`,
  BY_ID: (id: ID | number) => `${API_BASE_URL}/folders/${id}`,
  DOCUMENTS: (id: ID | number) => `${API_BASE_URL}/folders/${id}/documents`,
} as const;

/**
 * Chuẩn hóa dữ liệu thư mục từ backend Spring Boot sang interface Folder của frontend.
 * Backend trả về:
 * {
 *   "id": 2,
 *   "userId": 1,
 *   "parentFolderId": 1, // hoặc null nếu root
 *   "name": "cl",
 *   "createdAt": "...",
 *   "updatedAt": "..."
 * }
 */
export function mapBackendFolder(raw: unknown, fallbackId?: string): Folder {
  const o = (raw ?? {}) as Record<string, unknown>;
  const rawParent = o.parentFolderId !== undefined ? o.parentFolderId : o.parentId;
  const parentId =
    rawParent !== null && rawParent !== undefined && rawParent !== "" && rawParent !== "root"
      ? String(rawParent)
      : null;
  const children = Array.isArray(o.children) ? o.children.map((c) => mapBackendFolder(c)) : [];

  return {
    id: String(o.id ?? fallbackId ?? ""),
    name: String(o.name ?? ""),
    parentId,
    ownerId: String(o.userId ?? o.ownerId ?? ""),
    createdAt: String(o.createdAt ?? new Date().toISOString()),
    updatedAt: String(o.updatedAt ?? o.createdAt ?? new Date().toISOString()),
    children,
    documentCount: typeof o.documentCount === "number" ? o.documentCount : undefined,
  };
}

/**
 * Chuyển đổi danh sách phẳng từ backend sang cây thư mục (nếu backend trả về mảng phẳng)
 */
export function toFolderTree(rawFolders: unknown): Folder[] {
  if (!Array.isArray(rawFolders)) return [];
  const mapped = rawFolders.map((f) => mapBackendFolder(f));

  const hasNestedChildren = mapped.some((f) => f.children && f.children.length > 0);
  const hasSubfolders = mapped.some((f) => f.parentId !== null);

  if (hasSubfolders && !hasNestedChildren) {
    const map = new Map<string, Folder>();
    const roots: Folder[] = [];
    for (const f of mapped) {
      map.set(f.id, { ...f, children: [] });
    }
    for (const f of mapped) {
      const node = map.get(f.id)!;
      if (f.parentId && map.has(f.parentId)) {
        map.get(f.parentId)!.children!.push(node);
      } else {
        roots.push(node);
      }
    }
    return roots;
  }
  return mapped;
}

export interface CreateFolderInput {
  name: string;
  parentId?: ID | number | null;
  parentFolderId?: ID | number | null;
}

/**
 * Gọi trực tiếp API tạo thư mục mới:
 * POST http://localhost:8080/be_aifile/api/v1/folders
 * Body: { "parentFolderId": "1" | null, "name": "cl" }
 */
export async function createFolderApi(input: CreateFolderInput): Promise<Folder> {
  const rawParent = input.parentFolderId !== undefined ? input.parentFolderId : input.parentId;
  const parentFolderId =
    rawParent !== null && rawParent !== undefined && rawParent !== "" && rawParent !== "root"
      ? String(rawParent)
      : null;

  const payload: CreateFolderRequest = {
    parentFolderId,
    name: input.name.trim(),
  };

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
  };
  const token = session.accessToken;
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(FOLDER_ENDPOINTS.BASE, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });
  } catch {
    throw new ApiError(0, `Không thể kết nối đến máy chủ (${FOLDER_ENDPOINTS.BASE}). Vui lòng kiểm tra backend.`);
  }

  let json: ApiResponse<BackendFolderData> | null = null;
  try {
    json = (await res.json()) as ApiResponse<BackendFolderData>;
  } catch {
    //
  }

  if (json) {
    if (json.code !== undefined && json.code !== 1000 && json.code !== 200 && json.code !== 0) {
      throw new ApiError(json.code, json.message || "Tạo thư mục thất bại");
    }
    if (!res.ok) {
      throw new ApiError(res.status, json.message || `Lỗi ${res.status}: Không thể tạo thư mục`);
    }
    return mapBackendFolder(json.data ?? json);
  }

  if (!res.ok) {
    throw new ApiError(res.status, `Lỗi ${res.status}: Tạo thư mục thất bại`);
  }

  throw new ApiError(0, "Không nhận được dữ liệu hợp lệ từ máy chủ");
}

export const folderApi = {
  create: createFolderApi,
  update: updateFolderApi,
};

export interface UpdateFolderInput {
  name?: string;
  parentId?: ID | number | null;
  parentFolderId?: ID | number | null;
  moveToRoot?: boolean | string;
}

/**
 * Gọi API cập nhật thư mục (đổi tên hoặc chuyển vị trí):
 * PUT/PATCH http://localhost:8080/be_aifile/api/v1/folders/{id}
 * Ví dụ body:
 * {
 *   "name": "cconchoconchoconcho",
 *   "parentFolderId": "2",
 *   "moveToRoot": "true" // chỉ truyền khi chuyển đến root, hoặc false/bỏ qua khi không chuyển
 * }
 */
export async function updateFolderApi(id: ID | number, input: UpdateFolderInput): Promise<Folder> {
  const rawParent = input.parentFolderId !== undefined ? input.parentFolderId : input.parentId;

  const payload: UpdateFolderRequest = {};
  if (input.name !== undefined) {
    payload.name = input.name.trim();
  }

  const wantsMoveToRoot =
    input.moveToRoot === true ||
    input.moveToRoot === "true" ||
    (rawParent === null && input.moveToRoot !== false && input.moveToRoot !== "false");

  if (wantsMoveToRoot) {
    payload.moveToRoot = "true";
    payload.parentFolderId = null;
  } else if (rawParent !== undefined) {
    payload.parentFolderId = rawParent === null ? null : String(rawParent);
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
  };
  const token = session.accessToken;
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const url = FOLDER_ENDPOINTS.BY_ID(id);
  let res: Response;
  try {
    res = await fetch(url, {
      method: "PATCH",
      headers,
      body: JSON.stringify(payload),
    });
  } catch {
    throw new ApiError(0, `Không thể kết nối đến máy chủ (${url}). Vui lòng kiểm tra backend.`);
  }

  let json: ApiResponse<BackendFolderData> | null = null;
  try {
    json = (await res.json()) as ApiResponse<BackendFolderData>;
  } catch {}

  if (json) {
    if (json.code !== undefined && json.code !== 1000 && json.code !== 200 && json.code !== 0) {
      throw new ApiError(json.code, json.message || "Cập nhật thư mục thất bại");
    }
    if (!res.ok) {
      throw new ApiError(res.status, json.message || `Lỗi ${res.status}: Cập nhật thư mục thất bại`);
    }
    return mapBackendFolder(json.data ?? json, String(id));
  }

  if (!res.ok) {
    throw new ApiError(res.status, `Lỗi ${res.status}: Cập nhật thư mục thất bại`);
  }

  return mapBackendFolder({ id, ...payload }, String(id));
}

