// Dữ liệu mẫu cho chế độ mock. Chỉ dùng để test giao diện.
import type {
  ActivityLog,
  Category,
  Chunk,
  Conversation,
  DocumentContent,
  DocumentItem,
  DocumentVersion,
  Folder,
  Message,
  Notification,
  ProcessingTask,
  Review,
  Share,
  User,
} from "../types";

export interface MockDB {
  users: (User & { password: string })[];
  folders: Folder[];
  categories: Category[];
  documents: (DocumentItem & { deleted?: boolean; categoryIds: string[] })[];
  versions: DocumentVersion[];
  tasks: (ProcessingTask & { startedAtMs: number; willFail?: boolean })[];
  contents: DocumentContent[];
  chunks: Chunk[];
  shares: Share[];
  reviews: Review[];
  conversations: (Conversation & { userId: string })[];
  messages: Message[];
  feedback: { messageId: string; value: string; comment?: string }[];
  notifications: (Notification & { userId: string })[];
  logs: ActivityLog[];
  seq: number;
}

const ago = (days: number, hours = 0) => new Date(Date.now() - (days * 24 + hours) * 3600_000).toISOString();

const TEXTS: Record<string, string> = {
  d1: `HỢP ĐỒNG CUNG CẤP DỊCH VỤ CÔNG NGHỆ THÔNG TIN số 125/2025/HĐDV giữa Công ty TNHH Giải pháp Số An Phát (Bên A) và Công ty Cổ phần Phần mềm Minh Long (Bên B).

Điều 1. Phạm vi dịch vụ: Bên B cung cấp dịch vụ vận hành, bảo trì hệ thống quản lý tài liệu nội bộ, hỗ trợ kỹ thuật 24/7 và sao lưu dữ liệu hằng ngày cho Bên A.

Điều 2. Giá trị hợp đồng: Tổng giá trị hợp đồng là 480.000.000 VNĐ (đã bao gồm VAT), chia thành 4 đợt thanh toán theo quý.

Điều 3. Thời hạn thanh toán: Bên A thanh toán cho Bên B trong vòng 30 ngày kể từ ngày nhận được hóa đơn hợp lệ và biên bản nghiệm thu. Nếu chậm thanh toán, Bên A chịu lãi chậm trả 0,05% mỗi ngày trên số tiền chậm trả.

Điều 4. Thời hạn hợp đồng: Hợp đồng có hiệu lực 12 tháng kể từ ngày 01/01/2025 và tự động gia hạn thêm 12 tháng nếu không bên nào thông báo chấm dứt trước 60 ngày.

Điều 5. Bảo mật: Hai bên cam kết bảo mật toàn bộ thông tin, dữ liệu trao đổi trong quá trình thực hiện hợp đồng trong thời hạn 05 năm kể từ khi hợp đồng chấm dứt.

Điều 6. Chấm dứt hợp đồng: Mỗi bên có quyền đơn phương chấm dứt hợp đồng nếu bên kia vi phạm nghĩa vụ và không khắc phục trong vòng 15 ngày kể từ ngày nhận thông báo bằng văn bản.`,
  d2: `BÁO CÁO TÀI CHÍNH QUÝ III NĂM 2025.

Doanh thu thuần quý III đạt 12,4 tỷ đồng, tăng 18% so với cùng kỳ năm trước, chủ yếu nhờ mảng dịch vụ đám mây và hợp đồng bảo trì phần mềm.

Lợi nhuận gộp đạt 4,1 tỷ đồng, biên lợi nhuận gộp 33%. Chi phí bán hàng tăng 9% do mở rộng đội ngũ kinh doanh khu vực miền Nam.

Lợi nhuận sau thuế đạt 2,3 tỷ đồng. Dòng tiền từ hoạt động kinh doanh dương 3,0 tỷ đồng. Tổng tài sản cuối kỳ là 58 tỷ đồng.

Rủi ro chính: tỷ giá USD biến động ảnh hưởng tới chi phí bản quyền phần mềm nhập khẩu; công nợ phải thu quá hạn trên 90 ngày chiếm 6% tổng công nợ.

Kế hoạch quý IV: tập trung thu hồi công nợ, tối ưu chi phí hạ tầng và ra mắt gói sản phẩm tìm kiếm tài liệu bằng AI.`,
  d3: `QUY CHẾ LÀM VIỆC VÀ CHÍNH SÁCH NHÂN SỰ NĂM 2025.

Thời gian làm việc: từ thứ Hai đến thứ Sáu, sáng 8h00 - 12h00, chiều 13h30 - 17h30. Nhân viên được phép làm việc từ xa tối đa 2 ngày mỗi tuần khi được quản lý trực tiếp phê duyệt.

Nghỉ phép năm: nhân viên chính thức được hưởng 12 ngày phép năm, cộng thêm 1 ngày cho mỗi 5 năm thâm niên. Phép năm chưa sử dụng được chuyển sang quý I năm sau.

Chế độ thưởng: thưởng tháng 13 tương đương một tháng lương cơ bản; thưởng hiệu suất theo kết quả đánh giá KPI hai lần mỗi năm.

Đào tạo: công ty hỗ trợ 100% học phí các khóa học chuyên môn đã được phê duyệt, tối đa 15 triệu đồng mỗi người mỗi năm.

Bảo mật thông tin: nhân viên không được sao chép tài liệu nội bộ ra thiết bị cá nhân khi chưa được phép. Vi phạm sẽ bị xử lý kỷ luật theo nội quy lao động.`,
  d4: `ĐỀ XUẤT DỰ ÁN: HỆ THỐNG QUẢN LÝ VÀ KHAI THÁC TÀI LIỆU THÔNG MINH.

Mục tiêu: xây dựng nền tảng lưu trữ tập trung, cho phép tìm kiếm ngữ nghĩa và hỏi đáp trên tài liệu nội bộ bằng kỹ thuật RAG (Retrieval-Augmented Generation).

Kiến trúc: frontend Next.js, backend Spring Boot, dịch vụ AI Python xử lý OCR, phân loại, chia đoạn và tạo embedding. Vector được lưu trong Vector Database; metadata lưu trong PostgreSQL.

Luồng xử lý: người dùng tải tệp lên, backend tạo bản ghi tài liệu, phiên bản và tác vụ xử lý, trả về 202 Accepted. Dịch vụ AI xử lý bất đồng bộ và cập nhật trạng thái tác vụ.

Bảo mật: tìm kiếm ngữ nghĩa và hỏi đáp phải kiểm tra quyền truy cập trước khi trả về đoạn văn bản, tránh rò rỉ nội dung tài liệu riêng tư.

Tiến độ: giai đoạn 1 (2 tháng) hoàn thiện quản lý tài liệu và phiên bản; giai đoạn 2 (2 tháng) tích hợp AI; giai đoạn 3 (1 tháng) kiểm thử và triển khai. Ngân sách dự kiến 650 triệu đồng.`,
  d5: `BIÊN BẢN HỌP TRIỂN KHAI DỰ ÁN NGÀY 15/10/2025.

Thành phần: anh Nguyễn Văn An (trưởng dự án), chị Trần Thị Bình (BA), anh Lê Hoàng Cường (kỹ sư AI), chị Phạm Thu Dung (QA).

Nội dung: thống nhất dùng mô hình embedding đa ngôn ngữ hỗ trợ tiếng Việt; kích thước đoạn văn bản 500 token, chồng lấn 50 token.

Quyết định: chia sẻ tài liệu sẽ luôn trỏ tới phiên bản hiện hành. Tài liệu có dung lượng trên 50MB hoặc chứa từ khóa nhạy cảm phải qua kiểm duyệt thủ công.

Công việc tiếp theo: anh Cường hoàn thiện pipeline OCR trước ngày 30/10; chị Dung viết kịch bản kiểm thử tìm kiếm ngữ nghĩa; họp tiếp theo vào ngày 01/11/2025.`,
  d6: `HÓA ĐƠN GIÁ TRỊ GIA TĂNG (bản scan). Ký hiệu: AP/25E. Số: 0001842. Ngày 05 tháng 09 năm 2025.

Đơn vị bán hàng: Công ty Cổ phần Phần mềm Minh Long. Mã số thuế: 0101234567.

Nội dung: Phí dịch vụ vận hành hệ thống quý III/2025. Thành tiền: 109.090.909 VNĐ. Thuế suất GTGT 10%: 10.909.091 VNĐ. Tổng cộng thanh toán: 120.000.000 VNĐ.

Hình thức thanh toán: chuyển khoản. Hạn thanh toán: 30 ngày kể từ ngày xuất hóa đơn.`,
  d7: `KẾ HOẠCH TUYỂN DỤNG QUÝ IV/2025.

Vị trí cần tuyển: 02 kỹ sư backend Java Spring Boot, 01 kỹ sư AI/NLP, 01 chuyên viên kiểm thử. Ngân sách tuyển dụng 120 triệu đồng.

Quy trình: sàng lọc hồ sơ, phỏng vấn kỹ thuật, phỏng vấn văn hóa, gửi thư mời nhận việc trong vòng 5 ngày làm việc.

Thời gian thử việc: 2 tháng với 85% lương chính thức.`,
  d8: `HƯỚNG DẪN SỬ DỤNG HỆ THỐNG DOCAI.

Tải tài liệu: nhấn nút Mới, chọn Tải tệp lên hoặc kéo thả tệp vào vùng Drive. Hệ thống hỗ trợ PDF, DOCX, XLSX, PPTX, TXT và ảnh scan (PNG, JPG).

Xử lý AI: sau khi tải lên, tài liệu được trích xuất văn bản, OCR nếu là ảnh, phân loại tự động và chia đoạn. Trạng thái xử lý hiển thị trên biểu tượng tài liệu.

Hỏi đáp: vào mục Hỏi đáp AI, đặt câu hỏi bằng tiếng Việt; có thể giới hạn phạm vi bằng cách chọn tài liệu cụ thể. Câu trả lời luôn kèm nguồn tham khảo.

Chia sẻ: chia sẻ cho người dùng khác theo email hoặc tạo liên kết công khai có thời hạn.`,
};

export function splitChunks(docId: string, versionId: string, text: string, startId: () => string): Chunk[] {
  const paras = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  return paras.map((p, i) => ({
    id: startId(),
    documentId: docId,
    versionId,
    index: i,
    page: Math.floor(i / 2) + 1,
    text: p,
    tokenCount: Math.round(p.split(/\s+/).length * 1.3),
  }));
}

export function createSeed(): MockDB {
  let seq = 1000;
  const nextId = (p: string) => `${p}${++seq}`;

  const users: MockDB["users"] = [
    { id: "u1", username: "nguyenvana", email: "an.nguyen@docai.vn", fullName: "Nguyễn Văn An", role: "USER", status: "ACTIVE", createdAt: ago(120), password: "123456" },
    { id: "u2", username: "tranthib", email: "binh.tran@docai.vn", fullName: "Trần Thị Bình", role: "USER", status: "ACTIVE", createdAt: ago(90), password: "123456" },
    { id: "u3", username: "admin", email: "admin@docai.vn", fullName: "Quản trị viên", role: "ADMIN", status: "ACTIVE", createdAt: ago(200), password: "123456" },
    { id: "u4", username: "lehoangc", email: "cuong.le@docai.vn", fullName: "Lê Hoàng Cường", role: "USER", status: "LOCKED", createdAt: ago(40), password: "123456" },
  ];

  const f = (id: string, name: string, parentId: string | null, ownerId = "u1", d = 30): Folder => ({ id, name, parentId, ownerId, createdAt: ago(d), updatedAt: ago(d / 2) });
  const folders: Folder[] = [
    f("f1", "Hợp đồng", null),
    f("f2", "Năm 2025", "f1"),
    f("f3", "Báo cáo tài chính", null),
    f("f4", "Nhân sự", null),
    f("f5", "Dự án AI", null),
    f("f6", "Biên bản họp", "f5"),
    f("f7", "Tài liệu nhóm BA", null, "u2"),
    f("f8", "Hướng dẫn hệ thống", null, "u3"),
  ];

  const categories: Category[] = [
    { id: "c1", name: "Hợp đồng", description: "Hợp đồng, phụ lục, thỏa thuận", parentId: null },
    { id: "c2", name: "Tài chính", description: "Báo cáo, hóa đơn, chứng từ", parentId: null },
    { id: "c3", name: "Hóa đơn", description: "Hóa đơn GTGT", parentId: "c2" },
    { id: "c4", name: "Nhân sự", description: "Quy chế, tuyển dụng, đào tạo", parentId: null },
    { id: "c5", name: "Dự án", description: "Đề xuất, kế hoạch, biên bản", parentId: null },
    { id: "c6", name: "Hướng dẫn", description: "Tài liệu hướng dẫn sử dụng", parentId: null },
  ];
  const catById = (ids: string[]) => categories.filter((c) => ids.includes(c.id));

  type Def = [id: string, title: string, fileName: string, mime: string, size: number, folderId: string | null, ownerId: string, cats: string[], daysAgo: number, versions: number];
  const defs: Def[] = [
    ["d1", "Hợp đồng dịch vụ CNTT - Minh Long", "hop-dong-dich-vu-cntt.pdf", "application/pdf", 842_113, "f2", "u1", ["c1"], 3, 3],
    ["d2", "Báo cáo tài chính Q3-2025", "bao-cao-tai-chinh-q3.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", 312_420, "f3", "u1", ["c2"], 1, 2],
    ["d3", "Quy chế nhân sự 2025", "quy-che-nhan-su-2025.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", 225_870, "f4", "u1", ["c4"], 12, 1],
    ["d4", "Đề xuất dự án DocAI", "de-xuat-du-an-docai.pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation", 4_512_000, "f5", "u1", ["c5"], 6, 2],
    ["d5", "Biên bản họp 15-10-2025", "bien-ban-hop-15-10.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", 58_200, "f6", "u1", ["c5"], 20, 1],
    ["d6", "Hóa đơn GTGT 0001842 (scan)", "hoa-don-0001842.png", "image/png", 1_203_554, "f3", "u1", ["c2", "c3"], 9, 1],
    ["d7", "Kế hoạch tuyển dụng Q4", "ke-hoach-tuyen-dung-q4.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", 98_430, "f7", "u2", ["c4"], 4, 1],
    ["d8", "Hướng dẫn sử dụng DocAI", "huong-dan-su-dung.pdf", "application/pdf", 1_920_000, "f8", "u3", ["c6"], 30, 1],
    ["d9", "Ghi chú cuộc họp nhanh", "ghi-chu.txt", "text/plain", 1_204, null, "u1", [], 0, 1],
    ["d10", "Bảng chấm công tháng 10 - lỗi", "cham-cong-thang-10.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", 64_000, "f4", "u1", [], 2, 1],
  ];

  const documents: MockDB["documents"] = [];
  const versions: DocumentVersion[] = [];
  const tasks: MockDB["tasks"] = [];
  const contents: DocumentContent[] = [];
  const chunks: Chunk[] = [];

  for (const [id, title, fileName, mime, size, folderId, ownerId, cats, d, vCount] of defs) {
    const owner = users.find((u) => u.id === ownerId)!;
    let currentVersionId = "";
    for (let v = 1; v <= vCount; v++) {
      const vid = `${id}-v${v}`;
      currentVersionId = vid;
      versions.push({
        id: vid,
        documentId: id,
        versionNumber: v,
        fileName,
        size: Math.round(size * (0.85 + v * 0.05)),
        mimeType: mime,
        note: v === 1 ? "Bản đầu tiên" : `Cập nhật lần ${v - 1}`,
        uploadedBy: owner.fullName,
        createdAt: ago(d + (vCount - v) * 5),
        current: v === vCount,
      });
    }
    const failed = id === "d10";
    const processing = id === "d9";
    documents.push({
      id,
      title,
      description: "",
      folderId,
      ownerId,
      ownerName: owner.fullName,
      fileName,
      format: fileName.split(".").pop()!,
      mimeType: mime,
      size,
      currentVersionId,
      currentVersionNumber: vCount,
      categories: catById(cats),
      categoryIds: cats,
      processingStatus: failed ? "FAILED" : processing ? "RUNNING" : "COMPLETED",
      reviewStatus: id === "d4" ? "PENDING" : id === "d1" ? "APPROVED" : "NONE",
      createdAt: ago(d + vCount * 5),
      updatedAt: ago(d, 2),
    });
    tasks.push({
      id: `t-${id}`,
      documentId: id,
      versionId: currentVersionId,
      status: failed ? "FAILED" : processing ? "RUNNING" : "COMPLETED",
      step: failed ? "EXTRACT" : processing ? "QUEUED" : "DONE",
      progress: failed ? 15 : processing ? 0 : 100,
      errorMessage: failed ? "Không đọc được tệp: bảng tính bị hỏng hoặc được bảo vệ bằng mật khẩu." : undefined,
      createdAt: ago(d),
      updatedAt: ago(d),
      startedAtMs: processing ? Date.now() : 0,
      willFail: false,
    });
    const text = TEXTS[id];
    if (text && !processing) {
      const cs = splitChunks(id, currentVersionId, text, () => nextId("ch"));
      chunks.push(...cs);
      contents.push({
        documentId: id,
        versionId: currentVersionId,
        text,
        pageCount: Math.max(1, Math.ceil(cs.length / 2)),
        usedOcr: mime.startsWith("image/"),
        language: "vi",
        extractedAt: ago(d),
      });
    }
  }

  const shares: Share[] = [
    { id: "s1", documentId: "d7", sharedWithUserId: "u1", sharedWithEmail: "an.nguyen@docai.vn", sharedWithName: "Nguyễn Văn An", permission: "DOWNLOAD", publicLink: false, createdAt: ago(3), createdBy: "Trần Thị Bình" },
    { id: "s2", documentId: "d8", sharedWithUserId: "u1", sharedWithEmail: "an.nguyen@docai.vn", sharedWithName: "Nguyễn Văn An", permission: "VIEW", publicLink: false, createdAt: ago(25), createdBy: "Quản trị viên" },
    { id: "s3", documentId: "d1", sharedWithUserId: "u2", sharedWithEmail: "binh.tran@docai.vn", sharedWithName: "Trần Thị Bình", permission: "VIEW", publicLink: false, createdAt: ago(2), createdBy: "Nguyễn Văn An" },
    { id: "s4", documentId: "d4", publicLink: true, shareToken: "demo-public-token", permission: "VIEW", expiresAt: ago(-14), createdAt: ago(1), createdBy: "Nguyễn Văn An" },
  ];

  const reviews: Review[] = [
    { id: "r1", documentId: "d4", documentTitle: "Đề xuất dự án DocAI", submittedBy: "Nguyễn Văn An", status: "PENDING", flags: ["Kích thước lớn hơn ngưỡng 4MB", "Chứa từ khóa: ngân sách"], createdAt: ago(1) },
    { id: "r2", documentId: "d1", documentTitle: "Hợp đồng dịch vụ CNTT - Minh Long", submittedBy: "Nguyễn Văn An", status: "APPROVED", flags: ["Chứa từ khóa: bảo mật"], reviewerName: "Quản trị viên", createdAt: ago(6), reviewedAt: ago(5) },
  ];

  const conversations: MockDB["conversations"] = [
    { id: "cv1", userId: "u1", title: "Thời hạn thanh toán hợp đồng", documentIds: ["d1"], createdAt: ago(2), updatedAt: ago(2) },
  ];
  const messages: Message[] = [
    { id: "m1", conversationId: "cv1", role: "USER", content: "Thời hạn thanh toán trong hợp đồng là bao lâu?", sources: [], createdAt: ago(2) },
    {
      id: "m2",
      conversationId: "cv1",
      role: "ASSISTANT",
      content: "Theo Điều 3 của hợp đồng, Bên A thanh toán cho Bên B **trong vòng 30 ngày** kể từ ngày nhận được hóa đơn hợp lệ và biên bản nghiệm thu. Nếu chậm thanh toán sẽ chịu lãi 0,05% mỗi ngày.",
      sources: chunks
        .filter((c) => c.documentId === "d1" && c.text.startsWith("Điều 3"))
        .map((c) => ({ documentId: c.documentId, documentTitle: "Hợp đồng dịch vụ CNTT - Minh Long", versionId: c.versionId, chunkId: c.id, page: c.page, snippet: c.text, score: 0.91 })),
      feedback: "LIKE",
      createdAt: ago(2),
    },
  ];

  const notifications: MockDB["notifications"] = [
    { id: "n1", userId: "u1", title: "Xử lý AI thất bại", content: "Tài liệu “Bảng chấm công tháng 10 - lỗi” xử lý thất bại. Bạn có thể thử lại.", type: "PROCESSING", read: false, createdAt: ago(2) },
    { id: "n2", userId: "u1", title: "Tài liệu được chia sẻ", content: "Trần Thị Bình đã chia sẻ “Kế hoạch tuyển dụng Q4” với bạn.", type: "SHARE", read: false, createdAt: ago(3) },
    { id: "n3", userId: "u1", title: "Đang chờ kiểm duyệt", content: "“Đề xuất dự án DocAI” đã được đưa vào hàng chờ kiểm duyệt.", type: "REVIEW", read: true, createdAt: ago(1, 3) },
    { id: "n4", userId: "u1", title: "Bảo trì hệ thống", content: "Hệ thống sẽ bảo trì từ 22h00 đến 23h00 thứ Bảy này.", type: "SYSTEM", read: true, createdAt: ago(5) },
  ];

  const logs: ActivityLog[] = [
    { id: "l1", userId: "u1", userName: "Nguyễn Văn An", action: "LOGIN", targetType: "AUTH", createdAt: ago(0, 1) },
    { id: "l2", userId: "u1", userName: "Nguyễn Văn An", action: "UPLOAD_VERSION", targetType: "DOCUMENT", targetId: "d1", targetName: "Hợp đồng dịch vụ CNTT - Minh Long", createdAt: ago(3) },
    { id: "l3", userId: "u1", userName: "Nguyễn Văn An", action: "SHARE", targetType: "SHARE", targetId: "d1", targetName: "Hợp đồng dịch vụ CNTT - Minh Long", createdAt: ago(2) },
    { id: "l4", userId: "u2", userName: "Trần Thị Bình", action: "SHARE", targetType: "SHARE", targetId: "d7", targetName: "Kế hoạch tuyển dụng Q4", createdAt: ago(3) },
    { id: "l5", userId: "u3", userName: "Quản trị viên", action: "APPROVE_REVIEW", targetType: "DOCUMENT", targetId: "d1", targetName: "Hợp đồng dịch vụ CNTT - Minh Long", createdAt: ago(5) },
    { id: "l6", userId: "u3", userName: "Quản trị viên", action: "LOCK_USER", targetType: "USER", targetId: "u4", targetName: "Lê Hoàng Cường", createdAt: ago(7) },
  ];

  return {
    users,
    folders,
    categories,
    documents,
    versions,
    tasks,
    contents,
    chunks,
    shares,
    reviews,
    conversations,
    messages,
    feedback: [],
    notifications,
    logs,
    seq,
  };
}
