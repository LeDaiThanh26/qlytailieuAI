/**
 * Định dạng phản hồi chuẩn từ Backend Spring Boot:
 * {
 *   "code": 1000,
 *   "message": "Success",
 *   "data": { ... }
 * }
 */
export interface ApiResponse<T = unknown> {
  code: number;
  message: string;
  data: T;
}

/** Dữ liệu gửi lên khi gọi API Đăng nhập */
export interface LoginRequest {
  email: string;
  password: string;
}

/** Dữ liệu trả về trong data khi Đăng nhập thành công */
export interface LoginResponseData {
  accessToken?: string;
  token?: string;
  refreshToken?: string;
  authenticated?: boolean;
  user?: {
    id?: string | number;
    userId?: string | number;
    email?: string;
    fullName?: string;
    role?: string;
    roleName?: string;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export type LoginApiResponse = ApiResponse<LoginResponseData | null>;

/** Dữ liệu gửi lên khi gọi API Đăng ký */
export interface RegisterRequest {
  fullName: string;
  email: string;
  password: string;
}

/** Dữ liệu trả về trong data khi Đăng ký thành công */
export interface RegisterResponseData {
  userId: number | string;
  fullName: string;
  email: string;
  status: string;
  roleId?: number;
  roleName: string;
  createdAt?: string | null;
  updatedAt?: string | null;
  [key: string]: unknown;
}

export type RegisterApiResponse = ApiResponse<RegisterResponseData | null>;

/** Dữ liệu trả về khi gọi API lấy thông tin người dùng: GET /users/me */
export interface UserResponseData {
  userId?: number | string;
  id?: number | string;
  fullName?: string;
  email?: string;
  status?: string;
  roleId?: number;
  roleName?: string;
  role?: string;
  username?: string;
  createdAt?: string | null;
  updatedAt?: string | null;
  [key: string]: unknown;
}

export type UserApiResponse = ApiResponse<UserResponseData>;

/** Dữ liệu gửi lên khi gọi API Tạo thư mục: POST /folders */
export interface CreateFolderRequest {
  parentFolderId: string | number | null;
  name: string;
}

/** Dữ liệu thư mục trả về trong data từ Backend Spring Boot */
export interface BackendFolderData {
  id: number | string;
  userId?: number | string;
  ownerId?: number | string;
  parentFolderId?: number | string | null;
  parentId?: number | string | null;
  name: string;
  createdAt?: string | null;
  updatedAt?: string | null;
  children?: BackendFolderData[];
  documentCount?: number;
  [key: string]: unknown;
}

export type FolderApiResponse = ApiResponse<BackendFolderData>;
export type FolderListApiResponse = ApiResponse<BackendFolderData[]>;

/** Dữ liệu gửi lên khi gọi API Cập nhật thư mục: PUT/PATCH /folders/{id} */
export interface UpdateFolderRequest {
  name?: string;
  parentFolderId?: string | number | null;
  moveToRoot?: string | boolean;
}

/** Dữ liệu gửi kèm khi gọi API Tải lên tài liệu: POST /documents (multipart/form-data) */
export interface DocumentCreationMeta {
  title?: string;
  folderId?: string | number | null;
  notes?: string;
  description?: string;
  metadata?: string;
}



