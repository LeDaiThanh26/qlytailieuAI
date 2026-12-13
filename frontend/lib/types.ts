// Kiểu dữ liệu dùng chung giữa frontend và API (/api/v1).
// Nếu backend trả về tên trường khác, chỉ cần map lại trong lib/api/real.ts.

export type ID = string;

export type Role = "USER" | "ADMIN";
export type UserStatus = "ACTIVE" | "LOCKED";

export interface User {
  id: ID;
  username: string;
  email: string;
  fullName: string;
  role: Role;
  status: UserStatus;
  createdAt: string;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken?: string;
  user: User;
}

export interface Page<T> {
  content: T[];
  page: number; // bắt đầu từ 0
  size: number;
  totalElements: number;
  totalPages: number;
}

export interface Folder {
  id: ID;
  name: string;
  parentId: ID | null;
  ownerId: ID;
  createdAt: string;
  updatedAt: string;
  children?: Folder[];
  documentCount?: number;
}

export interface Category {
  id: ID;
  name: string;
  description?: string;
  parentId: ID | null;
  documentCount?: number;
}

export type ProcessingStatus = "PENDING" | "RUNNING" | "COMPLETED" | "FAILED";
export type ProcessingStep = "QUEUED" | "EXTRACT" | "OCR" | "CLASSIFY" | "CHUNK" | "EMBED" | "DONE";
export type ReviewStatus = "NONE" | "PENDING" | "APPROVED" | "REJECTED";

export interface DocumentItem {
  id: ID;
  title: string;
  description?: string;
  metadata?: string;
  folderId: ID | null;
  ownerId: ID;
  ownerName: string;
  fileName: string;
  format: string; // phần mở rộng: pdf, docx, png...
  mimeType: string;
  size: number;
  currentVersionId: ID;
  currentVersionNumber: number;
  categories: Category[];
  processingStatus: ProcessingStatus;
  reviewStatus: ReviewStatus;
  starred?: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface DuplicateCheckResult {
  hasDuplicate: boolean;
  matchType: "NONE" | "EXACT_FILE" | "SIMILAR_CONTENT";
  similarity: number;
  matchedDocumentId?: ID;
  matchedDocumentTitle?: string;
  matchedOriginalFilename?: string;
  matchedCurrentVersion?: number;
  matchedFolderId?: ID | null;
  matchedSnippet?: string;
  matchedUpdatedAt?: string;
}

export interface DocumentComment {
  id: ID;
  documentId: ID;
  userId: ID;
  userName: string;
  userEmail?: string;
  owner: boolean;
  content: string;
  pageHint?: number | null;
  createdAt: string;
}

export interface DocumentVersion {
  id: ID;
  documentId: ID;
  versionNumber: number;
  fileName: string;
  size: number;
  mimeType: string;
  note?: string;
  uploadedBy: string;
  createdAt: string;
  current: boolean;
}

export interface VersionDiffLine {
  op: "equal" | "add" | "remove" | "skip";
  oldLine?: number | null;
  newLine?: number | null;
  text: string;
}

export interface VersionDiffMeta {
  versionId: ID;
  versionNumber: number;
  fileName: string;
  notes?: string;
  fileSize?: number;
  createdAt?: string;
}

export interface DocumentVersionDiff {
  documentId: ID;
  documentTitle: string;
  baseVersion: VersionDiffMeta;
  targetVersion: VersionDiffMeta;
  changelogSummary: string;
  keyChanges: string[];
  impactLevel: "NONE" | "MINOR" | "MODERATE" | "MAJOR";
  stats: {
    addedLines: number;
    removedLines: number;
    unchangedLines: number;
    similarityPercent: number;
  };
  diffLines: VersionDiffLine[];
}

export interface ProcessingTask {
  id: ID;
  documentId: ID;
  versionId: ID;
  status: ProcessingStatus;
  step: ProcessingStep;
  progress: number; // 0-100
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface UploadResult {
  document: DocumentItem;
  task: ProcessingTask;
}

export interface DocumentContent {
  documentId: ID;
  versionId: ID;
  text: string;
  pageCount: number;
  usedOcr: boolean;
  language: string;
  extractedAt: string;
}

export interface DocumentSummary {
  documentId: ID;
  versionId: ID;
  summary: string;
  keyPoints: string[];
  suggestedQuestions: string[];
  generatedAt?: string | null;
}

export type CompareStatus = "SAME" | "DIFF" | "ONLY_A" | "ONLY_B";

export interface CompareCriterion {
  criterion: string;
  docAValue: string;
  docBValue: string;
  difference: string;
  status: CompareStatus;
}

export interface DocumentCompareResult {
  docAId: ID;
  docATitle: string;
  docBId: ID;
  docBTitle: string;
  overview: string;
  similarities: string[];
  keyDifferences: string[];
  criteriaTable: CompareCriterion[];
  recommendation: string;
}

export type CopilotAction = "EXPLAIN" | "TRANSLATE" | "ASK";

export interface CopilotTurn {
  role: "USER" | "ASSISTANT";
  content: string;
}

export interface CopilotResult {
  documentId: ID;
  documentTitle: string;
  action: CopilotAction;
  answer: string;
  detectedLanguage?: string | null;
  targetLanguage?: string | null;
  suggestedFollowUps: string[];
}

export type GraphConceptType = "CONCEPT" | "TECHNOLOGY" | "ENTITY" | "POLICY" | "METRIC";

export interface GraphDocNode {
  id: ID;
  title: string;
  format: string;
  categories: string[];
  summary: string;
}

export interface GraphCluster {
  id: string;
  label: string;
  color: string;
  documentIds: ID[];
}

export interface GraphConcept {
  id: string;
  label: string;
  type: GraphConceptType;
  description: string;
  importance: number;
  documentIds: ID[];
}

export interface GraphRelation {
  sourceDocId: ID;
  targetDocId: ID;
  label: string;
  strength: number;
}

export interface KnowledgeGraphResult {
  overview: string;
  documents: GraphDocNode[];
  clusters: GraphCluster[];
  concepts: GraphConcept[];
  relations: GraphRelation[];
}

export interface MindMapNode {
  id: string;
  label: string;
  summary: string;
  pageHint?: number | null;
  children: MindMapNode[];
}

export interface DocumentMindMapResult {
  documentId: ID;
  documentTitle: string;
  root: MindMapNode;
}

export interface CrossSearchMatch {
  chunkId?: ID;
  documentId: ID;
  documentTitle: string;
  versionId?: ID;
  page: number;
  snippet: string;
  score: number;
  reason: string;
}

export interface CrossSearchResult {
  sourceDocumentId: ID;
  summary: string;
  matches: CrossSearchMatch[];
}

export interface Chunk {
  id: ID;
  documentId: ID;
  versionId: ID;
  index: number;
  page: number;
  text: string;
  tokenCount: number;
}

export type SharePermission = "VIEW" | "DOWNLOAD";

export interface Share {
  id: ID;
  documentId: ID;
  sharedWithUserId?: ID;
  sharedWithEmail?: string;
  sharedWithName?: string;
  permission: SharePermission;
  shareToken?: string;
  publicLink: boolean;
  expiresAt?: string | null;
  createdAt: string;
  createdBy: string;
}

export interface SharedDocument extends DocumentItem {
  share: Share;
  sharedByName: string;
}

export interface Review {
  id: ID;
  documentId: ID;
  documentTitle: string;
  fileName?: string;
  fileSize?: number;
  submittedBy: string;
  status: Exclude<ReviewStatus, "NONE">;
  flags: string[];
  reason?: string;
  reviewerName?: string;
  createdAt: string;
  reviewedAt?: string;
}

export interface Source {
  documentId: ID;
  documentTitle?: string;
  versionId: ID;
  chunkId: ID;
  chunkIndex?: number;
  page: number;
  sheet?: string;
  documentFormat?: string;
  snippet?: string;
  score?: number;
}

export interface PreviewCitation {
  page?: number;
  sheet?: string;
  snippet?: string;
  focusText?: string;
  chunkId?: ID;
  chunkIndex?: number;
  jumpKey?: number;
}

export interface Conversation {
  id: ID;
  title: string;
  documentIds: ID[];
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export type Feedback = "LIKE" | "DISLIKE";

export interface ThinkingTraceStep {
  kind: "search" | "read" | "think";
  label: string;
  durationSeconds: number;
}

export interface ThinkingTrace {
  totalSeconds: number;
  steps: ThinkingTraceStep[];
}

export interface Message {
  id: ID;
  conversationId: ID;
  role: "USER" | "ASSISTANT";
  content: string;
  sources: Source[];
  feedback?: Feedback | null;
  trace?: ThinkingTrace;
  createdAt: string;
}

export interface AskResponse {
  messageId: ID;
  answer: string;
  sources: Source[];
}

export interface Notification {
  id: ID;
  title: string;
  content: string;
  type: "SYSTEM" | "PROCESSING" | "SHARE" | "REVIEW";
  read: boolean;
  createdAt: string;
}

export interface ActivityLog {
  id: ID;
  userId: ID;
  userName: string;
  userEmail?: string;
  action: string;
  targetType: "DOCUMENT" | "FOLDER" | "USER" | "CATEGORY" | "SHARE" | "AUTH" | "CONVERSATION" | string;
  targetId?: ID;
  targetName?: string;
  versionId?: ID;
  versionNumber?: number;
  shareId?: ID;
  detail?: string;
  createdAt: string;
}

export interface SemanticHit {
  documentId: ID;
  documentTitle: string;
  versionId: ID;
  chunkId: ID;
  page: number;
  snippet: string;
  score: number;
  categories?: Category[];
}

export interface DocumentQuery {
  q?: string;
  folderId?: ID | null;
  format?: string;
  categoryId?: ID;
  sort?: "updatedAt,desc" | "title,asc" | "size,desc";
  page?: number;
  size?: number;
}

export interface AdminMetricCount {
  label: string;
  count: number;
}

export interface AdminDailyMetric {
  date: string;
  uploads: number;
  questions: number;
}

export interface AdminDashboardStats {
  totalUsers: number;
  activeUsers: number;
  lockedUsers: number;
  totalDocuments: number;
  activeDocuments: number;
  pendingReviewDocuments: number;
  rejectedDocuments: number;
  processingDocuments: number;
  failedDocuments: number;
  trashedDocuments: number;
  totalStorageBytes: number;
  totalConversations: number;
  totalUserQuestions: number;
  totalAiAnswers: number;
  activeShares: number;
  totalFeedbacks: number;
  likeCount: number;
  dislikeCount: number;
  documentsByFormat: AdminMetricCount[];
  documentsByCategory: AdminMetricCount[];
  processingByStatus: AdminMetricCount[];
  dailyTrend: AdminDailyMetric[];
}

export interface AdminFeedbackItem {
  id: ID;
  rating: Feedback;
  isAccurate?: boolean | null;
  comment?: string | null;
  createdAt: string;
  userId?: ID;
  userName?: string | null;
  userEmail?: string | null;
  messageId: ID;
  conversationId: ID;
  questionContent?: string | null;
  answerContent: string;
  documentTitles: string[];
}
