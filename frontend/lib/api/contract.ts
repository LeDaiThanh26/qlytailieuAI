import type {
  ActivityLog,
  AdminDashboardStats,
  AdminFeedbackItem,
  AskResponse,
  AuthResponse,
  Category,
  Chunk,
  Conversation,
  CopilotAction,
  CopilotResult,
  CopilotTurn,
  CrossSearchResult,
  DocumentComment,
  DocumentContent,
  DocumentCompareResult,
  DocumentItem,
  DocumentMindMapResult,
  DocumentQuery,
  DocumentSummary,
  DocumentVersion,
  DocumentVersionDiff,
  DuplicateCheckResult,
  Feedback,
  Folder,
  ID,
  KnowledgeGraphResult,
  Message,
  Notification,
  Page,
  ProcessingTask,
  Review,
  Role,
  SemanticHit,
  Share,
  SharePermission,
  SharedDocument,
  UploadResult,
  User,
  UserStatus,
} from "../types";

export interface FileBlob {
  blob: Blob;
  fileName: string;
  mimeType: string;
}

export interface CreateShareInput {
  sharedToUserId?: number;
  email?: string;
  permission: SharePermission;
  publicLink: boolean;
  expiresAt?: string | null;
}

export interface RagStreamCallbacks {
  onStatus?: (status: { phase: "search" | "read" | "think"; label: string; docs?: string[] }) => void;
  onDelta?: (text: string) => void;
}

/** Mỗi hàm tương ứng 1 endpoint REST trong tài liệu thiết kế. */
export interface Api {
  auth: {
    register(input: { username: string; email: string; fullName: string; password: string }): Promise<AuthResponse>;
    login(username: string, password: string): Promise<AuthResponse>;
    logout(): Promise<void>;
  };
  users: {
    me(): Promise<User>;
    updateMe(input: Partial<Pick<User, "fullName" | "email">>): Promise<User>;
    changePassword(oldPassword: string, newPassword: string, confirmPassword?: string): Promise<void>;
    search(q?: string): Promise<User[]>;
  };
  folders: {
    list(): Promise<Folder[]>; // cây thư mục
    get(id: ID): Promise<Folder>;
    create(input: { name: string; parentId?: ID | null; parentFolderId?: ID | null }): Promise<Folder>;
    update(id: ID, input: { name?: string; parentId?: ID | null; parentFolderId?: ID | null; moveToRoot?: boolean | string }): Promise<Folder>;
    remove(id: ID): Promise<void>;
    documents(id: ID): Promise<DocumentItem[]>;
  };
  documents: {
    list(query: DocumentQuery): Promise<Page<DocumentItem>>;
    get(id: ID): Promise<DocumentItem>;
    create(file: File, meta: { title?: string; folderId: ID | null; description?: string; notes?: string; metadata?: string; documentType?: string }): Promise<UploadResult>;
    update(id: ID, input: { title?: string; description?: string; folderId?: ID | null; moveToRoot?: boolean | string; metadata?: string }): Promise<DocumentItem>;
    remove(id: ID): Promise<void>;
    trash(): Promise<DocumentItem[]>;
    restore(id: ID): Promise<DocumentItem>;
    permanentDelete(id: ID): Promise<void>;
    emptyTrash(): Promise<number>;
    download(id: ID, fallbackFileName?: string): Promise<FileBlob>;
    preview(id: ID): Promise<FileBlob>;
    versions(id: ID): Promise<DocumentVersion[]>;
    version(id: ID, versionId: ID): Promise<DocumentVersion>;
    uploadVersion(id: ID, file: File, note?: string): Promise<UploadResult>;
    downloadVersion(id: ID, versionId: ID, fallbackFileName?: string): Promise<FileBlob>;
    restoreVersion(id: ID, versionId: ID): Promise<DocumentItem>;
    compareVersions(id: ID, baseVersionId: ID, targetVersionId: ID): Promise<DocumentVersionDiff>;
    setCategories(id: ID, categoryIds: ID[]): Promise<Category[]>;
    reviews(id: ID): Promise<Review[]>;
    checkDuplicate(file: File): Promise<DuplicateCheckResult>;
    starred(): Promise<DocumentItem[]>;
    toggleStar(id: ID): Promise<{ documentId: ID; starred: boolean }>;
    comments(id: ID): Promise<DocumentComment[]>;
    addComment(id: ID, input: { content: string; pageHint?: number | null }): Promise<DocumentComment>;
    deleteComment(id: ID, commentId: ID): Promise<void>;
  };
  categories: {
    list(): Promise<Category[]>;
    get(id: ID): Promise<Category>;
    create(input: { name: string; description?: string; parentId: ID | null }): Promise<Category>;
    update(id: ID, input: { name?: string; description?: string; parentId?: ID | null }): Promise<Category>;
    remove(id: ID): Promise<void>;
  };
  processing: {
    start(documentId: ID): Promise<ProcessingTask>;
    status(documentId: ID): Promise<ProcessingTask | null>;
    task(taskId: ID): Promise<ProcessingTask>;
    retry(taskId: ID): Promise<ProcessingTask>;
    content(documentId: ID): Promise<DocumentContent | null>;
    chunks(documentId: ID): Promise<Chunk[]>;
    getSummary(documentId: ID): Promise<DocumentSummary | null>;
    summarize(documentId: ID, refresh?: boolean): Promise<DocumentSummary>;
    compare(docAId: ID, docBId: ID, focus?: string): Promise<DocumentCompareResult>;
    copilot(
      documentId: ID,
      input: {
        selectedText: string;
        action: CopilotAction;
        question?: string;
        targetLang?: string;
        history?: CopilotTurn[];
      },
    ): Promise<CopilotResult>;
    knowledgeGraph(input?: {
      folderId?: ID | null;
      categoryId?: ID | null;
      documentIds?: ID[];
      maxDocuments?: number;
    }): Promise<KnowledgeGraphResult>;
    mindMap(documentId: ID): Promise<DocumentMindMapResult>;
    crossSearch(
      documentId: ID,
      input: { selectedText: string; topK?: number },
    ): Promise<CrossSearchResult>;
  };
  search: {
    documents(query: DocumentQuery): Promise<Page<DocumentItem>>;
    semantic(input: { query: string; folderId?: ID | null; format?: string; categoryId?: ID | null; topK?: number }): Promise<SemanticHit[]>;
  };
  conversations: {
    create(input: { title?: string; documentIds?: ID[] }): Promise<Conversation>;
    list(): Promise<Conversation[]>;
    get(id: ID): Promise<Conversation>;
    rename(id: ID, title: string): Promise<Conversation>;
    remove(id: ID): Promise<void>;
    messages(id: ID): Promise<Message[]>;
    ask(id: ID, input: { question: string; documentIds?: ID[] }): Promise<AskResponse>;
    askStream(
      id: ID,
      input: { question: string; documentIds?: ID[] },
      callbacks?: RagStreamCallbacks,
      signal?: AbortSignal,
    ): Promise<AskResponse>;
    feedback(messageId: ID, value: Feedback, comment?: string): Promise<void>;
  };
  shares: {
    create(documentId: ID, input: CreateShareInput): Promise<Share>;
    list(documentId: ID): Promise<Share[]>;
    revoke(shareId: ID): Promise<void>;
    sharedWithMe(): Promise<SharedDocument[]>;
    byToken(token: string): Promise<{ document: DocumentItem; share: Share; content?: string; downloadUrl?: string; previewUrl?: string }>;
  };
  notifications: {
    list(): Promise<Notification[]>;
    markRead(id: ID): Promise<void>;
    markAllRead(): Promise<void>;
  };
  activity: {
    mine(): Promise<ActivityLog[]>;
  };
  admin: {
    users(q?: string): Promise<User[]>;
    setUserStatus(userId: ID, status: UserStatus): Promise<User>;
    setUserRole(userId: ID, role: Role): Promise<User>;
    reviews(status?: Review["status"]): Promise<Review[]>;
    review(id: ID): Promise<Review>;
    approve(id: ID): Promise<Review>;
    reject(id: ID, reason: string): Promise<Review>;
    createNotification(input: { title: string; content: string; userIds?: ID[] }): Promise<void>;
    activityLogs(filter?: { q?: string; action?: string }): Promise<ActivityLog[]>;
    dashboardStats(): Promise<AdminDashboardStats>;
    feedbacks(rating?: Feedback): Promise<AdminFeedbackItem[]>;
  };
}
