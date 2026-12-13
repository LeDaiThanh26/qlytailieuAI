// API giả lập chạy hoàn toàn trên trình duyệt (localStorage) để test frontend khi chưa bật backend.
import type { Api, FileBlob } from "./contract";
import { ApiError, session } from "./session";
import { createSeed, splitChunks, type MockDB } from "./mock-seed";
import type {
  ActivityLog,
  Category,
  DocumentItem,
  Folder,
  ProcessingStep,
  ProcessingTask,
  Review,
  SemanticHit,
  Source,
  User,
} from "../types";

const KEY = "docai.mockdb.v1";
let db: MockDB | null = null;
const blobs = new Map<string, Blob>(); // versionId -> file thật người dùng tải lên (chỉ trong phiên)

function load(): MockDB {
  if (db) return db;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) db = JSON.parse(raw) as MockDB;
  } catch {}
  db ??= createSeed();
  return db;
}
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(db));
  } catch {}
}
export function resetMockDb() {
  db = createSeed();
  blobs.clear();
  save();
}

const now = () => new Date().toISOString();
const id = (p: string) => `${p}${++load().seq}`;
const wait = (ms = 150 + Math.random() * 250) => new Promise((r) => setTimeout(r, ms));
const clone = <T>(x: T): T => (x === undefined ? x : JSON.parse(JSON.stringify(x)));

function me(): MockDB["users"][number] {
  const token = session.accessToken;
  const uid = token?.startsWith("mock-") ? token.slice(5) : null;
  const u = load().users.find((x) => x.id === uid);
  if (!u) throw new ApiError(401, "Chưa đăng nhập");
  if (u.status === "LOCKED") throw new ApiError(403, "Tài khoản đã bị khóa");
  return u;
}
function publicUser(u: MockDB["users"][number]): User {
  const r: Partial<typeof u> = clone(u);
  delete r.password;
  return r as User;
}
function requireAdmin() {
  const u = me();
  if (u.role !== "ADMIN") throw new ApiError(403, "Chỉ quản trị viên mới có quyền này");
  return u;
}
function log(action: string, targetType: ActivityLog["targetType"], targetId?: string, targetName?: string) {
  const u = me();
  load().logs.unshift({ id: id("l"), userId: u.id, userName: u.fullName, action, targetType, targetId, targetName, createdAt: now() });
}
function notify(userId: string, title: string, content: string, type: "SYSTEM" | "PROCESSING" | "SHARE" | "REVIEW") {
  load().notifications.unshift({ id: id("n"), userId, title, content, type, read: false, createdAt: now() });
}

// ---------- Quyền truy cập ----------
function docRaw(docId: string) {
  const d = load().documents.find((x) => x.id === docId && !x.deleted);
  if (!d) throw new ApiError(404, "Không tìm thấy tài liệu");
  return d;
}
function canRead(d: MockDB["documents"][number], uid: string) {
  if (d.deleted) return false;
  if (d.ownerId === uid) return true;
  return load().shares.some((s) => s.documentId === d.id && s.sharedWithUserId === uid && (!s.expiresAt || s.expiresAt > now()));
}
function readableDoc(docId: string) {
  const d = docRaw(docId);
  const u = me();
  // Quản trị viên được mở trực tiếp để kiểm duyệt, nhưng KHÔNG được đưa vào kết quả tìm kiếm/RAG
  if (!canRead(d, u.id) && u.role !== "ADMIN") throw new ApiError(403, "Bạn không có quyền truy cập tài liệu này");
  return d;
}
function ownedDoc(docId: string) {
  const d = docRaw(docId);
  if (d.ownerId !== me().id) throw new ApiError(403, "Chỉ chủ sở hữu mới thực hiện được thao tác này");
  return d;
}
function pub(d: MockDB["documents"][number]): DocumentItem {
  const r: Partial<typeof d> = clone(d);
  delete r.deleted;
  delete r.categoryIds;
  return { ...(r as DocumentItem), categories: load().categories.filter((c) => d.categoryIds.includes(c.id)) };
}

// ---------- Mô phỏng pipeline xử lý AI ----------
type MockTask = MockDB["tasks"][number] & { text?: string };
const STEP_MS: [ProcessingStep, number][] = [
  ["QUEUED", 1500],
  ["EXTRACT", 2500],
  ["OCR", 2500],
  ["CLASSIFY", 1500],
  ["CHUNK", 1500],
  ["EMBED", 2500],
];
const TOTAL_MS = STEP_MS.reduce((a, [, ms]) => a + ms, 0);

function autoCategories(text: string): string[] {
  const t = norm(text);
  const rules: [string, string[]][] = [
    ["c1", ["hop dong", "dieu khoan", "ben a"]],
    ["c2", ["doanh thu", "tai chinh", "loi nhuan", "thanh toan"]],
    ["c3", ["hoa don", "gtgt"]],
    ["c4", ["nhan su", "tuyen dung", "nghi phep"]],
    ["c5", ["du an", "ke hoach", "bien ban"]],
    ["c6", ["huong dan"]],
  ];
  return rules.filter(([, kws]) => kws.some((k) => t.includes(k))).map(([c]) => c);
}

function tick() {
  const data = load();
  let changed = false;
  for (const t of data.tasks as MockTask[]) {
    if (t.status !== "PENDING" && t.status !== "RUNNING") continue;
    if (!t.startedAtMs) continue;
    const doc = data.documents.find((d) => d.id === t.documentId);
    if (!doc) continue;
    const elapsed = Date.now() - t.startedAtMs;
    let acc = 0;
    let step: ProcessingStep = "DONE";
    for (const [s, ms] of STEP_MS) {
      acc += ms;
      if (elapsed < acc) {
        step = s;
        break;
      }
    }
    if (t.willFail && elapsed > 4000) {
      Object.assign(t, { status: "FAILED", step: "OCR", progress: 30, errorMessage: "OCR thất bại: ảnh quá mờ hoặc tệp bị hỏng (lỗi mô phỏng).", updatedAt: now() });
      doc.processingStatus = "FAILED";
      notify(doc.ownerId, "Xử lý AI thất bại", `“${doc.title}” xử lý thất bại. Bạn có thể thử lại.`, "PROCESSING");
      changed = true;
      continue;
    }
    if (step === "DONE") {
      const text =
        t.text?.trim() ||
        `Nội dung mô phỏng của “${doc.title}”.\n\nĐây là văn bản được trích xuất tự động (giả lập) từ tệp ${doc.fileName}. Khi kết nối backend thật, phần này sẽ là nội dung do dịch vụ AI trả về.\n\nTài liệu được tải lên vào ${new Date(doc.createdAt).toLocaleString("vi-VN")} bởi ${doc.ownerName}.`;
      data.chunks = data.chunks.filter((c) => c.documentId !== doc.id);
      data.contents = data.contents.filter((c) => c.documentId !== doc.id);
      const cs = splitChunks(doc.id, t.versionId, text, () => id("ch"));
      data.chunks.push(...cs);
      data.contents.push({
        documentId: doc.id,
        versionId: t.versionId,
        text,
        pageCount: Math.max(1, Math.ceil(cs.length / 2)),
        usedOcr: doc.mimeType.startsWith("image/") || doc.format === "pdf",
        language: "vi",
        extractedAt: now(),
      });
      if (doc.categoryIds.length === 0) doc.categoryIds = autoCategories(text + " " + doc.title);
      Object.assign(t, { status: "COMPLETED", step: "DONE", progress: 100, updatedAt: now() });
      delete t.text;
      doc.processingStatus = "COMPLETED";
      notify(doc.ownerId, "Xử lý AI hoàn tất", `“${doc.title}” đã được trích xuất, phân loại và lập chỉ mục.`, "PROCESSING");
      // Quy tắc kiểm duyệt mô phỏng: tệp > 10MB hoặc tiêu đề chứa từ nhạy cảm
      const sensitive = /mật|nhạy cảm|confidential/i.test(doc.title);
      if ((doc.size > 10 * 1024 * 1024 || sensitive) && !data.reviews.some((r) => r.documentId === doc.id && r.status === "PENDING")) {
        const owner = data.users.find((u) => u.id === doc.ownerId)!;
        data.reviews.unshift({
          id: id("r"),
          documentId: doc.id,
          documentTitle: doc.title,
          submittedBy: owner.fullName,
          status: "PENDING",
          flags: [doc.size > 10 * 1024 * 1024 ? "Kích thước vượt 10MB" : "Tiêu đề chứa từ khóa nhạy cảm"],
          createdAt: now(),
        });
        doc.reviewStatus = "PENDING";
      }
    } else {
      const progress = Math.min(99, Math.round((elapsed / TOTAL_MS) * 100));
      if (t.step !== step || t.progress !== progress) {
        Object.assign(t, { status: step === "QUEUED" ? "PENDING" : "RUNNING", step, progress, updatedAt: now() });
        doc.processingStatus = "RUNNING";
      }
    }
    changed = true;
  }
  if (changed) save();
}

function startTask(docId: string, versionId: string, opts: { text?: string; willFail?: boolean } = {}): ProcessingTask {
  const data = load();
  const t: MockTask = {
    id: id("t"),
    documentId: docId,
    versionId,
    status: "PENDING",
    step: "QUEUED",
    progress: 0,
    createdAt: now(),
    updatedAt: now(),
    startedAtMs: Date.now(),
    willFail: opts.willFail,
    text: opts.text,
  };
  data.tasks.push(t);
  const d = data.documents.find((x) => x.id === docId);
  if (d) d.processingStatus = "PENDING";
  return taskPub(t);
}
function taskPub(t: MockTask): ProcessingTask {
  const r: Partial<MockTask> = clone(t);
  delete r.startedAtMs;
  delete r.willFail;
  delete r.text;
  return r as ProcessingTask;
}
function latestTask(docId: string) {
  const ts = load().tasks.filter((t) => t.documentId === docId);
  return ts[ts.length - 1] as MockTask | undefined;
}

async function readText(file: File): Promise<string | undefined> {
  const textLike = file.type.startsWith("text/") || /\.(txt|md|csv|json|xml|html?)$/i.test(file.name);
  if (!textLike) return undefined;
  try {
    return (await file.text()).slice(0, 200_000);
  } catch {
    return undefined;
  }
}

// ---------- Tìm kiếm ----------
export function norm(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "d").toLowerCase();
}
const STOP = new Set("la cua va co the trong cho nhung cac mot duoc nao gi khong toi ban voi ve theo tu den nay do thi se da bao lau nhieu hay hoac neu khi ra vao o tai sao nhu tren duoi".split(" "));
function tokens(s: string) {
  return norm(s)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !STOP.has(w));
}
function scoreText(qTokens: string[], qBigrams: Set<string>, text: string) {
  const t = tokens(text);
  const set = new Set(t);
  let score = 0;
  for (const q of new Set(qTokens)) if (set.has(q)) score += 1;
  for (let i = 0; i < t.length - 1; i++) if (qBigrams.has(t[i] + " " + t[i + 1])) score += 2;
  return score;
}
function bigrams(ts: string[]) {
  const s = new Set<string>();
  for (let i = 0; i < ts.length - 1; i++) s.add(ts[i] + " " + ts[i + 1]);
  return s;
}
function retrieve(query: string, docIds: string[] | undefined, opts: { folderId?: string | null; format?: string; topK?: number }): SemanticHit[] {
  const data = load();
  const uid = me().id;
  const qt = tokens(query);
  const qb = bigrams(qt);
  // Kiểm tra quyền TRƯỚC khi xét vector/đoạn văn bản
  const allowed = new Map(
    data.documents
      .filter((d) => canRead(d, uid) && d.processingStatus === "COMPLETED")
      .filter((d) => !docIds?.length || docIds.includes(d.id))
      .filter((d) => !opts.folderId || d.folderId === opts.folderId)
      .filter((d) => !opts.format || d.format === opts.format)
      .map((d) => [d.id, d]),
  );
  const maxPossible = new Set(qt).size + Math.max(0, qb.size) * 2 || 1;
  return data.chunks
    .filter((c) => allowed.has(c.documentId) && c.versionId === allowed.get(c.documentId)!.currentVersionId)
    .map((c) => ({ c, s: scoreText(qt, qb, c.text + " " + allowed.get(c.documentId)!.title) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, opts.topK ?? 8)
    .map(({ c, s }) => ({
      documentId: c.documentId,
      documentTitle: allowed.get(c.documentId)!.title,
      versionId: c.versionId,
      chunkId: c.id,
      page: c.page,
      snippet: c.text,
      score: Math.min(0.99, 0.35 + (s / maxPossible) * 0.64),
    }));
}
function bestSentence(query: string, text: string) {
  const qt = tokens(query);
  const qb = bigrams(qt);
  const sentences = text.split(/(?<=[.!?;:])\s+/).filter((s) => s.length > 10);
  let best = sentences[0] ?? text;
  let bs = -1;
  for (const s of sentences) {
    const sc = scoreText(qt, qb, s);
    if (sc > bs) {
      bs = sc;
      best = s;
    }
  }
  return best;
}

function folderTree(ownerId: string): Folder[] {
  const data = load();
  const mine = data.folders.filter((f) => f.ownerId === ownerId);
  const build = (parentId: string | null): Folder[] =>
    mine
      .filter((f) => f.parentId === parentId)
      .sort((a, b) => a.name.localeCompare(b.name, "vi"))
      .map((f) => ({
        ...clone(f),
        documentCount: data.documents.filter((d) => d.folderId === f.id && !d.deleted).length,
        children: build(f.id),
      }));
  return build(null);
}
function ownedFolder(folderId: string) {
  const f = load().folders.find((x) => x.id === folderId);
  if (!f) throw new ApiError(404, "Không tìm thấy thư mục");
  if (f.ownerId !== me().id) throw new ApiError(403, "Bạn không có quyền với thư mục này");
  return f;
}
function makeBlob(d: MockDB["documents"][number], versionId: string): FileBlob {
  const b = blobs.get(versionId);
  if (b) return { blob: b, fileName: d.fileName, mimeType: b.type || d.mimeType };
  const content = load().contents.find((c) => c.documentId === d.id);
  const text = `[Bản mô phỏng – tệp gốc không được lưu trong chế độ mock]\n\n${d.title}\n\n${content?.text ?? "(Chưa có nội dung trích xuất)"}`;
  return { blob: new Blob([text], { type: "text/plain;charset=utf-8" }), fileName: d.fileName.replace(/\.[^.]+$/, "") + ".txt", mimeType: "text/plain" };
}

async function run<T>(fn: () => T | Promise<T>, ms?: number): Promise<T> {
  await wait(ms);
  tick();
  const result = await fn();
  save();
  return clone(result);
}

// =====================================================================
export const mockApi: Api = {
  auth: {
    register: (input) =>
      run(() => {
        const data = load();
        if (data.users.some((u) => u.username === input.username || u.email === input.email)) throw new ApiError(409, "Tên đăng nhập hoặc email đã tồn tại");
        const u = { id: id("u"), username: input.username, email: input.email, fullName: input.fullName, role: "USER" as const, status: "ACTIVE" as const, createdAt: now(), password: input.password };
        data.users.push(u);
        return { accessToken: `mock-${u.id}`, refreshToken: `mock-refresh-${u.id}`, user: publicUser(u) };
      }),
    login: (username, password) =>
      run(() => {
        const u = load().users.find((x) => x.username === username || x.email === username);
        if (!u || u.password !== password) throw new ApiError(401, "Sai tên đăng nhập hoặc mật khẩu");
        if (u.status === "LOCKED") throw new ApiError(403, "Tài khoản đã bị khóa. Vui lòng liên hệ quản trị viên.");
        load().logs.unshift({ id: id("l"), userId: u.id, userName: u.fullName, action: "LOGIN", targetType: "AUTH", createdAt: now() });
        return { accessToken: `mock-${u.id}`, refreshToken: `mock-refresh-${u.id}`, user: publicUser(u) };
      }, 400),
    logout: () => run(() => undefined),
  },

  users: {
    me: () => run(() => publicUser(me()), 50),
    updateMe: (input) =>
      run(() => {
        const u = me();
        Object.assign(u, input);
        log("UPDATE_PROFILE", "USER", u.id, u.fullName);
        return publicUser(u);
      }),
    changePassword: (oldPassword, newPassword, confirmPassword) =>
      run(() => {
        const u = me();
        if (u.password !== oldPassword) throw new ApiError(400, "Mật khẩu hiện tại không đúng");
        if (confirmPassword !== undefined && newPassword !== confirmPassword) throw new ApiError(400, "Mật khẩu xác nhận không khớp");
        if (newPassword.length < 8) throw new ApiError(400, "Mật khẩu mới phải có ít nhất 8 ký tự");
        u.password = newPassword;
        log("CHANGE_PASSWORD", "USER", u.id, u.fullName);
      }),
    search: (q) =>
      run(() => {
        const u = me();
        const nq = norm(q ?? "");
        return load()
          .users.filter((x) => x.id !== u.id && (!nq || norm(`${x.fullName} ${x.username} ${x.email}`).includes(nq)))
          .map(publicUser);
      }),
  },

  folders: {
    list: () => run(() => folderTree(me().id), 80),
    get: (fid) => run(() => ownedFolder(fid)),
    create: (input) =>
      run(() => {
        const u = me();
        if (!input.name.trim()) throw new ApiError(400, "Tên thư mục không được để trống");
        const parentId = (input.parentFolderId !== undefined ? input.parentFolderId : input.parentId) ?? null;
        if (parentId) ownedFolder(parentId);
        const f: Folder = { id: id("f"), name: input.name.trim(), parentId, ownerId: u.id, createdAt: now(), updatedAt: now() };
        load().folders.push(f);
        log("CREATE_FOLDER", "FOLDER", f.id, f.name);
        return f;
      }),
    update: (fid, input) =>
      run(() => {
        const f = ownedFolder(fid);
        const wantsMoveToRoot =
          input.moveToRoot === true ||
          input.moveToRoot === "true" ||
          (input.parentId === null && input.moveToRoot !== false && input.moveToRoot !== "false") ||
          (input.parentFolderId === null && input.moveToRoot !== false && input.moveToRoot !== "false");

        const rawParent = wantsMoveToRoot ? null : (input.parentFolderId !== undefined ? input.parentFolderId : input.parentId);
        if (rawParent !== undefined || wantsMoveToRoot) {
          const newParent = wantsMoveToRoot ? null : (rawParent as string | null);
          // chống chuyển thư mục vào chính nó hoặc thư mục con
          let p = newParent;
          while (p) {
            if (p === fid) throw new ApiError(400, "Không thể chuyển thư mục vào chính nó hoặc thư mục con");
            p = load().folders.find((x) => x.id === p)?.parentId ?? null;
          }
          f.parentId = newParent;
        }
        if (input.name !== undefined && input.name.trim()) f.name = input.name.trim();
        f.updatedAt = now();
        log(input.name ? "RENAME_FOLDER" : "MOVE_FOLDER", "FOLDER", f.id, f.name);
        return f;
      }),
    remove: (fid) =>
      run(() => {
        const f = ownedFolder(fid);
        const data = load();
        const ids = new Set<string>([fid]);
        let grew = true;
        while (grew) {
          grew = false;
          for (const x of data.folders) {
            if (x.parentId && ids.has(x.parentId) && !ids.has(x.id)) {
              ids.add(x.id);
              grew = true;
            }
          }
        }
        data.documents.forEach((d) => {
          if (d.folderId && ids.has(d.folderId)) d.deleted = true;
        });
        data.folders = data.folders.filter((x) => !ids.has(x.id));
        log("DELETE_FOLDER", "FOLDER", f.id, f.name);
      }),
    documents: (fid) =>
      run(() => {
        ownedFolder(fid);
        return load()
          .documents.filter((d) => d.folderId === fid && !d.deleted)
          .map(pub);
      }),
  },

  documents: {
    list: (q) =>
      run(() => {
        const uid = me().id;
        const nq = q.q ? norm(q.q) : "";
        let items = load().documents.filter((d) => d.ownerId === uid && !d.deleted);
        if (q.folderId !== undefined) items = items.filter((d) => d.folderId === q.folderId);
        if (q.format) items = items.filter((d) => d.format === q.format);
        if (q.categoryId) items = items.filter((d) => d.categoryIds.includes(q.categoryId!));
        if (nq) items = items.filter((d) => norm(d.title + " " + d.fileName).includes(nq));
        const sort = q.sort ?? "updatedAt,desc";
        items = [...items].sort((a, b) =>
          sort === "title,asc" ? a.title.localeCompare(b.title, "vi") : sort === "size,desc" ? b.size - a.size : b.updatedAt.localeCompare(a.updatedAt),
        );
        const page = q.page ?? 0;
        const size = q.size ?? 100;
        return {
          content: items.slice(page * size, page * size + size).map(pub),
          page,
          size,
          totalElements: items.length,
          totalPages: Math.max(1, Math.ceil(items.length / size)),
        };
      }, 120),
    get: (docId) => run(() => pub(readableDoc(docId))),
    create: async (file, meta) => {
      const text = await readText(file);
      return run(() => {
        const u = me();
        if (file.size > 10 * 1024 * 1024) throw new ApiError(413, "Tệp vượt quá dung lượng tối đa 10MB");
        if (meta.folderId) ownedFolder(meta.folderId);
        const docId = id("d");
        const vid = `${docId}-v1`;
        const ext = (file.name.split(".").pop() ?? "").toLowerCase();
        const d: MockDB["documents"][number] = {
          id: docId,
          title: meta.title?.trim() || file.name.replace(/\.[^.]+$/, ""),
          description: meta.notes ?? meta.description ?? "",
          folderId: meta.folderId,
          ownerId: u.id,
          ownerName: u.fullName,
          fileName: file.name,
          format: ext,
          mimeType: file.type || "application/octet-stream",
          size: file.size,
          currentVersionId: vid,
          currentVersionNumber: 1,
          categories: [],
          categoryIds: [],
          processingStatus: "PENDING",
          reviewStatus: "NONE",
          createdAt: now(),
          updatedAt: now(),
        };
        const data = load();
        data.documents.push(d);
        data.versions.push({ id: vid, documentId: docId, versionNumber: 1, fileName: file.name, size: file.size, mimeType: d.mimeType, note: "Bản đầu tiên", uploadedBy: u.fullName, createdAt: now(), current: true });
        blobs.set(vid, file);
        // Tên tệp chứa "loi"/"fail" -> mô phỏng xử lý thất bại để test nút Thử lại
        const task = startTask(docId, vid, { text, willFail: /loi|fail|error/i.test(norm(file.name)) });
        log("UPLOAD", "DOCUMENT", docId, d.title);
        return { document: pub(d), task };
      }, 500);
    },
    update: (docId, input) =>
      run(() => {
        const d = ownedDoc(docId);
        const wantsMoveToRoot = input.moveToRoot === true || input.moveToRoot === "true" || input.folderId === null;
        if (!wantsMoveToRoot && input.folderId !== undefined && input.folderId) ownedFolder(input.folderId);
        if (input.title !== undefined) d.title = input.title.trim() || d.title;
        if (input.description !== undefined) d.description = input.description;
        if (wantsMoveToRoot) d.folderId = null;
        else if (input.folderId !== undefined) d.folderId = input.folderId;
        d.updatedAt = now();
        log(input.folderId !== undefined || wantsMoveToRoot ? "MOVE_DOCUMENT" : "UPDATE_DOCUMENT", "DOCUMENT", d.id, d.title);
        return pub(d);
      }),
    remove: (docId) =>
      run(() => {
        const d = ownedDoc(docId);
        d.deleted = true;
        d.deletedAt = now();
        d.updatedAt = now();
        log("DELETE_DOCUMENT", "DOCUMENT", d.id, d.title);
      }),
    trash: () =>
      run(() => {
        const uid = me().id;
        return load()
          .documents.filter((d) => d.ownerId === uid && d.deleted)
          .sort((a, b) => (b.deletedAt ?? b.updatedAt).localeCompare(a.deletedAt ?? a.updatedAt))
          .map(pub);
      }),
    restore: (docId) =>
      run(() => {
        const uid = me().id;
        const data = load();
        const d = data.documents.find((x) => x.id === docId && x.ownerId === uid && x.deleted);
        if (!d) throw new ApiError(404, "Không tìm thấy tài liệu trong thùng rác");
        if (d.folderId && !data.folders.some((f) => f.id === d.folderId)) d.folderId = null;
        d.deleted = false;
        d.deletedAt = null;
        d.updatedAt = now();
        log("RESTORE_DOCUMENT", "DOCUMENT", d.id, d.title);
        return pub(d);
      }),
    permanentDelete: (docId) =>
      run(() => {
        const uid = me().id;
        const data = load();
        const idx = data.documents.findIndex((x) => x.id === docId && x.ownerId === uid && x.deleted);
        if (idx === -1) throw new ApiError(404, "Không tìm thấy tài liệu trong thùng rác");
        const [d] = data.documents.splice(idx, 1);
        data.versions = data.versions.filter((v) => v.documentId !== docId);
        data.shares = data.shares.filter((s) => s.documentId !== docId);
        log("PERMANENT_DELETE_DOCUMENT", "DOCUMENT", d.id, d.title);
      }),
    emptyTrash: () =>
      run(() => {
        const uid = me().id;
        const data = load();
        const trashed = data.documents.filter((x) => x.ownerId === uid && x.deleted);
        const trashedIds = new Set(trashed.map((x) => x.id));
        data.documents = data.documents.filter((x) => !trashedIds.has(x.id));
        data.versions = data.versions.filter((v) => !trashedIds.has(v.documentId));
        data.shares = data.shares.filter((s) => !trashedIds.has(s.documentId));
        log("PERMANENT_DELETE_DOCUMENT", "DOCUMENT", undefined, `Dọn sạch ${trashed.length} tài liệu`);
        return trashed.length;
      }),
    download: async (docId, fallbackFileName) => {
      await wait();
      const d = readableDoc(docId);
      const uid = me().id;
      if (d.ownerId !== uid) {
        const s = load().shares.find((x) => x.documentId === docId && x.sharedWithUserId === uid);
        if (s?.permission !== "DOWNLOAD") throw new ApiError(403, "Bạn chỉ có quyền xem tài liệu này");
      }
      log("DOWNLOAD", "DOCUMENT", d.id, d.title);
      save();
      return makeBlob(d, d.currentVersionId);
    },
    preview: async (docId) => {
      await wait();
      tick();
      const d = readableDoc(docId);
      return makeBlob(d, d.currentVersionId);
    },
    versions: (docId) =>
      run(() => {
        readableDoc(docId);
        return load()
          .versions.filter((v) => v.documentId === docId)
          .sort((a, b) => b.versionNumber - a.versionNumber);
      }),
    version: (docId, vid) =>
      run(() => {
        readableDoc(docId);
        const v = load().versions.find((x) => x.id === vid && x.documentId === docId);
        if (!v) throw new ApiError(404, "Không tìm thấy phiên bản");
        return v;
      }),
    uploadVersion: async (docId, file, note) => {
      const text = await readText(file);
      return run(() => {
        const d = ownedDoc(docId);
        const u = me();
        const data = load();
        const n = d.currentVersionNumber + 1;
        const vid = `${docId}-v${n}-${data.seq + 1}`;
        data.versions.forEach((v) => v.documentId === docId && (v.current = false));
        data.versions.push({ id: vid, documentId: docId, versionNumber: n, fileName: file.name, size: file.size, mimeType: file.type || d.mimeType, note: note || `Cập nhật lần ${n - 1}`, uploadedBy: u.fullName, createdAt: now(), current: true });
        blobs.set(vid, file);
        Object.assign(d, { currentVersionId: vid, currentVersionNumber: n, size: file.size, fileName: file.name, updatedAt: now() });
        const task = startTask(docId, vid, { text, willFail: /loi|fail|error/i.test(norm(file.name)) });
        log("UPLOAD_VERSION", "DOCUMENT", d.id, `${d.title} (v${n})`);
        return { document: pub(d), task };
      }, 500);
    },
    downloadVersion: async (docId, vid, fallbackFileName) => {
      await wait();
      const d = readableDoc(docId);
      const v = load().versions.find((x) => x.id === vid);
      if (!v) throw new ApiError(404, "Không tìm thấy phiên bản");
      const fb = makeBlob(d, vid);
      return { ...fb, fileName: blobs.has(vid) ? v.fileName : `v${v.versionNumber}-${fb.fileName}` };
    },
    restoreVersion: (docId, vid) =>
      run(() => {
        const d = ownedDoc(docId);
        const data = load();
        const old = data.versions.find((x) => x.id === vid && x.documentId === docId);
        if (!old) throw new ApiError(404, "Không tìm thấy phiên bản");
        const n = d.currentVersionNumber + 1;
        const nid = `${docId}-v${n}-${data.seq + 1}`;
        data.versions.forEach((v) => v.documentId === docId && (v.current = false));
        data.versions.push({ ...old, id: nid, versionNumber: n, note: `Khôi phục từ phiên bản ${old.versionNumber}`, uploadedBy: me().fullName, createdAt: now(), current: true });
        const b = blobs.get(vid);
        if (b) blobs.set(nid, b);
        const oldText = data.contents.find((c) => c.documentId === docId)?.text;
        Object.assign(d, { currentVersionId: nid, currentVersionNumber: n, size: old.size, fileName: old.fileName, updatedAt: now() });
        startTask(docId, nid, { text: oldText });
        log("RESTORE_VERSION", "DOCUMENT", d.id, `${d.title} (v${old.versionNumber} → v${n})`);
        return pub(d);
      }),
    compareVersions: (docId, baseVersionId, targetVersionId) =>
      run(() => {
        const d = readableDoc(docId);
        const all = load().versions.filter((x) => x.documentId === docId);
        const base = all.find((x) => x.id === baseVersionId) ?? all[0];
        const target = all.find((x) => x.id === targetVersionId) ?? all[all.length - 1];
        return {
          documentId: docId,
          documentTitle: d.title,
          baseVersion: {
            versionId: base?.id ?? baseVersionId,
            versionNumber: base?.versionNumber ?? 1,
            fileName: base?.fileName ?? d.fileName,
            notes: base?.note,
            fileSize: base?.size,
            createdAt: base?.createdAt,
          },
          targetVersion: {
            versionId: target?.id ?? targetVersionId,
            versionNumber: target?.versionNumber ?? 2,
            fileName: target?.fileName ?? d.fileName,
            notes: target?.note,
            fileSize: target?.size,
            createdAt: target?.createdAt,
          },
          changelogSummary: `Bản giả lập so sánh từ v${base?.versionNumber ?? 1} sang v${target?.versionNumber ?? 2}.`,
          keyChanges: ["Cập nhật nội dung mô phỏng giữa hai phiên bản."],
          impactLevel: "MINOR",
          stats: { addedLines: 2, removedLines: 1, unchangedLines: 5, similarityPercent: 86 },
          diffLines: [
            { op: "equal", oldLine: 1, newLine: 1, text: "Nội dung mở đầu giữ nguyên." },
            { op: "remove", oldLine: 2, newLine: null, text: "Điều khoản cũ ở phiên bản trước." },
            { op: "add", oldLine: null, newLine: 2, text: "Điều khoản cập nhật ở phiên bản mới." },
          ],
        };
      }),
    setCategories: (docId, categoryIds) =>
      run(() => {
        const d = ownedDoc(docId);
        d.categoryIds = categoryIds.filter((c) => load().categories.some((x) => x.id === c));
        d.updatedAt = now();
        log("SET_CATEGORIES", "DOCUMENT", d.id, d.title);
        return load().categories.filter((c) => d.categoryIds.includes(c.id));
      }),
    reviews: (docId) =>
      run(() => {
        readableDoc(docId);
        return load().reviews.filter((r) => r.documentId === docId);
      }),
    checkDuplicate: (file) =>
      run(() => {
        const nameLower = file.name.toLowerCase();
        const match = load().documents.find(
          (d) => !d.deletedAt && (d.fileName.toLowerCase() === nameLower || d.title.toLowerCase() === nameLower),
        );
        if (!match) return { hasDuplicate: false, matchType: "NONE" as const, similarity: 0 };
        return {
          hasDuplicate: true,
          matchType: "SIMILAR_CONTENT" as const,
          similarity: 0.92,
          matchedDocumentId: match.id,
          matchedDocumentTitle: match.title,
          matchedOriginalFilename: match.fileName,
          matchedCurrentVersion: match.currentVersionNumber,
          matchedFolderId: match.folderId,
          matchedSnippet: "Tệp có tên/nội dung tương đồng cao với tài liệu sẵn có.",
          matchedUpdatedAt: match.updatedAt,
        };
      }, 200),
    starred: () =>
      run(() => {
        const uid = me().id;
        return load().documents.filter((d) => canRead(d, uid) && Boolean(d.starred));
      }),
    toggleStar: (docId) =>
      run(() => {
        const d = readableDoc(docId);
        d.starred = !d.starred;
        return { documentId: d.id, starred: Boolean(d.starred) };
      }),
    comments: (docId) =>
      run(() => {
        readableDoc(docId);
        const key = `docai.mock.comments.${docId}`;
        try {
          const raw = localStorage.getItem(key);
          return raw ? JSON.parse(raw) : [];
        } catch {
          return [];
        }
      }),
    addComment: (docId, input) =>
      run(() => {
        const d = readableDoc(docId);
        const u = me();
        const key = `docai.mock.comments.${docId}`;
        const list = (() => {
          try {
            const raw = localStorage.getItem(key);
            return raw ? JSON.parse(raw) : [];
          } catch {
            return [];
          }
        })();
        const item = {
          id: id("cmt"),
          documentId: d.id,
          userId: u.id,
          userName: u.fullName,
          userEmail: u.email,
          owner: d.ownerId === u.id,
          content: input.content.trim(),
          pageHint: input.pageHint ?? null,
          createdAt: now(),
        };
        list.unshift(item);
        try {
          localStorage.setItem(key, JSON.stringify(list));
        } catch {}
        return item;
      }),
    deleteComment: (docId, commentId) =>
      run(() => {
        readableDoc(docId);
        const key = `docai.mock.comments.${docId}`;
        try {
          const raw = localStorage.getItem(key);
          const list = raw ? JSON.parse(raw) : [];
          localStorage.setItem(key, JSON.stringify(list.filter((c: any) => c.id !== commentId)));
        } catch {}
      }),
  },

  categories: {
    list: () =>
      run(() => load().categories.map((c) => ({ ...c, documentCount: load().documents.filter((d) => !d.deleted && d.categoryIds.includes(c.id)).length })), 60),
    get: (cid) =>
      run(() => {
        const c = load().categories.find((x) => x.id === cid);
        if (!c) throw new ApiError(404, "Không tìm thấy danh mục");
        return c;
      }),
    create: (input) =>
      run(() => {
        requireAdmin();
        const c: Category = { id: id("c"), name: input.name.trim(), description: input.description, parentId: input.parentId };
        load().categories.push(c);
        log("CREATE_CATEGORY", "CATEGORY", c.id, c.name);
        return c;
      }),
    update: (cid, input) =>
      run(() => {
        requireAdmin();
        const c = load().categories.find((x) => x.id === cid);
        if (!c) throw new ApiError(404, "Không tìm thấy danh mục");
        if (input.parentId === cid) throw new ApiError(400, "Danh mục cha không hợp lệ");
        Object.assign(c, input);
        log("UPDATE_CATEGORY", "CATEGORY", c.id, c.name);
        return c;
      }),
    remove: (cid) =>
      run(() => {
        requireAdmin();
        const data = load();
        if (data.documents.some((d) => !d.deleted && d.categoryIds.includes(cid))) throw new ApiError(409, "Danh mục đang được tài liệu sử dụng, không thể xóa");
        if (data.categories.some((c) => c.parentId === cid)) throw new ApiError(409, "Danh mục còn danh mục con, không thể xóa");
        const c = data.categories.find((x) => x.id === cid);
        data.categories = data.categories.filter((x) => x.id !== cid);
        log("DELETE_CATEGORY", "CATEGORY", cid, c?.name);
      }),
  },

  processing: {
    start: (docId) =>
      run(() => {
        const d = ownedDoc(docId);
        const text = load().contents.find((c) => c.documentId === docId)?.text;
        const t = startTask(docId, d.currentVersionId, { text });
        log("REPROCESS", "DOCUMENT", d.id, d.title);
        return t;
      }),
    status: (docId) =>
      run(() => {
        readableDoc(docId);
        const t = latestTask(docId);
        return t ? taskPub(t) : null;
      }, 60),
    task: (taskId) =>
      run(() => {
        const t = load().tasks.find((x) => x.id === taskId);
        if (!t) throw new ApiError(404, "Không tìm thấy tác vụ");
        readableDoc(t.documentId);
        return taskPub(t);
      }, 60),
    retry: (taskId) =>
      run(() => {
        const t = load().tasks.find((x) => x.id === taskId) as MockTask | undefined;
        if (!t) throw new ApiError(404, "Không tìm thấy tác vụ");
        const d = ownedDoc(t.documentId);
        if (t.status !== "FAILED") throw new ApiError(400, "Chỉ thử lại được tác vụ thất bại");
        Object.assign(t, { status: "PENDING", step: "QUEUED", progress: 0, errorMessage: undefined, startedAtMs: Date.now(), willFail: false, updatedAt: now() });
        d.processingStatus = "PENDING";
        log("RETRY_PROCESSING", "DOCUMENT", d.id, d.title);
        return taskPub(t);
      }),
    content: (docId) =>
      run(() => {
        readableDoc(docId);
        return load().contents.find((c) => c.documentId === docId) ?? null;
      }),
    chunks: (docId) =>
      run(() => {
        readableDoc(docId);
        return load()
          .chunks.filter((c) => c.documentId === docId)
          .sort((a, b) => a.index - b.index);
      }),
    getSummary: (docId) =>
      run(() => {
        const d = readableDoc(docId);
        const c = load().contents.find((x) => x.documentId === docId);
        if (!c || !c.text) return null;
        const lines = c.text.split(/\n+/).map((x) => x.trim()).filter((x) => x.length > 20);
        return {
          documentId: d.id,
          versionId: d.currentVersionId,
          summary: lines.slice(0, 2).join(" ").slice(0, 320) || c.text.slice(0, 250),
          keyPoints: lines.slice(1, 4),
          suggestedQuestions: [
            `Nội dung chính của “${d.title}” là gì?`,
            `Những điểm quan trọng cần lưu ý trong “${d.title}”?`,
          ],
          generatedAt: c.extractedAt,
        };
      }),
      summarize: (docId) =>
      run(() => {
        const d = readableDoc(docId);
        const c = load().contents.find((x) => x.documentId === docId);
        if (!c || !c.text) throw new ApiError(409, "Tài liệu chưa có nội dung trích xuất");
        const lines = c.text.split(/\n+/).map((x) => x.trim()).filter((x) => x.length > 20);
        return {
          documentId: d.id,
          versionId: d.currentVersionId,
          summary: lines.slice(0, 2).join(" ").slice(0, 320) || c.text.slice(0, 250),
          keyPoints: lines.slice(1, 4),
          suggestedQuestions: [
            `Nội dung chính của “${d.title}” là gì?`,
            `Những điểm quan trọng cần lưu ý trong “${d.title}”?`,
            `Tóm tắt các quy định hoặc số liệu nổi bật trong “${d.title}”`,
          ],
          generatedAt: now(),
        };
      }),
    compare: (docAId, docBId, focus) =>
      run(() => {
        if (docAId === docBId) throw new ApiError(400, "Vui lòng chọn 2 tài liệu khác nhau");
        const docA = readableDoc(docAId);
        const docB = readableDoc(docBId);
        const contentA = load().contents.find((x) => x.documentId === docAId)?.text ?? "";
        const contentB = load().contents.find((x) => x.documentId === docBId)?.text ?? "";
        if (!contentA || !contentB) throw new ApiError(409, "Cả hai tài liệu cần được trích xuất nội dung trước khi so sánh");
        const linesA = contentA.split(/\n+/).map((x) => x.trim()).filter((x) => x.length > 12);
        const linesB = contentB.split(/\n+/).map((x) => x.trim()).filter((x) => x.length > 12);
        const setA = new Set(linesA);
        const setB = new Set(linesB);
        const sims = linesA.filter((x) => setB.has(x)).slice(0, 4);
        const onlyA = linesA.filter((x) => !setB.has(x)).slice(0, 3);
        const onlyB = linesB.filter((x) => !setA.has(x)).slice(0, 3);
        return {
          docAId: docA.id,
          docATitle: docA.title,
          docBId: docB.id,
          docBTitle: docB.title,
          overview: `So sánh song song giữa “${docA.title}” và “${docB.title}”${focus ? ` theo trọng tâm “${focus}”` : ""}. Hai tài liệu có ${sims.length} đoạn trùng khớp trực tiếp và khác nhau ở cấu trúc chi tiết.`,
          similarities: sims.length ? sims : [`Cùng thuộc kho tài liệu hệ thống và đều đã lập chỉ mục nội dung.`],
          keyDifferences: [
            ...onlyA.slice(0, 2).map((x) => `Điểm riêng ở ${docA.title}: ${x.slice(0, 110)}`),
            ...onlyB.slice(0, 2).map((x) => `Điểm riêng ở ${docB.title}: ${x.slice(0, 110)}`),
          ],
          criteriaTable: [
            {
              criterion: "Định dạng & Dung lượng",
              docAValue: `${docA.format.toUpperCase()} (${docA.size} bytes)`,
              docBValue: `${docB.format.toUpperCase()} (${docB.size} bytes)`,
              difference: docA.format === docB.format ? "Cùng định dạng tệp" : "Khác định dạng tệp",
              status: docA.format === docB.format ? "SAME" : "DIFF",
            },
            {
              criterion: "Độ dài nội dung",
              docAValue: `${contentA.length} ký tự`,
              docBValue: `${contentB.length} ký tự`,
              difference: contentA.length >= contentB.length ? `${docA.title} dài hơn` : `${docB.title} dài hơn`,
              status: contentA.length === contentB.length ? "SAME" : "DIFF",
            },
            ...(onlyA[0]
              ? [{ criterion: "Nội dung đặc trưng A", docAValue: onlyA[0].slice(0, 120), docBValue: "Không đề cập", difference: `Chỉ xuất hiện trong ${docA.title}`, status: "ONLY_A" as const }]
              : []),
            ...(onlyB[0]
              ? [{ criterion: "Nội dung đặc trưng B", docAValue: "Không đề cập", docBValue: onlyB[0].slice(0, 120), difference: `Chỉ xuất hiện trong ${docB.title}`, status: "ONLY_B" as const }]
              : []),
          ],
          recommendation: `Bạn có thể mở xem trước từng tài liệu hoặc hỏi AI để đi sâu vào từng điểm khác biệt.`,
        };
      }, 450),
    copilot: (docId, input) =>
      run(() => {
        const doc = readableDoc(docId);
        const excerpt = input.selectedText.trim();
        const preview = excerpt.slice(0, 180) + (excerpt.length > 180 ? "..." : "");
        if (input.action === "TRANSLATE") {
          const isVi = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(excerpt);
          return {
            documentId: doc.id,
            documentTitle: doc.title,
            action: "TRANSLATE",
            detectedLanguage: isVi ? "vi" : "en",
            targetLanguage: input.targetLang && input.targetLang !== "auto" ? input.targetLang : isVi ? "en" : "vi",
            answer: `**Bản dịch tham khảo (chế độ demo):**\n\n> ${preview}\n\n- Đây là bản mô phỏng khi chưa kết nối \`ai-service\` thật.`,
            suggestedFollowUps: [
              "Giải thích thuật ngữ chuyên ngành trong đoạn này?",
              "Tóm tắt ngắn gọn ý chính của đoạn vừa dịch?",
            ],
          };
        }
        if (input.action === "ASK") {
          return {
            documentId: doc.id,
            documentTitle: doc.title,
            action: "ASK",
            answer: `Dựa trên đoạn được chọn trong **${doc.title}**:\n\n- **Câu hỏi:** ${input.question}\n- **Phân tích:** Đoạn trích đề cập trực tiếp tới nội dung \`${preview.slice(0, 90)}\`. Hãy bật \`ai-service\` thật để nhận phân tích sâu từ Gemini.`,
            suggestedFollowUps: [
              "Có điểm nào cần lưu ý hoặc rủi ro ở đoạn này không?",
              "Liên hệ phần này với toàn bộ tài liệu?",
            ],
          };
        }
        return {
          documentId: doc.id,
          documentTitle: doc.title,
          action: "EXPLAIN",
          answer: `1. **Ý chính:** Đoạn này trong **${doc.title}** trình bày ngắn gọn về: *${preview.slice(0, 120)}*.\n2. **Giải thích dễ hiểu:** Nội dung nhấn mạnh phạm vi áp dụng và các thông số đi kèm để người đọc nắm nhanh mà không cần đọc lại ngữ cảnh dài.`,
          suggestedFollowUps: [
            "Dịch đoạn này sang tiếng Anh/Việt?",
            "Áp dụng thực tế của quy định này như thế nào?",
          ],
        };
      }, 350),
    knowledgeGraph: (input) =>
      run(() => {
        const dbNow = load();
        const docs = dbNow.documents
          .filter((d) => !d.deletedAt && d.processingStatus === "COMPLETED")
          .filter((d) => !input?.folderId || d.folderId === input.folderId)
          .filter((d) => !input?.categoryId || d.categories.some((c) => c.id === input.categoryId))
          .slice(0, input?.maxDocuments ?? 25);
        const docNodes = docs.map((d) => ({
          id: d.id,
          title: d.title,
          format: d.format,
          categories: d.categories.map((c) => c.name),
          summary: d.description || `Tài liệu ${d.format.toUpperCase()} trong kho tri thức.`,
        }));
        const palette = ["#4f46e5", "#0284c7", "#059669", "#d97706"];
        const catGroups = new Map<string, string[]>();
        docs.forEach((d) => {
          const cat = d.categories[0]?.name || "Tri thức chung";
          catGroups.set(cat, [...(catGroups.get(cat) ?? []), d.id]);
        });
        const clusters = Array.from(catGroups.entries()).map(([label, documentIds], i) => ({
          id: `c-${i}`,
          label,
          color: palette[i % palette.length],
          documentIds,
        }));
        const concepts = clusters.map((c, i) => ({
          id: `k-${i}`,
          label: c.label,
          type: "CONCEPT" as const,
          description: `Chủ đề liên kết ${c.documentIds.length} tài liệu trong kho.`,
          importance: Math.min(5, c.documentIds.length + 2),
          documentIds: c.documentIds,
        }));
        return {
          overview: `Bản đồ tri thức tổng hợp từ ${docs.length} tài liệu trong ${clusters.length} cụm chủ đề.`,
          documents: docNodes,
          clusters,
          concepts,
          relations: docs.slice(0, -1).map((d, i) => ({
            sourceDocId: d.id,
            targetDocId: docs[i + 1].id,
            label: "Cùng kho tri thức",
            strength: 2,
          })),
        };
      }, 350),
    mindMap: (docId) =>
      run(() => {
        const d = readableDoc(docId);
        const c = load().contents.find((x) => x.documentId === docId);
        const lines = (c?.text ?? "").split(/\n+/).map((x) => x.trim()).filter((x) => x.length > 12);
        return {
          documentId: d.id,
          documentTitle: d.title,
          root: {
            id: "root",
            label: d.title,
            summary: `Sơ đồ tư duy cấu trúc nội dung của “${d.title}”.`,
            children: (lines.length ? lines.slice(0, 4) : ["Tổng quan", "Nội dung chính", "Kết luận"]).map((ln, i) => ({
              id: `b-${i}`,
              label: ln.slice(0, 42),
              summary: ln,
              pageHint: i + 1,
              children: [],
            })),
          },
        };
      }, 350),
    crossSearch: (docId, input) =>
      run(() => {
        const q = input.selectedText.trim().toLowerCase();
        const dbNow = load();
        const matches = dbNow.contents
          .filter((c) => c.documentId !== docId && c.text.toLowerCase().includes(q.slice(0, 30)))
          .slice(0, input.topK ?? 6)
          .map((c) => {
            const d = dbNow.documents.find((x) => x.id === c.documentId);
            return {
              documentId: c.documentId,
              documentTitle: d?.title ?? "Tài liệu",
              versionId: c.versionId,
              page: 1,
              snippet: c.text.slice(0, 240),
              score: 0.85,
              reason: "Khớp trực tiếp nội dung với đoạn đã chọn.",
            };
          });
        return {
          sourceDocumentId: docId,
          summary: matches.length
            ? `Tìm thấy ${matches.length} tài liệu khác liên quan trực tiếp.`
            : "Không tìm thấy tài liệu khác đề cập trực tiếp tới nội dung này.",
          matches,
        };
      }, 300),
  },

  search: {
    documents: (q) =>
      run(() => {
        const uid = me().id;
        const data = load();
        const nq = norm(q.q ?? "").trim();
        const items = data.documents
          .filter((d) => canRead(d, uid))
          .filter((d) => !q.folderId || d.folderId === q.folderId)
          .filter((d) => !q.format || d.format === q.format)
          .filter((d) => !q.categoryId || d.categoryIds.includes(q.categoryId))
          .filter((d) => {
            if (!nq) return true;
            const cats = data.categories.filter((c) => d.categoryIds.includes(c.id)).map((c) => c.name);
            return norm([d.title, d.fileName, d.description ?? "", d.ownerName, ...cats].join(" ")).includes(nq);
          })
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
          .map(pub);
        return { content: items, page: 0, size: items.length, totalElements: items.length, totalPages: 1 };
      }, 250),
    semantic: (input) => run(() => retrieve(input.query, undefined, input), 700),
  },

  conversations: {
    create: (input) =>
      run(() => {
        const c = { id: id("cv"), userId: me().id, title: input.title || "Cuộc trò chuyện mới", documentIds: input.documentIds ?? [], createdAt: now(), updatedAt: now() };
        load().conversations.unshift(c);
        return c;
      }),
    list: () =>
      run(() =>
        load()
          .conversations.filter((c) => c.userId === me().id)
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
      ),
    get: (cid) =>
      run(() => {
        const c = load().conversations.find((x) => x.id === cid && x.userId === me().id);
        if (!c) throw new ApiError(404, "Không tìm thấy hội thoại");
        return c;
      }),
    rename: (cid, title) =>
      run(() => {
        const c = load().conversations.find((x) => x.id === cid && x.userId === me().id);
        if (!c) throw new ApiError(404, "Không tìm thấy hội thoại");
        c.title = title.trim() || c.title;
        c.updatedAt = now();
        return c;
      }),
    remove: (cid) =>
      run(() => {
        const data = load();
        data.conversations = data.conversations.filter((x) => !(x.id === cid && x.userId === me().id));
        data.messages = data.messages.filter((m) => m.conversationId !== cid);
      }),
    messages: (cid) =>
      run(() => {
        if (!load().conversations.some((x) => x.id === cid && x.userId === me().id)) throw new ApiError(404, "Không tìm thấy hội thoại");
        return load().messages.filter((m) => m.conversationId === cid);
      }),
    ask: (cid, input) =>
      run(() => {
        const data = load();
        const conv = data.conversations.find((x) => x.id === cid && x.userId === me().id);
        if (!conv) throw new ApiError(404, "Không tìm thấy hội thoại");
        const q = input.question.trim();
        if (!q) throw new ApiError(400, "Câu hỏi không được để trống");
        data.messages.push({ id: id("m"), conversationId: cid, role: "USER", content: q, sources: [], createdAt: now() });
        const scope = input.documentIds?.length ? input.documentIds : conv.documentIds;
        const hits = retrieve(q, scope, { topK: 3 });
        let answer: string;
        let sources: Source[] = [];
        if (!hits.length) {
          answer = scope.length
            ? "Mình không tìm thấy thông tin liên quan trong các tài liệu đã chọn. Bạn thử diễn đạt lại câu hỏi hoặc mở rộng phạm vi tài liệu nhé."
            : "Mình không tìm thấy thông tin liên quan trong các tài liệu bạn có quyền truy cập.";
        } else {
          const top = hits[0];
          const lines = [`Theo tài liệu **${top.documentTitle}** (trang ${top.page}): ${bestSentence(q, top.snippet)}`];
          const other = hits.find((h) => h.documentId !== top.documentId);
          if (other) lines.push(`\nNgoài ra, **${other.documentTitle}** có đề cập: ${bestSentence(q, other.snippet)}`);
          lines.push("\n_(Câu trả lời mô phỏng – được ghép từ đoạn văn bản truy xuất được.)_");
          answer = lines.join("\n");
          sources = hits.map((h) => ({ documentId: h.documentId, documentTitle: h.documentTitle, versionId: h.versionId, chunkId: h.chunkId, page: h.page, snippet: h.snippet, score: h.score }));
        }
        const mid = id("m");
        data.messages.push({ id: mid, conversationId: cid, role: "ASSISTANT", content: answer, sources, feedback: null, createdAt: now() });
        if (conv.title === "Cuộc trò chuyện mới") conv.title = q.length > 48 ? q.slice(0, 48) + "…" : q;
        conv.updatedAt = now();
        return { messageId: mid, answer, sources };
      }, 1200),
    askStream: async (cid, input, callbacks, signal) => {
      callbacks?.onStatus?.({ phase: "search", label: "Đang tìm kiếm thông tin trong tài liệu..." });
      await new Promise((r) => setTimeout(r, 250));
      if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
      callbacks?.onStatus?.({ phase: "read", label: "Đang đọc các đoạn trích liên quan..." });
      await new Promise((r) => setTimeout(r, 250));
      if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
      callbacks?.onStatus?.({ phase: "think", label: "Đang tổng hợp câu trả lời..." });

      const res = await mockApi.conversations.ask(cid, input);
      const words = res.answer.split(/(\s+)/);
      for (let i = 0; i < words.length; i += 3) {
        if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
        callbacks?.onDelta?.(words.slice(i, i + 3).join(""));
        await new Promise((r) => setTimeout(r, 25));
      }
      return res;
    },
    feedback: (mid, value, comment) =>
      run(() => {
        const m = load().messages.find((x) => x.id === mid);
        if (!m) throw new ApiError(404, "Không tìm thấy tin nhắn");
        m.feedback = value;
        load().feedback.push({ messageId: mid, value, comment });
      }, 100),
  },

  shares: {
    create: (docId, input) =>
      run(() => {
        const d = ownedDoc(docId);
        const u = me();
        const data = load();
        let target: MockDB["users"][number] | undefined;
        if (!input.publicLink) {
          target = data.users.find((x) => x.email.toLowerCase() === input.email?.trim().toLowerCase());
          if (!target) throw new ApiError(404, "Không tìm thấy người dùng có email này");
          if (target.id === u.id) throw new ApiError(400, "Không thể chia sẻ cho chính mình");
          if (data.shares.some((s) => s.documentId === docId && s.sharedWithUserId === target!.id)) throw new ApiError(409, "Tài liệu đã được chia sẻ cho người này");
        }
        const s = {
          id: id("s"),
          documentId: docId,
          sharedWithUserId: target?.id,
          sharedWithEmail: target?.email,
          sharedWithName: target?.fullName,
          permission: input.permission,
          publicLink: input.publicLink,
          shareToken: input.publicLink ? Math.random().toString(36).slice(2, 12) + Math.random().toString(36).slice(2, 8) : undefined,
          expiresAt: input.expiresAt ?? null,
          createdAt: now(),
          createdBy: u.fullName,
        };
        data.shares.push(s);
        if (target) notify(target.id, "Tài liệu được chia sẻ", `${u.fullName} đã chia sẻ “${d.title}” với bạn.`, "SHARE");
        log("SHARE", "SHARE", d.id, d.title);
        return s;
      }),
    list: (docId) =>
      run(() => {
        ownedDoc(docId);
        return load().shares.filter((s) => s.documentId === docId);
      }),
    revoke: (sid) =>
      run(() => {
        const data = load();
        const s = data.shares.find((x) => x.id === sid);
        if (!s) throw new ApiError(404, "Không tìm thấy lượt chia sẻ");
        const d = ownedDoc(s.documentId);
        data.shares = data.shares.filter((x) => x.id !== sid);
        log("REVOKE_SHARE", "SHARE", d.id, d.title);
      }),
    sharedWithMe: () =>
      run(() => {
        const uid = me().id;
        const data = load();
        return data.shares
          .filter((s) => s.sharedWithUserId === uid && (!s.expiresAt || s.expiresAt > now()))
          .map((s) => {
            const d = data.documents.find((x) => x.id === s.documentId && !x.deleted);
            return d ? { ...pub(d), share: s, sharedByName: s.createdBy } : null;
          })
          .filter((x): x is NonNullable<typeof x> => x !== null);
      }),
    byToken: (token) =>
      run(() => {
        const data = load();
        const s = data.shares.find((x) => x.publicLink && x.shareToken === token);
        if (!s) throw new ApiError(404, "Liên kết chia sẻ không tồn tại hoặc đã bị thu hồi");
        if (s.expiresAt && s.expiresAt < now()) throw new ApiError(410, "Liên kết chia sẻ đã hết hạn");
        const d = data.documents.find((x) => x.id === s.documentId && !x.deleted);
        if (!d) throw new ApiError(404, "Tài liệu không còn tồn tại");
        return { document: pub(d), share: s, content: data.contents.find((c) => c.documentId === d.id)?.text };
      }),
  },

  notifications: {
    list: () => run(() => load().notifications.filter((n) => n.userId === me().id), 80),
    markRead: (nid) =>
      run(() => {
        const n = load().notifications.find((x) => x.id === nid && x.userId === me().id);
        if (n) n.read = true;
      }, 50),
    markAllRead: () =>
      run(() => {
        const uid = me().id;
        load().notifications.forEach((n) => n.userId === uid && (n.read = true));
      }, 50),
  },

  activity: {
    mine: () => run(() => load().logs.filter((l) => l.userId === me().id)),
  },

  admin: {
    users: (q) =>
      run(() => {
        requireAdmin();
        const nq = norm(q ?? "");
        return load()
          .users.filter((u) => !nq || norm(`${u.fullName} ${u.username} ${u.email}`).includes(nq))
          .map(publicUser);
      }),
    setUserStatus: (uid, status) =>
      run(() => {
        const admin = requireAdmin();
        if (uid === admin.id) throw new ApiError(400, "Không thể tự khóa tài khoản của mình");
        const u = load().users.find((x) => x.id === uid);
        if (!u) throw new ApiError(404, "Không tìm thấy người dùng");
        u.status = status;
        log(status === "LOCKED" ? "LOCK_USER" : "UNLOCK_USER", "USER", u.id, u.fullName);
        return publicUser(u);
      }),
    setUserRole: (uid, role) =>
      run(() => {
        const admin = requireAdmin();
        if (uid === admin.id) throw new ApiError(400, "Không thể tự đổi vai trò của mình");
        const u = load().users.find((x) => x.id === uid);
        if (!u) throw new ApiError(404, "Không tìm thấy người dùng");
        u.role = role;
        log("CHANGE_ROLE", "USER", u.id, `${u.fullName} → ${role}`);
        return publicUser(u);
      }),
    reviews: (status) =>
      run(() => {
        requireAdmin();
        return load().reviews.filter((r) => !status || r.status === status);
      }),
    review: (rid) =>
      run(() => {
        requireAdmin();
        const r = load().reviews.find((x) => x.id === rid);
        if (!r) throw new ApiError(404, "Không tìm thấy yêu cầu kiểm duyệt");
        return r;
      }),
    approve: (rid) => run(() => decide(rid, "APPROVED")),
    reject: (rid, reason) =>
      run(() => {
        if (!reason.trim()) throw new ApiError(400, "Vui lòng nhập lý do từ chối");
        return decide(rid, "REJECTED", reason);
      }),
    createNotification: (input) =>
      run(() => {
        requireAdmin();
        const targets = input.userIds?.length ? input.userIds : load().users.map((u) => u.id);
        targets.forEach((uid) => notify(uid, input.title, input.content, "SYSTEM"));
        log("BROADCAST", "USER", undefined, input.title);
      }),
    activityLogs: (f) =>
      run(() => {
        requireAdmin();
        const nq = norm(f?.q ?? "");
        return load().logs.filter(
          (l) => (!f?.action || l.action === f.action) && (!nq || norm(`${l.userName} ${l.action} ${l.targetName ?? ""}`).includes(nq)),
        );
      }),
    dashboardStats: () =>
      run(() => {
        requireAdmin();
        const data = load();
        const activeDocs = data.documents.filter((d) => !d.deleted);
        const trashedDocs = data.documents.filter((d) => d.deleted);
        const formatMap = new Map<string, number>();
        const catMap = new Map<string, number>();
        for (const d of activeDocs) {
          const fmt = (d.format || "OTHER").toUpperCase();
          formatMap.set(fmt, (formatMap.get(fmt) ?? 0) + 1);
          for (const cid of d.categoryIds) {
            const cname = data.categories.find((c) => c.id === cid)?.name ?? "Khác";
            catMap.set(cname, (catMap.get(cname) ?? 0) + 1);
          }
        }
        const taskMap = new Map<string, number>();
        for (const t of data.tasks) {
          taskMap.set(t.status, (taskMap.get(t.status) ?? 0) + 1);
        }
        const today = new Date();
        const dailyTrend = Array.from({ length: 7 }, (_, i) => {
          const dt = new Date(today.getTime() - (6 - i) * 86400_000);
          const day = dt.toISOString().slice(0, 10);
          return {
            date: day,
            uploads: data.documents.filter((d) => d.createdAt.slice(0, 10) === day).length,
            questions: data.messages.filter((m) => m.role === "USER" && m.createdAt.slice(0, 10) === day).length,
          };
        });
        return {
          totalUsers: data.users.length,
          activeUsers: data.users.filter((u) => u.status === "ACTIVE").length,
          lockedUsers: data.users.filter((u) => u.status === "LOCKED").length,
          totalDocuments: activeDocs.length,
          activeDocuments: activeDocs.filter((d) => d.processingStatus === "COMPLETED" && d.reviewStatus !== "PENDING" && d.reviewStatus !== "REJECTED").length,
          pendingReviewDocuments: activeDocs.filter((d) => d.reviewStatus === "PENDING").length,
          rejectedDocuments: activeDocs.filter((d) => d.reviewStatus === "REJECTED").length,
          processingDocuments: activeDocs.filter((d) => d.processingStatus === "PENDING" || d.processingStatus === "RUNNING").length,
          failedDocuments: activeDocs.filter((d) => d.processingStatus === "FAILED").length,
          trashedDocuments: trashedDocs.length,
          totalStorageBytes: activeDocs.reduce((s, d) => s + (d.size || 0), 0),
          totalConversations: data.conversations.length,
          totalUserQuestions: data.messages.filter((m) => m.role === "USER").length,
          totalAiAnswers: data.messages.filter((m) => m.role === "ASSISTANT").length,
          activeShares: data.shares.filter((s) => !s.expiresAt || s.expiresAt > now()).length,
          totalFeedbacks: data.feedback.length,
          likeCount: data.feedback.filter((f) => f.value === "LIKE").length,
          dislikeCount: data.feedback.filter((f) => f.value === "DISLIKE").length,
          documentsByFormat: Array.from(formatMap, ([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count),
          documentsByCategory: Array.from(catMap, ([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count),
          processingByStatus: Array.from(taskMap, ([label, count]) => ({ label, count })),
          dailyTrend,
        };
      }),
    feedbacks: (rating) =>
      run(() => {
        requireAdmin();
        const data = load();
        return data.feedback
          .filter((f) => !rating || f.value === rating)
          .map((f, idx) => {
            const msg = data.messages.find((m) => m.id === f.messageId);
            const conv = msg ? data.conversations.find((c) => c.id === msg.conversationId) : undefined;
            const u = conv ? data.users.find((x) => x.id === conv.userId) : undefined;
            const convMsgs = conv ? data.messages.filter((m) => m.conversationId === conv.id) : [];
            const msgIdx = convMsgs.findIndex((m) => m.id === f.messageId);
            const prevQ = msgIdx > 0 ? convMsgs.slice(0, msgIdx).reverse().find((m) => m.role === "USER") : undefined;
            return {
              id: `fb-${idx + 1}`,
              rating: f.value === "DISLIKE" ? ("DISLIKE" as const) : ("LIKE" as const),
              isAccurate: f.value === "LIKE",
              comment: f.comment ?? null,
              createdAt: msg?.createdAt ?? now(),
              userId: u?.id,
              userName: u?.fullName ?? null,
              userEmail: u?.email ?? null,
              messageId: f.messageId,
              conversationId: conv?.id ?? "",
              questionContent: prevQ?.content ?? null,
              answerContent: msg?.content ?? "",
              documentTitles: Array.from(new Set((msg?.sources ?? []).map((s) => s.documentTitle).filter(Boolean) as string[])),
            };
          });
      }),
  },
};

function decide(rid: string, status: "APPROVED" | "REJECTED", reason?: string): Review {
  const admin = requireAdmin();
  const data = load();
  const r = data.reviews.find((x) => x.id === rid);
  if (!r) throw new ApiError(404, "Không tìm thấy yêu cầu kiểm duyệt");
  if (r.status !== "PENDING") throw new ApiError(400, "Yêu cầu này đã được xử lý");
  Object.assign(r, { status, reason, reviewerName: admin.fullName, reviewedAt: now() });
  const d = data.documents.find((x) => x.id === r.documentId);
  if (d) {
    d.reviewStatus = status;
    notify(
      d.ownerId,
      status === "APPROVED" ? "Tài liệu đã được phê duyệt" : "Tài liệu bị từ chối",
      status === "APPROVED" ? `“${d.title}” đã được phê duyệt.` : `“${d.title}” bị từ chối. Lý do: ${reason}`,
      "REVIEW",
    );
  }
  log(status === "APPROVED" ? "APPROVE_REVIEW" : "REJECT_REVIEW", "DOCUMENT", r.documentId, r.documentTitle);
  return r;
}
