// Gọi backend Spring Boot thật. Base URL lấy từ NEXT_PUBLIC_API_BASE_URL.
import type { Api, FileBlob, RagStreamCallbacks } from "./contract";
import { mapBackendUser } from "./auth";
import { mapBackendFolder, toFolderTree } from "./folders";
import { ApiError, session } from "./session";
import type { ActivityLog, AdminDashboardStats, AdminFeedbackItem, Category, Chunk, Conversation, CopilotAction, CrossSearchResult, DocumentComment, DocumentCompareResult, DocumentContent, DocumentItem, DocumentMindMapResult, DocumentQuery, DocumentSummary, DocumentVersion, DocumentVersionDiff, DuplicateCheckResult, Feedback, GraphConceptType, KnowledgeGraphResult, Message, MindMapNode, Notification, Page, ProcessingStatus, ProcessingTask, Review, ReviewStatus, SemanticHit, Share, SharePermission, SharedDocument, Source, UploadResult, User } from "../types";

const rawBase = (process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8080/be_aifile/api/v1").replace(/\/$/, "");
const BASE = rawBase.endsWith("/api/v1") ? rawBase : `${rawBase}/api/v1`;

type Query = Record<string, string | number | boolean | null | undefined>;

interface ReqOpts {
  query?: Query;
  json?: unknown;
  form?: FormData;
  blob?: boolean;
  auth?: boolean;
  fallbackFileName?: string;
}

function qs(query?: Query) {
  if (!query) return "";
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  }
  const s = p.toString();
  return s ? `?${s}` : "";
}

/** Nhiều backend bọc dữ liệu kiểu { success, message, data, code }. Tự bóc lớp này nếu có. */
function unwrap(body: unknown): unknown {
  if (body && typeof body === "object" && "data" in body) {
    const o = body as Record<string, unknown>;
    if (typeof o.code === "number" && o.code !== 1000 && o.code !== 200 && o.code !== 0) {
      throw new ApiError(o.code, String(o.message || `Lỗi từ hệ thống (mã ${o.code})`));
    }
    if ("success" in o || "code" in o || "status" in o || "message" in o) return o.data;
  }
  return body;
}

function toPage<T>(raw: unknown, mapFn?: (item: unknown) => T): Page<T> {
  if (Array.isArray(raw)) {
    const content = mapFn ? raw.map(mapFn) : (raw as T[]);
    return { content, page: 0, size: content.length, totalElements: content.length, totalPages: 1 };
  }
  const o = (raw ?? {}) as Record<string, unknown>;
  const rawContent = (o.content ?? o.items ?? []) as unknown[];
  const content = mapFn ? rawContent.map(mapFn) : (rawContent as T[]);
  return {
    content,
    page: Number(o.page ?? o.number ?? 0),
    size: Number(o.size ?? content.length),
    totalElements: Number(o.totalElements ?? o.total ?? content.length),
    totalPages: Number(o.totalPages ?? 1),
  };
}

/**
 * Trích xuất ID thư mục từ dữ liệu trả về của Backend Spring Boot.
 * Hỗ trợ đa dạng cấu trúc:
 * - o.folderId: 1
 * - o.folder: { id: 1 } hoặc { maThuMuc: 1 } hoặc { folderId: 1 }
 * - o.folder: 1 (số hoặc chuỗi)
 * - o.maThuMuc: 1
 * - o.parentFolderId: 1
 */
export function extractFolderId(raw: unknown): string | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;

  // 1. folderId trực tiếp
  const direct = o.folderId ?? o.folder_id;
  if (direct !== undefined && direct !== null && direct !== "" && direct !== "root") {
    return String(direct);
  }

  // 2. o.folder (có thể là object hoặc ID)
  if (o.folder !== undefined && o.folder !== null) {
    if (typeof o.folder === "object") {
      const f = o.folder as Record<string, unknown>;
      const fid = f.id ?? f.folderId ?? f.maThuMuc ?? f.folder_id;
      if (fid !== undefined && fid !== null && fid !== "" && fid !== "root") {
        return String(fid);
      }
    } else if (typeof o.folder === "number" || (typeof o.folder === "string" && o.folder !== "" && o.folder !== "root")) {
      return String(o.folder);
    }
  }

  // 3. maThuMuc (tên cột trong DB TaiLieu)
  const maThuMuc = o.maThuMuc ?? o.mathumuc;
  if (maThuMuc !== undefined && maThuMuc !== null && maThuMuc !== "" && maThuMuc !== "root") {
    return String(maThuMuc);
  }

  // 4. parentFolderId
  const parent = o.parentFolderId ?? o.parent_folder_id;
  if (parent !== undefined && parent !== null && parent !== "" && parent !== "root") {
    return String(parent);
  }

  return null;
}

export function mapBackendCategory(raw: unknown): Category {
  const o = (raw ?? {}) as Record<string, unknown>;
  const rawParent = o.parentCategoryId ?? o.parentId;
  return {
    id: String(o.id ?? ""),
    name: String(o.name ?? o.title ?? ""),
    description: o.description ? String(o.description) : undefined,
    parentId: rawParent !== undefined && rawParent !== null && rawParent !== "" ? String(rawParent) : null,
    documentCount: o.documentCount !== undefined && o.documentCount !== null ? Number(o.documentCount) : undefined,
  };
}

export function mapBackendDocument(raw: unknown): DocumentItem {
  const o = (raw ?? {}) as Record<string, unknown>;
  const now = new Date().toISOString();
  const rawId = o.id ?? o.documentId ?? o.maTaiLieu ?? "";
  const rawCategories = Array.isArray(o.categories)
    ? o.categories
    : Array.isArray(o.categoryIds)
      ? o.categoryIds.map((cid) => ({ id: cid }))
      : [];

  const fileName = String(
    o.originalFilename ??
    o.originalFileName ??
    o.fileName ??
    o.filename ??
    o.name ??
    o.title ??
    "file"
  );

  let rawExt = "";
  if (o.format && typeof o.format === "string") {
    rawExt = o.format;
  } else if (o.documentType && typeof o.documentType === "string") {
    rawExt = o.documentType;
  } else if (fileName.includes(".")) {
    rawExt = fileName.split(".").pop() ?? "";
  }
  const format = rawExt.toLowerCase().replace(/^\./, "");

  const folderId = extractFolderId(o);

  return {
    id: String(rawId),
    title: String(o.title ?? o.tenTaiLieu ?? fileName ?? "Tài liệu"),
    description: String(o.notes ?? o.description ?? ""),
    metadata: o.metadata !== null && o.metadata !== undefined ? String(o.metadata) : undefined,
    folderId,
    ownerId: String(o.uploaderId ?? o.userId ?? o.ownerId ?? (o.uploader && typeof o.uploader === "object" ? (o.uploader as any).id : "") ?? ""),
    ownerName: String(
      o.uploaderName ??
      o.ownerName ??
      o.userName ??
      (o.uploader && typeof o.uploader === "object"
        ? ((o.uploader as any).fullName ?? (o.uploader as any).username)
        : "") ??
      ""
    ),
    fileName,
    format,
    mimeType: String(o.mimeType ?? (format ? `application/${format}` : "application/octet-stream")),
    size: Number(o.fileSize ?? o.file_size ?? o.size ?? 0),
    currentVersionId: String(o.currentVersionId ?? o.versionId ?? o.currentVersion ?? "1"),
    currentVersionNumber: Number(o.currentVersion ?? o.currentVersionNumber ?? o.versionNumber ?? 1),
    categories: rawCategories.map(mapBackendCategory),
    processingStatus: (() => {
      if (o.processingStatus) return o.processingStatus as ProcessingStatus;
      const s = String(o.status ?? "").toUpperCase();
      if (s === "ACTIVE" || s === "PENDING_REVIEW" || s === "REJECTED") return "COMPLETED";
      if (s === "FAILED") return "FAILED";
      if (s === "PROCESSING" || s === "RUNNING") return "RUNNING";
      return "PENDING";
    })(),
    reviewStatus: (() => {
      if (o.reviewStatus) return o.reviewStatus as ReviewStatus;
      const s = String(o.status ?? "").toUpperCase();
      if (s === "PENDING_REVIEW") return "PENDING";
      if (s === "REJECTED") return "REJECTED";
      if (s === "ACTIVE") return "APPROVED";
      return "NONE";
    })(),
    createdAt: String(o.uploadedAt ?? o.createdAt ?? now),
    updatedAt: String(o.updatedAt ?? o.uploadedAt ?? o.createdAt ?? now),
    deletedAt: o.deletedAt ? String(o.deletedAt) : null,
    starred: Boolean(o.starred ?? false),
  };
}

export function mapBackendVersion(raw: unknown): DocumentVersion {
  const o = (raw ?? {}) as Record<string, unknown>;
  const fileName = String(o.originalFilename ?? o.fileName ?? o.filename ?? "file");
  const ext = fileName.includes(".") ? fileName.split(".").pop()! : "";
  return {
    id: String(o.id ?? o.versionId ?? "1"),
    documentId: String(o.documentId ?? ""),
    versionNumber: Number(o.versionNumber ?? o.version ?? 1),
    fileName,
    size: Number(o.fileSize ?? o.size ?? 0),
    mimeType: String(o.mimeType ?? (ext ? `application/${ext}` : "application/octet-stream")),
    note: o.notes !== undefined && o.notes !== null ? String(o.notes) : (o.note ? String(o.note) : undefined),
    uploadedBy: String(o.uploadedBy ?? o.createdByUserName ?? "Tôi"),
    createdAt: String(o.createdAt ?? new Date().toISOString()),
    current: Boolean(o.isCurrent ?? o.current ?? false),
  };
}

export function mapBackendContent(raw: unknown): DocumentContent {
  const o = (raw ?? {}) as Record<string, unknown>;
  return {
    documentId: String(o.documentId ?? ""),
    versionId: String(o.versionId ?? "1"),
    text: String(o.text ?? o.content ?? ""),
    pageCount: Number(o.pageCount ?? 1),
    usedOcr: Boolean(
      o.usedOcr ??
      (typeof o.extractionMethod === "string" &&
        (o.extractionMethod.toUpperCase().includes("OCR") ||
         o.extractionMethod.toUpperCase().includes("VISION") ||
         o.extractionMethod.toUpperCase().includes("GEMINI")))
    ),
    language: String(o.language ?? "vi"),
    extractedAt: String(o.extractedAt ?? new Date().toISOString()),
  };
}

export function mapBackendChunk(raw: unknown, documentId?: string): Chunk {
  const o = (raw ?? {}) as Record<string, unknown>;
  const content = String(o.content ?? o.text ?? "");
  const seq = Number(o.sequenceNumber ?? (typeof o.index === "number" ? o.index + 1 : 1));
  const tokenCount =
    typeof o.tokenCount === "number" && !isNaN(o.tokenCount)
      ? o.tokenCount
      : content
      ? Math.ceil(content.trim().split(/\s+/).length * 1.3)
      : 0;

  let page = Number(o.page ?? 1);
  if (o.metadata && typeof o.metadata === "string") {
    try {
      const meta = JSON.parse(o.metadata);
      if (meta.page) page = Number(meta.page);
    } catch {}
  }

  return {
    id: String(o.id ?? `chunk-${seq}`),
    documentId: String(o.documentId ?? documentId ?? ""),
    versionId: String(o.versionId ?? "1"),
    index: typeof o.index === "number" && !isNaN(o.index) ? o.index : seq - 1,
    page: page,
    text: content,
    tokenCount: tokenCount,
  };
}

export function mapBackendTask(raw: unknown, documentId?: string): ProcessingTask {
  let o = (raw ?? {}) as Record<string, unknown>;
  if (Array.isArray(raw)) {
    o = (raw[0] ?? {}) as Record<string, unknown>;
  }
  const id = String(o.id ?? o.taskId ?? "");
  const docId = String(o.documentId ?? documentId ?? "");
  const versionId = String(o.documentVersionId ?? o.versionId ?? "1");
  const rawStatus = String(o.status ?? "PENDING").toUpperCase();
  const status: ProcessingTask["status"] =
    rawStatus === "COMPLETED"
      ? "COMPLETED"
      : rawStatus === "FAILED"
      ? "FAILED"
      : rawStatus === "PROCESSING" || rawStatus === "RUNNING"
      ? "RUNNING"
      : "PENDING";

  const progress =
    typeof o.progress === "number"
      ? o.progress
      : status === "COMPLETED"
      ? 100
      : status === "RUNNING"
      ? 60
      : 15;

  const step: ProcessingTask["step"] =
    status === "COMPLETED"
      ? "DONE"
      : status === "RUNNING"
      ? "EXTRACT"
      : "QUEUED";

  return {
    id,
    documentId: docId,
    versionId,
    status,
    step,
    progress,
    errorMessage: o.errorMessage ? String(o.errorMessage) : undefined,
    createdAt: String(o.startedAt ?? o.createdAt ?? new Date().toISOString()),
    updatedAt: String(o.finishedAt ?? o.updatedAt ?? new Date().toISOString()),
  };
}

function toUpload(raw: unknown, fallbackDocumentId?: string): UploadResult {
  const o = (raw ?? {}) as Record<string, unknown>;
  const now = new Date().toISOString();
  const rawTaskId = String(o.processingTaskId ?? o.taskId ?? "");

  if (o.document) {
    const doc = mapBackendDocument(o.document);
    const docTaskId = String((o.document as any)?.processingTaskId ?? o.taskId ?? o.processingTaskId ?? "");
    const task: ProcessingTask = o.task ? mapBackendTask(o.task, doc.id) : {
      id: docTaskId,
      documentId: doc.id,
      versionId: doc.currentVersionId,
      status: doc.processingStatus,
      step: doc.processingStatus === "COMPLETED" ? "DONE" : "QUEUED",
      progress: doc.processingStatus === "COMPLETED" ? 100 : 15,
      createdAt: now,
      updatedAt: now,
    };
    return { document: doc, task };
  }

  // Trường hợp endpoint /documents/{id}/versions trả về DocumentVersionResponse (có o.documentId và o.id là versionId)
  const isVersionPayload = o.documentId !== undefined && o.versionNumber !== undefined;
  const docInput = isVersionPayload
    ? { ...o, id: o.documentId, currentVersionId: o.id, processingStatus: "PENDING" }
    : fallbackDocumentId
      ? { ...o, id: o.documentId ?? o.id ?? fallbackDocumentId }
      : o;

  const doc = mapBackendDocument(docInput);
  const task: ProcessingTask = o.task ? mapBackendTask(o.task, doc.id) : {
    id: rawTaskId,
    documentId: doc.id,
    versionId: doc.currentVersionId,
    status: isVersionPayload ? "PENDING" : doc.processingStatus,
    step: !isVersionPayload && doc.processingStatus === "COMPLETED" ? "DONE" : "QUEUED",
    progress: !isVersionPayload && doc.processingStatus === "COMPLETED" ? 100 : 15,
    createdAt: now,
    updatedAt: now,
  };
  return { document: doc, task };
}

function inferNotificationType(title: string, content: string, status?: string): Notification["type"] {
  const text = `${title} ${content} ${status || ""}`.toLowerCase();
  if (text.includes("ai") || text.includes("xử lý") || text.includes("trích xuất") || text.includes("processing")) {
    return "PROCESSING";
  }
  if (text.includes("chia sẻ") || text.includes("share")) {
    return "SHARE";
  }
  if (text.includes("kiểm duyệt") || text.includes("duyệt") || text.includes("review")) {
    return "REVIEW";
  }
  return "SYSTEM";
}

export function mapBackendNotification(raw: unknown): Notification {
  const o = (raw ?? {}) as Record<string, unknown>;
  const id = String(o.notificationId ?? o.id ?? "");
  const title = String(o.title ?? "");
  const content = String(o.content ?? "");
  const rawType = o.type ?? o.notificationType;
  const type =
    rawType === "SYSTEM" || rawType === "PROCESSING" || rawType === "SHARE" || rawType === "REVIEW"
      ? (rawType as Notification["type"])
      : inferNotificationType(title, content, String(o.status ?? ""));
  const read = Boolean(o.isRead ?? o.read ?? false);
  const createdAt = String(o.createdAt ?? new Date().toISOString());

  return { id, title, content, type, read, createdAt };
}

export function mapBackendReview(r: any): Review {
  let flags: string[] = [];
  if (Array.isArray(r.flags)) {
    flags = r.flags;
  } else if (r.autoReviewResult) {
    flags = String(r.autoReviewResult)
      .split(/[;\n]+/)
      .map((s: string) => s.trim())
      .filter(Boolean);
  }
  return {
    id: String(r.reviewId ?? r.id ?? ""),
    documentId: String(r.documentId ?? ""),
    documentTitle: String(r.documentTitle ?? r.title ?? ""),
    fileName: r.originalFilename ? String(r.originalFilename) : undefined,
    fileSize: r.fileSize !== undefined && r.fileSize !== null ? Number(r.fileSize) : undefined,
    submittedBy: String(r.submittedBy ?? r.reviewerName ?? "Hệ thống"),
    status: (r.reviewResult ?? r.status ?? "PENDING") as any,
    flags,
    reason: r.reason ? String(r.reason) : undefined,
    reviewerName: r.reviewerName ? String(r.reviewerName) : undefined,
    createdAt: String(r.createdAt ?? r.reviewedAt ?? new Date().toISOString()),
    reviewedAt: r.reviewedAt ? String(r.reviewedAt) : undefined,
  };
}

export function mapBackendSource(raw: unknown): Source {
  const o = (raw ?? {}) as Record<string, unknown>;
  return {
    documentId: String(o.documentId ?? o.docId ?? ""),
    documentTitle: o.documentTitle ? String(o.documentTitle) : undefined,
    versionId: String(o.versionId ?? "1"),
    chunkId: String(o.chunkId ?? o.id ?? `chunk-${Math.random()}`),
    chunkIndex: o.chunkIndex !== undefined && o.chunkIndex !== null ? Number(o.chunkIndex) : undefined,
    page: o.page !== undefined && o.page !== null ? Number(o.page) : 0,
    sheet: o.sheet ? String(o.sheet) : undefined,
    documentFormat: o.documentFormat ? String(o.documentFormat).toLowerCase() : undefined,
    snippet: o.snippet ? String(o.snippet) : (o.content ? String(o.content) : undefined),
    score: typeof o.score === "number" ? o.score : (typeof o.relevanceScore === "number" ? o.relevanceScore : undefined),
  };
}

export function mapBackendMessage(raw: unknown, conversationId?: string): Message {
  const o = (raw ?? {}) as Record<string, unknown>;
  const rawRole = String(o.role ?? o.senderRole ?? "USER").toUpperCase();
  const role: "USER" | "ASSISTANT" = (rawRole === "AI" || rawRole === "ASSISTANT" || rawRole === "BOT") ? "ASSISTANT" : "USER";
  const rawSources = o.sources ?? o.referenceSources;
  const sources: Source[] = Array.isArray(rawSources)
    ? (rawSources as any[]).map(mapBackendSource)
    : [];
  return {
    id: String(o.id ?? o.messageId ?? `msg-${Date.now()}`),
    conversationId: String(o.conversationId ?? conversationId ?? ""),
    role,
    content: String(o.content ?? o.answer ?? ""),
    sources,
    feedback: (o.feedback as any) ?? null,
    createdAt: String(o.createdAt ?? o.sentAt ?? new Date().toISOString()),
  };
}

export function mapBackendConversation(raw: unknown): Conversation {
  const o = (raw ?? {}) as Record<string, unknown>;
  const rawDocIds = o.documentIds ?? o.document_ids ?? o.docIds;
  const documentIds = Array.isArray(rawDocIds)
    ? rawDocIds.map(String)
    : [];
  return {
    id: String(o.id ?? o.conversationId ?? ""),
    title: String(o.title ?? "Cuộc trò chuyện mới"),
    documentIds,
    createdAt: String(o.createdAt ?? new Date().toISOString()),
    updatedAt: String(o.updatedAt ?? o.createdAt ?? new Date().toISOString()),
  };
}

export function mapBackendSemanticHit(raw: unknown): SemanticHit {
  const o = (raw ?? {}) as Record<string, unknown>;
  const snippet = String(o.snippet ?? o.content ?? "");
  return {
    documentId: String(o.documentId ?? ""),
    documentTitle: String(o.documentTitle ?? o.title ?? "Tài liệu"),
    versionId: String(o.versionId ?? "1"),
    chunkId: String(o.chunkId ?? o.id ?? `chunk-${Math.random()}`),
    page: Number(o.page ?? 1),
    snippet,
    score: typeof o.score === "number" ? o.score : 0.88,
    categories: Array.isArray(o.categories) ? o.categories.map(mapBackendCategory) : [],
  };
}

export function mapBackendActivityLog(raw: any): ActivityLog {
  const o = (raw ?? {}) as Record<string, any>;
  const action = String(o.action ?? "UNKNOWN").toUpperCase();

  let targetType: ActivityLog["targetType"] = "DOCUMENT";
  if (action.includes("SHARE")) targetType = "SHARE";
  else if (action.includes("FOLDER")) targetType = "FOLDER";
  else if (action.includes("USER") || action.includes("AUTH") || action === "LOGIN" || action === "LOGOUT" || action.includes("ROLE")) targetType = "AUTH";
  else if (action.includes("CATEGORY")) targetType = "CATEGORY";

  const targetName = o.documentTitle || o.targetName || (o.versionNumber ? `Phiên bản v${o.versionNumber}` : undefined);

  return {
    id: String(o.logId ?? o.id ?? Math.random().toString(36).slice(2)),
    userId: String(o.userId ?? ""),
    userName: String(o.userName || o.userEmail || "Người dùng"),
    userEmail: o.userEmail ? String(o.userEmail) : undefined,
    action: String(o.action || "UNKNOWN"),
    targetType,
    targetId: o.documentId != null ? String(o.documentId) : (o.targetId != null ? String(o.targetId) : undefined),
    targetName: targetName ? String(targetName) : undefined,
    versionId: o.versionId != null ? String(o.versionId) : undefined,
    versionNumber: o.versionNumber != null ? Number(o.versionNumber) : undefined,
    shareId: o.shareId != null ? String(o.shareId) : undefined,
    detail: o.detail ? String(o.detail) : undefined,
    createdAt: String(o.occurredAt ?? o.createdAt ?? new Date().toISOString()),
  };
}

export function mapBackendShare(raw: unknown): Share {
  const o = (raw ?? {}) as Record<string, unknown>;
  const isPublic = !o.sharedToUserId && !o.sharedToUserEmail;
  const accessLevel = String(o.accessLevel ?? "VIEW").toUpperCase();
  const permission: SharePermission = accessLevel === "DOWNLOAD" ? "DOWNLOAD" : "VIEW";

  return {
    id: String(o.id ?? o.shareId ?? ""),
    documentId: String(o.documentId ?? ""),
    sharedWithUserId: o.sharedToUserId ? String(o.sharedToUserId) : undefined,
    sharedWithEmail: o.sharedToUserEmail ? String(o.sharedToUserEmail) : undefined,
    sharedWithName: o.sharedToUserName ? String(o.sharedToUserName) : undefined,
    permission,
    shareToken: o.shareToken ? String(o.shareToken) : undefined,
    publicLink: isPublic,
    expiresAt: o.expiresAt ? String(o.expiresAt) : null,
    createdAt: String(o.createdAt ?? o.sharedAt ?? new Date().toISOString()),
    createdBy: String(o.sharedByUserName || o.sharedByUserEmail || "Chủ sở hữu"),
  };
}

export function mapBackendSharedDocument(raw: unknown): SharedDocument {
  const o = (raw ?? {}) as Record<string, unknown>;
  const doc = mapBackendDocument({
    id: o.documentId,
    title: o.documentTitle,
    documentType: o.documentType,
    status: o.status,
    versionId: o.versionId,
    versionNumber: o.versionNumber,
    originalFilename: o.originalFilename,
    fileSize: o.fileSize,
    uploadedAt: o.uploadedAt,
    updatedAt: o.updatedAt,
    uploader: {
      id: o.ownerId,
      fullName: o.ownerName,
    },
    ...o,
  });

  const share = mapBackendShare(o);

  return {
    ...doc,
    id: String(o.documentId ?? doc.id),
    title: String(o.documentTitle ?? doc.title),
    fileName: String(o.originalFilename ?? doc.fileName),
    format: String(o.documentType ?? doc.format ?? "file").toLowerCase().replace(/^\./, ""),
    size: Number(o.fileSize ?? doc.size ?? 0),
    ownerName: String(o.ownerName ?? doc.ownerName ?? "Chủ sở hữu"),
    sharedByName: String(o.sharedByUserName || o.sharedByUserEmail || "Người dùng"),
    share,
  };
}

let refreshing: Promise<boolean> | null = null;
async function tryRefresh(): Promise<boolean> {
  const rt = session.refreshToken;
  if (!rt) return false;
  refreshing ??= (async () => {
    try {
      const res = await fetch(`${BASE}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken: rt }),
      });
      if (!res.ok) return false;
      const data = unwrap(await res.json()) as { accessToken: string; refreshToken?: string };
      session.save(data.accessToken, data.refreshToken ?? rt);
      return true;
    } catch {
      return false;
    } finally {
      setTimeout(() => (refreshing = null), 0);
    }
  })();
  return refreshing;
}

async function request<T>(method: string, path: string, opts: ReqOpts = {}, retried = false): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  const token = session.accessToken;
  if (opts.auth !== false && token) headers.Authorization = `Bearer ${token}`;
  let body: BodyInit | undefined;
  if (opts.form) body = opts.form;
  else if (opts.json !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(opts.json);
  }

  let res: Response;
  try {
    res = await fetch(BASE + path + qs(opts.query), { method, headers, body });
  } catch {
    throw new ApiError(0, `Không kết nối được tới backend (${BASE}).`);
  }

  if (res.status === 401 && opts.auth !== false && !retried) {
    if (await tryRefresh()) return request<T>(method, path, opts, true);
    session.clear();
    if (typeof window !== "undefined" && !location.pathname.startsWith("/login")) location.href = "/login";
    throw new ApiError(401, "Phiên đăng nhập đã hết hạn.");
  }

  if (!res.ok) {
    let msg = `Lỗi ${res.status}`;
    try {
      const err = await res.json();
      msg = err.message ?? err.error ?? err.detail ?? msg;
    } catch {}
    throw new ApiError(res.status, msg);
  }

  if (opts.blob) {
    const blob = await res.blob();
    const cd = res.headers.get("Content-Disposition") ?? "";
    let extractedName: string | null = null;
    const starMatch = /filename\*=(?:UTF-8'')?([^;]+)/i.exec(cd);
    if (starMatch && starMatch[1]) {
      try {
        extractedName = decodeURIComponent(starMatch[1].trim().replace(/^["']|["']$/g, ""));
      } catch {}
    }
    if (!extractedName) {
      const normalMatch = /filename=(?:"([^"]+)"|([^;\s]+))/i.exec(cd);
      if (normalMatch) {
        const raw = (normalMatch[1] ?? normalMatch[2] ?? "").trim();
        try {
          extractedName = decodeURIComponent(raw);
        } catch {
          extractedName = raw;
        }
      }
    }
    const finalName = extractedName || opts.fallbackFileName || "download";
    const fb: FileBlob = {
      blob,
      fileName: finalName,
      mimeType: res.headers.get("Content-Type") ?? blob.type,
    };
    return fb as T;
  }

  if (res.status === 204) return undefined as T;
  const text = await res.text();
  return (text ? unwrap(JSON.parse(text)) : undefined) as T;
}

const get = <T>(p: string, query?: Query) => request<T>("GET", p, { query });
const post = <T>(p: string, json?: unknown) => request<T>("POST", p, { json });
const patch = <T>(p: string, json?: unknown) => request<T>("PATCH", p, { json });
const put = <T>(p: string, json?: unknown) => request<T>("PUT", p, { json });
const del = <T>(p: string) => request<T>("DELETE", p);

function docQuery(q: DocumentQuery): Query {
  const query: Query = {
    q: q.q,
    page: q.page,
    size: q.size,
  };
  // Chỉ gửi folderId nếu là số hợp lệ (tránh gửi "root" gây lỗi TypeMismatchException trên Spring Boot Integer folderId)
  if (q.folderId !== null && q.folderId !== undefined && q.folderId !== "" && q.folderId !== "root") {
    query.folderId = q.folderId;
  }
  if (q.format) query.format = q.format;
  if (q.categoryId) query.categoryId = q.categoryId;
  if (q.sort) query.sort = q.sort;
  return query;
}

export const realApi: Api = {
  auth: {
    register: (input) =>
      request("POST", "/auth/register", {
        json: { fullName: input.fullName, email: input.email, password: input.password },
        auth: false,
      }),
    login: (username, password) =>
      request("POST", "/auth/login", {
        json: { email: username, password },
        auth: false,
      }),
    logout: async () => {
      try {
        await post("/auth/logout", { refreshToken: session.refreshToken });
      } catch {}
    },
  },
  users: {
    me: async () => mapBackendUser(await get("/users/me")),
    updateMe: async (input) => mapBackendUser(await patch("/users/me", input)),
    changePassword: (oldPassword, newPassword, confirmPassword) =>
      patch("/users/me/password", {
        currentPassword: oldPassword,
        newPassword,
        confirmPassword: confirmPassword ?? newPassword,
      }),
    search: async (q) => {
      try {
        const res = await get<unknown>(`/users/search${qs({ q })}`);
        const list = Array.isArray(res) ? res : [];
        return list.map((u) => mapBackendUser(u));
      } catch {
        return [];
      }
    },
  },
  folders: {
    list: async () => toFolderTree(await get("/folders")),
    get: async (id) => mapBackendFolder(await get(`/folders/${id}`)),
    create: async (input) => {
      const rawParent = input.parentFolderId !== undefined ? input.parentFolderId : input.parentId;
      const parentFolderId =
        rawParent !== null && rawParent !== undefined && rawParent !== "" && rawParent !== "root"
          ? String(rawParent)
          : null;
      const data = await post<unknown>("/folders", {
        parentFolderId,
        name: input.name.trim(),
      });
      return mapBackendFolder(data);
    },
    update: async (id, input) => {
      const rawParent = input.parentFolderId !== undefined ? input.parentFolderId : input.parentId;
      const payload: Record<string, unknown> = {};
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

      const data = await patch<unknown>(`/folders/${id}`, payload);
      return mapBackendFolder(data, String(id));
    },
    remove: (id) => del(`/folders/${id}`),
    documents: async (id) => toPage(await get(`/folders/${id}/documents`), mapBackendDocument).content,
  },
  documents: {
    list: async (q) => toPage<DocumentItem>(await get("/documents", docQuery(q)), mapBackendDocument),
    get: async (id) => mapBackendDocument(await get(`/documents/${id}`)),
    create: async (file, meta) => {
      const form = new FormData();
      form.append("file", file);

      // Title: @NotBlank @Size(max = 255)
      const title = (meta.title?.trim() || file.name).slice(0, 255);
      form.append("title", title);

      // folderId: Integer
      if (meta.folderId !== null && meta.folderId !== undefined && meta.folderId !== "" && meta.folderId !== "root") {
        form.append("folderId", String(meta.folderId));
      }

      // documentType
      const docType =
        (meta as any).documentType ||
        (file.name.includes(".") ? file.name.split(".").pop()!.toUpperCase() : "UNKNOWN");
      form.append("documentType", docType);

      // notes: @Size(max = 500)
      const notes = (meta.notes ?? meta.description)?.trim().slice(0, 500);
      if (notes) {
        form.append("notes", notes);
      }

      // metadata: String JSON
      const metadataPayload = meta.metadata
        ? typeof meta.metadata === "string"
          ? meta.metadata
          : JSON.stringify(meta.metadata)
        : JSON.stringify({
            originalFilename: file.name,
            fileSize: file.size,
            contentType: file.type || "application/octet-stream",
            uploadedAt: new Date().toISOString(),
          });
      form.append("metadata", metadataPayload);

      return toUpload(await request("POST", "/documents", { form }));
    },
    update: async (id, input) => {
      const payload: Record<string, unknown> = {};
      if (input.title !== undefined) payload.title = input.title.trim();
      if (input.description !== undefined) {
        payload.description = input.description.trim();
        payload.notes = input.description.trim();
      }
      if ((input as any).notes !== undefined && input.description === undefined) {
        payload.notes = String((input as any).notes).trim();
      }
      if ((input as any).metadata !== undefined) payload.metadata = (input as any).metadata;

      // Xử lý chuyển thư mục:
      // Nếu folderId === null hoặc moveToRoot === true -> gửi { moveToRoot: true, folderId: null }
      // Nếu folderId có giá trị -> gửi { folderId: Number(folderId), moveToRoot: false }
      const wantsMoveToRoot =
        input.folderId === null ||
        (input as any).moveToRoot === true ||
        (input as any).moveToRoot === "true";

      if (wantsMoveToRoot) {
        payload.moveToRoot = true;
        payload.folderId = null;
      } else if (input.folderId !== undefined) {
        const fid = Number(input.folderId);
        payload.folderId = isNaN(fid) ? input.folderId : fid;
        payload.moveToRoot = false;
      }

      return mapBackendDocument(await patch(`/documents/${id}`, payload));
    },
    remove: (id) => del(`/documents/${id}`),
    trash: async () => {
      const raw = await get<unknown>("/documents/trash");
      return Array.isArray(raw) ? raw.map(mapBackendDocument) : [];
    },
    restore: async (id) => mapBackendDocument(await post(`/documents/${id}/restore`)),
    permanentDelete: (id) => del(`/documents/${id}/permanent`),
    emptyTrash: async () => {
      const res = await del<number>("/documents/trash");
      return typeof res === "number" ? res : 0;
    },
    download: (id, fallback) => request("GET", `/documents/${id}/download`, { blob: true, fallbackFileName: fallback }),
    preview: (id) => request("GET", `/documents/${id}/preview`, { blob: true }),
    versions: async (id) => {
      const raw = await get<unknown>(`/documents/${id}/versions`);
      const list = Array.isArray(raw) ? raw : [];
      return list.map(mapBackendVersion);
    },
    version: async (id, v) => {
      return mapBackendVersion(await get(`/documents/${id}/versions/${v}`));
    },
    uploadVersion: async (id, file, note) => {
      const form = new FormData();
      form.append("file", file);
      if (note) form.append("notes", note);
      return toUpload(await request("POST", `/documents/${id}/versions`, { form }), id);
    },
    downloadVersion: (id, v, fallback) => request("GET", `/documents/${id}/versions/${v}/download`, { blob: true, fallbackFileName: fallback }),
    restoreVersion: async (id, v) => mapBackendDocument(await post(`/documents/${id}/versions/${v}/restore`)),
    compareVersions: async (id, baseVersionId, targetVersionId): Promise<DocumentVersionDiff> => {
      const raw = await get<Record<string, unknown>>(`/documents/${id}/versions/compare`, {
        baseVersionId: Number(baseVersionId) || baseVersionId,
        targetVersionId: Number(targetVersionId) || targetVersionId,
      });
      const statsRaw = (raw?.stats ?? {}) as Record<string, unknown>;
      const toMeta = (m: unknown, fallbackId: string) => {
        const obj = (m ?? {}) as Record<string, unknown>;
        return {
          versionId: String(obj.versionId ?? fallbackId),
          versionNumber: Number(obj.versionNumber ?? 1),
          fileName: String(obj.fileName ?? ""),
          notes: obj.notes ? String(obj.notes) : undefined,
          fileSize: obj.fileSize !== undefined && obj.fileSize !== null ? Number(obj.fileSize) : undefined,
          createdAt: obj.createdAt ? String(obj.createdAt) : undefined,
        };
      };
      const rawImpact = String(raw?.impactLevel ?? "MINOR").toUpperCase();
      const impactLevel =
        rawImpact === "NONE" || rawImpact === "MINOR" || rawImpact === "MODERATE" || rawImpact === "MAJOR"
          ? rawImpact
          : "MINOR";
      return {
        documentId: String(raw?.documentId ?? id),
        documentTitle: String(raw?.documentTitle ?? "Tài liệu"),
        baseVersion: toMeta(raw?.baseVersion, baseVersionId),
        targetVersion: toMeta(raw?.targetVersion, targetVersionId),
        changelogSummary: String(raw?.changelogSummary ?? ""),
        keyChanges: Array.isArray(raw?.keyChanges) ? raw.keyChanges.map((x) => String(x)) : [],
        impactLevel,
        stats: {
          addedLines: Number(statsRaw.addedLines ?? 0),
          removedLines: Number(statsRaw.removedLines ?? 0),
          unchangedLines: Number(statsRaw.unchangedLines ?? 0),
          similarityPercent: Number(statsRaw.similarityPercent ?? 100),
        },
        diffLines: Array.isArray(raw?.diffLines)
          ? raw.diffLines.map((ln) => {
              const l = (ln ?? {}) as Record<string, unknown>;
              const opRaw = String(l.op ?? "equal");
              const op = opRaw === "add" || opRaw === "remove" || opRaw === "skip" || opRaw === "equal" ? opRaw : "equal";
              return {
                op,
                oldLine: typeof l.oldLine === "number" ? l.oldLine : null,
                newLine: typeof l.newLine === "number" ? l.newLine : null,
                text: String(l.text ?? ""),
              };
            })
          : [],
      };
    },
    setCategories: async (id, categoryIds) => {
      const res = await put<unknown>(`/documents/${id}/categories`, {
        categoryIds: categoryIds.map((cid) => Number(cid)).filter((n) => !isNaN(n)),
      });
      return Array.isArray(res) ? res.map(mapBackendCategory) : [];
    },
    reviews: async (id) => {
      try {
        const raw = await get<unknown>(`/documents/${id}/reviews`);
        const list = Array.isArray(raw) ? raw : [];
        return list.map((r: any) => ({
          ...mapBackendReview(r),
          documentId: String(r.documentId ?? id),
        }));
      } catch {
        return [];
      }
    },
    checkDuplicate: async (file) => {
      const form = new FormData();
      form.append("file", file);
      const raw = await request<Record<string, unknown>>("POST", "/documents/check-duplicate", { form });
      const rawType = String(raw?.matchType ?? "NONE").toUpperCase();
      const matchType: DuplicateCheckResult["matchType"] =
        rawType === "EXACT_FILE" || rawType === "SIMILAR_CONTENT" ? rawType : "NONE";
      return {
        hasDuplicate: Boolean(raw?.hasDuplicate),
        matchType,
        similarity: Number(raw?.similarity ?? 0),
        matchedDocumentId:
          raw?.matchedDocumentId !== undefined && raw?.matchedDocumentId !== null
            ? String(raw.matchedDocumentId)
            : undefined,
        matchedDocumentTitle: raw?.matchedDocumentTitle ? String(raw.matchedDocumentTitle) : undefined,
        matchedOriginalFilename: raw?.matchedOriginalFilename
          ? String(raw.matchedOriginalFilename)
          : undefined,
        matchedCurrentVersion:
          raw?.matchedCurrentVersion !== undefined && raw?.matchedCurrentVersion !== null
            ? Number(raw.matchedCurrentVersion)
            : undefined,
        matchedFolderId:
          raw?.matchedFolderId !== undefined && raw?.matchedFolderId !== null
            ? String(raw.matchedFolderId)
            : null,
        matchedSnippet: raw?.matchedSnippet ? String(raw.matchedSnippet) : undefined,
        matchedUpdatedAt: raw?.matchedUpdatedAt ? String(raw.matchedUpdatedAt) : undefined,
      };
    },
    starred: async () => {
      const raw = await get<unknown>("/documents/starred");
      return Array.isArray(raw) ? raw.map(mapBackendDocument) : [];
    },
    toggleStar: async (id) => {
      const raw = await post<Record<string, unknown>>(`/documents/${id}/star`);
      return {
        documentId: String(raw?.documentId ?? id),
        starred: Boolean(raw?.starred),
      };
    },
    comments: async (id) => {
      const raw = await get<unknown>(`/documents/${id}/comments`);
      const list = Array.isArray(raw) ? raw : [];
      return list.map((c: any): DocumentComment => ({
        id: String(c?.id ?? ""),
        documentId: String(c?.documentId ?? id),
        userId: String(c?.userId ?? ""),
        userName: String(c?.userName ?? "Người dùng"),
        userEmail: c?.userEmail ? String(c.userEmail) : undefined,
        owner: Boolean(c?.owner),
        content: String(c?.content ?? ""),
        pageHint: typeof c?.pageHint === "number" ? c.pageHint : null,
        createdAt: String(c?.createdAt ?? new Date().toISOString()),
      }));
    },
    addComment: async (id, input) => {
      const c = await post<Record<string, unknown>>(`/documents/${id}/comments`, {
        content: input.content,
        pageHint: input.pageHint ?? undefined,
      });
      return {
        id: String(c?.id ?? ""),
        documentId: String(c?.documentId ?? id),
        userId: String(c?.userId ?? ""),
        userName: String(c?.userName ?? "Người dùng"),
        userEmail: c?.userEmail ? String(c.userEmail) : undefined,
        owner: Boolean(c?.owner),
        content: String(c?.content ?? input.content),
        pageHint: typeof c?.pageHint === "number" ? c.pageHint : null,
        createdAt: String(c?.createdAt ?? new Date().toISOString()),
      };
    },
    deleteComment: (id, commentId) => del(`/documents/${id}/comments/${commentId}`),
  },
  categories: {
    list: async () => {
      const res = await get<unknown>("/categories");
      return Array.isArray(res) ? res.map(mapBackendCategory) : [];
    },
    get: async (id) => mapBackendCategory(await get(`/categories/${id}`)),
    create: async (input) =>
      mapBackendCategory(
        await post("/admin/categories", {
          name: input.name,
          description: input.description,
          parentCategoryId: input.parentId ? Number(input.parentId) : null,
        })
      ),
    update: async (id, input) =>
      mapBackendCategory(
        await patch(`/admin/categories/${id}`, {
          name: input.name,
          description: input.description,
          parentCategoryId: input.parentId ? Number(input.parentId) : null,
          moveToRoot: input.parentId === null,
        })
      ),
    remove: (id) => del(`/admin/categories/${id}`),
  },
  processing: {
    start: async (id) => mapBackendTask(await post(`/documents/${id}/processing`), id),
    status: async (id) => {
      try {
        const raw = await get<unknown>(`/documents/${id}/processing`);
        if (!raw) return null;
        if (Array.isArray(raw) && raw.length === 0) return null;
        return mapBackendTask(raw, id);
      } catch (e) {
        if (e instanceof ApiError && (e.status === 404 || e.status === 409)) return null;
        throw e;
      }
    },
    task: async (taskId) => mapBackendTask(await get(`/processing-tasks/${taskId}`)),
    retry: async (taskId) => mapBackendTask(await post(`/processing-tasks/${taskId}/retry`)),
    content: async (id) => {
      try {
        const raw = await get<unknown>(`/documents/${id}/content`);
        return raw ? mapBackendContent(raw) : null;
      } catch (e) {
        if (e instanceof ApiError && (e.status === 404 || e.status === 409)) return null;
        throw e;
      }
    },
    chunks: async (id) => {
      try {
        const raw = await get<unknown>(`/documents/${id}/chunks`);
        const list = Array.isArray(raw) ? raw : toPage(raw).content;
        return list.map((c) => mapBackendChunk(c, id));
      } catch (e) {
        if (e instanceof ApiError && (e.status === 404 || e.status === 409)) return [];
        throw e;
      }
    },
    getSummary: async (id) => {
      try {
        const raw = await get<Record<string, unknown> | null>(`/documents/${id}/summary`);
        if (!raw || !raw.summary) return null;
        return {
          documentId: String(raw.documentId ?? id),
          versionId: String(raw.versionId ?? ""),
          summary: String(raw.summary),
          keyPoints: Array.isArray(raw.keyPoints) ? raw.keyPoints.map(String) : [],
          suggestedQuestions: Array.isArray(raw.suggestedQuestions) ? raw.suggestedQuestions.map(String) : [],
          generatedAt: raw.generatedAt ? String(raw.generatedAt) : null,
        };
      } catch (e) {
        if (e instanceof ApiError && (e.status === 404 || e.status === 409)) return null;
        throw e;
      }
    },
    summarize: async (id, refresh) => {
      const raw = await post<Record<string, unknown>>(`/documents/${id}/summary${refresh ? "?refresh=true" : ""}`);
      return {
        documentId: String(raw?.documentId ?? id),
        versionId: String(raw?.versionId ?? ""),
        summary: String(raw?.summary ?? ""),
        keyPoints: Array.isArray(raw?.keyPoints) ? raw.keyPoints.map(String) : [],
        suggestedQuestions: Array.isArray(raw?.suggestedQuestions) ? raw.suggestedQuestions.map(String) : [],
        generatedAt: raw?.generatedAt ? String(raw.generatedAt) : null,
      };
    },
    compare: async (docAId, docBId, focus) => {
      const raw = await post<Record<string, unknown>>("/documents/compare", {
        docAId: Number(docAId),
        docBId: Number(docBId),
        focus: focus?.trim() || undefined,
      });
      const criteriaRaw = Array.isArray(raw?.criteriaTable) ? raw.criteriaTable : [];
      return {
        docAId: String(raw?.docAId ?? docAId),
        docATitle: String(raw?.docATitle ?? "Tài liệu A"),
        docBId: String(raw?.docBId ?? docBId),
        docBTitle: String(raw?.docBTitle ?? "Tài liệu B"),
        overview: String(raw?.overview ?? ""),
        similarities: Array.isArray(raw?.similarities) ? raw.similarities.map(String) : [],
        keyDifferences: Array.isArray(raw?.keyDifferences) ? raw.keyDifferences.map(String) : [],
        criteriaTable: criteriaRaw.map((c: any) => ({
          criterion: String(c?.criterion ?? "Tiêu chí"),
          docAValue: String(c?.docAValue ?? "Không đề cập"),
          docBValue: String(c?.docBValue ?? "Không đề cập"),
          difference: String(c?.difference ?? ""),
          status: (["SAME", "DIFF", "ONLY_A", "ONLY_B"].includes(String(c?.status ?? "").toUpperCase())
            ? String(c.status).toUpperCase()
            : "DIFF") as DocumentCompareResult["criteriaTable"][number]["status"],
        })),
        recommendation: String(raw?.recommendation ?? ""),
      };
    },
    copilot: async (id, input) => {
      const raw = await post<Record<string, unknown>>(`/documents/${id}/copilot`, {
        selectedText: input.selectedText,
        action: input.action,
        question: input.question?.trim() || undefined,
        targetLang: input.targetLang || "auto",
        history: input.history ?? [],
      });
      const rawAction = String(raw?.action ?? input.action).toUpperCase();
      const action: CopilotAction =
        rawAction === "TRANSLATE" || rawAction === "ASK" ? rawAction : "EXPLAIN";
      return {
        documentId: String(raw?.documentId ?? id),
        documentTitle: String(raw?.documentTitle ?? "Tài liệu"),
        action,
        answer: String(raw?.answer ?? ""),
        detectedLanguage: raw?.detectedLanguage ? String(raw.detectedLanguage) : null,
        targetLanguage: raw?.targetLanguage ? String(raw.targetLanguage) : null,
        suggestedFollowUps: Array.isArray(raw?.suggestedFollowUps)
          ? raw.suggestedFollowUps.map(String)
          : [],
      };
    },
    knowledgeGraph: async (input) => {
      const payload = {
        folderId: input?.folderId ? Number(input.folderId) : undefined,
        categoryId: input?.categoryId ? Number(input.categoryId) : undefined,
        documentIds: input?.documentIds?.length ? input.documentIds.map(Number) : undefined,
        maxDocuments: input?.maxDocuments ?? 25,
      };
      const raw = await post<Record<string, unknown>>("/documents/knowledge-graph", payload);
      const allowedTypes = new Set<GraphConceptType>(["CONCEPT", "TECHNOLOGY", "ENTITY", "POLICY", "METRIC"]);
      const docsRaw = Array.isArray(raw?.documents) ? raw.documents : [];
      const clustersRaw = Array.isArray(raw?.clusters) ? raw.clusters : [];
      const conceptsRaw = Array.isArray(raw?.concepts) ? raw.concepts : [];
      const relationsRaw = Array.isArray(raw?.relations) ? raw.relations : [];
      return {
        overview: String(raw?.overview ?? ""),
        documents: docsRaw.map((d: any) => ({
          id: String(d?.id ?? ""),
          title: String(d?.title ?? "Tài liệu"),
          format: String(d?.format ?? ""),
          categories: Array.isArray(d?.categories) ? d.categories.map(String) : [],
          summary: String(d?.summary ?? ""),
        })),
        clusters: clustersRaw.map((c: any, idx: number) => ({
          id: String(c?.id ?? `c-${idx}`),
          label: String(c?.label ?? "Chủ đề"),
          color: String(c?.color ?? "#4f46e5"),
          documentIds: Array.isArray(c?.documentIds) ? c.documentIds.map(String) : [],
        })),
        concepts: conceptsRaw.map((k: any, idx: number) => {
          const t = String(k?.type ?? "CONCEPT").toUpperCase() as GraphConceptType;
          return {
            id: String(k?.id ?? `k-${idx}`),
            label: String(k?.label ?? "Khái niệm"),
            type: allowedTypes.has(t) ? t : "CONCEPT",
            description: String(k?.description ?? ""),
            importance: Number(k?.importance ?? 3),
            documentIds: Array.isArray(k?.documentIds) ? k.documentIds.map(String) : [],
          };
        }),
        relations: relationsRaw.map((r: any) => ({
          sourceDocId: String(r?.sourceDocId ?? ""),
          targetDocId: String(r?.targetDocId ?? ""),
          label: String(r?.label ?? "Liên quan"),
          strength: Number(r?.strength ?? 2),
        })),
      } satisfies KnowledgeGraphResult;
    },
    mindMap: async (id) => {
      const raw = await post<Record<string, unknown>>(`/documents/${id}/mind-map`);
      const mapNode = (n: any, fallbackId: string): MindMapNode => ({
        id: String(n?.id ?? fallbackId),
        label: String(n?.label ?? "Mục"),
        summary: String(n?.summary ?? ""),
        pageHint: typeof n?.pageHint === "number" ? n.pageHint : null,
        children: Array.isArray(n?.children)
          ? n.children.map((c: any, i: number) => mapNode(c, `${fallbackId}-${i}`))
          : [],
      });
      return {
        documentId: String(raw?.documentId ?? id),
        documentTitle: String(raw?.documentTitle ?? "Tài liệu"),
        root: mapNode(raw?.root, "root"),
      } satisfies DocumentMindMapResult;
    },
    crossSearch: async (id, input) => {
      const raw = await post<Record<string, unknown>>(`/documents/${id}/cross-search`, {
        selectedText: input.selectedText,
        topK: input.topK ?? 6,
      });
      const matchesRaw = Array.isArray(raw?.matches) ? raw.matches : [];
      return {
        sourceDocumentId: String(raw?.sourceDocumentId ?? id),
        summary: String(raw?.summary ?? ""),
        matches: matchesRaw.map((m: any) => ({
          chunkId: m?.chunkId !== undefined && m?.chunkId !== null ? String(m.chunkId) : undefined,
          documentId: String(m?.documentId ?? ""),
          documentTitle: String(m?.documentTitle ?? "Tài liệu"),
          versionId: m?.versionId !== undefined && m?.versionId !== null ? String(m.versionId) : undefined,
          page: Number(m?.page ?? 1),
          snippet: String(m?.snippet ?? ""),
          score: Number(m?.score ?? 0),
          reason: String(m?.reason ?? ""),
        })),
      } satisfies CrossSearchResult;
    },
  },
  search: {
    documents: async (q) => toPage<DocumentItem>(await get("/search/documents", docQuery(q)), mapBackendDocument),
    semantic: async (input) => {
      const payload = {
        query: input.query,
        folderId: input.folderId ? Number(input.folderId) : undefined,
        format: input.format || undefined,
        categoryId: input.categoryId ? Number(input.categoryId) : undefined,
        topK: input.topK,
      };
      const res = await post<unknown>("/search/semantic", payload);
      const list = Array.isArray(res) ? res : [];
      return list.map(mapBackendSemanticHit);
    },
  },
  conversations: {
    create: async (input) => {
      const res = await post<unknown>("/conversations", input);
      return mapBackendConversation(res);
    },
    list: async () => {
      const res = await get<unknown>("/conversations");
      const list = Array.isArray(res) ? res : [];
      return list.map(mapBackendConversation);
    },
    get: async (id) => {
      const res = await get<unknown>(`/conversations/${id}`);
      return mapBackendConversation(res);
    },
    rename: async (id, title) => mapBackendConversation(await patch(`/conversations/${id}`, { title })),
    remove: (id) => del(`/conversations/${id}`),
    messages: async (id) => {
      const res = await get<unknown>(`/conversations/${id}/messages`);
      const list = Array.isArray(res) ? res : [];
      return list.map((m) => mapBackendMessage(m, String(id)));
    },
    ask: async (id, input) => {
      const res = await post<unknown>(`/conversations/${id}/messages`, input);
      const o = (res ?? {}) as Record<string, unknown>;
      const rawSources = o.sources ?? o.referenceSources;
      const sources: Source[] = Array.isArray(rawSources) ? rawSources.map(mapBackendSource) : [];
      return {
        messageId: String(o.messageId ?? o.id ?? `msg-${Date.now()}`),
        answer: String(o.answer ?? o.content ?? ""),
        sources,
      };
    },
    askStream: async (id, input, callbacks?: RagStreamCallbacks, signal?: AbortSignal) => {
      const doFetch = async (retried = false): Promise<Response> => {
        const headers: Record<string, string> = {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        };
        if (session.accessToken) headers.Authorization = `Bearer ${session.accessToken}`;

        let res: Response;
        try {
          res = await fetch(`${BASE}/conversations/${id}/messages/stream`, {
            method: "POST",
            headers,
            body: JSON.stringify(input),
            signal,
          });
        } catch (err) {
          if ((err as { name?: string })?.name === "AbortError") throw err;
          throw new ApiError(0, `Không kết nối được tới backend (${BASE}).`);
        }

        if (res.status === 401 && !retried) {
          if (await tryRefresh()) return doFetch(true);
          session.clear();
          if (typeof window !== "undefined" && !location.pathname.startsWith("/login")) {
            location.href = "/login";
          }
          throw new ApiError(401, "Phiên đăng nhập đã hết hạn.");
        }

        if (!res.ok) {
          let msg = `Lỗi ${res.status}`;
          try {
            const errBody = await res.json();
            msg = errBody.message ?? errBody.error ?? errBody.detail ?? msg;
          } catch {}
          throw new ApiError(res.status, msg);
        }
        return res;
      };

      const res = await doFetch(false);
      const reader = res.body?.getReader();
      if (!reader) {
        throw new ApiError(500, "Trình duyệt không hỗ trợ đọc dữ liệu stream.");
      }

      const decoder = new TextDecoder("utf-8");
      let buffer = "";
      const streamState: {
        finalPayload: Record<string, unknown> | null;
        streamError: string | null;
      } = { finalPayload: null, streamError: null };
      let accumulatedText = "";

      const handleBlock = (rawBlock: string) => {
        const lines = rawBlock.split(/\r?\n/);
        let eventName = "message";
        const dataLines: string[] = [];
        for (const ln of lines) {
          if (ln.startsWith("event:")) {
            eventName = ln.slice(6).trim();
          } else if (ln.startsWith("data:")) {
            dataLines.push(ln.slice(5).trimStart());
          }
        }
        if (!dataLines.length) return;
        const dataStr = dataLines.join("\n");
        let parsed: Record<string, unknown> | null = null;
        try {
          parsed = JSON.parse(dataStr) as Record<string, unknown>;
        } catch {
          parsed = null;
        }

        if (eventName === "status" && parsed) {
          const phaseRaw = String(parsed.phase ?? "think");
          const phase = phaseRaw === "search" || phaseRaw === "read" ? phaseRaw : "think";
          callbacks?.onStatus?.({
            phase,
            label: String(parsed.label ?? ""),
            docs: Array.isArray(parsed.docs) ? parsed.docs.map(String) : undefined,
          });
        } else if (eventName === "delta") {
          const piece = parsed ? String(parsed.text ?? "") : dataStr;
          if (piece) {
            accumulatedText += piece;
            callbacks?.onDelta?.(piece);
          }
        } else if (eventName === "done" && parsed) {
          streamState.finalPayload = parsed;
        } else if (eventName === "error") {
          streamState.streamError = parsed ? String(parsed.message ?? "Lỗi xử lý AI") : dataStr;
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split(/\r?\n\r?\n/);
        buffer = parts.pop() ?? "";
        for (const block of parts) {
          if (block.trim()) handleBlock(block);
        }
      }
      if (buffer.trim()) handleBlock(buffer);

      if (streamState.streamError && !streamState.finalPayload) {
        throw new ApiError(503, streamState.streamError);
      }
      const donePayload = streamState.finalPayload;
      if (!donePayload) {
        if (accumulatedText.trim()) {
          return {
            messageId: `tmp-${Date.now()}`,
            answer: accumulatedText,
            sources: [],
          };
        }
        throw new ApiError(503, "Không nhận được phản hồi từ AI.");
      }

      const rawSources = donePayload.sources ?? donePayload.referenceSources;
      const sources: Source[] = Array.isArray(rawSources) ? rawSources.map(mapBackendSource) : [];
      return {
        messageId: String(donePayload.messageId ?? donePayload.id ?? `msg-${Date.now()}`),
        answer: String(donePayload.answer ?? accumulatedText),
        sources,
      };
    },
    feedback: (messageId, value, comment) => post(`/messages/${messageId}/feedback`, { rating: value, value, comment }),
  },
  shares: {
    create: async (documentId, input) => {
      const body: Record<string, unknown> = {
        accessLevel: input.permission,
      };
      if (!input.publicLink) {
        if (input.sharedToUserId) {
          body.sharedToUserId = Number(input.sharedToUserId);
        } else if (input.email) {
          body.email = input.email.trim();
        }
      }
      if (input.expiresAt) {
        const dt = new Date(input.expiresAt);
        if (!isNaN(dt.getTime())) {
          const pad = (n: number) => String(n).padStart(2, "0");
          body.expiresAt = `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}:${pad(dt.getSeconds())}`;
        }
      }
      const res = await post<unknown>(`/documents/${documentId}/shares`, body);
      return mapBackendShare(res);
    },
    list: async (documentId) => {
      const res = await get<unknown>(`/documents/${documentId}/shares`);
      const list = Array.isArray(res) ? res : [];
      return list.map(mapBackendShare);
    },
    revoke: (shareId) => del(`/shares/${shareId}`),
    sharedWithMe: async () => {
      const res = await get<unknown>("/shared/documents");
      const list = Array.isArray(res) ? res : [];
      return list.map(mapBackendSharedDocument);
    },
    byToken: async (token) => {
      const res = await request<unknown>("GET", `/shared/${encodeURIComponent(token)}`, { auth: false });
      const o = (res ?? {}) as Record<string, unknown>;
      const doc = mapBackendDocument({
        id: o.documentId,
        title: o.title,
        documentType: o.documentType,
        status: o.status,
        versionId: o.versionId,
        versionNumber: o.versionNumber,
        originalFilename: o.originalFilename,
        fileSize: o.fileSize,
        uploadedAt: o.uploadedAt,
        ...o,
      });
      const share = mapBackendShare(o);
      const encodedToken = encodeURIComponent(token);
      const rawContent = o.extractedContent ? String(o.extractedContent) : o.content ? String(o.content) : undefined;
      // Tránh in chuỗi binary nén ZIP (PK...) của DOCX
      const isBinaryGarbage = rawContent ? rawContent.startsWith("PK") || /[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(rawContent.slice(0, 100)) : false;
      const content = isBinaryGarbage ? undefined : rawContent;
      return {
        document: doc,
        share,
        content,
        downloadUrl: `${BASE}/shared/${encodedToken}/download`,
        previewUrl: `${BASE}/shared/${encodedToken}/preview`,
      };
    },
  },
  notifications: {
    list: async () => {
      const raw = await get<unknown>("/notifications");
      const list = Array.isArray(raw)
        ? raw
        : raw && typeof raw === "object" && "content" in raw
        ? (raw as any).content
        : [];
      return Array.isArray(list) ? list.map(mapBackendNotification) : [];
    },
    markRead: async (id) => {
      await patch(`/notifications/${id}/read`);
    },
    markAllRead: async () => {
      await patch("/notifications/read-all");
    },
  },
  activity: {
    mine: async () => toPage(await get("/activity-logs"), mapBackendActivityLog).content,
  },
  admin: {
    users: async (q) => {
      const raw = await get<unknown>("/admin/users", q ? { q } : undefined);
      const list = Array.isArray(raw) ? raw : toPage(raw).content;
      return list.map((u) => mapBackendUser(u));
    },
    setUserStatus: async (id, status) => mapBackendUser(await patch(`/admin/users/${id}/status`, { status })),
    setUserRole: async (id, role) => mapBackendUser(await patch(`/admin/users/${id}/role`, { role })),
    reviews: async (status) => {
      const raw = await get<unknown>("/admin/reviews", status ? { status } : undefined);
      const data = raw && typeof raw === "object" && "data" in raw ? (raw as any).data : raw;
      const list = Array.isArray(data)
        ? data
        : data && typeof data === "object" && "content" in data
        ? (data as any).content
        : [];
      return Array.isArray(list) ? list.map(mapBackendReview) : [];
    },
    review: (id) => get(`/admin/reviews/${id}`),
    approve: (id) => post(`/admin/reviews/${id}/approve`),
    reject: (id, reason) => post(`/admin/reviews/${id}/reject`, { reason }),
    createNotification: (input) => post("/admin/notifications", input),
    activityLogs: async (f) => toPage(await get("/admin/activity-logs", f), mapBackendActivityLog).content,
    dashboardStats: () => get<AdminDashboardStats>("/admin/dashboard/stats"),
    feedbacks: async (rating) => {
      const raw = await get<unknown>("/admin/feedbacks", rating ? { rating } : undefined);
      const list = Array.isArray(raw) ? raw : [];
      return list.map((item: any): AdminFeedbackItem => ({
        id: String(item.id ?? ""),
        rating: String(item.rating ?? "LIKE").toUpperCase() === "DISLIKE" ? "DISLIKE" : "LIKE",
        isAccurate: item.isAccurate ?? null,
        comment: item.comment ?? null,
        createdAt: String(item.createdAt ?? new Date().toISOString()),
        userId: item.userId !== undefined && item.userId !== null ? String(item.userId) : undefined,
        userName: item.userName ?? null,
        userEmail: item.userEmail ?? null,
        messageId: String(item.messageId ?? ""),
        conversationId: String(item.conversationId ?? ""),
        questionContent: item.questionContent ?? null,
        answerContent: String(item.answerContent ?? ""),
        documentTitles: Array.isArray(item.documentTitles) ? item.documentTitles.map(String) : [],
      }));
    },
  },
};
