package com.example.qlytailieuAI.qlytailieuAI.service;

import com.example.qlytailieuAI.qlytailieuAI.client.AiServiceClient;
import com.example.qlytailieuAI.qlytailieuAI.dto.request.AiProcessingRequest;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.AiProcessingResponse;
import com.example.qlytailieuAI.qlytailieuAI.dto.response.AiTextChunkResponse;
import com.example.qlytailieuAI.qlytailieuAI.entity.*;
import com.example.qlytailieuAI.qlytailieuAI.repository.*;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

@Service
@RequiredArgsConstructor
@Slf4j
public class ProcessingWorker {

    private final ProcessingTaskRepository processingTaskRepository;
    private final ExtractedContentRepository extractedContentRepository;
    private final TextChunkRepository textChunkRepository;
    private final AiServiceClient aiServiceClient;
    private final DocumentRepository documentRepository;
    private final DocumentVersionRepository documentVersionRepository;
    private final DocumentReviewRepository documentReviewRepository;
    private final CategoryRepository categoryRepository;
    private final DocumentCategoryRepository documentCategoryRepository;
    private final TransactionTemplate transactionTemplate;

    @EventListener(ApplicationReadyEvent.class)
    @Transactional
    public void recoverOrphanedTasks() {
        List<ProcessingTask> stuck = processingTaskRepository.findByStatusIn(List.of("PENDING", "PROCESSING"));
        if (stuck.isEmpty()) return;
        LocalDateTime now = LocalDateTime.now();
        for (ProcessingTask task : stuck) {
            task.setStatus("FAILED");
            task.setErrorMessage("Tác vụ bị gián đoạn do hệ thống khởi động lại. Vui lòng thử lại.");
            task.setFinishedAt(now);
            processingTaskRepository.save(task);
            if (task.getDocumentVersion() != null && task.getDocumentVersion().getDocument() != null) {
                Document doc = task.getDocumentVersion().getDocument();
                if ("UPLOADED".equalsIgnoreCase(doc.getStatus()) || "PROCESSING".equalsIgnoreCase(doc.getStatus())) {
                    doc.setStatus("FAILED");
                    doc.setUpdatedAt(now);
                    documentRepository.save(doc);
                }
            }
        }
        log.warn("[ProcessingWorker] Đã đánh dấu {} tác vụ bị kẹt từ phiên trước sang FAILED", stuck.size());
    }

    /**
     * Chạy bất đồng bộ trong thread riêng (processingExecutor).
     * Mỗi bước có @Transactional(REQUIRES_NEW) riêng để tránh LazyInitializationException.
     */
    @Async("processingExecutor")
    public void process(Integer taskId) {

        log.info("=== [ProcessingWorker] Bắt đầu xử lý taskId={} ===", taskId);

        // ---- Bước 1: Đọc task + load dữ liệu cần thiết trong 1 TX ----
        // Thử lại tối đa 5 lần (mỗi lần cách 100ms) để phòng trường hợp database replica trễ
        TaskContext ctx = null;
        for (int i = 0; i < 5; i++) {
            ctx = loadTaskContext(taskId);
            if (ctx != null) break;
            try {
                Thread.sleep(100);
            } catch (InterruptedException ignored) {}
        }

        if (ctx == null) {
            log.error("[ProcessingWorker] Không tìm thấy task id={} sau 5 lần thử", taskId);
            return;
        }

        // ---- Bước 2: Cập nhật trạng thái PROCESSING ----
        markProcessing(taskId);

        try {
            // ---- Bước 3: Gọi AI Service ----
            AiProcessingRequest request = AiProcessingRequest.builder()
                    .taskId(taskId)
                    .documentId(ctx.documentId)
                    .documentVersionId(ctx.versionId)
                    .originalFilename(ctx.originalFilename)
                    .storagePath(ctx.storagePath)
                    .fileSize(ctx.fileSize)
                    .availableCategories(ctx.availableCategories)
                    .build();

            log.info("[ProcessingWorker] Gửi yêu cầu AI cho document={}, file='{}'",
                    ctx.documentId, ctx.originalFilename);

            AiProcessingResponse aiResponse = aiServiceClient.processDocument(request);

            if (aiResponse == null || aiResponse.getExtractedText() == null) {
                throw new RuntimeException("AI service trả về nội dung rỗng");
            }

            log.info("[ProcessingWorker] AI phản hồi: phù hợp={}, confidence={}, method={}",
                    aiResponse.getIsAppropriate(), aiResponse.getConfidenceScore(),
                    aiResponse.getExtractionMethod());

            // ---- Bước 4: Lưu kết quả trích xuất ----
            saveProcessingResult(ctx.versionId, aiResponse);

            // ---- Bước 5: Kiểm duyệt và cập nhật trạng thái document ----
            handleModerationResult(ctx.documentId, ctx.versionId, aiResponse);

            // ---- Bước 6: Đánh dấu task COMPLETED ----
            markCompleted(taskId);

            log.info("=== [ProcessingWorker] Hoàn tất taskId={}, documentId={} ===",
                    taskId, ctx.documentId);

        } catch (Exception ex) {
            String detail = (ex.getMessage() != null && !ex.getMessage().isBlank())
                    ? ex.getMessage()
                    : ex.getClass().getSimpleName();
            log.error("[ProcessingWorker] Xử lý thất bại taskId={}: {}", taskId, detail, ex);
            markFailed(taskId, detail);
        }
    }

    // ================================================================
    // Các TX bước riêng (REQUIRES_NEW = TX độc lập, không phụ thuộc caller)
    // ================================================================

    @Transactional(propagation = Propagation.REQUIRES_NEW, readOnly = true)
    public TaskContext loadTaskContext(Integer taskId) {
        return processingTaskRepository.findById(taskId).map(task -> {
            // Load eager tất cả dữ liệu cần thiết trong TX này
            DocumentVersion version = documentVersionRepository
                    .findById(task.getDocumentVersion().getId())
                    .orElse(null);
            if (version == null) return null;

            Document document = documentRepository
                    .findById(version.getDocument().getId())
                    .orElse(null);
            if (document == null) return null;

            TaskContext ctx = new TaskContext();
            ctx.taskId = task.getId();
            ctx.versionId = version.getId();
            ctx.documentId = document.getId();
            ctx.originalFilename = version.getOriginalFilename();
            ctx.storagePath = version.getStoragePath();
            ctx.fileSize = version.getFileSize();
            ctx.availableCategories = categoryRepository.findAllByStatusOrderByNameAsc("ACTIVE")
                    .stream()
                    .map(cat -> AiProcessingRequest.AiCategoryCandidate.builder()
                            .id(cat.getId())
                            .name(cat.getName())
                            .description(cat.getDescription())
                            .build())
                    .toList();
            return ctx;
        }).orElse(null);
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void markProcessing(Integer taskId) {
        processingTaskRepository.findById(taskId).ifPresent(task -> {
            task.setStatus("PROCESSING");
            task.setStartedAt(LocalDateTime.now());
            processingTaskRepository.save(task);
        });
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void markCompleted(Integer taskId) {
        processingTaskRepository.findById(taskId).ifPresent(task -> {
            task.setStatus("COMPLETED");
            task.setFinishedAt(LocalDateTime.now());
            task.setErrorMessage(null);
            processingTaskRepository.save(task);
        });
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void markFailed(Integer taskId, String errorMessage) {
        LocalDateTime now = LocalDateTime.now();
        processingTaskRepository.findById(taskId).ifPresent(task -> {
            task.setStatus("FAILED");
            task.setErrorMessage(errorMessage != null
                    ? errorMessage.substring(0, Math.min(errorMessage.length(), 500))
                    : "Lỗi không xác định");
            task.setFinishedAt(now);
            processingTaskRepository.save(task);

            if (task.getDocumentVersion() != null) {
                Integer docId = documentVersionRepository
                        .findDocumentIdById(task.getDocumentVersion().getId())
                        .orElse(null);
                if (docId != null) {
                    Document doc = documentRepository.findById(docId).orElse(null);
                    if (doc != null && ("UPLOADED".equalsIgnoreCase(doc.getStatus()) || "PROCESSING".equalsIgnoreCase(doc.getStatus()))) {
                        doc.setStatus("FAILED");
                        doc.setUpdatedAt(now);
                        documentRepository.save(doc);
                    }
                }
            }
        });
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void saveProcessingResult(Integer versionId, AiProcessingResponse aiResponse) {

        DocumentVersion version = documentVersionRepository.findById(versionId)
                .orElseThrow(() -> new RuntimeException("DocumentVersion not found: " + versionId));

        ExtractedContent extractedContent = ExtractedContent.builder()
                .documentVersion(version)
                .content(aiResponse.getExtractedText())
                .extractionMethod(aiResponse.getExtractionMethod())
                .language(aiResponse.getLanguage())
                .createdAt(LocalDateTime.now())
                .build();

        extractedContent = extractedContentRepository.save(extractedContent);
        log.info("[ProcessingWorker] Đã lưu ExtractedContent id={}", extractedContent.getId());

        if (aiResponse.getChunks() != null) {
            for (AiTextChunkResponse chunkResponse : aiResponse.getChunks()) {
                TextChunk chunk = TextChunk.builder()
                        .extractedContent(extractedContent)
                        .sequenceNumber(chunkResponse.getSequenceNumber())
                        .content(chunkResponse.getContent())
                        .vectorId(chunkResponse.getVectorId())
                        .metadata(chunkResponse.getMetadata())
                        .build();
                textChunkRepository.save(chunk);
            }
            log.info("[ProcessingWorker] Đã lưu {} chunks", aiResponse.getChunks().size());
        }
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void handleModerationResult(Integer documentId, Integer versionId,
                                       AiProcessingResponse aiResponse) {

        Document document = documentRepository.findById(documentId)
                .orElseThrow(() -> new RuntimeException("Document not found: " + documentId));

        if (aiResponse.getConfidenceScore() != null) {
            document.setClassificationConfidence(
                    BigDecimal.valueOf(aiResponse.getConfidenceScore()));
        }

        if (Boolean.TRUE.equals(aiResponse.getIsAppropriate())) {
            document.setStatus("ACTIVE");
            documentRepository.save(document);
            log.info("[ProcessingWorker] Document {} → ACTIVE (AI tự động duyệt, confidence={})",
                    documentId, aiResponse.getConfidenceScore());
        } else {
            document.setStatus("PENDING_REVIEW");
            documentRepository.save(document);

            DocumentVersion version = documentVersionRepository.findById(versionId)
                    .orElseThrow(() -> new RuntimeException("DocumentVersion not found: " + versionId));

            DocumentReview review = DocumentReview.builder()
                    .documentVersion(version)
                    .autoReviewResult(aiResponse.getAutoReviewResult())
                    .reviewResult("PENDING")
                    .reason(aiResponse.getReviewReason())
                    .build();

            documentReviewRepository.save(review);
            log.warn("[ProcessingWorker] Document {} → PENDING_REVIEW (AI cờ: '{}', reason: '{}')",
                    documentId, aiResponse.getAutoReviewResult(), aiResponse.getReviewReason());
        }

        autoAssignSuggestedCategories(
                document,
                aiResponse.getSuggestedCategoryIds(),
                !Boolean.FALSE.equals(aiResponse.getCategoryClassificationAvailable()));
    }

    private void autoAssignSuggestedCategories(
            Document document, List<Integer> suggestedIds, boolean aiClassificationAvailable) {
        if (!aiClassificationAvailable) {
            log.warn("[ProcessingWorker] Document {} ← AI phân loại danh mục không khả dụng, để trống chờ phân loại lại",
                    document.getId());
            return;
        }
        if (suggestedIds == null || suggestedIds.isEmpty()) {
            return;
        }
        List<Integer> distinctIds = suggestedIds.stream()
                .filter(id -> id != null && id > 0)
                .distinct()
                .limit(2)
                .toList();
        if (distinctIds.isEmpty()) {
            return;
        }
        Integer docId = document.getId();
        transactionTemplate.executeWithoutResult(status -> {
            if (!documentCategoryRepository.findAllByDocument_IdOrderByCategory_NameAsc(docId).isEmpty()) {
                return;
            }
            Document managedDoc = documentRepository.getReferenceById(docId);
            List<Category> matched = categoryRepository.findAllById(distinctIds).stream()
                    .filter(cat -> "ACTIVE".equalsIgnoreCase(cat.getStatus()))
                    .toList();
            if (matched.isEmpty()) {
                return;
            }
            List<DocumentCategory> links = matched.stream()
                    .map(cat -> DocumentCategory.builder()
                            .document(managedDoc)
                            .category(cat)
                            .build())
                    .toList();
            documentCategoryRepository.saveAll(links);
            log.info("[ProcessingWorker] Document {} ← AI tự gắn {} danh mục: {}",
                    docId, links.size(),
                    matched.stream().map(Category::getName).toList());
        });
    }

    // DTO nội bộ chứa dữ liệu cần thiết để xử lý (tránh lazy load ngoài TX)
    public static class TaskContext {
        public Integer taskId;
        public Integer versionId;
        public Integer documentId;
        public String originalFilename;
        public String storagePath;
        public Long fileSize;
        public List<AiProcessingRequest.AiCategoryCandidate> availableCategories;
    }
}
