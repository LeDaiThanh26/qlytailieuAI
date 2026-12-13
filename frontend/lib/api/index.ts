import type { Api } from "./contract";
import { mockApi } from "./mock";
import { realApi } from "./real";

/** NEXT_PUBLIC_API_MODE=real để gọi backend thật; mặc định dùng mock. */
export const API_MODE: "mock" | "real" = process.env.NEXT_PUBLIC_API_MODE === "real" ? "real" : "mock";
export const api: Api = API_MODE === "real" ? realApi : mockApi;

export { ApiError, session } from "./session";
export { authApi, AUTH_ENDPOINTS, API_BASE_URL, mapBackendUser } from "./auth";
export { folderApi, FOLDER_ENDPOINTS, mapBackendFolder, toFolderTree } from "./folders";
export { validateDocumentFile, MAX_FILE_SIZE_BYTES, ALLOWED_DOC_EXTENSIONS, ACCEPT_FILE_INPUT } from "../file-validation";
export type * from "./types";
export type { Api, FileBlob, CreateShareInput } from "./contract";
